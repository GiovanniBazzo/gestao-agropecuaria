// Regras de negócio e cálculos, portados do app original.
import { CULTURAS, CATEGORIAS_FINANCEIRO, CATEGORIAS_INVESTIMENTO, DEPRECIACAO_PADRAO, VALORIZA, funcoesAdjuvante, type Rec } from './sections.ts';
import { custoArrendamento, culturaArrendamento, parcelasDe, valorParcela, valorPagoParcela, antecipacoesDe, resumoFinanciamento, totalParcelas, situacaoParcela, inicioDaSafra, talhoesArrendamento, talhaoDaSafra, formaParcela, pagaAntecipada, resumoArrendamento, emGraos } from './financas.ts';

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

// ---------------- Unidades ----------------
// Unidades de medida sempre abreviadas (kg, kg/ha, R$/kg, L, t, ha); unidades de contagem por extenso (sacas, doses).
const ABREVIADAS = new Set(['kg', 'g', 't', 'L', 'mL', 'ha', 'h', 'm', 'km', 'mm', 'R$']);
const NOMES_UNIDADE: Record<string, [string, string]> = {
  sc: ['saca', 'sacas'],
  'big bag': ['Big Bag', 'Big Bags'],
  un: ['unidade', 'unidades'],
  dose: ['dose', 'doses'],
  sementes: ['semente', 'sementes'],
  galão: ['galão', 'galões'],
  embalagem: ['embalagem', 'embalagens'],
  'mil sementes': ['mil sementes', 'mil sementes'],
  'kg semente': ['kg de semente', 'kg de semente'],
};
/** Nome da unidade para exibir: medidas abreviadas ("kg", "kg/ha", "L/ha"); contagens por extenso ("1 saca", "2 sacas"). */
export function unidadeExtenso(u?: string, q?: number): string {
  const t = (u ?? '').trim();
  if (!t) return '';
  if (t.includes('/')) {
    const [a, b] = t.split('/').map((x) => x.trim());
    if ((ABREVIADAS.has(a) || a === 'sc') && (ABREVIADAS.has(b) || /^\d+ kg$/.test(b))) return `${a}/${b}`;
    return `${unidadeExtenso(a, q)} por ${/^\d+ kg$/.test(b) ? b : unidadeExtenso(b, 1)}`;
  }
  if (ABREVIADAS.has(t)) return t;
  const nome = NOMES_UNIDADE[t];
  if (!nome) return t;
  return q !== undefined && Math.abs(q) > 0 && Math.abs(q) < 2 && Math.abs(q) >= 1 ? nome[0] : nome[1];
}
/** Quantidade com a unidade: "1 saca", "2,5 sacas", "1.200 kg", "120 kg/ha". */
export const qtdExtenso = (q: number, u?: string, casas = 2) => `${fmt(q, casas)} ${unidadeExtenso(u, q)}`;
/** Preço por unidade: "R$ 3,50/kg", "R$ 120,00/sc". */
export const precoPor = (valor: number, u?: string) => `${money(valor)}/${(u ?? '').trim() || 'un'}`;

// ---------------- Culturas ----------------
const semAcento = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
/**
 * Nome padronizado da cultura: "SOJA", "soja " e "Sója" viram "Soja". Culturas fora da lista padrão ficam com a
 * primeira letra maiúscula ("MILHO SAFRINHA" → "Milho safrinha"). Assim não há duplicidade por maiúsculas/minúsculas.
 */
export function culturaPadrao(s?: string): string {
  const t = (s ?? '').trim().replace(/\s+/g, ' ');
  if (!t) return '';
  const d = CULTURAS.find((c) => semAcento(c) === semAcento(t));
  if (d) return d;
  if (/milho/.test(semAcento(t)) && /silag/.test(semAcento(t))) return 'Milho para silagem';
  return t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1).toLocaleLowerCase('pt-BR');
}
/** Lista de culturas sem repetição (compara pelo nome padronizado). */
export const culturasUnicas = (xs: (string | undefined)[]) => [...new Set(xs.map(culturaPadrao).filter(Boolean))];

// ---------------- Talhões por safra ----------------
/**
 * Talhão aparece na safra se pertence a ela. Talhões antigos (sem safra) aparecem em todas,
 * menos nas safras para onde já foram copiados.
 */
export function talhaoNaSafra(t: Rec, safra: string, areas: Rec[]): boolean {
  if (t.safra) return !safra || t.safra === safra;
  if (!safra) return true;
  return !areas.some((c) => c.origem === t.id && c.safra === safra);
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
  /** Defensivos e outros: classificação, princípio ativo, lote e validade. */
  classificacao?: string;
  principioAtivo?: string;
  lote?: string;
  validade?: string;
  /** Nota fiscal do produto (cada produto pode vir de uma nota). */
  nota?: string;
  /** Desconto em R$ no produto (sementes e fertilizantes); total = quantidade × preço − desconto. */
  desconto?: string;
  /** Tamanho da embalagem/galão na unidade escolhida (defensivos e inoculantes): quantidade = nº de embalagens. */
  tamEmb?: string;
  /** Inoculantes: microrganismos e estirpes. Defensivos biológicos: microrganismo, agente ou ingrediente biológico. */
  microrganismos?: string;
  /** Defensivos biológicos: concentração do agente (ex.: 1 × 10⁹) e a unidade (UFC/mL, conídios/g…). */
  concentracao?: string;
  unidadeConcentracao?: string;
  /** Descrição original do produto na NF-e (o nome do cadastro fica só com o nome comercial). */
  descricaoNota?: string;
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
  if (/inocul/i.test(c)) return 'Inoculantes';
  if (/adjuv/i.test(c)) return 'Adjuvantes';
  if (/defensiv|herbic|fungic|inseti/i.test(c)) return 'Defensivos agrícolas';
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
  nota: string;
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
      nota: it.nota || r.nota || '',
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
  // compras: custo médio do estoque (valor líquido ÷ quantidade real, pelo tamanho da embalagem)
  const alvo = baseInsumo(unidade);
  const est = estoqueInsumos(db).find((e) => e.unidade !== 'sementes' && norm(e.produto) === norm(produto) && e.unidade === alvo.unidade);
  if (est && est.preco > 0) return est.preco * alvo.fator;
  const linhas = linhasCompra(db)
    .filter((l) => norm(l.produto) === norm(produto) && n(l.quantidade) > 0)
    .map((l) => {
      const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
      return { ...l, qtd: b.unidade === alvo.unidade ? (n(l.quantidade) * b.fator) / alvo.fator : converterUnidade(n(l.quantidade), l.unidade, unidade!) };
    })
    .filter((l): l is typeof l & { qtd: number } => l.qtd !== null && l.qtd > 0);
  void safra;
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
export const SEMENTES_SACA = 60000; // milho e padrão geral
export const SEMENTES_SACA_SOJA = 125000;
export const SEMENTES_BIG_BAG = 5_000_000;
const KG_EMBALAGEM: Record<string, number> = { g: 0.001, kg: 1, t: 1000, sc: 50, 'big bag': 1000 };

/** Sementes por embalagem quando o fornecedor não informa: saca 60 mil; t e big bag pelo PMS (ou 5 milhões); kg pelo PMS. */
export function sementesPorEmbalagemPadrao(unidade?: string, pms?: string | number, cultura?: string): number {
  const p = n(pms);
  if (unidade === 'sc') return /soja/i.test(cultura ?? '') ? SEMENTES_SACA_SOJA : SEMENTES_SACA;
  if (unidade === 'big bag' || unidade === 't') return p > 0 ? Math.round(1e9 / p) : SEMENTES_BIG_BAG;
  if (unidade === 'kg') return p > 0 ? Math.round(1e6 / p) : 0;
  return 0;
}
/** kg por embalagem padrão (saca de fertilizante 50 kg; big bag 1 t). */
export const kgPorEmbalagemPadrao = (unidade?: string) => KG_EMBALAGEM[unidade ?? ''] ?? 0;

/** Total de sementes de um item de compra. */
export const sementesDoItem = (i: ItemCompra, cultura?: string) => n(i.quantidade) * (n(i.sementesEmb) || sementesPorEmbalagemPadrao(i.unidade, i.pms, cultura));
/** Custo por mil sementes de um item de compra. */
export function custoMilSementes(i: ItemCompra, cultura?: string) {
  const s = sementesDoItem(i, cultura);
  return s > 0 ? n(i.total) / (s / 1000) : 0;
}
/** Unidade de controle do estoque (kg, L ou a própria) e quanto 1 unidade comprada vale nela. */
export function baseInsumo(unidade?: string, kgEmb?: string | number, tamEmb?: string | number): { unidade: string; fator: number } {
  const u = unidade ?? '';
  // galão/embalagem: a quantidade comprada é o número de embalagens de tamEmb unidades
  const emb = n(tamEmb) > 0 ? n(tamEmb) : 1;
  if (u in KG_EMBALAGEM) return { unidade: 'kg', fator: ((u === 'sc' || u === 'big bag' ? n(kgEmb) : 0) || KG_EMBALAGEM[u]) * (u === 'sc' || u === 'big bag' ? 1 : emb) };
  if (u === 'mL') return { unidade: 'L', fator: 0.001 * emb };
  if (u === 'L') return { unidade: 'L', fator: emb };
  return { unidade: u || 'un', fator: emb };
}
export interface Composicao {
  n: string;
  p: string;
  k: string;
  s: string;
  micros: { nome: string; pct: string }[];
}
const temComposicao = (c: Partial<Composicao>) => [c.n, c.p, c.k, c.s].some(has) || (c.micros?.length ?? 0) > 0;
/** Só os nutrientes presentes, com a %: "N 6% · P₂O₅ 36% · K₂O 10%", "K₂O 60%", "N 40% · S 5%". */
export function textoComposicao(c: Partial<Composicao> | null | undefined) {
  if (!c) return '';
  const ordem = ['Ca', 'Mg'];
  const extras = [...(c.micros ?? [])].filter((m) => m.nome && n(m.pct) > 0).sort((x, y) => (ordem.includes(y.nome) ? 1 : 0) - (ordem.includes(x.nome) ? 1 : 0));
  const partes: string[] = [];
  for (const [k, nome] of [['n', 'N'], ['p', 'P₂O₅'], ['k', 'K₂O']] as const) if (n(c[k]) > 0) partes.push(`${nome} ${fmt(n(c[k]), 2)}%`);
  for (const m of extras.filter((x) => ordem.includes(x.nome))) partes.push(`${m.nome} ${fmt(n(m.pct), 2)}%`);
  if (n(c.s) > 0) partes.push(`S ${fmt(n(c.s), 2)}%`);
  for (const m of extras.filter((x) => !ordem.includes(x.nome))) partes.push(`${m.nome} ${fmt(n(m.pct), 2)}%`);
  return partes.join(' · ');
}

export interface LoteInsumo {
  lote: string;
  validade: string;
  data: string;
  fornecedor: string;
  comprado: number;
  usado: number;
  saldo: number;
}
export interface MovimentoInsumo {
  data: string;
  safra: string;
  tipo: 'Entrada' | 'Saída' | 'Ajuste';
  quantidade: number; // positiva; o tipo diz se entra ou sai
  descricao: string;
  cultura: string;
  talhao: string; // nome
  lote: string;
  section: string;
  id: string;
}
export interface SaldoInsumo {
  chave: string;
  produto: string;
  categoria: string;
  culturas: string[];
  classificacoes: string[];
  principioAtivo: string;
  microrganismos: string;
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
  lotes: LoteInsumo[];
  movimentos: MovimentoInsumo[];
}
export const chaveSemente = (produto?: string) => 'S|' + norm(produto);
export const chaveInsumo = (produto: string | undefined, unidade: string) => 'I|' + norm(produto) + '|' + unidade;

/** Consumo de insumos gravado num plantio (formato novo). */
export function consumoPlantio(p: Rec): { chave: string; quantidade: number }[] {
  const out: { chave: string; quantidade: number }[] = [];
  for (const c of listaJSON(p.cultivares)) out.push({ chave: chaveSemente(String(c.cultivar ?? '')), quantidade: n(c.sementes) });
  for (const f of listaJSON(p.fertilizantes)) out.push({ chave: chaveInsumo(String(f.produto ?? ''), 'kg'), quantidade: n(f.kg) });
  for (const i of listaJSON(p.inoculantes)) if (has(i.unidadeBase)) out.push({ chave: chaveInsumo(String(i.produto ?? ''), String(i.unidadeBase)), quantidade: n(i.quantidade) });
  // tratamento antigo (versão 2), que baixava o produto pela dose; o atual é cobrado por kg de semente
  for (const t of listaJSON(p.tratamentos))
    if (has(t.unidadeBase)) out.push({ chave: chaveInsumo(String(t.produto ?? ''), String(t.unidadeBase ?? '')), quantidade: n(t.quantidade) });
  return out.filter((x) => x.quantidade > 0);
}

/** Safra de uma data quando o registro não tem safra (julho a junho: 2025-08-10 → 2025/26). */
export function safraDaData(data?: string) {
  const y = Number((data ?? '').slice(0, 4));
  const m = Number((data ?? '').slice(5, 7));
  if (!y) return '';
  const ini = m >= 7 ? y : y - 1;
  return `${ini}/${String((ini + 1) % 100).padStart(2, '0')}`;
}

/**
 * Estoque de insumos = compras (tipo Compra) − uso em plantios e aplicações − ajustes.
 * Nada é gravado como movimentação: editar ou excluir uma compra, plantio, aplicação ou ajuste corrige o saldo sozinho,
 * sem baixa duplicada. Sementes são controladas pela quantidade de sementes (frações de saca descontam sem arredondar).
 * O consumo sai primeiro dos lotes válidos que vencem antes. `ignorar`: id de um registro cujo consumo não conta (edição).
 */
export function estoqueInsumos(db: Db, ignorar?: string): SaldoInsumo[] {
  const m = new Map<string, SaldoInsumo>();
  const nomeTalhao = new Map((db.areas ?? []).map((a) => [a.id ?? '', a.nome ?? '']));
  const compras = linhasCompra(db)
    .filter((l) => l.tipo === 'Compra' && has(l.produto) && n(l.quantidade) > 0)
    .sort((a, b) => a.data.localeCompare(b.data));
  for (const l of compras) {
    const semente = l.categoria === 'Sementes';
    let chave: string, unidade: string, porEmb: number;
    if (semente) {
      porEmb = n(l.sementesEmb) || sementesPorEmbalagemPadrao(l.unidade, l.pms, l.cultura);
      unidade = 'sementes';
      chave = chaveSemente(l.produto);
    } else {
      const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
      porEmb = b.fator;
      unidade = b.unidade;
      chave = chaveInsumo(l.produto, unidade);
    }
    if (!(porEmb > 0)) continue;
    let e = m.get(chave);
    if (!e) {
      e = {
        chave, produto: l.produto.trim(), categoria: l.categoria, culturas: [], classificacoes: [], principioAtivo: '', microrganismos: '', unidade, comprado: 0, usado: 0, saldo: 0,
        valor: 0, preco: 0, emb: { unidade: l.unidade, quantidade: porEmb }, pms: 0, composicao: null, lotes: [], movimentos: [],
      };
      m.set(chave, e);
    }
    const q = n(l.quantidade) * porEmb;
    e.comprado += q;
    e.valor += n(l.total);
    if (has(l.cultura) && !e.culturas.some((c) => norm(c) === norm(l.cultura))) e.culturas.push(culturaPadrao(l.cultura));
    // adjuvantes: cada função (antideriva, óleo mineral…) entra como uma classificação
    for (const cl of l.categoria === 'Adjuvantes' ? funcoesAdjuvante(l.classificacao) : has(l.classificacao) ? [l.classificacao!.trim()] : [])
      if (!e.classificacoes.some((c) => norm(c) === norm(cl))) e.classificacoes.push(cl);
    if (has(l.principioAtivo)) e.principioAtivo = l.principioAtivo!.trim();
    if (has(l.microrganismos)) e.microrganismos = l.microrganismos!.trim();
    e.emb = { unidade: l.unidade, quantidade: porEmb };
    if (n(l.pms) > 0) e.pms = n(l.pms);
    const comp = { n: l.n ?? '', p: l.p ?? '', k: l.k ?? '', s: l.s ?? '', micros: Array.isArray(l.micros) ? l.micros : [] };
    if (temComposicao(comp)) e.composicao = comp;
    e.lotes.push({ lote: (l.lote ?? '').trim(), validade: l.validade ?? '', data: l.data, fornecedor: l.fornecedor, comprado: q, usado: 0, saldo: q });
    e.movimentos.push({
      data: l.data, safra: l.safra || safraDaData(l.data), tipo: 'Entrada', quantidade: q, cultura: l.cultura ?? '', talhao: '', lote: l.lote ?? '',
      descricao: ['Compra', l.fornecedor, l.nota ? 'NF ' + l.nota : ''].filter(Boolean).join(' · '), section: 'precos', id: l.id,
    });
  }
  // sementes salvas da colheita (produção própria): entram no estoque da safra de destino, pelo número de sementes
  for (const c of [...(db.colheitas ?? [])].sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''))) {
    const s = sementesSalvas(c);
    if (!s || (ignorar && c.id === ignorar)) continue;
    const chave = chaveSemente(s.cultivar);
    let e = m.get(chave);
    if (!e) {
      e = { chave, produto: s.cultivar, categoria: 'Sementes', culturas: [], classificacoes: [], principioAtivo: '', microrganismos: '', unidade: 'sementes', comprado: 0, usado: 0, saldo: 0, valor: 0, preco: 0, emb: { unidade: 'kg', quantidade: s.porKg }, pms: s.pms, composicao: null, lotes: [], movimentos: [] };
      m.set(chave, e);
    }
    e.comprado += s.sementes;
    e.valor += s.custo;
    if (has(c.cultura) && !e.culturas.some((x) => norm(x) === norm(c.cultura))) e.culturas.push(culturaPadrao(c.cultura));
    if (!e.pms) e.pms = s.pms;
    e.lotes.push({ lote: c.loteSemente || 'Semente salva', validade: '', data: c.data, fornecedor: ORIGEM_SEMENTE_SALVA, comprado: s.sementes, usado: 0, saldo: s.sementes });
    e.movimentos.push({ data: c.data, safra: s.safraDestino, tipo: 'Entrada', quantidade: s.sementes, cultura: c.cultura ?? '', talhao: nomeTalhao.get(c.talhao) ?? '', lote: c.loteSemente ?? '', descricao: `${ORIGEM_SEMENTE_SALVA} · ${fmt(s.kg, 0)} kg`, section: 'colheitas', id: c.id ?? '' });
  }
  const saidas: { chave: string; q: number; mov: Omit<MovimentoInsumo, 'quantidade'> }[] = [];
  for (const p of db.plantios ?? [])
    if (!ignorar || p.id !== ignorar)
      for (const c of consumoPlantio(p))
        saidas.push({ chave: c.chave, q: c.quantidade, mov: { data: p.data, safra: p.safra || safraDaData(p.data), tipo: 'Saída', descricao: 'Plantio', cultura: p.cultura ?? '', talhao: nomeTalhao.get(p.talhao) ?? '', lote: '', section: 'plantios', id: p.id ?? '' } });
  for (const a of db.aplicacoes ?? []) {
    if (ignorar && a.id === ignorar) continue;
    for (const p of produtosAplicacao(a)) {
      const b = baseInsumo(p.unidade);
      saidas.push({
        chave: chaveInsumo(p.produto, b.unidade), q: n(p.dose) * n(a.area) * b.fator,
        mov: { data: a.data, safra: a.safra || safraDaData(a.data), tipo: 'Saída', descricao: 'Aplicação · ' + (a.tipo ?? ''), cultura: a.cultura ?? '', talhao: nomeTalhao.get(a.talhao) ?? '', lote: '', section: 'aplicacoes', id: a.id ?? '' },
      });
    }
  }
  for (const a of db.ajustes ?? []) {
    if (ignorar && a.id === ignorar) continue;
    saidas.push({
      chave: a.insumo ?? '', q: n(a.quantidade),
      mov: { data: a.data, safra: a.safra || safraDaData(a.data), tipo: 'Ajuste', descricao: `Ajuste · ${a.tipo ?? ''}${a.justificativa ? ': ' + a.justificativa : ''}`, cultura: '', talhao: '', lote: a.lote ?? '', section: 'ajustes', id: a.id ?? '' },
    });
  }
  // inventários confirmados: a sobra entra no estoque pelo custo médio de aquisição; a falta sai como ajuste
  for (const inv of db.inventarios ?? []) {
    if (inv.situacao !== 'Confirmado' || (ignorar && inv.id === ignorar)) continue;
    const safraInv = inv.safra || safraDaData(inv.data);
    for (const i of listaJSON(inv.itens)) {
      const d = n(i.diferenca);
      const e = m.get(String(i.chave ?? ''));
      if (i.contado !== 'Sim' || !e || Math.abs(d) < 1e-9) continue;
      const desc = `Inventário · ${d > 0 ? 'sobra' : 'falta'}${i.justificativa ? ': ' + i.justificativa : ''}`;
      if (d > 0) {
        const preco = e.comprado > 0 ? e.valor / e.comprado : 0;
        e.comprado += d;
        e.valor += d * preco;
        e.lotes.push({ lote: 'Inventário', validade: '', data: inv.data ?? '', fornecedor: 'Inventário', comprado: d, usado: 0, saldo: d });
        e.movimentos.push({ data: inv.data ?? '', safra: safraInv, tipo: 'Entrada', quantidade: d, descricao: desc, cultura: '', talhao: '', lote: 'Inventário', section: 'inventarios', id: inv.id ?? '' });
      } else
        saidas.push({ chave: e.chave, q: -d, mov: { data: inv.data ?? '', safra: safraInv, tipo: 'Ajuste', descricao: desc, cultura: '', talhao: '', lote: '', section: 'inventarios', id: inv.id ?? '' } });
    }
  }
  saidas.sort((x, y) => (x.mov.data ?? '').localeCompare(y.mov.data ?? ''));
  for (const s of saidas) {
    const e = m.get(s.chave);
    if (!e || !(s.q > 0)) continue;
    e.usado += s.q;
    // lotes: o informado primeiro; depois os válidos que vencem antes; por último os vencidos
    const data = s.mov.data ?? '';
    const ordem = [...e.lotes].sort((a, b) => {
      const pa = s.mov.lote && norm(a.lote) === norm(s.mov.lote) ? 0 : !a.validade ? 2 : a.validade >= data ? 1 : 3;
      const pb = s.mov.lote && norm(b.lote) === norm(s.mov.lote) ? 0 : !b.validade ? 2 : b.validade >= data ? 1 : 3;
      return pa - pb || (a.validade || '9999').localeCompare(b.validade || '9999') || a.data.localeCompare(b.data);
    });
    let resta = s.q;
    const usados: string[] = [];
    for (const l of ordem) {
      if (resta <= 0) break;
      const tira = Math.min(resta, Math.max(0, l.saldo));
      if (tira <= 0) continue;
      l.saldo -= tira;
      l.usado += tira;
      resta -= tira;
      if (l.lote) usados.push(l.lote);
    }
    if (resta > 0 && ordem.length) {
      // sem saldo em nenhum lote: o excesso fica no último (estoque negativo é bloqueado na validação)
      ordem[ordem.length - 1].saldo -= resta;
      ordem[ordem.length - 1].usado += resta;
    }
    e.movimentos.push({ ...s.mov, quantidade: s.q, lote: s.mov.lote || usados.join(', ') });
  }
  for (const e of m.values()) {
    e.saldo = e.comprado - e.usado;
    e.preco = e.comprado > 0 ? e.valor / e.comprado : 0;
    e.movimentos.sort((a, b) => a.data.localeCompare(b.data));
  }
  return [...m.values()].sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.produto.localeCompare(b.produto, 'pt-BR', { numeric: true }));
}

export const ORIGEM_SEMENTE_SALVA = 'Semente salva — produção própria';
/** Sementes reservadas numa colheita: kg, número de sementes (pelo PMS) e custos de beneficiamento, armazenamento e tratamento. */
export function sementesSalvas(c: Rec) {
  if (c.salvarSementes !== 'Sim' || !(n(c.kgSementes) > 0) || !has(c.cultivarSalva) || !(n(c.pmsSemente) > 0)) return null;
  const porKg = 1e6 / n(c.pmsSemente);
  return {
    kg: n(c.kgSementes),
    sementes: Math.round(n(c.kgSementes) * porKg),
    porKg,
    pms: n(c.pmsSemente),
    cultivar: c.cultivarSalva!.trim(),
    safraDestino: c.safraDestino || nextSafra(c.safra),
    custo: n(c.custoBeneficiamento) + n(c.custoArmazenamento) + n(c.custoTratamentoSemente),
  };
}

/** Estoque de um produto visto numa safra: saldo vindo da anterior, entradas, saídas e saldo final. */
export function estoqueNaSafra(e: SaldoInsumo, safra: string) {
  let anterior = 0, entradas = 0, saidas = 0;
  for (const mv of e.movimentos) {
    const q = mv.tipo === 'Entrada' ? mv.quantidade : -mv.quantidade;
    if (mv.safra && mv.safra < safra) anterior += q;
    else if (mv.safra === safra) {
      if (q > 0) entradas += q;
      else saidas -= q;
    }
  }
  return { anterior, entradas, saidas, final: anterior + entradas - saidas };
}

export interface AlertaEstoque {
  nivel: 'vencido' | 'vencendo' | 'baixo' | 'negativo';
  texto: string;
  chave: string;
}
/** Alertas: estoque negativo, abaixo do mínimo, lotes vencidos ou vencendo em 30 dias. */
export function alertasEstoque(lista: SaldoInsumo[], minimos: Record<string, number> = {}, hoje = today()): AlertaEstoque[] {
  const out: AlertaEstoque[] = [];
  const limite = addDays(hoje, 30);
  for (const e of lista) {
    if (e.saldo < -1e-6) out.push({ nivel: 'negativo', chave: e.chave, texto: `${e.produto}: estoque insuficiente (${textoSaldo(e, e.saldo)})` });
    else if (!['Sementes', 'Fertilizantes', 'Inoculantes'].includes(e.categoria) && n(minimos[e.chave]) > 0 && e.saldo <= n(minimos[e.chave]))
      out.push({ nivel: 'baixo', chave: e.chave, texto: `${e.produto}: estoque baixo, ${textoSaldo(e, e.saldo)} (mínimo ${textoSaldo(e, n(minimos[e.chave]))})` });
    for (const l of e.lotes) {
      if (!l.validade || l.saldo <= 1e-6) continue;
      const qual = `${e.produto}${l.lote ? ` lote ${l.lote}` : ''}`;
      if (l.validade < hoje) out.push({ nivel: 'vencido', chave: e.chave, texto: `${qual}: vencido em ${fmtDate(l.validade)} (${textoSaldo(e, l.saldo)})` });
      else if (l.validade <= limite) out.push({ nivel: 'vencendo', chave: e.chave, texto: `${qual}: vence em ${fmtDate(l.validade)} (${textoSaldo(e, l.saldo)})` });
    }
  }
  return out;
}

const plural = (q: number, um: string, varios: string) => (q === 1 ? um : varios);
const NOME_EMB: Record<string, [string, string]> = { sc: ['saca', 'sacas'], 'big bag': ['Big Bag', 'Big Bags'] };
/** Quantidade na unidade de controle expressa também em embalagens ("4.200.000 sementes (70 sc)"). */
export function textoSaldo(e: Pick<SaldoInsumo, 'unidade' | 'emb'>, q: number) {
  const base = qtdExtenso(q, e.unidade, e.unidade === 'sementes' ? 0 : 2);
  const emb = e.emb.quantidade > 0 && e.emb.unidade !== e.unidade && e.emb.unidade !== 'kg' && e.emb.unidade !== 'L' ? q / e.emb.quantidade : 0;
  return emb ? `${base} (${qtdExtenso(emb, e.emb.unidade)})` : base;
}
/** "Necessário adquirir mais 1 saca inteira" — na embalagem da última compra. */
export function textoCompraAdicional(e: Pick<SaldoInsumo, 'unidade' | 'emb' | 'pms'>, falta: number) {
  const nome = NOME_EMB[e.emb.unidade];
  if (nome && e.emb.quantidade > 0) {
    const q = Math.ceil(falta / e.emb.quantidade - 1e-9);
    return `Necessário adquirir mais ${fmt(q, 0)} ${plural(q, nome[0] + ' inteira', nome[1] + ' inteiras').replace('Big Bag inteira', 'Big Bag inteiro').replace('Big Bags inteiras', 'Big Bags inteiros')}.`;
  }
  if (e.unidade === 'sementes' && e.pms > 0) return `Necessário adquirir mais ${qtdExtenso((falta * e.pms) / 1e6, 'kg', 1)} de sementes.`;
  return `Necessário adquirir mais ${qtdExtenso(falta, e.unidade)}.`;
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
/** Tratamento de sementes cobrado em R$ por kg de semente tratada. */
export interface PlanoTratamento {
  produto: string;
  precoKg: number;
  kg: number; // kg de sementes tratadas (padrão: todas as sementes do plantio)
  kgInformado: boolean;
  custo: number;
  custoHa: number;
  aviso: string;
}
export interface PlanoInoculante extends Estoque {
  produto: string;
  microrganismos: string;
  dose: number;
  unidade: string; // ex.: mL/50 kg
  quantidade: number; // na unidade do estoque (L, kg ou dose)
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
  inoculantes: PlanoInoculante[];
  nutrientes: { nome: string; kgHa: number; kg: number }[];
  kgSementes: number;
  custos: { sementes: number; tratamento: number; fertilizantes: number; inoculantes: number; total: number; porHa: number };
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
    // kg digitado pelo produtor; sem isso, os kg das cultivares (recalculados a cada mudança)
    const kgInformado = t.kgInformado === '1' && has(t.kg);
    const kg = kgInformado ? n(t.kg) : kgSementes;
    const custo = kg * n(t.precoKg);
    return {
      produto: (t.produto ?? '').trim(),
      precoKg: n(t.precoKg),
      kg,
      kgInformado,
      custo,
      custoHa: areaCultivares > 0 ? custo / areaCultivares : 0,
      aviso: kg > 0 ? '' : 'Informe o PMS das cultivares (ou os kg de sementes tratadas) para calcular o custo.',
    };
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
          ...NUTRIENTES_MACRO.filter(([k]) => n(composicao[k] as string) > 0).map(([k, nome]) => ({ nome, pct: n(composicao[k] as string) })),
          ...composicao.micros.filter((m) => n(m.pct) > 0).map((m) => ({ nome: m.nome, pct: n(m.pct) })),
        ].map((x) => ({ nome: x.nome, kgHa: (kgHa * x.pct) / 100, kg: (kg * x.pct) / 100 }))
      : [];
    return { produto: (f.produto ?? '').trim(), dose: n(f.dose), unidade: f.unidade || 'kg/ha', area, kgHa, kg, preco, custo: kg * preco, custoHa: area > 0 ? (kg * preco) / area : 0, composicao, nutrientes, ...baixar(chave, kg) };
  });
  const somaNutr = new Map<string, number>();
  for (const f of fertilizantes) for (const x of f.nutrientes) somaNutr.set(x.nome, (somaNutr.get(x.nome) ?? 0) + x.kg);
  // inoculação: dose por 50 kg de sementes ou por hectare; consome o estoque de inoculantes
  const inoculantes = (r.inoculacao && r.inoculacao !== 'Sem inoculação' ? listaJSON(r.inoculantes) : []).map((i): PlanoInoculante => {
    const [u, por] = (i.unidade || 'mL/50 kg').split('/');
    const b = baseInsumo(u === 'dose' ? 'dose' : u);
    const porSemente = por === '50 kg';
    const qtd = (porSemente ? (n(i.dose) * kgSementes) / 50 : n(i.dose) * areaCultivares) * b.fator;
    const chave = chaveInsumo(i.produto, b.unidade);
    const item = estoque.get(chave);
    const preco = item?.preco ?? 0;
    return {
      produto: (i.produto ?? '').trim(), microrganismos: i.microrganismos || item?.microrganismos || '', dose: n(i.dose), unidade: i.unidade || 'mL/50 kg', quantidade: qtd, unidadeBase: b.unidade, preco, custo: qtd * preco,
      aviso: porSemente && !(kgSementes > 0) ? 'Informe o PMS das cultivares para calcular os kg de sementes inoculadas.' : '',
      ...baixar(chave, qtd),
    };
  });
  const custos = {
    sementes: cultivares.reduce((a, c) => a + c.custo, 0),
    tratamento: tratamentos.reduce((a, t) => a + t.custo, 0),
    fertilizantes: fertilizantes.reduce((a, f) => a + f.custo, 0),
    inoculantes: inoculantes.reduce((a, i) => a + i.custo, 0),
    total: 0,
    porHa: 0,
  };
  custos.total = custos.sementes + custos.tratamento + custos.fertilizantes + custos.inoculantes;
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
    inoculantes,
    suficiente: [...cultivares, ...fertilizantes, ...inoculantes].every((x) => !x.falta),
  };
}

/** Preço da linha de compra na unidade de controle (kg, L, mil sementes…), usando o peso/quantidade real da embalagem. */
export function precoBaseLinha(l: LinhaCompra): { unidade: string; quantidade: number; preco: number } | null {
  if (!(n(l.quantidade) > 0) || !(n(l.total) > 0)) return null;
  if (l.categoria === 'Sementes') {
    const porEmb = n(l.sementesEmb) || sementesPorEmbalagemPadrao(l.unidade, l.pms, l.cultura);
    if (!(porEmb > 0)) return null;
    const mil = (n(l.quantidade) * porEmb) / 1000;
    return { unidade: 'mil sementes', quantidade: mil, preco: n(l.total) / mil };
  }
  const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
  const q = n(l.quantidade) * b.fator;
  return { unidade: b.unidade, quantidade: q, preco: n(l.total) / q };
}

// ---------------- Aplicações ----------------
export interface ProdutoAplicacao {
  tipoAplicacao: string;
  classe: string;
  produto: string;
  dose: string; // por hectare
  unidade: string;
  preco: string; // R$ por unidade da dose
  precoFonte: string; // 'compra' quando veio de Compra X Preço
  quantidade: string; // total na área
  custo: string;
  reentrada: string; // horas (registros antigos)
  qtdTanque: string; // quantidade colocada em cada tanque (modo por tanque)
  carencia: string; // dias (intervalo de segurança)
}
/** Produtos de uma aplicação. Registros antigos (um produto) viram uma lista de um item. */
export function produtosAplicacao(r: Rec): ProdutoAplicacao[] {
  const vazio = { tipoAplicacao: '', classe: '', produto: '', dose: '', unidade: '', preco: '', precoFonte: '', quantidade: '', custo: '', reentrada: '', carencia: '', qtdTanque: '' };
  if (has(r.produtos)) return listaJSON(r.produtos).map((x) => ({ ...vazio, ...x }));
  if (!has(r.produto) && !has(r.doseNum) && !has(r.sacasCob)) return [];
  const dose = !has(r.doseNum) && has(r.sacasCob) ? String(n(r.sacasCob) * (n(r.pesoCob) || 50)) : (r.doseNum ?? '');
  const unidade = !has(r.doseNum) && has(r.sacasCob) ? 'kg' : r.unidade || 'L';
  return [{ ...vazio, produto: r.produto ?? '', dose, unidade, preco: r.preco ?? '', precoFonte: r.precoFonte ?? '', tipoAplicacao: /aduba/i.test(r.tipo ?? '') ? 'Fertilizantes sólidos' : 'Defensivos agrícolas' }];
}
export interface TalhaoAplicacao {
  talhao: string;
  abrangencia: string; // Área total / Área parcial
  area: number;
}
/** Talhões de uma aplicação (registros antigos: o talhão único). */
export function talhoesAplicacao(r: Rec): TalhaoAplicacao[] {
  if (has(r.talhoes)) return listaJSON(r.talhoes).filter((t) => t.talhao).map((t) => ({ talhao: t.talhao, abrangencia: t.abrangencia || 'Área total', area: n(t.area) }));
  return r.talhao ? [{ talhao: r.talhao, abrangencia: r.abrangencia || 'Área total', area: n(r.area) }] : [];
}
/** A aplicação passou por este talhão? */
export const aplicacaoNoTalhao = (r: Rec, talhao: string) => talhoesAplicacao(r).some((t) => t.talhao === talhao);
/** Fração da aplicação que cabe a um talhão (área do talhão ÷ área total aplicada). */
export function fracaoTalhao(r: Rec, talhao: string) {
  const ts = talhoesAplicacao(r);
  const total = ts.reduce((a, t) => a + t.area, 0);
  const t = ts.find((x) => x.talhao === talhao);
  return t && total ? t.area / total : 0;
}

/** Categoria de custo do produto aplicado (separa os custos por tipo de produto). */
export function categoriaCustoAplicacao(p: Pick<ProdutoAplicacao, 'tipoAplicacao' | 'classe'>): string {
  if (/foliar/i.test(p.tipoAplicacao)) return 'Fertilizantes foliares';
  if (/adjuv/i.test(p.tipoAplicacao) || /adjuv/i.test(p.classe)) return 'Adjuvantes';
  if (/fertiliz/i.test(p.tipoAplicacao)) return 'Fertilizantes';
  if (/biol/i.test(p.tipoAplicacao)) return 'Biológicos';
  if (/corretiv/i.test(p.tipoAplicacao)) return 'Corretivos';
  if (/defensiv/i.test(p.tipoAplicacao)) return ({ Herbicida: 'Herbicidas', Fungicida: 'Fungicidas', Inseticida: 'Inseticidas' } as Record<string, string>)[p.classe] ?? 'Defensivos agrícolas';
  return 'Outros';
}
/** Situação da próxima aplicação prevista: programada, próxima (até 3 dias), hoje ou atrasada. */
export function situacaoProxima(data: string, hoje = today()): { situacao: 'programada' | 'proxima' | 'hoje' | 'atrasada'; dias: number } {
  const dias = daysBetween(hoje, data);
  return { situacao: dias < 0 ? 'atrasada' : dias === 0 ? 'hoje' : dias <= 3 ? 'proxima' : 'programada', dias };
}
export interface ProximaAplicacao {
  id: string;
  talhao: string;
  cultura: string;
  safra: string;
  ultima: Rec;
  data: string;
  situacao: 'programada' | 'proxima' | 'hoje' | 'atrasada';
  dias: number;
}
/**
 * Próximas aplicações: a última entrada de cada talhão e cultura com data prevista.
 * Uma aplicação nova no mesmo talhão e cultura substitui a programação anterior (que passa a "realizada").
 */
export function proximasAplicacoes(db: Db, safra?: string, hoje = today()): ProximaAplicacao[] {
  const ult = new Map<string, Rec>();
  const talhaoDe = new Map<string, string>();
  for (const a of db.aplicacoes ?? []) {
    if (safra && a.safra !== safra) continue;
    for (const tl of talhoesAplicacao(a)) {
      const k = [a.safra, tl.talhao, norm(a.cultura)].join('|');
      const atual = ult.get(k);
      if (!atual || (a.data ?? '') > (atual.data ?? '') || (a.data === atual.data && (a.id ?? '') > (atual.id ?? ''))) {
        ult.set(k, a);
        talhaoDe.set(k, tl.talhao);
      }
    }
  }
  return [...ult.entries()]
    .filter(([, a]) => a.proximaData && a.semProxima !== 'Sem próxima aplicação prevista')
    .map(([k, a]) => ({ id: a.id ?? '', talhao: talhaoDe.get(k) ?? a.talhao, cultura: a.cultura, safra: a.safra, ultima: a, data: a.proximaData!, ...situacaoProxima(a.proximaData!, hoje) }))
    .sort((x, y) => x.data.localeCompare(y.data));
}
/** Intervalos de segurança da aplicação: reentrada (horas) e carência (dias), o maior entre os produtos. */
export function intervalosAplicacao(r: Rec) {
  const ps = produtosAplicacao(r);
  const reentrada = Math.max(0, ...ps.map((p) => n(p.reentrada)));
  const carencia = Math.max(0, ...ps.map((p) => n(p.carencia)));
  return { reentrada, carencia, colheitaLiberada: carencia && r.data ? addDays(r.data, carencia) : '' };
}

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
        if (!(n(t.custo) > 0 && n(p.area) > 0)) return;
        const produto = 'Tratamento de sementes: ' + t.produto;
        if (has(t.precoKg))
          out.push({ ...base, id: `auto-ts-${p.id}-${i}`, categoria: 'Defensivos agrícolas', produto, unidade: 'kg semente', dose: String(n(t.kg) / n(p.area)), area: p.area, preco: t.precoKg });
        else // versão 2: produto baixado pela dose
          out.push({ ...base, id: `auto-ts-${p.id}-${i}`, categoria: 'Defensivos agrícolas', produto, unidade: t.unidadeBase, dose: String(n(t.quantidade) / n(p.area)), area: p.area, preco: t.preco });
      });
      listaJSON(p.inoculantes).forEach((x, i) => {
        if (n(x.custo) > 0 && n(p.area) > 0)
          out.push({ ...base, id: `auto-ino-${p.id}-${i}`, categoria: 'Biológicos', produto: 'Inoculante: ' + x.produto, unidade: x.unidadeBase, dose: String(n(x.quantidade) / n(p.area)), area: p.area, preco: x.preco });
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
    if (!a.safra || !a.cultura) continue;
    const novo = has(a.produtos);
    const ts = talhoesAplicacao(a);
    produtosAplicacao(a).forEach((p, i) => ts.forEach((tl, ti) => {
      if (!(n(p.preco) > 0) || !(n(p.dose) > 0)) return;
      out.push({
        id: (novo ? `auto-apl-${a.id}-${i}` : 'auto-apl-' + a.id) + (ts.length > 1 ? `-t${ti}` : ''),
        auto: '1',
        data: a.data,
        safra: a.safra,
        talhao: tl.talhao,
        cultura: a.cultura,
        fase: /corre[cç][aã]o/i.test(a.tipo ?? '') ? 'Correção do solo' : /desseca/i.test(a.tipo ?? '') ? 'Dessecação pré-plantio' : a.tipo === 'V0' ? 'Plantio' : /^R\d/.test(a.tipo ?? '') ? 'Reprodutivo' : 'Vegetativo',
        categoria: novo ? categoriaCustoAplicacao(p) : (catCompra.get(norm(p.produto)) ?? catAplic[a.tipo] ?? 'Defensivos agrícolas'),
        produto: p.produto,
        unidade: p.unidade,
        dose: p.dose,
        area: String(ts.length > 1 ? tl.area : n(a.area) || tl.area),
        preco: p.preco,
      });
    }));
  }
  // combustível das máquinas usadas em plantios, aplicações e colheitas
  for (const sec of SECOES_OPERACAO)
    for (const r of db[sec] ?? []) {
      if (!r.safra || !r.talhao || !has(r.cultura)) continue;
      const d = dieselOperacao(db, r);
      if (!(d.custo > 0) || !(d.area > 0)) continue;
      const tls = sec === 'aplicacoes' ? talhoesAplicacao(r) : [];
      if (tls.length > 1) {
        for (const [ti, tl] of tls.entries())
          out.push({ id: `auto-diesel-${sec}-${r.id}-t${ti}`, auto: '1', data: r.data, safra: r.safra, talhao: tl.talhao, cultura: r.cultura, fase: 'Vegetativo', categoria: 'Combustível', produto: 'Diesel — aplicação', unidade: 'L', dose: String(d.litros / d.area), area: String(tl.area), preco: String(d.custo / d.litros) });
        continue;
      }
      out.push({ id: `auto-diesel-${sec}-${r.id}`, auto: '1', data: r.data, safra: r.safra, talhao: r.talhao, cultura: r.cultura, fase: sec === 'colheitas' ? 'Colheita' : sec === 'plantios' ? 'Plantio' : 'Vegetativo', categoria: 'Combustível', produto: `Diesel — ${sec === 'plantios' ? 'plantio' : sec === 'colheitas' ? 'colheita' : 'aplicação'}`, unidade: 'L', dose: String(d.litros / d.area), area: String(d.area), preco: String(d.custo / d.litros) });
    }
  // arrendamento: custo da área na safra, na cultura de referência (ou na do plantio)
  // (cada safra do contrato, em cada talhão, na data de início da safra de uso; o pagamento antecipado não muda a safra do custo)
  for (const r of db.arrendamentos ?? []) {
    if (!r.safra) continue;
    const c = custoArrendamento(r, db);
    for (const s of c.porSafra)
      for (const [i, t] of s.talhoes.entries()) {
        const cultura = culturaArrendamento(r, db, t.talhao, s.safra);
        if (!(t.total > 0) || !(t.area > 0) || !cultura) continue;
        out.push({ id: `auto-arr-${r.id}-${s.safra}-${i}`, auto: '1', data: s.safra === r.safra && r.inicio ? r.inicio : inicioDaSafra(s.safra), safra: s.safra, talhao: t.talhao, cultura, fase: 'Plantio', categoria: 'Arrendamento', produto: `Arrendamento — ${r.proprietario ?? ''}`.trim(), unidade: 'ha', dose: '1', area: String(t.area), preco: String(t.total / t.area) });
      }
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


// ---------------- Pecuária: GMD por período e resumo por lote ----------------
export interface PeriodoGMD {
  inicio: string;
  fim: string;
  pesoInicial: number;
  pesoFinal: number;
  dias: number;
  ganho: number;
  gmd: number | null;
}
/** Pontos de peso do animal: peso de entrada (com data) e as pesagens, em ordem. */
export function pontosPeso(db: Db, a: Rec): { data: string; peso: number }[] {
  const pes = (db.pesagens ?? []).filter((p) => p.animal === a.id && p.data && n(p.peso) > 0).sort((x, y) => x.data.localeCompare(y.data));
  const pts = pes.map((p) => ({ data: p.data, peso: n(p.peso) }));
  const inicio = a.chegada || a.nascimento;
  if (n(a.pesoInicial) > 0 && inicio && (!pts.length || inicio < pts[0].data)) pts.unshift({ data: inicio, peso: n(a.pesoInicial) });
  return pts;
}
/** GMD entre pesagens consecutivas. */
export function gmdPeriodos(db: Db, a: Rec): PeriodoGMD[] {
  const pts = pontosPeso(db, a);
  return pts.slice(1).map((p, i) => {
    const ant = pts[i];
    const dias = daysBetween(ant.data, p.data);
    const ganho = p.peso - ant.peso;
    return { inicio: ant.data, fim: p.data, pesoInicial: ant.peso, pesoFinal: p.peso, dias, ganho, gmd: dias > 0 ? ganho / dias : null };
  });
}
/** GMD do animal num intervalo de datas (primeira e última pesagem dentro dele); null sem duas pesagens válidas. */
export function gmdNoPeriodo(db: Db, a: Rec, ini?: string, fim?: string): PeriodoGMD | null {
  const pts = pontosPeso(db, a).filter((p) => (!ini || p.data >= ini) && (!fim || p.data <= fim));
  if (pts.length < 2) return null;
  const f = pts[0];
  const l = pts[pts.length - 1];
  const dias = daysBetween(f.data, l.data);
  if (dias <= 0) return null;
  return { inicio: f.data, fim: l.data, pesoInicial: f.peso, pesoFinal: l.peso, dias, ganho: l.peso - f.peso, gmd: (l.peso - f.peso) / dias };
}
export const nomeLote = (a: Rec) => a.lote?.trim() || 'Sem lote';
export interface ResumoLote {
  nome: string;
  animais: Rec[];
  ativos: Rec[];
  cabecas: number;
  categorias: { nome: string; cabecas: number }[];
  pesoMedio: number;
  pesoTotal: number;
  gmdMedio: number | null;
  comGmd: number; // animais com pesagens válidas no período
  valorEstimado: number;
  custo: number;
}
/** Resumo do lote: só animais ativos entram em cabeças, pesos, GMD e valor. O GMD médio usa apenas animais com pesagens válidas no período. */
export function resumoLote(db: Db, nome: string, precoKg = 0, ini?: string, fim?: string): ResumoLote {
  const animais = (db.rebanho ?? []).filter((a) => nomeLote(a) === nome);
  const ativos = animais.filter((a) => a.situacao === 'Ativo');
  const cab = (a: Rec) => n(a.quantidade) || 1;
  const cabecas = ativos.reduce((s, a) => s + cab(a), 0);
  const pesoTotal = ativos.reduce((s, a) => s + animalMetrics(db, a).pesoAtual * cab(a), 0);
  const gmds = ativos.map((a) => ({ a, g: gmdNoPeriodo(db, a, ini, fim) })).filter((x) => x.g && x.g.gmd !== null);
  const pesoGmd = gmds.reduce((s, x) => s + cab(x.a), 0);
  const cats = new Map<string, number>();
  for (const a of ativos) cats.set(a.finalidade || 'Sem categoria', (cats.get(a.finalidade || 'Sem categoria') ?? 0) + cab(a));
  const custoAnimais = animais.reduce((s, a) => s + animalMetrics(db, a).custoTotal, 0);
  const custoLote = (db.alimentacao ?? []).filter((x) => !x.animal && x.lote?.trim() === nome).reduce((s, x) => s + n(x.kg) * n(x.preco), 0);
  return {
    nome,
    animais,
    ativos,
    cabecas,
    categorias: [...cats].map(([nome, cabecas]) => ({ nome, cabecas })),
    pesoMedio: cabecas ? pesoTotal / cabecas : 0,
    pesoTotal,
    gmdMedio: pesoGmd ? gmds.reduce((s, x) => s + x.g!.gmd! * cab(x.a), 0) / pesoGmd : null,
    comGmd: gmds.length,
    valorEstimado: pesoTotal * precoKg,
    custo: custoAnimais + custoLote,
  };
}
export const nomesLotes = (db: Db) => [...new Set((db.rebanho ?? []).map(nomeLote))].sort((a, b) => (a === 'Sem lote' ? 1 : b === 'Sem lote' ? -1 : a.localeCompare(b, 'pt-BR', { numeric: true })));

// ---------------- Silagem e estoque de alimentos ----------------
export const isSilagem = (cultura?: string) => /silagem/i.test(cultura ?? '');
export const PRODUTO_SILAGEM = 'Silagem de milho';
export interface SilagemGrupo {
  safra: string;
  talhao: string;
  cultura: string;
  area: number;
  kgMV: number;
  tMVha: number;
  ms: number; // % ponderada
  tMS: number;
  tMSha: number;
  custo: number;
  custoHa: number;
  custoTMV: number;
  custoTMS: number;
}
/** Produção de silagem por safra e talhão: matéria verde, matéria seca e custos de produção. */
export function silagens(db: Db): SilagemGrupo[] {
  const custos = allCosts(db);
  return harvestGroups((db.colheitas ?? []).filter((c) => isSilagem(c.cultura))).map((g) => {
    const cargas = (db.colheitas ?? []).filter((c) => isSilagem(c.cultura) && c.safra === g.safra && c.talhao === g.talhao);
    const comMs = cargas.filter((c) => n(c.ms) > 0);
    const kgMs = comMs.reduce((s, c) => s + n(c.kg), 0);
    const ms = kgMs ? comMs.reduce((s, c) => s + n(c.ms) * n(c.kg), 0) / kgMs : 0;
    const tMV = g.kg / 1000;
    const tMS = (tMV * ms) / 100;
    const custo = custos.filter((c) => c.safra === g.safra && c.talhao === g.talhao && isSilagem(c.cultura)).reduce((s, c) => s + custoTotal(c), 0);
    return {
      safra: g.safra, talhao: g.talhao, cultura: g.cultura, area: g.area, kgMV: g.kg, tMVha: g.area ? tMV / g.area : 0, ms, tMS, tMSha: g.area ? tMS / g.area : 0,
      custo, custoHa: g.area ? custo / g.area : 0, custoTMV: tMV ? custo / tMV : 0, custoTMS: tMS ? custo / tMS : 0,
    };
  });
}
export interface SaldoAlimento {
  produto: string;
  entrada: number; // kg
  consumo: number;
  perdas: number;
  saldo: number;
  custoKg: number;
  perdasPorEtapa: Record<string, number>;
}
/** Estoque de alimentos (kg): forragens produzidas/compradas e silagem colhida − consumo dos lotes − perdas. */
export function estoqueAlimentos(db: Db, ignorar?: string): SaldoAlimento[] {
  const m = new Map<string, SaldoAlimento & { valor: number }>();
  const item = (p: string) => {
    const k = norm(p);
    if (!m.has(k)) m.set(k, { produto: p.trim(), entrada: 0, consumo: 0, perdas: 0, saldo: 0, custoKg: 0, valor: 0, perdasPorEtapa: {} });
    return m.get(k)!;
  };
  for (const f of db.forragens ?? []) if (has(f.produto) && n(f.kg) > 0) { const e = item(f.produto); e.entrada += n(f.kg); e.valor += custoForragem(f); }
  for (const s of silagens(db)) { const e = item(PRODUTO_SILAGEM); e.entrada += s.kgMV; e.valor += s.custo; }
  for (const c of [...(db.alimentacao ?? []), ...(db.tratoLeite ?? [])]) if (c.id !== ignorar && has(c.produto) && m.has(norm(c.produto))) item(c.produto).consumo += n(c.kg);
  for (const p of db.perdasAlimento ?? []) if (p.id !== ignorar && has(p.produto) && m.has(norm(p.produto))) { const e = item(p.produto); e.perdas += n(p.kg); e.perdasPorEtapa[p.etapa ?? 'Outras'] = (e.perdasPorEtapa[p.etapa ?? 'Outras'] ?? 0) + n(p.kg); }
  return [...m.values()].map(({ valor, ...e }) => ({ ...e, saldo: e.entrada - e.consumo - e.perdas, custoKg: e.entrada ? valor / e.entrada : 0 })).sort((a, b) => a.produto.localeCompare(b.produto, 'pt-BR'));
}


// ---------------- Máquinas e diesel nas operações ----------------
export interface MaquinaOp {
  maquina: string; // id (trator, colheitadeira, autopropelido…)
  implemento: string; // id (plantadeira, pulverizador de arrasto/três pontos…)
  litros: string; // diesel consumido pela máquina motorizada
  tipoDiesel: string; // S10 / S500
}
export const maquinasDaOperacao = (r: Rec): MaquinaOp[] => listaJSON(r.maquinasOp).map((x) => ({ maquina: x.maquina ?? '', implemento: x.implemento ?? '', litros: x.litros ?? '', tipoDiesel: x.tipoDiesel || 'S10' }));
/** Preço médio do diesel (R$/L) nas compras: mesma safra e tipo quando houver, senão todas. */
export function precoDiesel(db: Db, safra?: string, tipo?: string): number {
  const compras = db.diesel ?? [];
  for (const f of [(r: Rec) => r.safra === safra && r.tipo === tipo, (r: Rec) => r.safra === safra, (r: Rec) => r.tipo === tipo, () => true]) {
    const xs = compras.filter(f);
    const l = sum(xs, 'litros');
    if (l > 0) return xs.reduce((a, r) => a + n(r.litros) * n(r.preco), 0) / l;
  }
  return 0;
}
/** Área da operação: a informada no registro ou a do talhão. */
const areaOperacao = (db: Db, r: Rec) => n(r.area) || n((db.areas ?? []).find((a) => a.id === r.talhao)?.area);
export function dieselOperacao(db: Db, r: Rec) {
  const linhas = maquinasDaOperacao(r);
  const litros = linhas.reduce((a, m) => a + n(m.litros), 0);
  const custo = linhas.reduce((a, m) => a + n(m.litros) * precoDiesel(db, r.safra, m.tipoDiesel), 0);
  const area = areaOperacao(db, r);
  return { litros, custo, litrosHa: area ? litros / area : 0, custoHa: area ? custo / area : 0, area };
}
export const SECOES_OPERACAO = ['plantios', 'aplicacoes', 'colheitas'] as const;
/** Uso de cada máquina nas operações (histórico e consumo). */
export function usosDeMaquinas(db: Db) {
  const out: { maquina: string; implemento: string; data: string; secao: string; operacao: string; talhao: string; litros: number; id: string }[] = [];
  for (const sec of SECOES_OPERACAO)
    for (const r of db[sec] ?? [])
      for (const m of maquinasDaOperacao(r))
        out.push({ maquina: m.maquina, implemento: m.implemento, data: r.data, secao: sec, operacao: sec === 'plantios' ? 'Plantio' : sec === 'colheitas' ? 'Colheita' : `Aplicação · ${r.tipo ?? ''}`, talhao: r.talhao, litros: n(m.litros), id: r.id ?? '' });
  return out.sort((a, b) => b.data.localeCompare(a.data));
}

// ---------------- Aplicação por tanque ----------------
/** Plano de tanques: hectares por tanque, tanques cheios e o último tanque (parcial). */
export function planoTanques(r: Rec) {
  const calda = n(r.calda);
  const tanque = n(r.tanque);
  const area = n(r.area);
  if (!(calda > 0) || !(tanque > 0)) return null;
  const haPorTanque = tanque / calda;
  const cheios = area ? Math.floor(area / haPorTanque + 1e-9) : 0;
  const resto = area ? area - cheios * haPorTanque : 0;
  return {
    haPorTanque,
    tanques: area ? Math.ceil(area / haPorTanque - 1e-9) : 0,
    cheios,
    ultimoHa: resto > 1e-6 ? resto : 0,
    ultimoCalda: resto > 1e-6 ? resto * calda : 0,
    caldaTotal: area * calda,
  };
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
  const ops = SECOES_OPERACAO.flatMap((sec) => (db[sec] ?? []).flatMap((r) => maquinasDaOperacao(r).filter((m) => n(m.litros) > 0).map((m) => ({ safra: r.safra, tipo: m.tipoDiesel, litros: m.litros }) as Rec)));
  for (const r of [...(db.diesel ?? []), ...(db.abastecimentos ?? []), ...ops]) keys.add(`${r.safra}|${r.tipo}`);
  return [...keys].sort().map((k) => {
    const [safra, tipo] = k.split('|');
    const compras = (db.diesel ?? []).filter((r) => r.safra === safra && r.tipo === tipo);
    const usos = [...(db.abastecimentos ?? []), ...ops].filter((r) => r.safra === safra && r.tipo === tipo);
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
  /** Pastagem (atividade pecuária): sem sacas, preço da saca nem custo por saca. */
  pastagem: boolean;
  /** Custos de implantação (fase de plantio) e de manutenção (demais). */
  implantacao: number;
  manutencao: number;
}
/**
 * Custos de produção (custos detalhados + automáticos de plantios e aplicações) cruzados com a colheita,
 * por safra, talhão e cultura. A receita usa o preço da saca informado por cultura.
 * O financeiro não entra aqui: as mesmas despesas seriam contadas duas vezes.
 */
type GrupoRef = Rec | HarvestGroup;
export function results(db: Db, precoSaca: (cultura: string, safra: string) => number = () => 0): ResultRow[] {
  const chave = (r: GrupoRef) => [r.safra, r.talhao, norm(r.cultura)].join('|');
  const grupos = new Map<string, { safra: string; talhao: string; cultura: string; custo: number; implantacao: number; area: number; kg: number; colhido: boolean }>();
  const grupo = (r: GrupoRef) => {
    const k = chave(r);
    if (!grupos.has(k)) grupos.set(k, { safra: r.safra ?? '', talhao: r.talhao ?? '', cultura: (r.cultura ?? '').trim(), custo: 0, implantacao: 0, area: 0, kg: 0, colhido: false });
    return grupos.get(k)!;
  };
  // silagem tem resultados próprios (toneladas de matéria verde e seca), fora das sacas
  for (const h of harvestGroups((db.colheitas ?? []).filter((c) => !isSilagem(c.cultura)))) {
    const g = grupo(h);
    g.kg += h.kg;
    g.area = Math.max(g.area, h.area);
    g.colhido = true;
  }
  for (const c of allCosts(db))
    if (c.safra && c.talhao && has(c.cultura) && !isSilagem(c.cultura)) {
      const g = grupo(c);
      g.custo += custoTotal(c);
      if (c.fase === 'Plantio' && c.categoria !== 'Arrendamento') g.implantacao += custoTotal(c);
    }
  const usoPastagem = new Set((db.areas ?? []).filter(talhaoPastagem).map((a) => a.id));
  for (const p of db.plantios ?? []) if (grupos.has(chave(p))) { const g = grupos.get(chave(p))!; if (!g.colhido) g.area = Math.max(g.area, n(p.area)); }
  const areaTalhao = new Map((db.areas ?? []).map((a) => [a.id, n(a.area)]));
  return [...grupos.values()]
    .map((g) => {
      const area = g.area || areaTalhao.get(g.talhao) || 0;
      const pastagem = isPastagem(g.cultura) || usoPastagem.has(g.talhao);
      const sc = pastagem ? 0 : sacas(g.kg);
      const preco = pastagem ? 0 : precoSaca(g.cultura, g.safra);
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
        pastagem,
        implantacao: g.implantacao,
        manutencao: g.custo - g.implantacao,
      };
    })
    .sort((a, b) => b.safra.localeCompare(a.safra) || a.cultura.localeCompare(b.cultura, 'pt-BR'));
}
/** Ponto de equilíbrio em sc/ha. */
/** Cultura de pastagem (forrageira de pastejo): não é grão, não tem saca nem custo por saca. */
export const isPastagem = (cultura?: string) => /pastag|pastejo|pastoreio|azev[ée]m|tifton|braqui|brachi|capim|forrageir|milheto|sudão|trevo|cornich|pensacola|jiggs|aruana/i.test(cultura ?? '');
/** Talhão de pastagem pelo uso cadastrado. */
export const talhaoPastagem = (t?: Rec) => t?.uso === 'Pastagem';
export const breakEven = (custoHa: number, precoSaca: number) => (precoSaca > 0 ? custoHa / precoSaca : 0);

// ---------------- Financeiro integrado ----------------
/** Natureza do lançamento: produção/operação, investimento em bens ou receita passiva. */
export function naturezaFinanceira(r: Rec): string {
  if (r.categoria === 'Receitas passivas' || (r.origem ?? '').startsWith('receitas:')) return 'Receita passiva';
  if (r.categoria === 'Financiamentos e empréstimos' || (r.origem ?? '').startsWith('financiamentos:')) return 'Financiamento';
  if (CATEGORIAS_INVESTIMENTO.includes(r.categoria ?? '') || /^patrimonio-/.test(r.origem ?? '')) return 'Investimento';
  return 'Operacional';
}
/** Categoria padronizada: "compra de diesel e LUBRIFICANTES" vira a da lista. */
export function categoriaFinanceiraPadrao(c?: string) {
  const t = (c ?? '').trim().replace(/\s+/g, ' ');
  return CATEGORIAS_FINANCEIRO.find((x) => semAcento(x) === semAcento(t)) ?? t;
}
const CATEGORIA_BEM: Record<string, string> = {
  'Terras e propriedades rurais': 'Compra e venda de imóveis e terras',
  'Casas e imóveis': 'Compra e venda de imóveis e terras',
  'Galpões e benfeitorias': 'Compra e venda de imóveis e terras',
  'Silos e armazéns': 'Compra e venda de imóveis e terras',
  'Carros, caminhonetes e caminhões': 'Compra e venda de maquinários e implementos',
  'Tratores, colheitadeiras e pulverizadores': 'Compra e venda de maquinários e implementos',
  'Implementos agrícolas': 'Compra e venda de maquinários e implementos',
  'Equipamentos e ferramentas': 'Compra e venda de maquinários e implementos',
  Rebanhos: 'Compra e venda de gado',
};
export interface LancamentoOrigem {
  origem: string;
  tipo: 'Receita' | 'Despesa';
  categoria: string;
  descricao: string;
  valor: number;
  data: string;
  safra: string;
  atividade: string;
  cultura: string;
  /** Situação inicial: depois o produtor marca pagamentos e recebimentos no financeiro. */
  status: 'Realizado' | 'Pendente';
  /** Parcelas: a situação vem sempre da origem (pagar no financeiro marca a parcela). */
  travarSituacao?: boolean;
  vencimento?: string;
}
/** Prefixos de origem que cada módulo gera no financeiro. */
export const ORIGENS_DO_MODULO: Record<string, string[]> = {
  precos: ['precos'],
  vendasLeite: ['vendasLeite'],
  graos: ['graos'],
  diesel: ['diesel'],
  manutencoes: ['manutencoes'],
  rebanho: ['rebanho-compra', 'rebanho-venda'],
  patrimonio: ['patrimonio-compra', 'patrimonio-venda'],
  financiamentos: ['financiamentos'],
  arrendamentos: ['arrendamentos'],
};
/** O lançamento pertence ao registro de origem (`prefixo:id` ou, nas parcelas, `prefixo:id:parcela`). */
export const origemDoRegistro = (origem: string | undefined, prefixo: string, id: string) => !!origem && (origem === `${prefixo}:${id}` || origem.startsWith(`${prefixo}:${id}:`));
const ATIVIDADE_FINANCIAMENTO: Record<string, string> = { 'Custeio agrícola': 'Agricultura', 'Custeio pecuário': 'Pecuária' };
/**
 * Lançamentos financeiros que um registro de compra/venda deve ter. A compra de insumos entra aqui;
 * o consumo nos talhões não (vai para custos/resultados), evitando contar duas vezes.
 */
export function lancamentosDe(section: string, r: Rec, db: Db): LancamentoOrigem[] {
  const id = r.id ?? '';
  const base = { safra: r.safra ?? '', cultura: '', status: 'Realizado' as const };
  const nomeMaq = (x?: string) => (db.maquinas ?? []).find((m) => m.id === x)?.nome ?? '';
  switch (section) {
    case 'precos': {
      const valor = n(r.valor) || round(itensCompra(r).reduce((x, i) => x + n(i.total), 0), 2);
      if ((r.tipo || 'Compra') !== 'Compra' || !(valor > 0)) return [];
      return [{ ...base, origem: `precos:${id}`, tipo: 'Despesa', categoria: 'Compra de sementes, fertilizantes e defensivos', valor, data: r.data, atividade: 'Agricultura', cultura: culturaPadrao(r.cultura),
        descricao: [`Compra de ${(categoriaCompra(r) || 'insumos').toLowerCase()}`, r.fornecedor, (() => { const ns = [...new Set(itensCompra(r).map((i) => i.nota || r.nota).filter(Boolean))]; return ns.length ? 'NF ' + ns.join(', ') : ''; })()].filter(Boolean).join(' · ') }];
    }
    case 'vendasLeite':
      if (!(n(r.valor) > 0)) return [];
      return [{ ...base, safra: safraDaData(r.data), origem: `vendasLeite:${id}`, tipo: 'Receita', categoria: 'Venda de leite', valor: n(r.valor), data: r.data, atividade: 'Leite',
        descricao: [`Leite ${r.referencia ?? ''}`.trim(), r.laticinio, `${fmt(n(r.litros), 0)} L`].filter(Boolean).join(' · '), status: r.status === 'A receber' ? 'Pendente' : 'Realizado' }];
    case 'graos': {
      if (!(n(r.preco) > 0) || !['Contratado', 'Entregue'].includes(r.status ?? '')) return [];
      return [{ ...base, origem: `graos:${id}`, tipo: 'Receita', categoria: 'Venda de soja, milho, trigo e outras culturas', valor: round(sacas(n(r.kg)) * n(r.preco), 2), data: r.data, atividade: 'Agricultura',
        cultura: culturaPadrao(r.cultura), descricao: [`Venda de ${culturaPadrao(r.cultura) || 'grãos'}`, r.comprador].filter(Boolean).join(' · '), status: r.status === 'Entregue' ? 'Realizado' : 'Pendente' }];
    }
    case 'diesel':
      if (!(n(r.litros) * n(r.preco) > 0)) return [];
      return [{ ...base, origem: `diesel:${id}`, tipo: 'Despesa', categoria: 'Compra de diesel e lubrificantes', valor: round(n(r.litros) * n(r.preco), 2), data: r.data, atividade: 'Geral',
        descricao: [`Diesel ${r.tipo ?? ''} ${fmt(n(r.litros), 0)} L`.trim(), r.posto, r.nota ? 'NF ' + r.nota : ''].filter(Boolean).join(' · ') }];
    case 'manutencoes':
      if (!(n(r.custo) > 0)) return [];
      return [{ ...base, origem: `manutencoes:${id}`, tipo: 'Despesa', categoria: 'Manutenção de maquinários', valor: n(r.custo), data: r.data, safra: safraDaData(r.data), atividade: 'Geral',
        descricao: [r.tipo || 'Manutenção', nomeMaq(r.maquina)].filter(Boolean).join(' · ') }];
    case 'rebanho': {
      const out: LancamentoOrigem[] = [];
      if (n(r.compra) > 0 && r.origem !== 'Própria propriedade') {
        const data = r.chegada || r.nascimento || '';
        if (data) out.push({ ...base, origem: `rebanho-compra:${id}`, tipo: 'Despesa', categoria: 'Compra e venda de gado', valor: n(r.compra), data, safra: safraDaData(data), atividade: 'Pecuária', descricao: `Compra de ${r.idAnimal}${r.lote ? ' · ' + r.lote : ''}` });
      }
      if (r.situacao === 'Vendido' && n(r.venda) > 0 && r.saida)
        out.push({ ...base, origem: `rebanho-venda:${id}`, tipo: 'Receita', categoria: 'Compra e venda de gado', valor: n(r.venda), data: r.saida, safra: safraDaData(r.saida), atividade: 'Pecuária', descricao: `Venda de ${r.idAnimal}${r.lote ? ' · ' + r.lote : ''}` });
      return out;
    }
    case 'financiamentos': {
      const ps = parcelasDe(r);
      const N = Math.max(ps.length, totalParcelas(r));
      const atividade = ATIVIDADE_FINANCIAMENTO[r.categoria ?? ''] ?? 'Geral';
      const nome = [r.instituicao, r.contrato ? 'contrato ' + r.contrato : ''].filter(Boolean).join(' · ');
      const out: LancamentoOrigem[] = ps
        .filter((p) => p.vencimento && valorParcela(p) > 0)
        .map((p) => ({ ...base, safra: '', origem: `financiamentos:${id}:${p.n}`, tipo: 'Despesa', categoria: 'Financiamentos e empréstimos', atividade,
          valor: round(p.situacao === 'Paga' ? valorPagoParcela(p) : valorParcela(p), 2), data: p.situacao === 'Paga' ? p.dataPagamento || p.vencimento : p.vencimento, vencimento: p.vencimento,
          descricao: `Parcela ${p.n}/${N} · ${nome}`, status: p.situacao === 'Paga' ? 'Realizado' : 'Pendente', travarSituacao: true }));
      antecipacoesDe(r).forEach((x, i) => {
        if (x.data && n(x.valor) > 0)
          out.push({ ...base, safra: '', origem: `financiamentos:${id}:a${i + 1}`, tipo: 'Despesa', categoria: 'Financiamentos e empréstimos', atividade, valor: round(n(x.valor), 2), data: x.data, descricao: `Amortização antecipada · ${nome}`, status: 'Realizado', travarSituacao: true });
      });
      return out;
    }
    case 'arrendamentos': {
      // só o que é pago em dinheiro sai do caixa, na data efetiva do pagamento; a safra é a de uso da área
      const ps = parcelasDe(r);
      const geradas = ps.filter((p) => !p.avulsa).length;
      const talhoes = talhoesArrendamento(r, db).map((t) => (db.areas ?? []).find((a) => a.id === t.talhao)?.nome).filter(Boolean).join(', ');
      return ps
        .filter((p) => formaParcela(r, p) === 'Dinheiro' && p.vencimento && valorParcela(p) > 0)
        .map((p) => {
          const safra = p.safra || r.safra || '';
          const cultura = culturaArrendamento(r, db, talhaoDaSafra(db, r.talhao ?? '', safra), safra);
          const rotulo = p.avulsa ? 'pagamento antecipado' : geradas > 1 ? `parcela ${p.n}/${geradas}` : '';
          return { ...base, safra, origem: `arrendamentos:${id}:${p.n}`, tipo: 'Despesa' as const, categoria: 'Arrendamentos', atividade: 'Agricultura', cultura: culturaPadrao(cultura),
            valor: round(p.situacao === 'Paga' ? valorPagoParcela(p) : valorParcela(p), 2), data: p.situacao === 'Paga' ? p.dataPagamento || p.vencimento : p.vencimento, vencimento: p.vencimento,
            descricao: [`Arrendamento safra ${safra}`, rotulo, pagaAntecipada(p) ? 'pago antecipadamente' : '', talhoes, r.proprietario].filter(Boolean).join(' · '), status: p.situacao === 'Paga' ? ('Realizado' as const) : ('Pendente' as const), travarSituacao: true };
        });
    }
    case 'patrimonio': {
      if (r.tipo === 'Dívida') return [];
      const out: LancamentoOrigem[] = [];
      const categoria = CATEGORIA_BEM[r.categoria ?? ''] ?? 'Outras receitas e despesas';
      if (r.lancarCompra === 'Sim' && n(r.valorAquisicao) > 0 && r.dataCompra)
        out.push({ ...base, origem: `patrimonio-compra:${id}`, tipo: 'Despesa', categoria, valor: n(r.valorAquisicao), data: r.dataCompra, safra: '', atividade: 'Geral', descricao: `Compra de ${r.nome}` });
      if (r.situacao === 'Vendido' && n(r.valorVenda) > 0 && r.dataVenda)
        out.push({ ...base, origem: `patrimonio-venda:${id}`, tipo: 'Receita', categoria, valor: n(r.valorVenda), data: r.dataVenda, safra: '', atividade: 'Geral', descricao: `Venda de ${r.nome}` });
      return out;
    }
  }
  return [];
}
/** Compras e vendas que ainda não têm lançamento no financeiro (ex.: cadastradas antes da integração). */
export function lancamentosPendentes(db: Db): LancamentoOrigem[] {
  const existentes = new Set((db.financeiro ?? []).map((f) => f.origem).filter(Boolean));
  return Object.keys(ORIGENS_DO_MODULO).flatMap((sec) => (db[sec] ?? []).flatMap((r) => lancamentosDe(sec, r, db))).filter((l) => !existentes.has(l.origem));
}
/** Converte o lançamento de origem num registro do financeiro. */
export const registroFinanceiro = (l: LancamentoOrigem): Rec => ({
  origem: l.origem,
  tipo: l.tipo,
  categoria: l.categoria,
  descricao: l.descricao,
  valor: String(l.valor),
  atividade: l.atividade,
  safra: l.safra,
  cultura: l.cultura,
  status: l.status,
  ...(l.status === 'Realizado' ? { data: l.data } : { vencimento: l.data }),
  ...(l.vencimento ? { vencimento: l.vencimento } : {}),
});

/** Entradas e saídas por mês: realizadas (data de pagamento) e previstas (vencimento das pendentes). */
export function fluxoDeCaixa(rows: Rec[]) {
  const m = new Map<string, { mes: string; receitas: number; despesas: number; aReceber: number; aPagar: number }>();
  const mes = (d: string) => {
    const k = d.slice(0, 7);
    if (!m.has(k)) m.set(k, { mes: k, receitas: 0, despesas: 0, aReceber: 0, aPagar: 0 });
    return m.get(k)!;
  };
  for (const r of rows) {
    const v = n(r.valor);
    if (r.status === 'Realizado' && r.data) mes(r.data)[r.tipo === 'Receita' ? 'receitas' : 'despesas'] += v;
    if (r.status === 'Pendente' && r.vencimento) mes(r.vencimento)[r.tipo === 'Receita' ? 'aReceber' : 'aPagar'] += v;
  }
  let acumulado = 0;
  return [...m.values()]
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map((x) => {
      acumulado += x.receitas - x.despesas;
      return { ...x, saldo: x.receitas - x.despesas, acumulado };
    });
}
/** Receitas e despesas realizadas agrupadas por uma chave (categoria, safra, natureza). */
export function somaFinanceira(rows: Rec[], chave: (r: Rec) => string) {
  const m = new Map<string, { chave: string; receitas: number; despesas: number }>();
  for (const r of rows) {
    if (r.status !== 'Realizado') continue;
    const k = chave(r) || '—';
    if (!m.has(k)) m.set(k, { chave: k, receitas: 0, despesas: 0 });
    m.get(k)![r.tipo === 'Receita' ? 'receitas' : 'despesas'] += n(r.valor);
  }
  return [...m.values()].map((x) => ({ ...x, saldo: x.receitas - x.despesas })).sort((a, b) => b.receitas + b.despesas - (a.receitas + a.despesas));
}

// ---------------- Patrimônio ----------------
export const anosEntre = (a: string, b: string) => Math.max(0, daysBetween(a, b) / 365.25);
/** Valor estimado do bem hoje: depreciação linear (mínimo 10% residual) ou valorização composta, a partir da compra. */
export function valorEstimado(r: Rec, hoje = today()) {
  const base = n(r.valorAquisicao);
  if (!(base > 0) || !r.dataCompra) return null;
  const anos = anosEntre(r.dataCompra, hoje);
  if (VALORIZA.includes(r.categoria ?? '')) return base * (1 + n(r.valorizacao) / 100) ** anos;
  const taxa = has(r.depreciacao) ? n(r.depreciacao) : (DEPRECIACAO_PADRAO[r.categoria ?? ''] ?? 10);
  return Math.max(base * 0.1, base * (1 - (taxa / 100) * anos));
}
export const bemAtivo = (r: Rec) => r.tipo !== 'Dívida' && (r.situacao ?? 'Ativo') === 'Ativo';
export function resumoPatrimonio(rows: Rec[]) {
  const bens = rows.filter(bemAtivo);
  const dividas = rows.filter((r) => r.tipo === 'Dívida');
  const porCategoria = new Map<string, { categoria: string; qtd: number; aquisicao: number; mercado: number; estimado: number }>();
  for (const b of bens) {
    const k = b.categoria || 'Outros bens';
    if (!porCategoria.has(k)) porCategoria.set(k, { categoria: k, qtd: 0, aquisicao: 0, mercado: 0, estimado: 0 });
    const g = porCategoria.get(k)!;
    g.qtd++;
    g.aquisicao += n(b.valorAquisicao);
    g.mercado += n(b.valor);
    g.estimado += valorEstimado(b) ?? n(b.valor);
  }
  const totalBens = sum(bens, 'valor');
  const totalDividas = sum(dividas, 'valor');
  return { totalBens, totalDividas, liquido: totalBens - totalDividas, porCategoria: [...porCategoria.values()].sort((a, b) => b.mercado - a.mercado) };
}

// ---------------- Receitas passivas ----------------
const MESES_PERIODO: Record<string, number> = { Mensal: 1, Bimestral: 2, Trimestral: 3, Semestral: 6, Anual: 12 };
export const mesesDoPeriodo = (p?: string) => MESES_PERIODO[p ?? ''] ?? 1;
export function somarMeses(iso: string, meses: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}
export interface MarcoReceita {
  desde: string;
  valor: string;
  evento?: string; // 'Reajuste' | 'Suspensa' | 'Reativada'
}
/** Valor vigente numa data (0 se suspensa). */
export function valorReceitaEm(r: Rec, data: string): number {
  const hist = (listaJSON(r.historico) as unknown as MarcoReceita[]).filter((h) => h.desde <= data).sort((a, b) => a.desde.localeCompare(b.desde));
  const ultimo = hist.at(-1);
  if (!ultimo) return n(r.valor);
  return ultimo.evento === 'Suspensa' ? 0 : n(ultimo.valor);
}
/** Datas previstas de recebimento até `ate`, com o valor vigente (pula períodos suspensos e o que passa do encerramento). */
export function ocorrenciasReceita(r: Rec, ate: string): { data: string; valor: number }[] {
  if (!r.inicio) return [];
  const passo = mesesDoPeriodo(r.periodicidade);
  const term = terminoReceita(r);
  let fim = r.situacao === 'Encerrada' && r.fim ? r.fim : ate;
  if (term && term < fim) fim = term;
  const out: { data: string; valor: number }[] = [];
  for (let i = 0; i < 600; i++) {
    const d = somarMeses(r.inicio, i * passo);
    if (d > fim || d > ate) break;
    const v = valorReceitaEm(r, d);
    if (v > 0 && !(r.situacao === 'Suspensa' && d > (suspensaDesde(r) ?? '9999'))) out.push({ data: d, valor: v });
  }
  return out;
}
/** Último dia do contrato de prazo determinado (início + duração − 1 dia); null no prazo indeterminado. */
export function terminoReceita(r: Rec): string | null {
  if (r.prazo !== 'Determinado' || !r.inicio || !(n(r.duracaoAnos) > 0)) return null;
  return addDays(somarMeses(r.inicio, Math.round(n(r.duracaoAnos) * 12)), -1);
}
/** Recebimentos confirmados no financeiro (origem receitas:id:data). */
export const recebimentosReceita = (r: Rec, db: Db) => (db.financeiro ?? []).filter((f) => (f.origem ?? '').startsWith(`receitas:${r.id}:`) && f.status === 'Realizado');
/**
 * Resumo do contrato: no prazo determinado, o previsto vai até o término; no indeterminado, até hoje + 12 meses.
 * Reajustes valem a partir da data informada, sem alterar o que já foi previsto ou recebido antes.
 */
export function resumoReceita(r: Rec, db: Db, hoje = today()) {
  const termino = terminoReceita(r);
  const ate = termino ?? somarMeses(hoje, 12);
  const ocs = ocorrenciasReceita(r, ate);
  const previsto = ocs.reduce((a, o) => a + o.valor, 0);
  const recebido = recebimentosReceita(r, db).reduce((a, f) => a + n(f.valor), 0);
  const conf = new Set(recebimentosReceita(r, db).map((f) => f.origem));
  const atrasados = ocs.filter((o) => o.data < hoje && !conf.has(chaveRecebimento(r, o.data)));
  const proximo = ocs.find((o) => o.data >= hoje && !conf.has(chaveRecebimento(r, o.data)));
  return { termino, ate, previsto, recebido, pendente: Math.max(0, previsto - recebido), num: ocs.length, atrasados, proximo, encerradoPeloPrazo: !!termino && termino < hoje };
}
const suspensaDesde = (r: Rec) => (listaJSON(r.historico) as unknown as MarcoReceita[]).filter((h) => h.evento === 'Suspensa').map((h) => h.desde).sort().at(-1);
export const chaveRecebimento = (r: Rec, data: string) => `receitas:${r.id}:${data}`;
/** Receita equivalente por mês das fontes ativas. */
export const receitaPassivaMensal = (rows: Rec[]) => rows.filter((r) => r.situacao === 'Ativa').reduce((a, r) => a + n(r.valor) / mesesDoPeriodo(r.periodicidade), 0);

// ---------------- Alertas ----------------
export interface Alerta {
  tipo: 'estoque' | 'validade' | 'manejo' | 'conta' | 'maquina' | 'agenda';
  texto: string;
  section: string;
  id?: string;
}
export function alertas(db: Db, nomes: (section: string, id?: string) => string, hoje = today(), minimos: Record<string, number> = {}): Alerta[] {
  const out: Alerta[] = [];
  for (const a of alertasEstoque(estoqueInsumos(db), minimos, hoje))
    out.push({ tipo: a.nivel === 'vencido' || a.nivel === 'vencendo' ? 'validade' : 'estoque', texto: a.texto, section: 'estoque' });
  for (const p of proximasAplicacoes(db, undefined, hoje))
    if (p.situacao !== 'programada')
      out.push({ tipo: 'agenda', texto: `Aplicação ${p.situacao === 'atrasada' ? 'atrasada' : p.situacao === 'hoje' ? 'prevista para hoje' : 'próxima'}: ${nomes('areas', p.talhao)} · ${p.cultura} (${fmtDate(p.data)})`, section: 'aplicacoes', id: p.id });
  for (const r of db.receitas ?? [])
    for (const o of ocorrenciasReceita(r, hoje))
      if (o.data < hoje && o.data >= addDays(hoje, -60) && !(db.financeiro ?? []).some((f) => f.origem === chaveRecebimento(r, o.data)))
        out.push({ tipo: 'conta', texto: `Receita passiva a confirmar: ${r.descricao} (${fmtDate(o.data)}, ${money(o.valor)})`, section: 'receitas', id: r.id });
  // parcelas de financiamentos e arrendamentos que vencem nos próximos 15 dias (as vencidas aparecem como contas vencidas)
  const ate15 = addDays(hoje, 15);
  for (const sec of ['financiamentos', 'arrendamentos'])
    for (const r of db[sec] ?? [])
      for (const p of parcelasDe(r))
        if (p.situacao !== 'Paga' && p.vencimento >= hoje && p.vencimento <= ate15)
          out.push({ tipo: 'conta', texto: `Parcela ${p.n} ${sec === 'financiamentos' ? 'do financiamento ' + (r.instituicao ?? '') : 'do arrendamento de ' + (r.talhoesNomes || nomes('areas', r.talhao))} vence em ${fmtDate(p.vencimento)} (${money(valorParcela(p))})`, section: sec, id: r.id });
  for (const r of db.arrendamentos ?? [])
    if (r.fim && r.fim >= hoje && r.fim <= addDays(hoje, 60))
      out.push({ tipo: 'agenda', texto: `Contrato de arrendamento de ${r.talhoesNomes || nomes('areas', r.talhao)} (${r.proprietario}) termina em ${fmtDate(r.fim)}`, section: 'arrendamentos', id: r.id });
  for (const e of db.estoque ?? []) {
    if (has(e.minimo) && !['Sementes', 'Fertilizantes', 'Inoculantes'].includes(e.categoria) && n(e.quantidade) <= n(e.minimo))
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
        if (kgF) out.push(`${qtdExtenso(kgF, 'kg', 0)} de fertilizante`);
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
      for (const p of produtosAplicacao(r))
        if (n(p.dose) && n(r.area)) out.push(`${p.produto}: ${qtdExtenso(n(p.dose) * n(r.area), p.unidade)}${n(p.preco) ? ` · ${money(n(p.dose) * n(r.area) * n(p.preco))}` : ''}`);
      if (r.proximaData && r.semProxima !== 'Sem próxima aplicação prevista') out.push(`próxima${r.proximaEntrada ? ' (' + r.proximaEntrada + ')' : ''} em ${fmtDate(r.proximaData)}`);
      if (n(r.custo)) out.push(`custo por hectare ${money(n(r.custo) / (n(r.area) || 1))}/ha`, `custo total ${money(n(r.custo))}`);
      const c = cargasTanque(r);
      if (c) out.push(`${c} carga(s) de tanque`);
      return out;
    }
    case 'custos':
      return [money(custoTotal(r)), n(r.area) ? `${money(custoTotal(r) / n(r.area))}/ha` : ''].filter(Boolean);
    case 'colheitas': {
      const s = sementesSalvas(r);
      return [`${fmt(sacas(n(r.kg)), 1)} sc líquidas`, has(r.ph) ? `PH ${fmt(n(r.ph), 1)}` : '', s ? `${fmt(s.kg, 0)} kg salvos para semente (${s.safraDestino})` : ''].filter(Boolean);
    }
    case 'graos':
      return n(r.preco) ? [`${fmt(sacas(n(r.kg)), 1)} sc · ${money(sacas(n(r.kg)) * n(r.preco))}`] : [`${fmt(sacas(n(r.kg)), 1)} sc`];
    case 'precos':
      {
        const it = itensCompra(r);
        const notas = [...new Set(it.map((i) => i.nota || r.nota).filter(Boolean))];
        return [`${it.length} ${it.length === 1 ? 'produto' : 'produtos'}`, notas.length ? `NF ${notas.join(', ')}` : ''].filter(Boolean);
      }
    case 'rebanho': {
      const m = animalMetrics(db, r);
      const out: string[] = [];
      if (m.gmd !== null) out.push(`GMD ${fmt(m.gmd, 3)} kg/dia`);
      if (m.custoTotal) out.push(`custo ${money(m.custoTotal)}`);
      if (m.lucro !== null) out.push(`resultado ${money(m.lucro)}`);
      return out;
    }
    case 'forragens':
      return [`${money(custoForragem(r))}`, n(r.area) ? `${money(custoForragem(r) / n(r.area))}/ha` : '', n(r.kg) ? `${money(custoKgForragem(r))}/kg` : ''].filter(Boolean);
    case 'alimentacao':
      return [money(n(r.kg) * n(r.preco)), n(r.dias) ? `${qtdExtenso(n(r.kg) / n(r.dias), 'kg', 1)} por dia` : ''].filter(Boolean);
    case 'diesel':
      return [money(n(r.litros) * n(r.preco))];
    case 'patrimonio': {
      if (r.tipo === 'Dívida') return ['dívida'];
      const out: string[] = [];
      if (r.situacao && r.situacao !== 'Ativo') out.push(r.situacao.toLowerCase());
      const est = valorEstimado(r);
      if (est !== null) out.push(`estimado ${money(est)}`);
      if (n(r.valorAquisicao) > 0 && has(r.valor)) {
        const v = ((n(r.valor) - n(r.valorAquisicao)) / n(r.valorAquisicao)) * 100;
        out.push(`${v >= 0 ? 'valorização' : 'desvalorização'} ${fmt(Math.abs(v), 1)}%`);
      }
      return out;
    }
    case 'receitas': {
      const res = resumoReceita(r, db);
      const out = [`${money(n(r.valor) / mesesDoPeriodo(r.periodicidade))}/mês`, res.termino ? `prazo até ${fmtDate(res.termino)} · ${res.num} recebimentos` : 'prazo indeterminado (previsto: próximos 12 meses)'];
      if (res.atrasados.length) out.push(`${res.atrasados.length} recebimento(s) a confirmar`);
      const prox = ocorrenciasReceita(r, addDays(today(), 400)).find((o) => o.data >= today());
      if (r.situacao === 'Ativa' && prox) out.push(`próximo ${fmtDate(prox.data)}`);
      if (listaJSON(r.historico).length > 1) out.push(`${listaJSON(r.historico).length - 1} alteração(ões)`);
      return out;
    }
    case 'financeiro':
      return [r.natureza || naturezaFinanceira(r), r.origem && !r.origem.startsWith('receitas:') ? 'automático' : ''].filter(Boolean);
    case 'financiamentos': {
      const x = resumoFinanciamento(r);
      const ps = parcelasDe(r);
      const out = [`${ps.filter((p) => p.situacao === 'Paga').length} de ${ps.length} parcela(s) paga(s)`, `pago ${money(x.totalPago)}`];
      if (x.atrasadas) out.push(`${x.atrasadas} atrasada(s): ${money(x.valorAtrasado)}`);
      if (x.proximo) out.push(`próxima ${fmtDate(x.proximo.vencimento)}: ${money(valorParcela(x.proximo))}`);
      return out;
    }
    case 'arrendamentos': {
      const x = resumoArrendamento(r, db);
      const out: string[] = [r.modalidade ?? ''];
      if (x.custo.aguardandoColheita) out.push('valor definido após a colheita');
      if (x.atrasadas) out.push(`${x.atrasadas} parcela(s) atrasada(s)`);
      if (x.antecipadas) out.push(`${x.antecipadas} paga(s) antecipadamente`);
      if (x.pagoGraos > 0) out.push(`${money(x.pagoGraos)} entregue em grãos`);
      if (emGraos(r.formaPagamento)) out.push('pagamento em grãos');
      return out.filter(Boolean);
    }
    case 'estoque':
      return !['Sementes', 'Fertilizantes', 'Inoculantes'].includes(r.categoria ?? '') && has(r.minimo) && n(r.quantidade) <= n(r.minimo) ? ['abaixo do mínimo'] : [];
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

// ---------------- Conferência de estoque da aplicação ----------------
export interface ConferenciaItem {
  produto: string;
  /** Dose por hectare na unidade da aplicação (ex.: 0,5 L/ha, 300 mL/ha). */
  dose: number;
  unidadeDose: string;
  area: number;
  /** Quantidades na unidade do estoque (kg, L…). */
  necessario: number;
  disponivel: number;
  saldoApos: number;
  falta: number;
  item?: SaldoInsumo;
  situacao: 'suficiente' | 'insuficiente' | 'sem estoque';
}
/**
 * Confere o estoque de todos os produtos da aplicação na área somada dos talhões escolhidos.
 * O registro em edição não conta no saldo (a baixa só acontece ao salvar).
 */
export function conferenciaEstoqueAplicacao(rec: Rec, db: Db): ConferenciaItem[] {
  const estoque = estoqueInsumos(db, rec.id);
  const area = n(rec.area) || talhoesAplicacao(rec).reduce((a, t) => a + (t.area || n((db.areas ?? []).find((x) => x.id === t.talhao)?.area)), 0);
  const grupos = new Map<string, ConferenciaItem>();
  for (const p of produtosAplicacao(rec)) {
    if (!has(p.produto) || !(n(p.dose) > 0)) continue;
    const b = baseInsumo(p.unidade);
    const chave = chaveInsumo(p.produto, b.unidade);
    const necessario = n(p.dose) * area * b.fator;
    const atual = grupos.get(chave);
    if (atual) {
      atual.necessario += necessario;
      continue;
    }
    const item = estoque.find((e) => e.chave === chave);
    grupos.set(chave, { produto: p.produto.trim(), dose: n(p.dose), unidadeDose: p.unidade, area, necessario, disponivel: Math.max(0, item?.saldo ?? 0), saldoApos: 0, falta: 0, item, situacao: 'suficiente' });
  }
  return [...grupos.values()].map((g) => {
    const saldoApos = g.disponivel - g.necessario;
    const falta = Math.max(0, -saldoApos);
    return { ...g, saldoApos: Math.max(0, saldoApos), falta, situacao: !g.item ? 'sem estoque' : falta > 1e-6 ? 'insuficiente' : 'suficiente' };
  });
}

// ---------------- Preço da saca (Resultados) ----------------
/** Chave do preço da saca salvo na propriedade: por safra e cultura ("2025/26|soja"). */
export const chavePrecoSaca = (cultura: string, safra?: string) => `${safra ?? ''}|${semAcento(culturaPadrao(cultura)).toLowerCase()}`;
/**
 * Preço da saca informado pelo produtor para a cultura na safra. Valores antigos, salvos só por cultura,
 * continuam valendo para as safras que ainda não têm preço próprio.
 */
export function precoSacaSalvo(salvos: Record<string, string> | undefined, cultura: string, safra?: string): number {
  const s = salvos ?? {};
  const proprio = n(s[chavePrecoSaca(cultura, safra)]);
  if (proprio > 0) return proprio;
  const k = semAcento(culturaPadrao(cultura)).toLowerCase();
  for (const [chave, v] of Object.entries(s)) if (!chave.includes('|') && semAcento(culturaPadrao(chave)).toLowerCase() === k && n(v) > 0) return n(v);
  return 0;
}
