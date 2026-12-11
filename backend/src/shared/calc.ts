// Regras de negócio e cálculos, portados do app original.
import type { Rec } from './sections.ts';

export type Db = Record<string, Rec[]>;

export const n = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const x = Number(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : 0;
};
export const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== '';
export const sum = (rows: Rec[], key: string) => rows.reduce((a, r) => a + n(r[key]), 0);
export const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const money = (x: number) => brl.format(Number.isFinite(x) ? x : 0);
export const fmt = (x: number, d = 2) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d }).format(Number.isFinite(x) ? x : 0);
export const fmtNum = (x: number) => num.format(x);
export const fmtDate = (iso?: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d && m && y ? `${d}/${m}/${y}` : iso;
};
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);

// ---------------- Safras ----------------
/** Valida "2025/26": os dois anos precisam ser consecutivos. */
export function isValidSafra(s: string) {
  const m = /^(\d{4})\/(\d{2})$/.exec(s.trim());
  if (!m) return false;
  return (Number(m[1]) + 1) % 100 === Number(m[2]);
}
export function nextSafra(s?: string) {
  const y = s && isValidSafra(s) ? Number(s.slice(0, 4)) + 1 : new Date().getFullYear();
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}

// ---------------- Plantio ----------------
export const SEMENTES_SACA_MILHO = 60000;
export const isMilho = (cultura?: string) => /milho/i.test(cultura ?? '');

export function plantasHa(r: Rec) {
  const esp = n(r.espacamento);
  return esp > 0 ? (n(r.sementesMetro) * 1e6) / esp : 0;
}
/** Dose de semente: kg/ha (soja, trigo…) ou sc/ha (milho). */
export function doseSemente(r: Rec) {
  const pl = plantasHa(r);
  if (!pl) return 0;
  if (isMilho(r.cultura)) return pl / (n(r.sementesSaca) || SEMENTES_SACA_MILHO);
  return (pl * n(r.pms)) / 1e6;
}
export const doseAdubo = (r: Rec) => n(r.sacas) * (n(r.pesoSaca) || 50);
/** Fórmula NPK "10-20-20" → { n, p, k }. */
export function parseNPK(s?: string) {
  const m = /(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/.exec(s ?? '');
  return m ? { n: m[1].replace(',', '.'), p: m[2].replace(',', '.'), k: m[3].replace(',', '.') } : null;
}
export const nutrientes = (kgHa: number, r: Rec) => ({
  n: (kgHa * n(r.n)) / 100,
  p: (kgHa * n(r.p)) / 100,
  k: (kgHa * n(r.k)) / 100,
  s: (kgHa * n(r.s)) / 100,
});
/** Total a comprar: milho em sacas inteiras. */
export function totalSemente(r: Rec) {
  const t = doseSemente(r) * n(r.area);
  return isMilho(r.cultura) ? Math.ceil(t) : t;
}

// ---------------- Aplicações ----------------
const toBase: Record<string, number> = { mL: 0.001, L: 1, g: 0.001, kg: 1 };
export function doseAplicacao(r: Rec) {
  if (r.tipo === 'Adubação de cobertura') return n(r.sacasCob) * (n(r.pesoCob) || 50);
  return n(r.doseNum);
}
export const custoAplicacao = (r: Rec) => n(r.preco) * doseAplicacao(r) * n(r.area);
export function cargasTanque(r: Rec) {
  const t = n(r.tanque);
  return t > 0 && n(r.calda) > 0 ? Math.ceil((n(r.calda) * n(r.area)) / t) : 0;
}
export const converter = (valor: number, de: string, para: string) =>
  toBase[de] && toBase[para] ? (valor * toBase[de]) / toBase[para] : valor;

// ---------------- Custos ----------------
export const custoTotal = (r: Rec) => n(r.dose) * n(r.area) * n(r.preco);

/**
 * Custos virtuais gerados por plantios e aplicações com preço.
 * Um custo manual com mesma data/safra/talhão/cultura/categoria/produto suprime o automático.
 */
export function automaticCosts(db: Db): Rec[] {
  const out: Rec[] = [];
  for (const p of db.plantios ?? []) {
    if (n(p.precoSemente) > 0 && doseSemente(p) > 0)
      out.push({
        id: 'auto-sem-' + p.id,
        auto: '1',
        data: p.data,
        safra: p.safra,
        talhao: p.talhao,
        cultura: p.cultura,
        fase: 'Plantio',
        categoria: 'Sementes',
        produto: p.cultivar || 'Semente ' + p.cultura,
        unidade: isMilho(p.cultura) ? 'sc' : 'kg',
        dose: String(doseSemente(p)),
        area: p.area,
        preco: p.precoSemente,
      });
    if (n(p.precoAdubo) > 0 && n(p.sacas) > 0)
      out.push({
        id: 'auto-adb-' + p.id,
        auto: '1',
        data: p.data,
        safra: p.safra,
        talhao: p.talhao,
        cultura: p.cultura,
        fase: 'Plantio',
        categoria: 'Fertilizantes',
        produto: p.fertilizante || 'Adubo de base',
        unidade: 'sc',
        dose: p.sacas,
        area: p.area,
        preco: p.precoAdubo,
      });
  }
  const catAplic: Record<string, string> = {
    Herbicida: 'Herbicidas',
    Fungicida: 'Fungicidas',
    Inseticida: 'Inseticidas',
    Adubação: 'Fertilizantes',
    'Adubação de cobertura': 'Fertilizantes',
    'Adubação foliar': 'Fertilizantes',
    'Correção do solo': 'Corretivos',
  };
  for (const a of db.aplicacoes ?? []) {
    if (!(n(a.preco) > 0) || !(doseAplicacao(a) > 0) || !a.safra || !a.cultura) continue;
    out.push({
      id: 'auto-apl-' + a.id,
      auto: '1',
      data: a.data,
      safra: a.safra,
      talhao: a.talhao,
      cultura: a.cultura,
      fase: a.tipo === 'Correção do solo' ? 'Correção do solo' : 'Vegetativo',
      categoria: catAplic[a.tipo] ?? 'Outros',
      produto: a.produto,
      unidade: a.tipo === 'Adubação de cobertura' ? 'kg' : a.unidade || 'L',
      dose: String(doseAplicacao(a)),
      area: a.area,
      preco: a.preco,
    });
  }
  const key = (r: Rec) =>
    [r.data, r.safra, r.talhao, r.cultura?.toLowerCase(), r.categoria, r.produto?.toLowerCase()].join('|');
  const manual = new Set((db.custos ?? []).map(key));
  return out.filter((r) => !manual.has(key(r)));
}
export const allCosts = (db: Db) => [...(db.custos ?? []), ...automaticCosts(db)];

// ---------------- Colheita ----------------
export const SACA = 60;
export const sacas = (kg: number) => kg / SACA;

export interface HarvestGroup {
  safra: string;
  talhao: string;
  cultura: string;
  area: number; // maior área declarada no grupo
  kg: number;
  bruto: number;
  umidade: number; // % ponderada pelo bruto
  impureza: number;
  cargas: number;
}
export function harvestGroups(rows: Rec[]): HarvestGroup[] {
  const m = new Map<string, Rec[]>();
  for (const r of rows) {
    const k = [r.safra, r.talhao, (r.cultura ?? '').trim().toLowerCase()].join('|');
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.values()].map((g) => {
    const bruto = sum(g, 'bruto');
    const wavg = (k: string) => {
      const ok = g.filter((r) => has(r[k]) && n(r.bruto) > 0);
      const b = sum(ok, 'bruto');
      return b > 0 ? ok.reduce((a, r) => a + n(r[k]) * n(r.bruto), 0) / b : 0;
    };
    return {
      safra: g[0].safra,
      talhao: g[0].talhao,
      cultura: g[0].cultura,
      area: Math.max(...g.map((r) => n(r.area))),
      kg: sum(g, 'kg'),
      bruto,
      umidade: wavg('umidade'),
      impureza: wavg('impureza'),
      cargas: g.length,
    };
  });
}
export const scHa = (g: { kg: number; area: number }) => (g.area > 0 ? sacas(g.kg) / g.area : 0);

// ---------------- Pecuária ----------------
export interface AnimalMetrics {
  pesagens: Rec[];
  gmd: number | null; // kg/dia
  ganho: number | null;
  custoManejo: number;
  custoAlimentacao: number;
  custoTotal: number;
  lucro: number | null;
  pesoAtual: number;
}
export function animalMetrics(db: Db, a: Rec): AnimalMetrics {
  const pes = (db.pesagens ?? []).filter((p) => p.animal === a.id).sort((x, y) => x.data.localeCompare(y.data));
  // Peso inicial (entrada) conta como primeira pesagem se houver data de chegada/nascimento.
  const pontos = pes.map((p) => ({ data: p.data, peso: n(p.peso) }));
  const inicio = a.chegada || a.nascimento;
  if (n(a.pesoInicial) > 0 && inicio && (!pontos.length || inicio < pontos[0].data))
    pontos.unshift({ data: inicio, peso: n(a.pesoInicial) });
  let gmd: number | null = null;
  let ganho: number | null = null;
  if (pontos.length >= 2) {
    const f = pontos[0];
    const l = pontos[pontos.length - 1];
    const d = daysBetween(f.data, l.data);
    ganho = l.peso - f.peso;
    gmd = d > 0 ? ganho / d : null;
  }
  const custoManejo = sum((db.manejos ?? []).filter((m) => m.animal === a.id), 'custo');
  const custoAlimentacao = (db.alimentacao ?? [])
    .filter((x) => x.animal === a.id)
    .reduce((s, x) => s + n(x.kg) * n(x.preco), 0);
  const custoTotal = n(a.compra) + custoManejo + custoAlimentacao + n(a.outros);
  const lucro = a.situacao === 'Vendido' && has(a.compra) && has(a.venda) ? n(a.venda) - custoTotal : null;
  return {
    pesagens: pes,
    gmd,
    ganho,
    custoManejo,
    custoAlimentacao,
    custoTotal,
    lucro,
    pesoAtual: n(a.peso) || (pes.length ? n(pes[pes.length - 1].peso) : n(a.pesoInicial)),
  };
}
export const animaisAtivos = (db: Db) =>
  (db.rebanho ?? []).filter((a) => a.situacao === 'Ativo').reduce((s, a) => s + (n(a.quantidade) || 1), 0);

export function lotes(db: Db) {
  const m = new Map<string, Rec[]>();
  for (const a of db.rebanho ?? []) {
    const k = a.lote?.trim() || 'Sem lote';
    m.set(k, [...(m.get(k) ?? []), a]);
  }
  return [...m.entries()]
    .map(([nome, animais]) => {
      const ativos = animais.filter((a) => a.situacao === 'Ativo');
      const cab = ativos.reduce((s, a) => s + (n(a.quantidade) || 1), 0);
      const pesoTotal = ativos.reduce((s, a) => s + animalMetrics(db, a).pesoAtual * (n(a.quantidade) || 1), 0);
      const gmds = ativos.map((a) => animalMetrics(db, a).gmd).filter((x): x is number => x !== null);
      return {
        nome,
        animais,
        cabecas: cab,
        pesoMedio: cab ? pesoTotal / cab : 0,
        gmdMedio: gmds.length ? gmds.reduce((a, b) => a + b, 0) / gmds.length : null,
        especies: [...new Set(animais.map((a) => a.especie))].join(', '),
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ---------------- Financeiro ----------------
export function financeTotals(rows: Rec[]) {
  const real = rows.filter((r) => r.status === 'Realizado');
  const pend = rows.filter((r) => r.status === 'Pendente');
  const receitas = sum(real.filter((r) => r.tipo === 'Receita'), 'valor');
  const despesas = sum(real.filter((r) => r.tipo === 'Despesa'), 'valor');
  return {
    receitas,
    despesas,
    saldo: receitas - despesas,
    aReceber: sum(pend.filter((r) => r.tipo === 'Receita'), 'valor'),
    aPagar: sum(pend.filter((r) => r.tipo === 'Despesa'), 'valor'),
  };
}

// ---------------- Diesel ----------------
export function dieselSummary(db: Db) {
  const keys = new Set<string>();
  for (const r of [...(db.diesel ?? []), ...(db.abastecimentos ?? [])]) keys.add(`${r.safra}|${r.tipo}`);
  return [...keys].sort().map((k) => {
    const [safra, tipo] = k.split('|');
    const compras = (db.diesel ?? []).filter((r) => r.safra === safra && r.tipo === tipo);
    const usos = (db.abastecimentos ?? []).filter((r) => r.safra === safra && r.tipo === tipo);
    const comprado = sum(compras, 'litros');
    const consumido = sum(usos, 'litros');
    const gasto = compras.reduce((s, r) => s + n(r.litros) * n(r.preco), 0);
    const precoMedio = comprado ? gasto / comprado : 0;
    return { safra, tipo, comprado, consumido, saldo: comprado - consumido, precoMedio, custoConsumo: consumido * precoMedio };
  });
}

// ---------------- Forragens ----------------
const CUSTOS_FORRAGEM = ['sementes', 'adubo', 'defensivos', 'maquinas', 'colheita', 'armazenagem', 'compra'];
export const custoForragem = (r: Rec) => CUSTOS_FORRAGEM.reduce((s, k) => s + n(r[k]), 0);
export const custoKgForragem = (r: Rec) => (n(r.kg) > 0 ? custoForragem(r) / n(r.kg) : 0);

// ---------------- Resultados ----------------
export interface ResultRow {
  safra: string;
  talhao: string;
  cultura: string;
  area: number;
  kg: number;
  scHa: number;
  receita: number;
  despesa: number;
  saldo: number;
  porHa: number;
  porSaca: number;
}
const norm = (s?: string) => (s ?? '').trim().toLowerCase();
export function results(db: Db): { rows: ResultRow[]; semGrupo: Rec[] } {
  const groups = harvestGroups(db.colheitas ?? []);
  const fin = (db.financeiro ?? []).filter((r) => r.status === 'Realizado' && r.atividade === 'Agricultura');
  const used = new Set<string>();
  const rows = groups.map((g) => {
    const match = fin.filter(
      (r) => r.safra === g.safra && r.talhao === g.talhao && norm(r.cultura) === norm(g.cultura),
    );
    match.forEach((r) => used.add(r.id!));
    const receita = sum(match.filter((r) => r.tipo === 'Receita'), 'valor');
    const despesa = sum(match.filter((r) => r.tipo === 'Despesa'), 'valor');
    const saldo = receita - despesa;
    const sc = sacas(g.kg);
    return {
      safra: g.safra,
      talhao: g.talhao,
      cultura: g.cultura,
      area: g.area,
      kg: g.kg,
      scHa: scHa(g),
      receita,
      despesa,
      saldo,
      porHa: g.area ? saldo / g.area : 0,
      porSaca: sc ? despesa / sc : 0,
    };
  });
  const semGrupo = fin.filter((r) => r.tipo === 'Despesa' && !used.has(r.id!));
  return { rows, semGrupo };
}
/** Ponto de equilíbrio em sc/ha. */
export const breakEven = (custoHa: number, precoSaca: number) => (precoSaca > 0 ? custoHa / precoSaca : 0);

// ---------------- Alertas ----------------
export interface Alerta {
  tipo: 'estoque' | 'validade' | 'manejo' | 'conta' | 'maquina' | 'agenda';
  texto: string;
  section: string;
  id?: string;
}
export function alertas(db: Db, nomes: (section: string, id?: string) => string, hoje = today()): Alerta[] {
  const out: Alerta[] = [];
  for (const e of db.estoque ?? []) {
    if (has(e.minimo) && n(e.quantidade) <= n(e.minimo))
      out.push({ tipo: 'estoque', texto: `${e.produto}: ${fmt(n(e.quantidade))} ${e.unidade} (mínimo ${fmt(n(e.minimo))})`, section: 'estoque', id: e.id });
    if (e.validade && e.validade < hoje)
      out.push({ tipo: 'validade', texto: `${e.produto} venceu em ${fmtDate(e.validade)}`, section: 'estoque', id: e.id });
  }
  const prox = addDays(hoje, 7);
  for (const m of db.manejos ?? [])
    if (m.proximo && m.proximo <= prox)
      out.push({ tipo: 'manejo', texto: `${m.tipo} de ${nomes('rebanho', m.animal)} em ${fmtDate(m.proximo)}`, section: 'manejos', id: m.id });
  for (const f of db.financeiro ?? [])
    if (f.status === 'Pendente' && f.vencimento && f.vencimento < hoje)
      out.push({ tipo: 'conta', texto: `${f.tipo === 'Receita' ? 'A receber' : 'A pagar'} vencida: ${f.descricao} (${money(n(f.valor))})`, section: 'financeiro', id: f.id });
  for (const m of db.manutencoes ?? [])
    if (m.proximo && m.proximo <= prox)
      out.push({ tipo: 'maquina', texto: `Revisão de ${nomes('maquinas', m.maquina)} em ${fmtDate(m.proximo)}`, section: 'manutencoes', id: m.id });
  for (const t of db.tarefas ?? [])
    if (t.status === 'Pendente' && t.data < hoje)
      out.push({ tipo: 'agenda', texto: `Atrasada: ${t.descricao} (${fmtDate(t.data)})`, section: 'tarefas', id: t.id });
  return out;
}

/** Derivados por registro (coluna "Indicadores"). */
export function indicadores(section: string, r: Rec, db: Db): string[] {
  switch (section) {
    case 'plantios': {
      const out: string[] = [];
      const pl = plantasHa(r);
      if (pl) out.push(`${fmt(pl, 0)} plantas/ha`);
      const ds = doseSemente(r);
      if (ds) out.push(isMilho(r.cultura) ? `${fmt(ds, 2)} sc/ha · ${fmt(totalSemente(r), 0)} sc` : `${fmt(ds, 1)} kg/ha semente`);
      const da = doseAdubo(r);
      if (n(r.sacas)) {
        const nu = nutrientes(da, r);
        out.push(`${fmt(da, 0)} kg/ha adubo (N ${fmt(nu.n, 0)} P ${fmt(nu.p, 0)} K ${fmt(nu.k, 0)})`);
      }
      return out;
    }
    case 'aplicacoes': {
      const out: string[] = [];
      const c = cargasTanque(r);
      if (c) out.push(`${c} carga(s) de tanque`);
      if (n(r.custo)) out.push(`${money(n(r.custo) / (n(r.area) || 1))}/ha`);
      return out;
    }
    case 'custos':
      return [money(custoTotal(r)), n(r.area) ? `${money(custoTotal(r) / n(r.area))}/ha` : ''].filter(Boolean);
    case 'colheitas':
      return [`${fmt(sacas(n(r.kg)), 1)} sc líquidas`];
    case 'graos':
      return n(r.preco) ? [`${fmt(sacas(n(r.kg)), 1)} sc · ${money(sacas(n(r.kg)) * n(r.preco))}`] : [`${fmt(sacas(n(r.kg)), 1)} sc`];
    case 'precos':
      return n(r.quantidade) ? [`${money(n(r.valor) / n(r.quantidade))}/${r.unidade}`] : [];
    case 'rebanho': {
      const m = animalMetrics(db, r);
      const out: string[] = [];
      if (m.gmd !== null) out.push(`GMD ${fmt(m.gmd, 3)} kg/dia`);
      if (m.custoTotal) out.push(`custo ${money(m.custoTotal)}`);
      if (m.lucro !== null) out.push(`resultado ${money(m.lucro)}`);
      return out;
    }
    case 'forragens':
      return [`${money(custoForragem(r))}`, n(r.kg) ? `${money(custoKgForragem(r))}/kg` : ''].filter(Boolean);
    case 'alimentacao':
      return [money(n(r.kg) * n(r.preco)), n(r.dias) ? `${fmt(n(r.kg) / n(r.dias), 1)} kg/dia` : ''].filter(Boolean);
    case 'diesel':
      return [money(n(r.litros) * n(r.preco))];
    case 'estoque':
      return has(r.minimo) && n(r.quantidade) <= n(r.minimo) ? ['abaixo do mínimo'] : [];
    default:
      return [];
  }
}

// ---------------- Mapa (contorno do talhão) ----------------
/** Contorno salvo no talhão: lista de polígonos, cada um com pontos [lat, lng]. */
export type GeoPoly = [number, number][];

/** Lê o campo `geo` do talhão. Devolve [] se estiver vazio ou inválido. */
export function parseGeoField(geo?: string): GeoPoly[] {
  try {
    const g = JSON.parse(geo || '[]');
    if (!Array.isArray(g)) return [];
    return g.filter(
      (p): p is GeoPoly =>
        Array.isArray(p) &&
        p.length >= 3 &&
        p.every((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Math.abs(pt[0]) <= 90 && Math.abs(pt[1]) <= 180),
    );
  } catch {
    return [];
  }
}

const RAIO = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;
/** Área (ha) e perímetro (m) dos polígonos, com geometria esférica. */
export function geoStats(polys: GeoPoly[]) {
  let area = 0;
  let per = 0;
  for (const p of polys) {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const [la1, lo1] = p[i];
      const [la2, lo2] = p[(i + 1) % p.length];
      a += rad(lo2 - lo1) * (2 + Math.sin(rad(la1)) + Math.sin(rad(la2)));
      const h = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
      per += 2 * RAIO * Math.asin(Math.sqrt(h));
    }
    area += Math.abs((a * RAIO * RAIO) / 2);
  }
  return { ha: area / 10000, perimetro: per };
}

/** Área do talhão medida no mapa, em ha com 2 casas (0 se não houver contorno). */
export const areaDoMapa = (geo?: string) => round(geoStats(parseGeoField(geo)).ha, 2);
