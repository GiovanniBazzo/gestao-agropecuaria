import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import {
  SECTIONS,
  truncarCoord,
  coordValida,
  SECTION_KEYS,
  REF_TARGET,
  normalizeRecord,
  validateRecord,
  conferirEstoqueCompra,
  referencesTo,
  isValidSafra,
  areaDoMapa,
  culturaPadrao,
  criaDoParto,
  lancamentosDe,
  lancamentosPendentes,
  registroFinanceiro,
  naturezaFinanceira,
  estoqueInsumos,
  origemTravada,
  origemDoRegistro,
  ORIGENS_PARCELA,
  listaJSON,
  today,
  ORIGENS_DO_MODULO,
  type Db,
  type Rec,
} from './shared/index.ts';
import { store, type Farm, type StoredRecord } from './db.ts';
import { requireAuth, setSession, clearSession } from './auth.ts';
import { rotasMercado } from './mercado.ts';

export const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(cookieParser());

class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}
const wrap =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const out = fn(req, res);
      if (out instanceof Promise) out.catch(next);
    } catch (e) {
      next(e);
    }
  };

const publicUser = (u: { id: string; email: string; nome: string }) => ({ id: u.id, email: u.email, nome: u.nome });
const toClient = (r: StoredRecord): Rec => ({ ...r.data, id: r.id, _v: String(r.version) });

const LIXEIRA = '_lixeira';
async function loadDb(farmId: string): Promise<{ db: Db; byId: Map<string, StoredRecord> }> {
  const db: Db = Object.fromEntries(SECTION_KEYS.map((k) => [k, []]));
  const byId = new Map<string, StoredRecord>();
  for (const r of await store.records(farmId)) {
    if (!SECTIONS[r.section]) continue;
    byId.set(r.id, r);
    (db[r.section] ??= []).push({ ...r.data, id: r.id });
  }
  return { db, byId };
}

async function getFarm(req: Request): Promise<Farm> {
  const farm = await store.farm(req.userId!, String(req.params.farmId));
  if (!farm) throw new HttpError(404, 'Propriedade não encontrada.');
  return farm;
}
function getSection(req: Request) {
  const section = String(req.params.section);
  if (!SECTIONS[section]) throw new HttpError(404, 'Módulo desconhecido.');
  return section;
}

// ---------------- Auth ----------------
app.post(
  '/api/auth/register',
  wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const senha = String(req.body?.senha ?? '');
    const nome = String(req.body?.nome ?? '').trim();
    const fazenda = String(req.body?.fazenda ?? '').trim() || 'Minha propriedade';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Informe um e-mail válido.');
    if (senha.length < 8) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.');
    if (await store.userByEmail(email)) throw new HttpError(409, 'Já existe uma conta com esse e-mail. Entre com sua senha.');
    const user = await store.createUser(email, nome, await bcrypt.hash(senha, 10));
    const year = new Date().getFullYear();
    const safra = `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
    await store.createFarm(user.id, { nome: fazenda, safras: [safra], safra_ativa: safra });
    setSession(res, user.id);
    res.status(201).json({ user: publicUser(user), farms: await store.farms(user.id) });
  }),
);

app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const user = await store.userByEmail(email);
    if (!user || !(await bcrypt.compare(String(req.body?.senha ?? ''), user.password_hash)))
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    setSession(res, user.id);
    res.json({ user: publicUser(user), farms: await store.farms(user.id) });
  }),
);

app.post('/api/auth/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

app.use('/api', requireAuth);

app.get(
  '/api/auth/me',
  wrap(async (req, res) => {
    const user = await store.userById(req.userId!);
    if (!user) {
      clearSession(res);
      throw new HttpError(401, 'Conta não encontrada.');
    }
    res.json({ user: publicUser(user), farms: await store.farms(user.id) });
  }),
);

// ---------------- Propriedades ----------------
/** Culturas da propriedade e preços da saca sem repetição por maiúsculas/minúsculas (mantém a área e o preço informados). */
function unificarCulturasDaPropriedade(p: Record<string, unknown>): Record<string, unknown> {
  const out = { ...p };
  if (Array.isArray(p.culturas)) {
    const m = new Map<string, { cultura: string; area: string }>();
    for (const c of p.culturas as { cultura?: string; area?: string }[]) {
      const nome = culturaPadrao(c?.cultura);
      if (!nome) continue;
      const atual = m.get(nome);
      if (!atual) m.set(nome, { ...c, cultura: nome, area: String(c?.area ?? '') });
      else if (!atual.area && c?.area) atual.area = String(c.area);
    }
    out.culturas = [...m.values()];
  }
  if (p.precoSaca && typeof p.precoSaca === 'object') {
    const m: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.precoSaca as Record<string, string>)) {
      const nome = culturaPadrao(k);
      if (nome && (!m[nome] || !Number(m[nome]))) m[nome] = String(v ?? '');
    }
    out.precoSaca = m;
  }
  return out;
}
function farmInput(body: Record<string, unknown>): Partial<Farm> {
  const out: Partial<Farm> = {};
  if (body.nome !== undefined) {
    const nome = String(body.nome).trim();
    if (!nome) throw new HttpError(400, 'Informe o nome da propriedade.', { nome: 'Preencha este campo.' });
    out.nome = nome;
  }
  if (body.propriedade && typeof body.propriedade === 'object') out.propriedade = unificarCulturasDaPropriedade(body.propriedade as Record<string, unknown>);
  if (Array.isArray(body.safras)) {
    const safras = [...new Set(body.safras.map(String))];
    const bad = safras.find((s) => !isValidSafra(s));
    if (bad) throw new HttpError(400, `Safra inválida: ${bad}. Use o formato 2025/26.`);
    out.safras = safras.sort();
  }
  if (body.safra_ativa !== undefined) out.safra_ativa = String(body.safra_ativa);
  if (body.logo !== undefined) {
    const logo = String(body.logo);
    if (logo && !/^data:image\/(webp|png|jpeg);base64,/.test(logo)) throw new HttpError(400, 'Logo inválido.');
    if (logo.length > 600_000) throw new HttpError(400, 'Logo muito grande.');
    out.logo = logo;
  }
  return out;
}

// ---------------- Previsão do tempo (MET Norway) ----------------
// Proxy com cache: identifica o app, respeita o Expires e usa If-Modified-Since, como pedem os termos de uso.
const AGENTE_MET = 'Integrare/1.0 https://integrare-one.vercel.app';
const cachePrevisao = new Map<string, { expira: number; modificado: string; corpo: unknown }>();
app.get(
  '/api/previsao',
  wrap(async (req, res) => {
    const lat = truncarCoord(Number(req.query.lat));
    const lon = truncarCoord(Number(req.query.lon));
    if (!coordValida(lat, lon)) throw new HttpError(400, 'Coordenadas inválidas.');
    const chave = `${lat},${lon}`;
    const c = cachePrevisao.get(chave);
    const responder = (corpo: unknown, desatualizada = false) => {
      res.setHeader('Cache-Control', 'private, max-age=600');
      res.json({ lat, lon, corpo, desatualizada, fonte: 'MET Norway' });
    };
    if (c && c.expira > Date.now()) return responder(c.corpo);
    try {
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`, {
        headers: { 'User-Agent': AGENTE_MET, Accept: 'application/json', ...(c?.modificado ? { 'If-Modified-Since': c.modificado } : {}) },
        signal: AbortSignal.timeout(8000),
      });
      const expira = Date.parse(r.headers.get('expires') ?? '') || Date.now() + 30 * 60 * 1000;
      if (r.status === 304 && c) {
        c.expira = expira;
        return responder(c.corpo);
      }
      if (!r.ok) throw new Error(`MET ${r.status}`);
      const corpo = await r.json();
      if (cachePrevisao.size > 500) cachePrevisao.clear();
      cachePrevisao.set(chave, { expira, modificado: r.headers.get('last-modified') ?? '', corpo });
      return responder(corpo);
    } catch (e) {
      if (c) return responder(c.corpo, true);
      console.error('previsão indisponível:', e instanceof Error ? e.message : e);
      throw new HttpError(503, 'Previsão do tempo indisponível no momento. Tente novamente mais tarde.');
    }
  }),
);

// ---------------- Município da localização atual (OpenStreetMap Nominatim) ----------------
// Só sob pedido do usuário; coordenadas arredondadas (~1 km), cache e no máximo 1 consulta por segundo, como pede a política de uso.
const cacheLocal = new Map<string, { municipio: string; uf: string }>();
let ultimaConsultaLocal = 0;
const UFS: Record<string, string> = { Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceará: 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', Goiás: 'GO', Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR', Pernambuco: 'PE', Piauí: 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO', Roraima: 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO' };
app.get(
  '/api/localidade',
  wrap(async (req, res) => {
    const lat = Math.round(Number(req.query.lat) * 100) / 100;
    const lon = Math.round(Number(req.query.lon) * 100) / 100;
    if (!coordValida(lat, lon)) throw new HttpError(400, 'Coordenadas inválidas.');
    const chave = `${lat},${lon}`;
    const c = cacheLocal.get(chave);
    if (c) return res.json({ ...c, fonte: 'OpenStreetMap' });
    if (Date.now() - ultimaConsultaLocal < 1100) throw new HttpError(429, 'Tente novamente em instantes.');
    ultimaConsultaLocal = Date.now();
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&lat=${lat}&lon=${lon}&accept-language=pt-BR`, {
        headers: { 'User-Agent': AGENTE_MET, Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw new Error(`Nominatim ${r.status}`);
      const j = (await r.json()) as { address?: Record<string, string> };
      const a = j.address ?? {};
      const municipio = a.city || a.town || a.municipality || a.village || a.county || '';
      const estado = a.state ?? '';
      const uf = (a['ISO3166-2-lvl4'] ?? '').replace(/^BR-/, '') || UFS[estado] || estado;
      const out = { municipio, uf };
      if (cacheLocal.size > 1000) cacheLocal.clear();
      cacheLocal.set(chave, out);
      res.json({ ...out, fonte: 'OpenStreetMap' });
    } catch (e) {
      console.error('localidade indisponível:', e instanceof Error ? e.message : e);
      throw new HttpError(503, 'Não foi possível identificar o município agora.');
    }
  }),
);


// ---------------- Cotações de mercado (Notícias Agrícolas e Orelhano) ----------------
rotasMercado(app, wrap);

app.get('/api/farms', wrap(async (req, res) => res.json(await store.farms(req.userId!))));
app.post(
  '/api/farms',
  wrap(async (req, res) => {
    const input = farmInput({ nome: 'Nova propriedade', ...req.body });
    const year = new Date().getFullYear();
    const safra = `${year}/${String((year + 1) % 100).padStart(2, '0')}`;
    res.status(201).json(await store.createFarm(req.userId!, { safras: [safra], safra_ativa: safra, ...input }));
  }),
);
app.put(
  '/api/farms/:farmId',
  wrap(async (req, res) => {
    await getFarm(req);
    res.json(await store.updateFarm(req.userId!, String(req.params.farmId), farmInput(req.body ?? {})));
  }),
);
app.delete(
  '/api/farms/:farmId',
  wrap(async (req, res) => {
    await getFarm(req);
    if ((await store.farms(req.userId!)).length <= 1) throw new HttpError(400, 'Mantenha pelo menos uma propriedade.');
    await store.deleteFarm(req.userId!, String(req.params.farmId));
    res.json({ ok: true });
  }),
);

// ---------------- Registros ----------------
app.get(
  '/api/farms/:farmId/records',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    let lista = await store.records(farm.id);
    // culturas antigas escritas de jeitos diferentes ("SOJA", "soja") passam a ter um nome só, sem perder registros
    const corrigir = lista.filter((r) => typeof r.data.cultura === 'string' && r.data.cultura && culturaPadrao(r.data.cultura) !== r.data.cultura);
    const prop = farm.propriedade ?? {};
    const propNova = unificarCulturasDaPropriedade(prop);
    if (corrigir.length || JSON.stringify(propNova) !== JSON.stringify(prop)) {
      await store.transaction(async () => {
        for (const r of corrigir) await store.updateRecord(farm.id, r.id, { ...r.data, cultura: culturaPadrao(r.data.cultura) }, r.version);
        if (JSON.stringify(propNova) !== JSON.stringify(prop)) await store.updateFarm(req.userId!, farm.id, { propriedade: propNova });
      });
      lista = await store.records(farm.id);
    }
    // aplicações: custo de cada produto pelo custo atual do estoque (aquisição líquida de descontos)
    {
      const db: Db = Object.fromEntries(SECTION_KEYS.map((k) => [k, []]));
      for (const r of lista) if (SECTIONS[r.section]) db[r.section].push({ ...r.data, id: r.id });
      const mudou: { r: StoredRecord; data: Rec }[] = [];
      for (const r of lista.filter((x) => x.section === 'aplicacoes')) {
        const novo = normalizeRecord('aplicacoes', { ...r.data, id: r.id }, db);
        delete novo.id;
        if (novo.custo !== r.data.custo || novo.produtos !== r.data.produtos) mudou.push({ r, data: { ...r.data, produtos: novo.produtos ?? '', custo: novo.custo ?? '', custoHa: novo.custoHa ?? '', produto: novo.produto ?? r.data.produto } });
      }
      if (mudou.length) {
        await store.transaction(async () => {
          for (const m of mudou) await store.updateRecord(farm.id, m.r.id, Object.fromEntries(Object.entries(m.data).filter(([, v]) => v !== '')) as Rec, m.r.version);
        });
        lista = await store.records(farm.id);
      }
    }
    // arrendamentos antigos (um talhão, uma safra): passam para a lista de talhões e ganham os totais em reais e sacas
    {
      const antigos = lista.filter((x) => x.section === 'arrendamentos' && !x.data.periodo);
      if (antigos.length) {
        const db: Db = Object.fromEntries(SECTION_KEYS.map((k) => [k, []]));
        for (const r of lista) if (SECTIONS[r.section]) db[r.section].push({ ...r.data, id: r.id });
        await store.transaction(async () => {
          for (const r of antigos) {
            const novo = normalizeRecord('arrendamentos', { ...r.data, id: r.id }, db);
            delete novo.id;
            await store.updateRecord(farm.id, r.id, Object.fromEntries(Object.entries(novo).filter(([, v]) => v !== '')) as Rec, r.version);
          }
        });
        lista = await store.records(farm.id);
      }
    }
    const out: Record<string, Rec[]> = Object.fromEntries(SECTION_KEYS.map((k) => [k, []]));
    for (const r of lista) if (SECTIONS[r.section]) out[r.section].push(toClient(r));
    // animais ainda na pastagem: dias de uso e situação até hoje (sem gravar)
    // receitas passivas: recebido, a receber e próximo recebimento mudam com o financeiro e com a data
    out.receitas = (out.receitas ?? []).map((r) => ({ ...normalizeRecord('receitas', r, out), id: r.id!, _v: r._v }) as Rec);
    out.ocupacoes = (out.ocupacoes ?? []).map((r) => (r.situacao === 'Encerrada' ? r : ({ ...normalizeRecord('ocupacoes', r, out), id: r.id!, _v: r._v } as Rec)));
    res.json(out);
  }),
);

/**
 * Mantém o financeiro em dia com compras e vendas: cria, atualiza ou remove os lançamentos vinculados.
 * Valor, categoria e descrição seguem a origem; situação, datas de pagamento e vencimento ficam como o produtor marcou.
 */
async function sincronizarFinanceiro(farmId: string, section: string, rec: Rec | null, id: string, db: Db, byId: Map<string, StoredRecord>) {
  const prefixos = ORIGENS_DO_MODULO[section];
  if (!prefixos) return;
  const desejados = rec ? lancamentosDe(section, { ...rec, id }, db) : [];
  const existentes = (db.financeiro ?? []).filter((f) => prefixos.some((p) => origemDoRegistro(f.origem, p, id)));
  for (const l of desejados) {
    const atual = existentes.find((f) => f.origem === l.origem);
    if (!atual) {
      const novo = registroFinanceiro(l);
      await store.insertRecord(farmId, 'financeiro', { ...novo, natureza: naturezaFinanceira(novo) });
      continue;
    }
    const st = byId.get(atual.id!);
    if (!st) continue;
    const dados: Rec = { ...st.data, tipo: l.tipo, categoria: l.categoria, descricao: l.descricao, valor: String(l.valor), atividade: l.atividade, safra: l.safra, cultura: l.cultura };
    if (l.travarSituacao) {
      // parcelas: situação e datas seguem a parcela na origem
      dados.status = l.status;
      if (l.vencimento) dados.vencimento = l.vencimento;
      if (l.status === 'Realizado') dados.data = l.data;
      else delete dados.data;
    } else if (dados.status === 'Realizado') dados.data ||= l.data;
    else dados.vencimento ||= l.data;
    dados.natureza = naturezaFinanceira(dados);
    if (JSON.stringify(dados) !== JSON.stringify(st.data)) await store.updateRecord(farmId, atual.id!, dados, st.version);
  }
  for (const f of existentes) if (!desejados.some((l) => l.origem === f.origem)) await store.deleteRecord(farmId, f.id!);
}

/** Efeitos colaterais de negócio após salvar um registro. */
async function afterSave(farmId: string, section: string, rec: Rec, isNew: boolean) {
  const { db, byId } = await loadDb(farmId);
  await sincronizarFinanceiro(farmId, section, rec, rec.id!, db, byId);
  if (section === 'crias' && isNew && rec.condicao === 'Viva') {
    const mae = db.rebanho.find((a) => a.id === rec.mae);
    await store.insertRecord(farmId, 'rebanho', {
      idAnimal: rec.cria,
      lote: mae?.lote ?? '',
      especie: mae?.especie ?? 'Bovinos',
      raca: rec.raca ?? mae?.raca ?? '',
      nascimento: rec.data,
      sexo: rec.sexo ?? '',
      quantidade: '1',
      pesoInicial: rec.peso ?? '',
      peso: rec.peso ?? '',
      situacao: 'Ativo',
      finalidade: 'Cria',
      origem: 'Própria propriedade',
      mae: rec.mae,
      pai: rec.pai ?? '',
    });
  }
  if (section === 'pesagens' && rec.animal) await syncAnimalWeight(farmId, rec.animal, db, byId);
  if (section === 'colheitas') await recalcularArrendamentos(farmId, (a) => a.talhao === rec.talhao && a.safra === rec.safra);
  if (section === 'eventosLeite' && isNew) {
    const cria = criaDoParto(rec, db.vacas.find((v) => v.id === rec.vaca));
    if (cria) await store.insertRecord(farmId, 'vacas', cria);
  }
}
/** Arrendamentos pela % da produção mudam com a colheita: recalcula valor, parcelas pendentes e financeiro. */
async function recalcularArrendamentos(farmId: string, filtro: (r: Rec) => boolean) {
  const { db, byId } = await loadDb(farmId);
  for (const a of (db.arrendamentos ?? []).filter((x) => x.modalidade === '% da produção' && filtro(x))) {
    const st = byId.get(a.id!);
    if (!st) continue;
    const novo = normalizeRecord('arrendamentos', a, db);
    delete novo.id;
    if (JSON.stringify(novo) === JSON.stringify(st.data)) continue;
    const saved = await store.updateRecord(farmId, a.id!, novo, st.version);
    if (saved && saved !== 'conflict') {
      const fresh = await loadDb(farmId);
      await sincronizarFinanceiro(farmId, 'arrendamentos', { ...saved.data, id: a.id! }, a.id!, fresh.db, fresh.byId);
    }
  }
}
/** Pagamento marcado no financeiro numa parcela de financiamento ou arrendamento: marca a parcela na origem. */
async function baixaNaOrigem(farm: Farm, origem: string, status: string, data?: string) {
  const [pref, srcId, num] = origem.split(':');
  if (!ORIGENS_PARCELA.includes(pref) || !num || num.startsWith('a')) return;
  const src = await store.record(farm.id, srcId);
  if (!src || src.section !== pref) return;
  const ps = listaJSON(src.data.parcelas);
  const p = ps.find((x) => x.n === num);
  if (!p) return;
  const paga = status === 'Realizado';
  if ((p.situacao === 'Paga') === paga && (!paga || p.dataPagamento === (data || p.dataPagamento))) return;
  if (paga) Object.assign(p, { situacao: 'Paga', dataPagamento: data || today() });
  else {
    p.situacao = 'Pendente';
    delete p.dataPagamento;
    delete p.valorPago;
  }
  const rec = await prepare(farm, pref, { ...src.data, parcelas: JSON.stringify(ps) }, srcId);
  const saved = await store.updateRecord(farm.id, srcId, rec, src.version);
  if (saved && saved !== 'conflict') await afterSave(farm.id, pref, { ...saved.data, id: srcId }, false);
}
async function syncAnimalWeight(farmId: string, animalId: string, db: Db, byId: Map<string, StoredRecord>) {
  const last = db.pesagens.filter((p) => p.animal === animalId).sort((a, b) => a.data.localeCompare(b.data)).at(-1);
  const animal = byId.get(animalId);
  if (!animal) return;
  // sem pesagens (ex.: a única foi excluída), volta ao peso de entrada
  const peso = last?.peso ?? animal.data.pesoInicial ?? '';
  if (animal.data.peso === peso || (!last && !peso)) return;
  await store.updateRecord(farmId, animalId, { ...animal.data, peso }, animal.version);
}

async function prepare(farm: Farm, section: string, body: Rec, id?: string) {
  const { db } = await loadDb(farm.id);
  const rec = normalizeRecord(section, { ...body, id: id ?? '' }, db);
  if (!id) delete rec.id;
  const errors = validateRecord(section, rec, db, farm.safras);
  if (Object.keys(errors).length) throw new HttpError(422, 'Revise os campos destacados.', errors);
  // Remove referências vazias e campos que não pertencem ao módulo.
  return rec;
}

app.post(
  '/api/farms/:farmId/records/:section',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const section = getSection(req);
    const out = await store.transaction(async () => {
      const rec = await prepare(farm, section, req.body ?? {});
      const saved = await store.insertRecord(farm.id, section, rec);
      await afterSave(farm.id, section, { ...saved.data, id: saved.id }, true);
      return saved;
    });
    res.status(201).json(toClient(out));
  }),
);

app.put(
  '/api/farms/:farmId/records/:section/:id',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const section = getSection(req);
    const id = String(req.params.id);
    const cur = await store.record(farm.id, id);
    if (!cur || cur.section !== section) throw new HttpError(404, 'Registro não encontrado.');
    const version = Number(req.body?._v ?? cur.version);
    let body: Rec = req.body ?? {};
    if (section === 'financeiro' && origemTravada(cur.data.origem)) {
      // lançamento gerado por compra/venda: só situação, datas e observações mudam aqui
      const { status, data, vencimento, obs } = body;
      body = { ...cur.data, status, data, vencimento, obs };
    }
    const out = await store.transaction(async () => {
      const prevAnimal = cur.data.animal;
      if (section === 'financeiro' && cur.data.origem) {
        // parcela: a resposta traz o lançamento já acertado pela origem
        const pref = cur.data.origem.split(':')[0];
        if (ORIGENS_PARCELA.includes(pref)) {
          const rec = await prepare(farm, section, body, id);
          const saved = await store.updateRecord(farm.id, id, rec, version);
          if (saved === 'conflict') throw new HttpError(409, 'Este registro foi alterado em outra janela. Recarregue a página e tente de novo.');
          if (!saved) throw new HttpError(404, 'Registro não encontrado.');
          await baixaNaOrigem(farm, cur.data.origem, saved.data.status, saved.data.data);
          return (await store.record(farm.id, id)) ?? saved;
        }
      }
      const rec = await prepare(farm, section, body, id);
      const saved = await store.updateRecord(farm.id, id, rec, version);
      if (saved === 'conflict')
        throw new HttpError(409, 'Este registro foi alterado em outra janela. Recarregue a página e tente de novo.');
      if (!saved) throw new HttpError(404, 'Registro não encontrado.');
      await afterSave(farm.id, section, { ...saved.data, id }, false);
      if (section === 'pesagens' && prevAnimal && prevAnimal !== saved.data.animal) {
        const { db, byId } = await loadDb(farm.id);
        await syncAnimalWeight(farm.id, prevAnimal, db, byId);
      }
      return saved;
    });
    res.json(toClient(out));
  }),
);

/**
 * Exclui registros de um módulo (um, vários ou a tabela toda), movendo-os para a lixeira.
 * Bloqueia se outro registro que fica aponta para eles, se o estoque ficaria negativo ou se for lançamento automático.
 * Depois corrige financeiro e peso dos animais afetados.
 */
async function excluirRegistros(farm: Farm, section: string, ids: string[]) {
  const { db, byId } = await loadDb(farm.id);
  const alvo = ids.map((id) => byId.get(id)).filter((r): r is StoredRecord => !!r && r.section === section);
  if (!alvo.length) throw new HttpError(404, 'Registro não encontrado.');
  const sai = new Set(alvo.map((r) => r.id));
  // vínculos vindos de registros que continuam
  const contagem = new Map<string, number>();
  for (const id of sai)
    for (const ref of referencesTo(section, id, db)) {
      const restantes = (db[ref.section] ?? []).filter((r) => !sai.has(r.id!) && SECTIONS[ref.section].fields.some((f) => REF_TARGET[f.type] === section && r[f.name] === id)).length;
      if (restantes) contagem.set(ref.section, (contagem.get(ref.section) ?? 0) + restantes);
    }
  if (contagem.size)
    throw new HttpError(
      409,
      'Não é possível excluir: existem registros vinculados em ' +
        [...contagem].map(([k, q]) => `${SECTIONS[k].title} (${q})`).join(', ') +
        '. Exclua ou altere esses registros primeiro.',
    );
  if (section === 'financeiro') {
    const auto = alvo.filter((r) => origemTravada(r.data.origem));
    if (auto.length)
      throw new HttpError(409, `${auto.length === alvo.length && auto.length === 1 ? 'Este lançamento vem' : `${auto.length} lançamento(s) vêm`} de compras ou vendas. Exclua ou altere o registro de origem.`);
  }
  const resto: Db = { ...db, [section]: (db[section] ?? []).filter((r) => !sai.has(r.id!)) };
  // produto que deixa de ter compra conta como saldo negativo do que já foi usado
  const depois = new Map(estoqueInsumos(resto).map((e) => [e.chave, e]));
  const neg = estoqueInsumos(db).find((e) => {
    const saldo = depois.get(e.chave)?.saldo ?? -e.usado;
    return saldo < -1e-6 && saldo < e.saldo - 1e-6;
  });
  if (neg) throw new HttpError(409, `Não é possível excluir: ${neg.produto} já foi usado em plantios ou aplicações e o estoque ficaria negativo. Ajuste esses registros primeiro.`);
  const agora = new Date().toISOString();
  await store.transaction(async () => {
    for (const r of alvo) {
      await store.insertRecord(farm.id, LIXEIRA, { ...r.data, _section: section, _id: r.id, _excluidoEm: agora });
      await store.deleteRecord(farm.id, r.id);
    }
    const fresh = await loadDb(farm.id);
    for (const r of alvo) await sincronizarFinanceiro(farm.id, section, null, r.id, fresh.db, fresh.byId);
    if (section === 'pesagens') {
      const animais = new Set(alvo.map((r) => r.data.animal).filter(Boolean));
      for (const a of animais) {
        const f2 = await loadDb(farm.id);
        await syncAnimalWeight(farm.id, a, f2.db, f2.byId);
      }
    }
  });
  return alvo.length;
}

app.delete(
  '/api/farms/:farmId/records/:section/:id',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    await excluirRegistros(farm, getSection(req), [String(req.params.id)]);
    res.json({ ok: true });
  }),
);
app.post(
  '/api/farms/:farmId/records/:section/excluir',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (!ids.length) throw new HttpError(400, 'Nenhum registro selecionado.');
    res.json({ ok: true, excluidos: await excluirRegistros(farm, getSection(req), ids) });
  }),
);

/** Salva vários registros do módulo numa só transação (ex.: a tabela de produção de leite do dia). */
app.post(
  '/api/farms/:farmId/records/:section/lote',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const section = getSection(req);
    const lista: Rec[] = Array.isArray(req.body?.registros) ? req.body.registros : [];
    if (!lista.length) throw new HttpError(400, 'Nada para salvar.');
    if (lista.length > 500) throw new HttpError(400, 'No máximo 500 registros por vez.');
    const erros: Record<string, Record<string, string>> = {};
    const salvos = await store.transaction(async () => {
      const out: Rec[] = [];
      for (const [i, item] of lista.entries()) {
        const id = item.id ? String(item.id) : undefined;
        let rec: Rec;
        try {
          rec = await prepare(farm, section, item, id);
        } catch (e) {
          if (e instanceof HttpError) {
            erros[String(i)] = (e.details as Record<string, string>) ?? { _: e.message };
            continue;
          }
          throw e;
        }
        if (id) {
          const cur = await store.record(farm.id, id);
          if (!cur || cur.section !== section) { erros[String(i)] = { _: 'Registro não encontrado.' }; continue; }
          const saved = await store.updateRecord(farm.id, id, rec, cur.version);
          if (saved && saved !== 'conflict') { await afterSave(farm.id, section, { ...saved.data, id }, false); out.push(toClient(saved)); }
        } else {
          const saved = await store.insertRecord(farm.id, section, rec);
          await afterSave(farm.id, section, { ...saved.data, id: saved.id }, true);
          out.push(toClient(saved));
        }
      }
      if (Object.keys(erros).length) throw new HttpError(422, 'Revise as linhas destacadas.', erros);
      return out;
    });
    res.json({ ok: true, salvos });
  }),
);

// ---------------- Lixeira (30 dias) ----------------
const DIAS_LIXEIRA = 30;
app.get(
  '/api/farms/:farmId/lixeira',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const limite = new Date(Date.now() - DIAS_LIXEIRA * 864e5).toISOString();
    const itens = (await store.records(farm.id)).filter((r) => r.section === LIXEIRA);
    for (const r of itens) if ((r.data._excluidoEm ?? '') < limite) await store.deleteRecord(farm.id, r.id);
    res.json(itens.filter((r) => (r.data._excluidoEm ?? '') >= limite).map((r): Rec => ({ ...r.data, id: r.id })).sort((a, b) => String(b._excluidoEm).localeCompare(String(a._excluidoEm))));
  }),
);
app.post(
  '/api/farms/:farmId/lixeira/restaurar',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const { byId } = await loadDb(farm.id);
    const todos = await store.records(farm.id);
    const itens = todos.filter((r) => r.section === LIXEIRA && ids.includes(r.id));
    const problemas: string[] = [];
    let restaurados = 0;
    await store.transaction(async () => {
      for (const t of itens) {
        const { _section, _id, _excluidoEm, ...data } = t.data;
        const section = String(_section);
        if (!SECTIONS[section]) continue;
        if (byId.has(_id)) { problemas.push('registro já existe'); continue; }
        const { db } = await loadDb(farm.id);
        const faltando = SECTIONS[section].fields.find((f) => REF_TARGET[f.type] && data[f.name] && !(db[REF_TARGET[f.type]!] ?? []).some((x) => x.id === data[f.name]));
        if (faltando) { problemas.push(`${SECTIONS[section].title}: ${faltando.label.toLowerCase()} não existe mais`); continue; }
        const salvo = await store.insertRecord(farm.id, section, data as Rec, _id);
        await store.deleteRecord(farm.id, t.id);
        await afterSave(farm.id, section, { ...salvo.data, id: salvo.id }, false);
        restaurados++;
      }
    });
    res.json({ ok: true, restaurados, problemas });
  }),
);
app.post(
  '/api/farms/:farmId/lixeira/apagar',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const ids: string[] | null = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null;
    const itens = (await store.records(farm.id)).filter((r) => r.section === LIXEIRA && (!ids || ids.includes(r.id)));
    await store.transaction(async () => {
      for (const r of itens) await store.deleteRecord(farm.id, r.id);
    });
    res.json({ ok: true, apagados: itens.length });
  }),
);

// ---------------- Financeiro: compras e vendas anteriores à integração ----------------
app.post(
  '/api/farms/:farmId/financeiro/importar',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const criados = await store.transaction(async () => {
      const { db } = await loadDb(farm.id);
      const pend = lancamentosPendentes(db);
      for (const l of pend) {
        const novo = registroFinanceiro(l);
        await store.insertRecord(farm.id, 'financeiro', { ...novo, natureza: naturezaFinanceira(novo) });
      }
      return pend.length;
    });
    res.json({ ok: true, criados });
  }),
);

// ---------------- Excluir safra ----------------
app.post(
  '/api/farms/:farmId/safras/excluir',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const safra = String(req.body?.safra ?? '');
    if (!farm.safras.includes(safra)) throw new HttpError(404, 'Safra não encontrada.');
    if (farm.safras.length <= 1) throw new HttpError(400, 'Mantenha pelo menos uma safra.');
    const removidos = await store.transaction(async () => {
      const { db } = await loadDb(farm.id);
      const daSafra = new Set<string>();
      for (const [sec, lista] of Object.entries(db)) if (SECTIONS[sec]?.fields.some((f) => f.name === 'safra')) for (const r of lista) if (r.safra === safra) daSafra.add(r.id!);
      // lançamentos financeiros gerados por registros que serão excluídos vão junto
      for (const f of db.financeiro ?? []) if (f.origem && daSafra.has(f.origem.split(':')[1])) daSafra.add(f.id!);
      const resto: Db = Object.fromEntries(Object.entries(db).map(([k, v]) => [k, v.filter((r) => !daSafra.has(r.id!))]));
      // registros de outras safras não podem ficar apontando para o que sai
      for (const [sec, lista] of Object.entries(resto))
        for (const r of lista)
          for (const f of SECTIONS[sec]?.fields ?? [])
            if (REF_TARGET[f.type] && r[f.name] && daSafra.has(r[f.name]))
              throw new HttpError(409, `Não é possível excluir: ${SECTIONS[sec].title} de outra safra usa um registro desta safra.`);
      const antes = new Map(estoqueInsumos(db).map((e) => [e.chave, e.saldo]));
      const neg = estoqueInsumos(resto).find((e) => e.saldo < -1e-6 && e.saldo < (antes.get(e.chave) ?? 0) - 1e-6);
      if (neg) throw new HttpError(409, `Não é possível excluir: o estoque de ${neg.produto} ficaria negativo (foi usado em outra safra).`);
      for (const id of daSafra) await store.deleteRecord(farm.id, id);
      const safras = farm.safras.filter((x) => x !== safra);
      await store.updateFarm(req.userId!, farm.id, { safras, safra_ativa: farm.safra_ativa === safra ? safras.at(-1)! : farm.safra_ativa });
      return daSafra.size;
    });
    res.json({ ok: true, removidos, farm: await store.farm(req.userId!, farm.id) });
  }),
);

// ---------------- Backup ----------------
app.get(
  '/api/farms/:farmId/backup',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const { db } = await loadDb(farm.id);
    res.json({
      format: 'gestao-agropecuaria-react',
      version: 1,
      exportedAt: new Date().toISOString(),
      farm: { nome: farm.nome, propriedade: farm.propriedade, safras: farm.safras, safra_ativa: farm.safra_ativa, logo: farm.logo },
      records: db,
    });
  }),
);

/** Converte o backup do app antigo (referências por nome) para o formato novo (referências por id). */
function fromLegacy(dados: Record<string, unknown>) {
  const prop = (dados.propriedade ?? {}) as Record<string, string>;
  let safras: string[] = [];
  try {
    safras = JSON.parse(prop.safras827 ?? '[]');
  } catch {
    /* sem safras */
  }
  const records: Db = {};
  for (const k of SECTION_KEYS) records[k] = Array.isArray(dados[k]) ? (dados[k] as Rec[]).map((r) => ({ ...r })) : [];
  // Contorno do app antigo: [[anel externo, ...buracos]] com pontos [lng, lat]. Aqui: [[lat, lng], ...] por polígono.
  for (const r of records.areas) {
    const g = r.geo as unknown;
    if (!Array.isArray(g)) continue;
    const polys = g
      .map((p) => (Array.isArray(p) && Array.isArray(p[0]) && Array.isArray(p[0][0]) ? p[0] : p))
      .filter((ring) => Array.isArray(ring) && ring.length >= 3)
      .map((ring: number[][]) => ring.map(([lng, lat]) => [lat, lng]));
    r.geo = polys.length ? JSON.stringify(polys) : '';
  }
  for (const k of SECTION_KEYS) for (const r of records[k]) if (r.safra && isValidSafra(r.safra)) safras.push(r.safra);
  const index = (section: string, field: string) =>
    new Map(records[section].map((r) => [String(r[field] ?? '').trim().toLowerCase(), r.id!]));
  const maps: Record<string, Map<string, string>> = {
    areas: index('areas', 'nome'),
    rebanho: index('rebanho', 'idAnimal'),
    maquinas: index('maquinas', 'nome'),
  };
  for (const s of Object.values(SECTIONS))
    for (const f of s.fields) {
      const target = REF_TARGET[f.type];
      if (!target) continue;
      for (const r of records[s.key]) {
        const v = r[f.name];
        if (v) r[f.name] = maps[target].get(String(v).trim().toLowerCase()) ?? '';
      }
    }
  const { safras827, safraAtiva827, logo, nome, ...rest } = prop;
  return {
    farm: {
      nome: nome || 'Propriedade importada',
      propriedade: rest,
      safras: [...new Set(safras)].sort(),
      safra_ativa: safraAtiva827 ?? '',
      logo: typeof logo === 'string' && logo.startsWith('data:image') ? logo : '',
    },
    records,
  };
}

app.post(
  '/api/farms/:farmId/restore',
  wrap(async (req, res) => {
    const farm = await getFarm(req);
    const body = req.body ?? {};
    const parsed =
      body.format === 'gestao-agropecuaria-react'
        ? { farm: body.farm ?? {}, records: (body.records ?? {}) as Db }
        : fromLegacy(body);
    const randomUUID = () => crypto.randomUUID();
    let count = 0;
    await store.transaction(async () => {
      await store.deleteAllRecords(farm.id);
      await store.updateFarm(req.userId!, farm.id, farmInput({ ...parsed.farm, nome: parsed.farm.nome || farm.nome }));
      // ids novos, mantendo os vínculos internos
      const idMap = new Map<string, string>();
      for (const k of SECTION_KEYS) for (const r of parsed.records[k] ?? []) idMap.set(String(r.id), randomUUID());
      for (const s of Object.values(SECTIONS))
        for (const r of parsed.records[s.key] ?? []) {
          const data: Rec = {};
          for (const f of s.fields) {
            const v = r[f.name];
            if (v === undefined || v === null || v === '') continue;
            data[f.name] = REF_TARGET[f.type] ? (idMap.get(String(v)) ?? '') : typeof v === 'object' ? JSON.stringify(v) : String(v);
          }
          // vínculos por id dentro de textos: "precos:<id>" no financeiro e o talhão de origem da cópia
          if (data.origem) {
            const [pref, oldId, ...resto] = data.origem.split(':');
            if (s.key === 'areas') data.origem = idMap.get(data.origem) ?? '';
            else if (oldId && idMap.has(oldId)) data.origem = [pref, idMap.get(oldId), ...resto].join(':');
          }
          // talhão com mapa: a área é sempre a medida no contorno
          if (s.key === 'areas' && areaDoMapa(data.geo) > 0) data.area = String(areaDoMapa(data.geo));
          await store.insertRecord(farm.id, s.key, data, idMap.get(String(r.id)));
          count++;
        }
    });
    res.json({ ok: true, count });
  }),
);

// ---------------- Erros ----------------
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, fields: err.details });
  if (err instanceof SyntaxError) return res.status(400).json({ error: 'JSON inválido.' });
  console.error(err);
  // Só o código técnico (ex.: ETIMEDOUT), nunca a mensagem, que pode conter detalhes internos.
  const code = (err as { code?: unknown })?.code;
  res.status(500).json({ error: 'Erro interno. Tente novamente.', codigo: typeof code === 'string' ? code : undefined });
});

// Vercel usa o app exportado como função; localmente o server.ts chama listen().
export default app;
