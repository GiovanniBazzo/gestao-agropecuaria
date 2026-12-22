// Planejamento de safras (sem lançar estoque nem financeiro) e rotação de culturas por talhão.
import { baseInsumo, chaveInsumo, chaveSemente, culturaPadrao, estoqueInsumos, has, listaJSON, n, precoInsumo, results, safraDaData } from './calc.ts';
import { TIPOS_SAFRA, tipoDoPlantio, type TipoSafra } from './safras.ts';
import type { Rec } from './sections.ts';

type Db = Record<string, Rec[]>;
const semAcento = (s?: string) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const mesma = (a?: string, b?: string) => semAcento(culturaPadrao(a)) === semAcento(culturaPadrao(b));

export const UNIDADES_PLANO = ['kg', 'L', 'g', 'mL', 'mil sementes', 'sc', 't'];
export const FINALIDADES_PLANO = ['Comercial (grão)', 'Silagem', 'Cobertura / adubação verde', 'Pastagem'];

export interface ItemPlanejamento {
  produto: string;
  dose: string; // por hectare
  unidade: string;
}
export const itensPlano = (r: Rec) => listaJSON(r.insumos) as unknown as ItemPlanejamento[];

/** Quantidade de um item do plano na unidade de controle do estoque. */
function naBase(it: ItemPlanejamento, area: number) {
  if (it.unidade === 'mil sementes') return { chave: chaveSemente(it.produto), unidade: 'sementes', q: n(it.dose) * area * 1000 };
  const b = baseInsumo(it.unidade);
  return { chave: chaveInsumo(it.produto, b.unidade), unidade: b.unidade, q: n(it.dose) * area * b.fator };
}

export interface NecessidadeInsumo {
  chave: string;
  produto: string;
  categoria: string;
  unidade: string;
  necessario: number;
  estoque: number;
  comprar: number;
  preco: number; // R$ por unidade de controle
  custo: number;
}
/** Total de insumos dos planos comparado com o estoque atual: o que falta comprar e o custo estimado. */
export function necessidadesPlano(db: Db, planos: Rec[]): NecessidadeInsumo[] {
  const est = new Map(estoqueInsumos(db).map((e) => [e.chave, e]));
  const m = new Map<string, NecessidadeInsumo>();
  for (const p of planos)
    for (const it of itensPlano(p)) {
      if (!has(it.produto) || !(n(it.dose) > 0)) continue;
      const b = naBase(it, n(p.area));
      const e = est.get(b.chave);
      const x = m.get(b.chave) ?? {
        chave: b.chave, produto: e?.produto ?? it.produto.trim(), categoria: e?.categoria ?? '', unidade: b.unidade, necessario: 0, estoque: Math.max(0, e?.saldo ?? 0), comprar: 0,
        preco: e?.preco || (b.unidade === 'sementes' ? 0 : (precoInsumo(db, it.produto, b.unidade) ?? 0)), custo: 0,
      };
      x.necessario += b.q;
      m.set(b.chave, x);
    }
  return [...m.values()]
    .map((x) => ({ ...x, comprar: Math.max(0, x.necessario - x.estoque), custo: x.necessario * x.preco }))
    .sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt-BR') || a.produto.localeCompare(b.produto, 'pt-BR'));
}

/** Custo, receita e lucro estimados de um plano (por talhão). */
export function estimativaPlano(db: Db, p: Rec, precoSaca: (c: string, s: string) => number) {
  const area = n(p.area);
  const insumos = necessidadesPlano(db, [p]).reduce((a, x) => a + x.custo, 0);
  const custo = insumos + n(p.outrosCustosHa) * area;
  const comercial = !p.finalidade || p.finalidade === 'Comercial (grão)';
  const sacas = comercial ? n(p.scHa) * area : 0;
  const preco = comercial ? precoSaca(p.cultura, p.safra) : 0;
  const receita = sacas * preco;
  return { area, insumos, custo, custoHa: area ? custo / area : 0, sacas, preco, receita, lucro: receita - custo, lucroHa: area ? (receita - custo) / area : 0 };
}

/** Planejado x realizado: plantio, área e produtividade do mesmo talhão, cultura e safra. */
export function realizadoDoPlano(db: Db, p: Rec) {
  const pls = (db.plantios ?? []).filter((x) => x.safra === p.safra && x.talhao === p.talhao && mesma(x.cultura, p.cultura));
  const r = results(db).find((x) => x.safra === p.safra && x.talhao === p.talhao && mesma(x.cultura, p.cultura));
  return {
    plantado: pls.length > 0,
    dataPlantio: pls.map((x) => x.data).sort()[0] ?? '',
    area: pls.reduce((a, x) => a + n(x.area), 0),
    scHa: r?.colhido ? r.scHa : 0,
    custoHa: r?.custoHa ?? 0,
  };
}

// ---------------- Rotação de culturas ----------------
export type Familia = 'Leguminosa' | 'Gramínea' | 'Crucífera' | 'Outra';
const LEGUMINOSAS = ['soja', 'feijao', 'ervilhaca', 'tremoco', 'ervilha', 'crotalaria', 'trevo', 'amendoim', 'lentilha', 'grao-de-bico', 'mucuna', 'feijao-guandu', 'guandu'];
const GRAMINEAS = ['milho', 'trigo', 'aveia', 'cevada', 'centeio', 'triticale', 'azevem', 'sorgo', 'milheto', 'arroz', 'capim', 'brachiaria', 'braquiaria', 'tifton', 'pastagem'];
const CRUCIFERAS = ['nabo', 'canola', 'colza', 'mostarda'];
export function familiaCultura(c?: string): Familia {
  const x = semAcento(culturaPadrao(c));
  if (LEGUMINOSAS.some((k) => x.includes(k))) return 'Leguminosa';
  if (GRAMINEAS.some((k) => x.includes(k))) return 'Gramínea';
  if (CRUCIFERAS.some((k) => x.includes(k))) return 'Crucífera';
  return 'Outra';
}
const COBERTURAS = ['aveia preta', 'nabo', 'ervilhaca', 'tremoco', 'crotalaria', 'azevem', 'mix', 'centeio', 'milheto'];
export const ehCobertura = (cultura?: string, finalidade?: string) =>
  finalidade === 'Cobertura / adubação verde' || (!finalidade && COBERTURAS.some((k) => semAcento(cultura).includes(k)) && !semAcento(cultura).includes('grao'));

export interface CicloRotacao {
  safra: string;
  tipo: TipoSafra;
  culturas: { cultura: string; familia: Familia; cobertura: boolean; origem: 'Realizado' | 'Planejado'; consorcio?: string }[];
}
/** Sequência de culturas de cada talhão (pelo nome), dos plantios realizados e dos planejamentos futuros. */
export function rotacaoTalhoes(db: Db): Map<string, CicloRotacao[]> {
  const nome = new Map((db.areas ?? []).map((a) => [a.id ?? '', (a.nome ?? '').trim()]));
  const m = new Map<string, Map<string, CicloRotacao>>();
  const add = (talhao: string, safra: string, tipo: TipoSafra, c: CicloRotacao['culturas'][number]) => {
    const t = nome.get(talhao);
    if (!t || !safra) return;
    const ciclos = m.get(t) ?? new Map<string, CicloRotacao>();
    const k = `${safra}|${tipo}`;
    const ciclo = ciclos.get(k) ?? { safra, tipo, culturas: [] };
    if (!ciclo.culturas.some((x) => mesma(x.cultura, c.cultura))) ciclo.culturas.push(c);
    ciclos.set(k, ciclo);
    m.set(t, ciclos);
  };
  for (const p of db.plantios ?? []) {
    const cultura = culturaPadrao(p.cultura);
    add(p.talhao, p.safra || safraDaData(p.data), tipoDoPlantio(p), { cultura, familia: familiaCultura(cultura), cobertura: ehCobertura(cultura), origem: 'Realizado' });
  }
  for (const p of db.planejamentos ?? []) {
    const tipo = (TIPOS_SAFRA as readonly string[]).includes(p.tipoSafra) ? (p.tipoSafra as TipoSafra) : 'Verão';
    const t = nome.get(p.talhao);
    const jaTem = t && m.get(t)?.get(`${p.safra}|${tipo}`)?.culturas.some((c) => c.origem === 'Realizado');
    if (jaTem) continue; // o realizado substitui o planejado
    const cultura = culturaPadrao(p.cultura);
    add(p.talhao, p.safra, tipo, { cultura, familia: familiaCultura(cultura), cobertura: ehCobertura(cultura, p.finalidade), origem: 'Planejado', consorcio: p.consorcio });
  }
  const ordem = (c: CicloRotacao) => `${c.safra}|${c.tipo === 'Verão' ? 0 : c.tipo === 'Safrinha' ? 1 : 2}`;
  return new Map([...m].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true })).map(([t, cs]) => [t, [...cs.values()].sort((a, b) => ordem(a).localeCompare(ordem(b)))]));
}

/** Alertas de rotação: mesma cultura em verões seguidos e a mesma família três ciclos comerciais em sequência. */
export function alertasRotacao(ciclos: CicloRotacao[]): string[] {
  const out: string[] = [];
  const veroes = ciclos.filter((c) => c.tipo === 'Verão' && c.culturas.length);
  for (let i = 1; i < veroes.length; i++) {
    const rep = veroes[i].culturas.filter((c) => veroes[i - 1].culturas.some((x) => mesma(x.cultura, c.cultura)));
    for (const c of rep) out.push(`Mesma cultura no verão (${c.cultura}) em ${veroes[i - 1].safra} e ${veroes[i].safra}${c.origem === 'Planejado' ? ' (planejado)' : ''}.`);
  }
  const comerciais = ciclos.filter((c) => c.culturas.some((x) => !x.cobertura));
  for (let i = 2; i < comerciais.length; i++) {
    const fam = (c: CicloRotacao) => c.culturas.find((x) => !x.cobertura)!.familia;
    const f = fam(comerciais[i]);
    if (f !== 'Outra' && fam(comerciais[i - 1]) === f && fam(comerciais[i - 2]) === f)
      out.push(`Três cultivos seguidos de ${f.toLowerCase()}s até ${comerciais[i].tipo} ${comerciais[i].safra}: alterne a família para quebrar o ciclo de pragas, doenças e daninhas.`);
  }
  return [...new Set(out)];
}

export interface ItemMix {
  cultura: string;
  cultivar: string;
  /** Participação no mix (% das sementes ou da área), opcional. */
  proporcao: string;
}
/** Culturas e cultivares de um consórcio ou mix (plantas de cobertura, pastagem). */
export const itensMix = (r: Rec): ItemMix[] =>
  listaJSON(r.mix)
    .map((x) => ({ cultura: culturaPadrao(String(x.cultura ?? '').trim()), cultivar: String(x.cultivar ?? '').trim(), proporcao: String(x.proporcao ?? '').replace(',', '.').trim() }))
    .filter((x) => x.cultura || x.cultivar);

/**
 * Cultivares conhecidas de uma cultura: compradas (sementes), já plantadas, colhidas ou planejadas.
 * Só da cultura escolhida — fertilizantes, defensivos e outros insumos nunca entram. Sem cultura, lista vazia.
 */
export function cultivaresDaCultura(db: Db, cultura?: string): { valor: string; detalhe: string }[] {
  if (!has(cultura)) return [];
  const out = new Map<string, Set<string>>();
  const add = (c: unknown, origem: string) => {
    const nome = String(c ?? '').trim();
    if (!nome) return;
    const k = [...out.keys()].find((x) => x.toLowerCase() === nome.toLowerCase()) ?? nome;
    if (!out.has(k)) out.set(k, new Set());
    out.get(k)!.add(origem);
  };
  for (const r of db.precos ?? []) {
    if (!/semente/i.test(r.categoria ?? '') || !mesma(r.cultura, cultura)) continue;
    for (const i of listaJSON(r.itens)) add(i.produto, (r.tipo || 'Compra') === 'Compra' ? 'comprada' : 'cotada');
  }
  for (const p of db.plantios ?? []) {
    if (!mesma(p.cultura, cultura)) continue;
    add(p.cultivar, 'plantada');
    for (const c of listaJSON(p.cultivares)) add(c.cultivar, 'plantada');
  }
  for (const c of db.colheitas ?? []) if (mesma(c.cultura, cultura)) add(c.cultivar, 'colhida');
  for (const p of db.planejamentos ?? []) {
    if (mesma(p.cultura, cultura)) add(p.cultivar, 'planejada');
    for (const m of itensMix(p)) if (mesma(m.cultura, cultura)) add(m.cultivar, 'planejada');
  }
  return [...out.entries()].map(([valor, o]) => ({ valor, detalhe: [...o].join(', ') })).sort((a, b) => a.valor.localeCompare(b.valor, 'pt-BR'));
}
/** Cultivar é opcional na cobertura/adubação verde e na pastagem. */
export const cultivarOpcional = (r: Rec) => /cobertura|adubação verde|pastagem/i.test(r.finalidade ?? '');
/** Plantas de cobertura e adubação verde mais usadas no Sul (para o consórcio ou mix). */
export const CULTURAS_COBERTURA = ['Aveia-preta', 'Aveia-branca', 'Nabo forrageiro', 'Ervilhaca', 'Azevém', 'Centeio', 'Tremoço', 'Crotalária', 'Trigo mourisco', 'Milheto', 'Braquiária', 'Feijão-guandu'];
