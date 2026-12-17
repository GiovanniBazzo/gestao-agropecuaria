// Fertilizantes do estoque pela composição nutricional (não pelo nome comercial) e plano de adubação:
// produto principal + complementos, pontos de cada nutriente fornecidos, comparação com a recomendação,
// disponibilidade no estoque, déficit e custos.
import { type Db, n, has, round, estoqueInsumos, type SaldoInsumo, type Composicao } from './calc.ts';

export interface Nutriente {
  chave: string;
  simbolo: string;
  nome: string;
}
/** Macro e micronutrientes da composição dos fertilizantes (% em massa; P e K como P₂O₅ e K₂O). */
export const NUTRIENTES: Nutriente[] = [
  { chave: 'n', simbolo: 'N', nome: 'Nitrogênio' },
  { chave: 'p', simbolo: 'P₂O₅', nome: 'Fósforo' },
  { chave: 'k', simbolo: 'K₂O', nome: 'Potássio' },
  { chave: 'Ca', simbolo: 'Ca', nome: 'Cálcio' },
  { chave: 'Mg', simbolo: 'Mg', nome: 'Magnésio' },
  { chave: 's', simbolo: 'S', nome: 'Enxofre' },
  { chave: 'B', simbolo: 'B', nome: 'Boro' },
  { chave: 'Zn', simbolo: 'Zn', nome: 'Zinco' },
  { chave: 'Cu', simbolo: 'Cu', nome: 'Cobre' },
  { chave: 'Mn', simbolo: 'Mn', nome: 'Manganês' },
  { chave: 'Mo', simbolo: 'Mo', nome: 'Molibdênio' },
  { chave: 'Fe', simbolo: 'Fe', nome: 'Ferro' },
  { chave: 'Ni', simbolo: 'Ni', nome: 'Níquel' },
  { chave: 'Co', simbolo: 'Co', nome: 'Cobalto' },
];
/** Nutrientes além de N, P₂O₅, K₂O e S que a composição aceita (Ca, Mg e micronutrientes). */
export const NUTRIENTES_EXTRAS = NUTRIENTES.slice(3).filter((x) => x.chave !== 's').map((x) => x.chave);

export type Teores = Record<string, number>;
export interface FonteNutriente {
  nome: string;
  teores: Teores;
  /** De onde veio a composição: garantia cadastrada na compra, fórmula N-P-K no nome ou fonte padrão (KCl, ureia). */
  origem: 'cadastro' | 'formula' | 'padrao';
  precoKg: number;
  saldo: number;
  doEstoque: boolean;
}
const formula = (s: string) => {
  const m = /(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/.exec(s);
  return m ? { n: Number(m[1].replace(',', '.')), p: Number(m[2].replace(',', '.')), k: Number(m[3].replace(',', '.')) } : null;
};
const limpar = (t: Teores) => Object.fromEntries(Object.entries(t).filter(([, v]) => v > 0));
export function teoresDaComposicao(c: Partial<Composicao> | null | undefined): Teores {
  if (!c) return {};
  const t: Teores = { n: n(c.n), p: n(c.p), k: n(c.k), s: n(c.s) };
  for (const m of c.micros ?? []) if (m.nome) t[m.nome] = (t[m.nome] ?? 0) + n(m.pct);
  return limpar(t);
}
/** Composição do produto: a garantia cadastrada (percentuais) ou, sem ela, a fórmula N-P-K do nome (ex.: 06-36-10). */
export function composicaoDoProduto(nome: string, comp: Partial<Composicao> | null | undefined): Pick<FonteNutriente, 'teores' | 'origem'> | null {
  const cad = teoresDaComposicao(comp);
  if (Object.keys(cad).length) return { teores: cad, origem: 'cadastro' };
  const f = formula(nome);
  if (f && f.n + f.p + f.k > 0) return { teores: limpar(f), origem: 'formula' };
  return null;
}
export interface FertilizanteEstoque extends FonteNutriente {
  item: SaldoInsumo;
}
/** Fertilizantes cadastrados nas compras (em kg, com ou sem saldo) com composição; os sem composição vêm à parte. */
export function fertilizantesDoEstoque(db: Db): { fontes: FertilizanteEstoque[]; semComposicao: SaldoInsumo[] } {
  const fontes: FertilizanteEstoque[] = [];
  const semComposicao: SaldoInsumo[] = [];
  for (const e of estoqueInsumos(db)) {
    if (e.categoria !== 'Fertilizantes' || e.unidade !== 'kg') continue;
    const c = composicaoDoProduto(e.produto, e.composicao);
    if (c) fontes.push({ nome: e.produto, ...c, precoKg: e.preco, saldo: Math.max(0, e.saldo), doEstoque: true, item: e });
    else semComposicao.push(e);
  }
  return { fontes, semComposicao };
}

// ---------------- Plano de adubação ----------------
export interface Recomendacao {
  n: number | null;
  /** N dispensado pela cultura (leguminosas: fixação biológica); sem ele, N nulo = falta dado (MO). */
  nDispensado?: boolean;
  p: number;
  k: number;
}
export interface ItemPlano {
  fonte: FonteNutriente;
  papel: 'Principal' | 'Complemento de K₂O' | 'Complemento de N';
  kgHa: number;
  kgTotal: number;
  disponivel: number;
  deficit: number;
  custoHa: number;
  custoTotal: number;
  /** kg/ha de cada nutriente que o produto fornece. */
  pontos: Teores;
}
export type SituacaoNutriente = 'atendido' | 'excedente' | 'deficit' | 'nao-necessario' | 'sem-dados';
export interface BalancoNutriente {
  nutriente: Nutriente;
  fornecido: number;
  /** null: o manual não indica dose para este nutriente (não há como faltar). */
  recomendado: number | null;
  diferenca: number;
  situacao: SituacaoNutriente;
  tolerancia: number;
}
export interface PlanoAdubacao {
  itens: ItemPlano[];
  totalKgHa: number;
  custoHa: number;
  custoTotal: number;
  balanco: BalancoNutriente[];
  memoria: string[];
}
const PADRAO_K: FonteNutriente = { nome: 'Cloreto de potássio (KCl)', teores: { k: 60 }, origem: 'padrao', precoKg: 0, saldo: 0, doEstoque: false };
const PADRAO_N: FonteNutriente = { nome: 'Ureia', teores: { n: 45 }, origem: 'padrao', precoKg: 0, saldo: 0, doEstoque: false };
/** Fonte simples de um nutriente entre os produtos cadastrados (pelos percentuais: só ele, ou ele mais S/micros): a de menor custo por kg do nutriente. */
function fonteSimples(fontes: FonteNutriente[], chave: 'n' | 'k', padrao: FonteNutriente) {
  const outros = chave === 'n' ? ['p', 'k'] : ['n', 'p'];
  const simples = fontes.filter((f) => (f.teores[chave] ?? 0) > 0 && outros.every((o) => !(f.teores[o] > 0)));
  const custo = (f: FonteNutriente) => (f.precoKg > 0 ? f.precoKg / (f.teores[chave] / 100) : Infinity);
  // planejamento antes da compra: vale o produto cadastrado de menor custo por kg do nutriente, com ou sem saldo
  return simples.sort((a, b) => custo(a) - custo(b) || b.teores[chave] - a.teores[chave])[0] ?? padrao;
}
const br = (x: number, d = 1) => x.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d });
/**
 * Plano: a dose do produto principal atende o P₂O₅ (ou o K₂O, ou o N, se ele não tiver P); o K₂O e o N que faltam
 * vêm de fontes simples do estoque (ou KCl e ureia, se não houver). Doses arredondadas para kg inteiros.
 */
export function planejarAdubacao(rec: Recomendacao, principal: FonteNutriente, fontes: FonteNutriente[], area: number, precoPadrao: { kcl?: number; ureia?: number } = {}): PlanoAdubacao {
  const necN = rec.n ?? 0;
  const t = principal.teores;
  const memoria: string[] = [];
  const base = (t.p ?? 0) > 0 ? 'p' : (t.k ?? 0) > 0 ? 'k' : 'n';
  const alvo = base === 'p' ? rec.p : base === 'k' ? rec.k : necN;
  const doseExata = (t[base] ?? 0) > 0 ? (alvo / t[base]) * 100 : 0;
  const dose = Math.round(doseExata);
  const nome = { p: 'P₂O₅', k: 'K₂O', n: 'N' }[base];
  memoria.push(`Dose de ${principal.nome} = ${nome} recomendado ÷ teor de ${nome} × 100 = ${br(alvo, 0)} ÷ ${br(t[base] ?? 0, 2)} × 100 = ${br(doseExata, 2)} → ${dose} kg/ha.`);
  const forn = (f: FonteNutriente, kg: number, k: string) => (kg * (f.teores[k] ?? 0)) / 100;
  const itens: { fonte: FonteNutriente; papel: ItemPlano['papel']; kgHa: number }[] = [{ fonte: principal, papel: 'Principal', kgHa: dose }];
  const faltaK = rec.k - forn(principal, dose, 'k');
  if (faltaK > 0.5) {
    const f = fonteSimples(fontes, 'k', { ...PADRAO_K, precoKg: precoPadrao.kcl ?? 0 });
    const kg = Math.round((faltaK / f.teores.k) * 100);
    memoria.push(`Complemento de K₂O = (${br(rec.k, 0)} − ${br(forn(principal, dose, 'k'), 1)}) ÷ ${br(f.teores.k, 0)} × 100 = ${kg} kg/ha de ${f.nome}.`);
    itens.push({ fonte: f, papel: 'Complemento de K₂O', kgHa: kg });
  }
  const faltaN = necN - itens.reduce((a, i) => a + forn(i.fonte, i.kgHa, 'n'), 0);
  if (faltaN > 0.5) {
    const f = fonteSimples(fontes, 'n', { ...PADRAO_N, precoKg: precoPadrao.ureia ?? 0 });
    const kg = Math.round((faltaN / f.teores.n) * 100);
    memoria.push(`Complemento de N = (${br(necN, 0)} − ${br(necN - faltaN, 1)}) ÷ ${br(f.teores.n, 0)} × 100 = ${kg} kg/ha de ${f.nome} (cobertura).`);
    itens.push({ fonte: f, papel: 'Complemento de N', kgHa: kg });
  }
  const out: ItemPlano[] = itens.map((i) => {
    const kgTotal = i.kgHa * area;
    const pontos = Object.fromEntries(Object.entries(i.fonte.teores).map(([k, v]) => [k, round((i.kgHa * v) / 100, 2)]));
    return { ...i, kgTotal, disponivel: i.fonte.saldo, deficit: Math.max(0, kgTotal - i.fonte.saldo), custoHa: i.kgHa * i.fonte.precoKg, custoTotal: kgTotal * i.fonte.precoKg, pontos };
  });
  const recomendado: Record<string, number | null> = { n: rec.n, p: rec.p, k: rec.k };
  const presentes = new Set(out.flatMap((i) => Object.keys(i.pontos)));
  const balanco = NUTRIENTES.filter((x) => ['n', 'p', 'k'].includes(x.chave) || presentes.has(x.chave)).map((nu): BalancoNutriente => {
    const fornecido = round(out.reduce((a, i) => a + (i.pontos[nu.chave] ?? 0), 0), 2);
    const r = nu.chave in recomendado ? recomendado[nu.chave] : null;
    // tolerância do arredondamento das doses (kg inteiros): 1 kg do produto × teor, no mínimo 1 kg do nutriente, ou 3% da dose
    const tolerancia = Math.max(1, (r ?? 0) * 0.03);
    const diferenca = r === null ? 0 : round(fornecido - r, 2);
    const situacao: SituacaoNutriente =
      r === null ? (nu.chave === 'n' && !rec.nDispensado ? 'sem-dados' : 'nao-necessario') : r <= 0 ? (fornecido > tolerancia ? 'excedente' : 'nao-necessario') : diferenca < -tolerancia ? 'deficit' : diferenca > tolerancia ? 'excedente' : 'atendido';
    return { nutriente: nu, fornecido, recomendado: r, diferenca, situacao, tolerancia };
  });
  const custoHa = out.reduce((a, i) => a + i.custoHa, 0);
  return { itens: out, totalKgHa: out.reduce((a, i) => a + i.kgHa, 0), custoHa, custoTotal: custoHa * area, balanco, memoria };
}
/** Escolhe o produto principal: o informado ou, sem ele, o fertilizante cadastrado com P de menor custo por hectare no plano. */
export function principalSugerido(rec: Recomendacao, fontes: FonteNutriente[], area: number, nome?: string): FonteNutriente | null {
  if (has(nome)) {
    const f = fontes.find((x) => x.nome.trim().toLowerCase() === nome!.trim().toLowerCase());
    if (f) return f;
    const c = composicaoDoProduto(nome!, null);
    if (c) return { nome: nome!.trim(), ...c, precoKg: 0, saldo: 0, doEstoque: false };
  }
  const lista = fontes.filter((f) => (f.teores.p ?? 0) > 0);
  if (!lista.length) return null;
  return lista
    .map((f) => ({ f, custo: planejarAdubacao(rec, f, fontes, area).custoHa || Infinity }))
    .sort((a, b) => a.custo - b.custo)[0].f;
}
