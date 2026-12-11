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
/** "Adubo de base 02-20-20" a partir dos teores de N, P₂O₅ e K₂O. */
export function nomeAdubo(r: Rec) {
  const p2 = (v?: string) => (has(v) ? String(v).padStart(2, '0') : '00');
  return has(r.n) || has(r.p) || has(r.k) ? `Adubo de base ${p2(r.n)}-${p2(r.p)}-${p2(r.k)}` : 'Adubo de base';
}
/** Micronutrientes do fertilizante: [{ nome, pct }]. */
export function microsDe(r: Rec): { nome: string; pct: string }[] {
  try {
    const v = JSON.parse(r.micros || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.nome === 'string') : [];
  } catch {
    return [];
  }
}
/** Total a comprar: milho em sacas inteiras. */
export function totalSemente(r: Rec) {
  const t = doseSemente(r) * n(r.area);
  return isMilho(r.cultura) ? Math.ceil(t) : t;
}

// ---------------- Compra X Preço ----------------
export interface ItemCompra {
  produto: string;
  quantidade: string;
  unidade: string;
  preco: string; // preço unitário (R$ por unidade)
  total: string; // quantidade × preço
  /** Sementes: quantidade de sementes por embalagem e PMS (g). */
  sementesEmb?: string;
  pms?: string;
  /** Fertilizantes: kg por embalagem (saca, big bag) e composição (%). */
  kgEmb?: string;
  n?: string;
  p?: string;
  k?: string;
  s?: string;
  micros?: { nome: string; pct: string }[];
}
/** Produtos de uma compra. Compras antigas (um produto só) viram uma lista de um item. */
export function itensCompra(r: Rec): ItemCompra[] {
  if (has(r.itens)) {
    try {
      const v = JSON.parse(r.itens);
      if (Array.isArray(v)) return v.filter((x) => x && typeof x === 'object');
    } catch {
      return [];
    }
  }
  if (has(r.produto) && n(r.quantidade) > 0) {
    const total = n(r.valor);
    return [{ produto: r.produto, quantidade: r.quantidade, unidade: r.unidade ?? '', preco: String(round(total / n(r.quantidade), 4)), total: String(total) }];
  }
  return [];
}
/** Categoria da compra; compras antigas com categorias detalhadas entram na mais próxima. */
export function categoriaCompra(r: Rec): string {
  const c = r.categoria ?? '';
  if (/semente/i.test(c)) return 'Sementes';
  if (/fertiliz|corretiv|biol[oó]g/i.test(c)) return 'Fertilizantes';
  if (/defensiv|herbic|fungic|inseti|adjuv/i.test(c)) return 'Defensivos agrícolas';
  return c;
}
export interface LinhaCompra extends ItemCompra {
  id: string;
  data: string;
  safra: string;
  tipo: string;
  categoria: string;
  cultura: string;
  fornecedor: string;
}
/** Todas as linhas de produto de todas as compras/cotações. */
export const linhasCompra = (db: Db): LinhaCompra[] =>
  (db.precos ?? []).flatMap((r) =>
    itensCompra(r).map((it) => ({
      ...it,
      id: r.id ?? '',
      data: r.data ?? '',
      safra: r.safra ?? '',
      tipo: r.tipo || 'Compra',
      categoria: categoriaCompra(r),
      cultura: r.cultura ?? '',
      fornecedor: r.fornecedor ?? '',
    })),
  );

/** Unidades convertíveis entre si: massa (kg) e volume (L). */
const UNIDADE: Record<string, { tipo: string; fator: number }> = {
  g: { tipo: 'massa', fator: 0.001 },
  kg: { tipo: 'massa', fator: 1 },
  t: { tipo: 'massa', fator: 1000 },
  mL: { tipo: 'volume', fator: 0.001 },
  L: { tipo: 'volume', fator: 1 },
};
/** Converte uma quantidade entre unidades (null se não forem compatíveis). */
export function converterUnidade(valor: number, de: string, para: string): number | null {
  if (de === para) return valor;
  const a = UNIDADE[de];
  const b = UNIDADE[para];
  return a && b && a.tipo === b.tipo ? (valor * a.fator) / b.fator : null;
}
const norm = (s?: string) => (s ?? '').trim().toLowerCase();

/**
 * Preço médio do insumo (R$ por `unidade`) nas compras cadastradas, ponderado pela quantidade.
 * Usa compras da mesma safra quando houver; sem compras, usa cotações. null se não encontrar.
 */
export function precoInsumo(db: Db, produto: string | undefined, unidade: string | undefined, safra?: string): number | null {
  if (!has(produto) || !has(unidade)) return null;
  const linhas = linhasCompra(db)
    .filter((l) => norm(l.produto) === norm(produto) && n(l.quantidade) > 0)
    .map((l) => ({ ...l, qtd: converterUnidade(n(l.quantidade), l.unidade, unidade!) }))
    .filter((l): l is typeof l & { qtd: number } => l.qtd !== null && l.qtd > 0);
  for (const tipo of ['Compra', 'Cotação'])
    for (const mesmaSafra of [true, false]) {
      const ok = linhas.filter((l) => l.tipo === tipo && (!mesmaSafra || (safra && l.safra === safra)));
      const qtd = ok.reduce((a, l) => a + l.qtd, 0);
      if (qtd > 0) return ok.reduce((a, l) => a + n(l.total), 0) / qtd;
    }
  return null;
}

// ---------------- Embalagens e estoque de insumos ----------------
/** Padrões de embalagem de sementes (soja): saca com 60 mil sementes; big bag de 1 t ≈ 5 milhões. */
export const SEMENTES_SACA = 60000;
export const SEMENTES_BIG_BAG = 5_000_000;
const KG_EMBALAGEM: Record<string, number> = { g: 0.001, kg: 1, t: 1000, sc: 50, 'big bag': 1000 };

/** Sementes por embalagem quando o fornecedor não informa: saca 60 mil; t e big bag pelo PMS (ou 5 milhões); kg pelo PMS. */
export function sementesPorEmbalagemPadrao(unidade?: string, pms?: string | number): number {
  const p = n(pms);
  if (unidade === 'sc') return SEMENTES_SACA;
  if (unidade === 'big bag' || unidade === 't') return p > 0 ? Math.round(1e9 / p) : SEMENTES_BIG_BAG;
  if (unidade === 'kg') return p > 0 ? Math.round(1e6 / p) : 0;
  return 0;
}
/** kg por embalagem padrão (saca de fertilizante 50 kg; big bag 1 t). */
export const kgPorEmbalagemPadrao = (unidade?: string) => KG_EMBALAGEM[unidade ?? ''] ?? 0;

/** Total de sementes de um item de compra. */
export const sementesDoItem = (i: ItemCompra) => n(i.quantidade) * (n(i.sementesEmb) || sementesPorEmbalagemPadrao(i.unidade, i.pms));
/** Custo por mil sementes de um item de compra. */
export function custoMilSementes(i: ItemCompra) {
  const s = sementesDoItem(i);
  return s > 0 ? n(i.total) / (s / 1000) : 0;
}
/** Unidade de controle do estoque (kg, L ou a própria) e quanto 1 unidade comprada vale nela. */
export function baseInsumo(unidade?: string, kgEmb?: string | number): { unidade: string; fator: number } {
  const u = unidade ?? '';
  if (u in KG_EMBALAGEM) return { unidade: 'kg', fator: (u === 'sc' || u === 'big bag' ? n(kgEmb) : 0) || KG_EMBALAGEM[u] };
  if (u === 'mL') return { unidade: 'L', fator: 0.001 };
  if (u === 'L') return { unidade: 'L', fator: 1 };
  return { unidade: u || 'un', fator: 1 };
}
export interface Composicao {
  n: string;
  p: string;
  k: string;
  s: string;
  micros: { nome: string; pct: string }[];
}
const temComposicao = (c: Partial<Composicao>) => [c.n, c.p, c.k, c.s].some(has) || (c.micros?.length ?? 0) > 0;
/** "NPK 02-20-20 · S 5% · Zn 0,5%" */
export function textoComposicao(c: Partial<Composicao> | null | undefined) {
  if (!c || !temComposicao(c)) return '';
  const p2 = (v?: string) => (has(v) ? fmt(n(v), 2).padStart(2, '0') : '00');
  const partes = [`NPK ${p2(c.n)}-${p2(c.p)}-${p2(c.k)}`];
  if (has(c.s)) partes.push(`S ${fmt(n(c.s), 2)}%`);
  for (const m of c.micros ?? []) partes.push(`${m.nome} ${fmt(n(m.pct), 2)}%`);
  return partes.join(' · ');
}

export interface SaldoInsumo {
  chave: string;
  produto: string;
  categoria: string;
  culturas: string[];
  /** Unidade de controle: "sementes", "kg", "L"… */
  unidade: string;
  comprado: number;
  usado: number;
  saldo: number;
  valor: number; // R$ comprados
  preco: number; // R$ por unidade de controle (média ponderada)
  /** Embalagem da compra mais recente e quanto ela vale na unidade de controle. */
  emb: { unidade: string; quantidade: number };
  pms: number;
  composicao: Composicao | null;
}
export const chaveSemente = (produto?: string) => 'S|' + norm(produto);
export const chaveInsumo = (produto: string | undefined, unidade: string) => 'I|' + norm(produto) + '|' + unidade;

/** Consumo de insumos gravado num plantio (formato novo). */
export function consumoPlantio(p: Rec): { chave: string; quantidade: number }[] {
  const out: { chave: string; quantidade: number }[] = [];
  for (const c of listaJSON(p.cultivares)) out.push({ chave: chaveSemente(String(c.cultivar ?? '')), quantidade: n(c.sementes) });
  for (const f of listaJSON(p.fertilizantes)) out.push({ chave: chaveInsumo(String(f.produto ?? ''), 'kg'), quantidade: n(f.kg) });
  for (const t of listaJSON(p.tratamentos)) out.push({ chave: chaveInsumo(String(t.produto ?? ''), String(t.unidadeBase ?? '')), quantidade: n(t.quantidade) });
  return out.filter((x) => x.quantidade > 0);
}

/**
 * Estoque de insumos = compras (tipo Compra) − uso em plantios e aplicações.
 * Nada é gravado como movimentação: editar ou excluir um plantio corrige o saldo sozinho, sem baixa duplicada.
 * Sementes são controladas pela quantidade de sementes (frações de saca descontam sem arredondar).
 * `ignorarPlantio`: não conta o consumo desse plantio (usado ao editá-lo).
 */
export function estoqueInsumos(db: Db, ignorarPlantio?: string): SaldoInsumo[] {
  const m = new Map<string, SaldoInsumo>();
  const compras = linhasCompra(db)
    .filter((l) => l.tipo === 'Compra' && has(l.produto) && n(l.quantidade) > 0)
    .sort((a, b) => a.data.localeCompare(b.data));
  for (const l of compras) {
    const semente = l.categoria === 'Sementes';
    let chave: string, unidade: string, porEmb: number;
    if (semente) {
      porEmb = n(l.sementesEmb) || sementesPorEmbalagemPadrao(l.unidade, l.pms);
      unidade = 'sementes';
      chave = chaveSemente(l.produto);
    } else {
      const b = baseInsumo(l.unidade, l.kgEmb);
      porEmb = b.fator;
      unidade = b.unidade;
      chave = chaveInsumo(l.produto, unidade);
    }
    if (!(porEmb > 0)) continue;
    let e = m.get(chave);
    if (!e) {
      e = { chave, produto: l.produto.trim(), categoria: l.categoria, culturas: [], unidade, comprado: 0, usado: 0, saldo: 0, valor: 0, preco: 0, emb: { unidade: l.unidade, quantidade: porEmb }, pms: 0, composicao: null };
      m.set(chave, e);
    }
    e.comprado += n(l.quantidade) * porEmb;
    e.valor += n(l.total);
    if (has(l.cultura) && !e.culturas.some((c) => norm(c) === norm(l.cultura))) e.culturas.push(l.cultura.trim());
    e.emb = { unidade: l.unidade, quantidade: porEmb };
    if (n(l.pms) > 0) e.pms = n(l.pms);
    const comp = { n: l.n ?? '', p: l.p ?? '', k: l.k ?? '', s: l.s ?? '', micros: Array.isArray(l.micros) ? l.micros : [] };
    if (temComposicao(comp)) e.composicao = comp;
  }
  const usar = (chave: string, q: number) => {
    const e = m.get(chave);
    if (e && q > 0) e.usado += q;
  };
  for (const p of db.plantios ?? []) if (!ignorarPlantio || p.id !== ignorarPlantio) for (const c of consumoPlantio(p)) usar(c.chave, c.quantidade);
  for (const a of db.aplicacoes ?? []) {
    const b = baseInsumo(unidadeAplicacao(a));
    usar(chaveInsumo(a.produto, b.unidade), doseAplicacao(a) * n(a.area) * b.fator);
  }
  for (const e of m.values()) {
    e.saldo = e.comprado - e.usado;
    e.preco = e.comprado > 0 ? e.valor / e.comprado : 0;
  }
  return [...m.values()].sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.produto.localeCompare(b.produto, 'pt-BR', { numeric: true }));
}

const plural = (q: number, um: string, varios: string) => (q === 1 ? um : varios);
const NOME_EMB: Record<string, [string, string]> = { sc: ['saca', 'sacas'], 'big bag': ['big bag', 'big bags'] };
/** Quantidade na unidade de controle expressa também em embalagens ("4.200.000 sementes (70 sc)"). */
export function textoSaldo(e: Pick<SaldoInsumo, 'unidade' | 'emb'>, q: number) {
  const base = `${fmt(q, e.unidade === 'sementes' ? 0 : 2)} ${e.unidade}`;
  const emb = e.emb.quantidade > 0 && e.emb.unidade !== e.unidade && e.emb.unidade !== 'kg' && e.emb.unidade !== 'L' ? q / e.emb.quantidade : 0;
  return emb ? `${base} (${fmt(emb, 2)} ${e.emb.unidade === 'big bag' && Math.abs(emb) !== 1 ? 'big bags' : e.emb.unidade})` : base;
}
/** "Necessário adquirir mais 1 saca inteira" — na embalagem da última compra. */
export function textoCompraAdicional(e: Pick<SaldoInsumo, 'unidade' | 'emb' | 'pms'>, falta: number) {
  const nome = NOME_EMB[e.emb.unidade];
  if (nome && e.emb.quantidade > 0) {
    const q = Math.ceil(falta / e.emb.quantidade - 1e-9);
    return `Necessário adquirir mais ${fmt(q, 0)} ${plural(q, nome[0] + ' inteira', nome[1] + ' inteiras').replace('big bag inteira', 'big bag inteiro').replace('big bags inteiras', 'big bags inteiros')}.`;
  }
  if (e.unidade === 'sementes' && e.pms > 0) return `Necessário adquirir mais ${fmt((falta * e.pms) / 1e6, 1)} kg de sementes.`;
  return `Necessário adquirir mais ${fmt(falta, 2)} ${e.unidade}.`;
}

// ---------------- Plantio (versão 2): sementes, tratamento e fertilização ----------------
/** Lê uma lista JSON gravada num campo do registro. */
export function listaJSON(v?: string): Record<string, string>[] {
  if (!has(v)) return [];
  try {
    const x = JSON.parse(v!);
    return Array.isArray(x)
      ? x.filter((i) => i && typeof i === 'object').map((i) => Object.fromEntries(Object.entries(i).map(([k, val]) => [k, typeof val === 'object' ? JSON.stringify(val) : String(val ?? '')])))
      : [];
  } catch {
    return [];
  }
}
/** Plantio no formato novo (com listas de cultivares/fertilizantes/tratamentos). */
export const plantioNovo = (r: Rec) => has(r.cultivares) || has(r.fertilizantes) || has(r.tratamentos);

interface Estoque {
  item?: SaldoInsumo;
  disponivel: number; // saldo antes desta linha
  falta: number;
  comprar: string;
}
export interface PlanoCultivar extends Estoque {
  cultivar: string;
  area: number;
  sementesMetro: number;
  pms: number;
  metrosHa: number;
  metros: number;
  sementesHa: number; // sem incremento
  sementesHaTotal: number; // com incremento
  adicionais: number; // sementes a mais pelo incremento, no talhão
  sementes: number; // total necessário
  kgHa: number;
  kg: number;
  sacas: number; // equivalente em sacas
  sementesSaca: number;
  bigBags: number; // equivalente em big bags de 1 t
  custoMil: number;
  custo: number;
  custoHa: number;
}
export interface PlanoFertilizante extends Estoque {
  produto: string;
  dose: number;
  unidade: string;
  area: number;
  kgHa: number;
  kg: number;
  preco: number; // R$/kg
  custo: number;
  custoHa: number;
  composicao: Composicao | null;
  nutrientes: { nome: string; kgHa: number; kg: number }[];
}
export interface PlanoTratamento extends Estoque {
  produto: string;
  dose: number;
  unidade: string;
  quantidade: number; // na unidade de controle do estoque
  unidadeBase: string;
  preco: number;
  custo: number;
  aviso: string;
}
export interface PlanoPlantio {
  area: number;
  espacamento: number;
  incremento: number;
  cultivares: PlanoCultivar[];
  tratamentos: PlanoTratamento[];
  fertilizantes: PlanoFertilizante[];
  nutrientes: { nome: string; kgHa: number; kg: number }[];
  kgSementes: number;
  custos: { sementes: number; tratamento: number; fertilizantes: number; total: number; porHa: number };
  suficiente: boolean;
}
export const NUTRIENTES_MACRO: [keyof Composicao, string][] = [
  ['n', 'N'],
  ['p', 'P₂O₅'],
  ['k', 'K₂O'],
  ['s', 'S'],
];

/**
 * Cálculo completo do plantio: sementes (metros lineares, população, incremento, kg, sacas e big bags),
 * tratamento de sementes, fertilizantes (nutrientes por ha e por talhão), estoque e custos.
 * Preços e composição vêm das compras; o saldo desconsidera o próprio plantio (edição).
 */
export function planejarPlantio(r: Rec, db: Db): PlanoPlantio {
  const estoque = new Map(estoqueInsumos(db, r.id).map((e) => [e.chave, e]));
  const restante = new Map<string, number>();
  const baixar = (chave: string, q: number): Estoque => {
    const item = estoque.get(chave);
    const disponivel = restante.get(chave) ?? Math.max(0, item?.saldo ?? 0);
    restante.set(chave, disponivel - q);
    const falta = Math.max(0, q - disponivel);
    // tolerância de arredondamento: 1 semente ou 1 g/mL
    const f = falta > (item?.unidade === 'sementes' ? 0.5 : 0.001) ? falta : 0;
    return { item, disponivel, falta: f, comprar: f && item ? textoCompraAdicional(item, f) : '' };
  };
  const areaSemeada = n(r.area);
  const esp = n(r.espacamento);
  const inc = n(r.incremento);
  const metrosHa = esp > 0 ? 1e6 / esp : 0;
  const linhasC = listaJSON(r.cultivares);
  const cultivares = linhasC.map((c): PlanoCultivar => {
    const area = has(c.area) ? n(c.area) : linhasC.length === 1 ? areaSemeada : 0;
    const est = estoque.get(chaveSemente(c.cultivar));
    const pms = n(c.pms) || est?.pms || 0;
    const sementesHa = n(c.sementesMetro) * metrosHa;
    const sementesHaTotal = sementesHa * (1 + inc / 100);
    const sementes = Math.round(sementesHaTotal * area);
    const kg = (sementes * pms) / 1e6;
    const sementesSaca = est?.emb.unidade === 'sc' && est.emb.quantidade > 0 ? est.emb.quantidade : SEMENTES_SACA;
    const custoMil = (est?.preco ?? 0) * 1000;
    const custo = (sementes / 1000) * custoMil;
    return {
      cultivar: (c.cultivar ?? '').trim(),
      area,
      sementesMetro: n(c.sementesMetro),
      pms,
      metrosHa,
      metros: metrosHa * area,
      sementesHa,
      sementesHaTotal,
      adicionais: sementes - Math.round(sementesHa * area),
      sementes,
      kgHa: (sementesHaTotal * pms) / 1e6,
      kg,
      sacas: sementes / sementesSaca,
      sementesSaca,
      bigBags: pms > 0 ? kg / 1000 : sementes / SEMENTES_BIG_BAG,
      custoMil,
      custo,
      custoHa: area > 0 ? custo / area : 0,
      ...baixar(chaveSemente(c.cultivar), sementes),
    };
  });
  const kgSementes = cultivares.reduce((a, c) => a + c.kg, 0);
  const areaCultivares = cultivares.reduce((a, c) => a + c.area, 0) || areaSemeada;
  const tratamentos = listaJSON(r.tratamentos).map((t): PlanoTratamento => {
    const [u, por] = (t.unidade ?? '').split('/');
    const b = baseInsumo(u);
    const porSemente = por === '100 kg';
    const qtdDose = porSemente ? (n(t.dose) * kgSementes) / 100 : n(t.dose) * areaCultivares;
    const quantidade = qtdDose * b.fator;
    const chave = chaveInsumo(t.produto, b.unidade);
    const item = estoque.get(chave);
    const preco = item?.preco ?? 0;
    const aviso =
      porSemente && !(kgSementes > 0)
        ? 'Informe o PMS das cultivares para calcular os kg de sementes tratadas.'
        : has(t.produto) && !item && estoqueInsumos(db).some((e) => norm(e.produto) === norm(t.produto))
          ? `A dose em ${u} não combina com a unidade em que o produto foi comprado.`
          : '';
    return { produto: (t.produto ?? '').trim(), dose: n(t.dose), unidade: t.unidade ?? '', quantidade, unidadeBase: b.unidade, preco, custo: quantidade * preco, aviso, ...baixar(chave, quantidade) };
  });
  const fertilizantes = listaJSON(r.fertilizantes).map((f): PlanoFertilizante => {
    const area = has(f.area) ? n(f.area) : areaSemeada;
    const chave = chaveInsumo(f.produto, 'kg');
    const item = estoque.get(chave);
    const kgSaca = item?.emb.unidade === 'sc' && item.emb.quantidade > 0 ? item.emb.quantidade : KG_EMBALAGEM.sc;
    const kgHa = f.unidade === 'sc/ha' ? n(f.dose) * kgSaca : n(f.dose);
    const kg = kgHa * area;
    const preco = item?.preco ?? 0;
    const composicao = item?.composicao ?? null;
    const nutrientes = composicao
      ? [
          ...NUTRIENTES_MACRO.filter(([k]) => has(composicao[k] as string)).map(([k, nome]) => ({ nome, pct: n(composicao[k] as string) })),
          ...composicao.micros.map((m) => ({ nome: m.nome, pct: n(m.pct) })),
        ].map((x) => ({ nome: x.nome, kgHa: (kgHa * x.pct) / 100, kg: (kg * x.pct) / 100 }))
      : [];
    return { produto: (f.produto ?? '').trim(), dose: n(f.dose), unidade: f.unidade || 'kg/ha', area, kgHa, kg, preco, custo: kg * preco, custoHa: area > 0 ? (kg * preco) / area : 0, composicao, nutrientes, ...baixar(chave, kg) };
  });
  const somaNutr = new Map<string, number>();
  for (const f of fertilizantes) for (const x of f.nutrientes) somaNutr.set(x.nome, (somaNutr.get(x.nome) ?? 0) + x.kg);
  const custos = {
    sementes: cultivares.reduce((a, c) => a + c.custo, 0),
    tratamento: tratamentos.reduce((a, t) => a + t.custo, 0),
    fertilizantes: fertilizantes.reduce((a, f) => a + f.custo, 0),
    total: 0,
    porHa: 0,
  };
  custos.total = custos.sementes + custos.tratamento + custos.fertilizantes;
  custos.porHa = areaSemeada > 0 ? custos.total / areaSemeada : 0;
  return {
    area: areaSemeada,
    espacamento: esp,
    incremento: inc,
    cultivares,
    tratamentos,
    fertilizantes,
    nutrientes: [...somaNutr.entries()].map(([nome, kg]) => ({ nome, kg, kgHa: areaSemeada > 0 ? kg / areaSemeada : 0 })),
    kgSementes,
    custos,
    suficiente: [...cultivares, ...tratamentos, ...fertilizantes].every((x) => !x.falta),
  };
}

// ---------------- Aplicações ----------------
const toBase: Record<string, number> = { mL: 0.001, L: 1, g: 0.001, kg: 1 };
export function doseAplicacao(r: Rec) {
  // registros antigos de adubação de cobertura: sacas × peso da saca
  if (!has(r.doseNum) && has(r.sacasCob)) return n(r.sacasCob) * (n(r.pesoCob) || 50);
  return n(r.doseNum);
}
export const custoAplicacao = (r: Rec) => n(r.preco) * doseAplicacao(r) * n(r.area);
/** Unidade da quantidade total: kg para cobertura antiga, senão a unidade da dose. */
export const unidadeAplicacao = (r: Rec) => (!has(r.doseNum) && has(r.sacasCob) ? 'kg' : r.unidade || 'L');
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
    if (plantioNovo(p)) {
      const base = { auto: '1', data: p.data, safra: p.safra, talhao: p.talhao, cultura: p.cultura, fase: 'Plantio' };
      listaJSON(p.cultivares).forEach((c, i) => {
        if (n(c.custo) > 0 && n(c.area) > 0)
          out.push({ ...base, id: `auto-sem-${p.id}-${i}`, categoria: 'Sementes', produto: c.cultivar, unidade: 'mil sementes', dose: String(n(c.sementes) / 1000 / n(c.area)), area: c.area, preco: c.custoMil });
      });
      listaJSON(p.tratamentos).forEach((t, i) => {
        if (n(t.custo) > 0 && n(p.area) > 0)
          out.push({ ...base, id: `auto-ts-${p.id}-${i}`, categoria: 'Defensivos agrícolas', produto: 'Tratamento de sementes: ' + t.produto, unidade: t.unidadeBase, dose: String(n(t.quantidade) / n(p.area)), area: p.area, preco: t.preco });
      });
      listaJSON(p.fertilizantes).forEach((f, i) => {
        if (n(f.custo) > 0 && n(f.area) > 0)
          out.push({ ...base, id: `auto-fert-${p.id}-${i}`, categoria: 'Fertilizantes', produto: f.produto, unidade: 'kg', dose: f.kgHa, area: f.area, preco: f.preco });
      });
      continue;
    }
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
        produto: p.fertilizante || nomeAdubo(p),
        unidade: 'sc',
        dose: p.sacas,
        area: p.area,
        preco: p.precoAdubo,
      });
  }
  // categoria das aplicações: a da compra do produto; registros antigos usam o tipo de operação
  const catCompra = new Map(linhasCompra(db).map((l) => [norm(l.produto), l.categoria]));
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
      fase: a.tipo === 'Correção do solo' ? 'Correção do solo' : a.tipo === 'Dessecação' ? 'Dessecação pré-plantio' : a.tipo === 'V0' ? 'Plantio' : 'Vegetativo',
      categoria: catCompra.get(norm(a.produto)) ?? catAplic[a.tipo] ?? 'Defensivos agrícolas',
      produto: a.produto,
      unidade: unidadeAplicacao(a),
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
  ph: number; // peso hectolítrico (trigo), ponderado pelo bruto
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
      ph: wavg('ph') || (g.some((r) => has(r.ph)) ? g.filter((r) => has(r.ph)).reduce((a, r) => a + n(r.ph), 0) / g.filter((r) => has(r.ph)).length : 0),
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
  area: number; // ha
  kg: number; // produção líquida
  sacas: number;
  scHa: number; // produtividade
  custo: number; // custo total de produção
  custoHa: number;
  custoSaca: number;
  preco: number; // preço da saca informado
  receita: number; // receita bruta
  lucro: number;
  margem: number | null; // % sobre a receita
  scHaNecessaria: number; // produtividade que cobre o custo
  colhido: boolean;
}
/**
 * Custos de produção (custos detalhados + automáticos de plantios e aplicações) cruzados com a colheita,
 * por safra, talhão e cultura. A receita usa o preço da saca informado por cultura.
 * O financeiro não entra aqui: as mesmas despesas seriam contadas duas vezes.
 */
type GrupoRef = Rec | HarvestGroup;
export function results(db: Db, precoSaca: (cultura: string) => number = () => 0): ResultRow[] {
  const chave = (r: GrupoRef) => [r.safra, r.talhao, norm(r.cultura)].join('|');
  const grupos = new Map<string, { safra: string; talhao: string; cultura: string; custo: number; area: number; kg: number; colhido: boolean }>();
  const grupo = (r: GrupoRef) => {
    const k = chave(r);
    if (!grupos.has(k)) grupos.set(k, { safra: r.safra ?? '', talhao: r.talhao ?? '', cultura: (r.cultura ?? '').trim(), custo: 0, area: 0, kg: 0, colhido: false });
    return grupos.get(k)!;
  };
  for (const h of harvestGroups(db.colheitas ?? [])) {
    const g = grupo(h);
    g.kg += h.kg;
    g.area = Math.max(g.area, h.area);
    g.colhido = true;
  }
  for (const c of allCosts(db)) if (c.safra && c.talhao && has(c.cultura)) grupo(c).custo += custoTotal(c);
  for (const p of db.plantios ?? []) if (grupos.has(chave(p))) { const g = grupos.get(chave(p))!; if (!g.colhido) g.area = Math.max(g.area, n(p.area)); }
  const areaTalhao = new Map((db.areas ?? []).map((a) => [a.id, n(a.area)]));
  return [...grupos.values()]
    .map((g) => {
      const area = g.area || areaTalhao.get(g.talhao) || 0;
      const sc = sacas(g.kg);
      const preco = precoSaca(g.cultura);
      const receita = sc * preco;
      const lucro = receita - g.custo;
      const custoHa = area ? g.custo / area : 0;
      return {
        safra: g.safra,
        talhao: g.talhao,
        cultura: g.cultura,
        area,
        kg: g.kg,
        sacas: sc,
        scHa: area ? sc / area : 0,
        custo: g.custo,
        custoHa,
        custoSaca: sc ? g.custo / sc : 0,
        preco,
        receita,
        lucro,
        margem: receita > 0 ? (lucro / receita) * 100 : null,
        scHaNecessaria: breakEven(custoHa, preco),
        colhido: g.colhido,
      };
    })
    .sort((a, b) => b.safra.localeCompare(a.safra) || a.cultura.localeCompare(b.cultura, 'pt-BR'));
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
      if (plantioNovo(r)) {
        const sem = listaJSON(r.cultivares).reduce((a, c) => a + n(c.sementes), 0);
        const kgF = listaJSON(r.fertilizantes).reduce((a, f) => a + n(f.kg), 0);
        if (sem) out.push(`${fmt(sem, 0)} sementes`);
        if (kgF) out.push(`${fmt(kgF, 0)} kg de fertilizante`);
        if (n(r.custo)) out.push(`custo ${money(n(r.custo))}`, `${money(n(r.custoHa))}/ha`);
        return out;
      }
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
      const dose = doseAplicacao(r);
      const un = unidadeAplicacao(r);
      if (n(r.preco)) out.push(`${money(n(r.preco))}/${un}${r.precoFonte === 'compra' ? ' (Compra X Preço)' : ''}`);
      if (dose && n(r.area)) out.push(`${fmt(dose * n(r.area), 2)} ${un} no total`);
      if (n(r.custo)) out.push(`${money(n(r.custo) / (n(r.area) || 1))}/ha`, `total ${money(n(r.custo))}`);
      const c = cargasTanque(r);
      if (c) out.push(`${c} carga(s) de tanque`);
      return out;
    }
    case 'custos':
      return [money(custoTotal(r)), n(r.area) ? `${money(custoTotal(r) / n(r.area))}/ha` : ''].filter(Boolean);
    case 'colheitas':
      return [`${fmt(sacas(n(r.kg)), 1)} sc líquidas`, has(r.ph) ? `PH ${fmt(n(r.ph), 1)}` : ''].filter(Boolean);
    case 'graos':
      return n(r.preco) ? [`${fmt(sacas(n(r.kg)), 1)} sc · ${money(sacas(n(r.kg)) * n(r.preco))}`] : [`${fmt(sacas(n(r.kg)), 1)} sc`];
    case 'precos':
      return itensCompra(r).map((i) => `${i.produto}: ${money(n(i.preco))}/${i.unidade}`);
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
