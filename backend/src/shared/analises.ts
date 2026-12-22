// Análises: comparativo entre safras, ranking de talhões, desempenho de cultivares, histórico de preços dos insumos
// e simulação de rentabilidade. Só leitura: nada aqui grava ou altera dados reais.
import {
  SECOES_OPERACAO,
  allCosts,
  baseInsumo,
  culturaPadrao,
  has,
  isSilagem,
  linhasCompra,
  listaJSON,
  maquinasDaOperacao,
  n,
  results,
  sacas,
  safraDaData,
  type ResultRow,
} from './calc.ts';
import { tipoDoRegistro } from './safras.ts';
import type { Rec } from './sections.ts';

type Db = Record<string, Rec[]>;
const semAcento = (s?: string) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const mesma = (a?: string, b?: string) => semAcento(culturaPadrao(a)) === semAcento(culturaPadrao(b));
const div = (a: number, b: number) => (b > 0 ? a / b : 0);
/** Variação percentual de b em relação a a (null quando a base é zero). */
export const variacao = (a: number, b: number): number | null => (a ? ((b - a) / Math.abs(a)) * 100 : null);

export interface FiltroAnalise {
  safras?: string[];
  /** Ids dos talhões (o mesmo talhão tem um id por safra). */
  talhoes?: string[];
  cultura?: string;
  tipo?: string;
}
const passa = (db: Db, f: FiltroAnalise, r: { safra: string; talhao: string; cultura: string }) =>
  (!f.safras?.length || f.safras.includes(r.safra)) &&
  (!f.talhoes?.length || f.talhoes.includes(r.talhao)) &&
  (!f.cultura || mesma(r.cultura, f.cultura)) &&
  (!f.tipo || tipoDoRegistro('colheitas', r as unknown as Rec, db) === f.tipo);

/** Chuva da safra: em cada dia, a média dos pluviômetros com registro; depois a soma dos dias. */
export function chuvaDaSafra(db: Db, safra: string) {
  const dias = new Map<string, number[]>();
  for (const c of db.clima ?? []) {
    if ((c.safra || safraDaData(c.data)) !== safra || !has(c.mm) || !c.data) continue;
    dias.set(c.data, [...(dias.get(c.data) ?? []), n(c.mm)]);
  }
  let mm = 0;
  for (const v of dias.values()) mm += v.reduce((a, b) => a + b, 0) / v.length;
  return { mm, dias: dias.size };
}

/** Litros de diesel lançados nas operações (plantio, aplicação, colheita) de cada safra, talhão e cultura. */
function dieselOperacoes(db: Db, f: FiltroAnalise) {
  const m = new Map<string, number>();
  for (const sec of SECOES_OPERACAO)
    for (const r of db[sec] ?? []) {
      const litros = maquinasDaOperacao(r).reduce((a, x) => a + n(x.litros), 0);
      if (!(litros > 0)) continue;
      const ref = { safra: r.safra || safraDaData(r.data), talhao: r.talhao ?? '', cultura: r.cultura ?? '' };
      if (!passa(db, { ...f, tipo: '' }, ref)) continue;
      if (f.tipo && has(r.cultura) && tipoDoRegistro(sec, r, db) !== f.tipo) continue;
      m.set(ref.safra, (m.get(ref.safra) ?? 0) + litros);
    }
  return m;
}

export interface ComparativoSafra {
  safra: string;
  talhoes: number;
  area: number;
  areaColhida: number;
  sacas: number;
  scHa: number;
  custo: number;
  custoHa: number;
  custoSaca: number;
  receita: number;
  lucro: number;
  lucroHa: number;
  dieselL: number;
  dieselHa: number;
  chuvaMm: number;
}
/** Indicadores de cada safra (grãos), com os filtros de talhão, cultura e tipo de safra. */
export function comparativoSafras(db: Db, preco: (c: string, s: string) => number, f: FiltroAnalise): ComparativoSafra[] {
  const linhas = results(db, preco).filter((r) => !r.pastagem && passa(db, f, r));
  const diesel = dieselOperacoes(db, f);
  const safras = [...new Set([...(f.safras ?? []), ...linhas.map((r) => r.safra)])].filter((s) => !f.safras?.length || f.safras.includes(s)).sort();
  return safras.map((safra) => {
    const xs = linhas.filter((r) => r.safra === safra);
    const col = xs.filter((r) => r.colhido);
    const area = xs.reduce((a, r) => a + r.area, 0);
    const areaColhida = col.reduce((a, r) => a + r.area, 0);
    const sc = col.reduce((a, r) => a + r.sacas, 0);
    const custo = xs.reduce((a, r) => a + r.custo, 0);
    const custoCol = col.reduce((a, r) => a + r.custo, 0);
    const receita = xs.reduce((a, r) => a + r.receita, 0);
    const lucro = col.reduce((a, r) => a + r.lucro, 0);
    const dieselL = diesel.get(safra) ?? 0;
    return {
      safra, talhoes: new Set(xs.map((r) => r.talhao)).size, area, areaColhida, sacas: sc, scHa: div(sc, areaColhida), custo, custoHa: div(custo, area), custoSaca: div(custoCol, sc),
      receita, lucro, lucroHa: div(lucro, areaColhida), dieselL, dieselHa: div(dieselL, area), chuvaMm: chuvaDaSafra(db, safra).mm,
    };
  });
}

export interface RankingTalhao extends ResultRow {
  cultivares: string;
  difMedia: number | null; // % em relação à média ponderada
}
/** Talhões colhidos ordenados por produtividade, com a média ponderada pela área. */
export function rankingTalhoes(db: Db, preco: (c: string, s: string) => number, f: FiltroAnalise) {
  const linhas = results(db, preco).filter((r) => !r.pastagem && r.colhido && r.area > 0 && passa(db, f, r));
  const area = linhas.reduce((a, r) => a + r.area, 0);
  const media = div(linhas.reduce((a, r) => a + r.sacas, 0), area);
  const lucroHaMedio = div(linhas.reduce((a, r) => a + r.lucro, 0), area);
  const custoSacaMedio = div(linhas.reduce((a, r) => a + r.custo, 0), linhas.reduce((a, r) => a + r.sacas, 0));
  const cultivaresDe = (r: ResultRow) =>
    [...new Set((db.plantios ?? []).filter((p) => p.safra === r.safra && p.talhao === r.talhao && mesma(p.cultura, r.cultura)).flatMap((p) => [p.cultivar, ...listaJSON(p.cultivares).map((c) => String(c.cultivar ?? ''))]).filter(Boolean))].join(', ');
  const rows: RankingTalhao[] = linhas.map((r) => ({ ...r, cultivares: cultivaresDe(r), difMedia: variacao(media, r.scHa) }));
  return { rows: rows.sort((a, b) => b.scHa - a.scHa), media, area, lucroHaMedio, custoSacaMedio };
}

// ---------------- Cultivares ----------------
export interface DesempenhoCultivar {
  cultivar: string;
  cultura: string;
  safra: string;
  silagem: boolean;
  talhoes: number;
  area: number;
  kg: number;
  producao: number; // sacas (grão) ou t de matéria verde (silagem)
  produtividade: number; // sc/ha ou t/ha (média ponderada pela área)
  max: number;
  min: number;
  custoSementesHa: number;
  custoHa: number;
  receita: number;
  lucroHa: number;
}
/**
 * Produção de cada cultivar. Colheitas com a cultivar informada vão para ela; num talhão com uma cultivar só,
 * toda a colheita é dela. Talhões com várias cultivares e colheita sem separação ficam de fora (não se divide a produtividade).
 */
export function desempenhoCultivares(db: Db, preco: (c: string, s: string) => number, f: FiltroAnalise) {
  const res = results(db, preco);
  const pendentes: { safra: string; talhao: string; cultura: string; cultivares: string[] }[] = [];
  const parcelas: { cultivar: string; cultura: string; safra: string; talhao: string; silagem: boolean; area: number; kg: number; sementes: number; outrosHa: number; preco: number }[] = [];
  const grupos = new Map<string, Rec[]>();
  for (const c of db.colheitas ?? []) {
    const k = [c.safra, c.talhao, semAcento(c.cultura)].join('|');
    grupos.set(k, [...(grupos.get(k) ?? []), c]);
  }
  for (const cs of grupos.values()) {
    const { safra, talhao, cultura } = cs[0];
    if (!passa(db, f, { safra, talhao, cultura })) continue;
    const silagem = isSilagem(cultura);
    const pls = (db.plantios ?? []).filter(
      (p) => p.safra === safra && p.talhao === talhao && (mesma(p.cultura, cultura) || (silagem && semAcento(cultura).includes(semAcento(culturaPadrao(p.cultura))))),
    );
    const cvs = new Map<string, { area: number; custo: number }>();
    for (const p of pls)
      for (const c of listaJSON(p.cultivares).length ? listaJSON(p.cultivares) : p.cultivar ? [{ cultivar: p.cultivar, area: p.area, custo: '0' }] : []) {
        const nome = String(c.cultivar ?? '').trim();
        if (!nome) continue;
        const x = cvs.get(nome) ?? { area: 0, custo: 0 };
        x.area += n(c.area);
        x.custo += n(c.custo);
        cvs.set(nome, x);
      }
    if (!cvs.size) continue;
    const r = res.find((x) => x.safra === safra && x.talhao === talhao && mesma(x.cultura, cultura));
    const areaGrupo = r?.area || [...cvs.values()].reduce((a, x) => a + x.area, 0);
    const sementesGrupo = [...cvs.values()].reduce((a, x) => a + x.custo, 0);
    const outrosHa = r ? div(r.custo - sementesGrupo, areaGrupo) : 0;
    const precoSc = r?.preco ?? preco(cultura, safra);
    const porCultivar = new Map<string, number>();
    let semSeparar = 0;
    for (const c of cs) {
      const nome = (c.cultivar ?? '').trim();
      if (nome && cvs.has(nome)) porCultivar.set(nome, (porCultivar.get(nome) ?? 0) + n(c.kg));
      else semSeparar += n(c.kg);
    }
    if (semSeparar > 0) {
      if (cvs.size === 1) {
        const [nome] = cvs.keys();
        porCultivar.set(nome, (porCultivar.get(nome) ?? 0) + semSeparar);
      } else pendentes.push({ safra, talhao, cultura, cultivares: [...cvs.keys()] });
    }
    for (const [nome, kg] of porCultivar) {
      const cv = cvs.get(nome)!;
      parcelas.push({ cultivar: nome, cultura: culturaPadrao(silagem ? cultura : pls[0]?.cultura || cultura), safra, talhao, silagem, area: cv.area || areaGrupo, kg, sementes: cv.custo, outrosHa, preco: precoSc });
    }
  }
  const m = new Map<string, typeof parcelas>();
  for (const p of parcelas) {
    const k = [p.cultivar.toLowerCase(), semAcento(p.cultura), p.safra, p.silagem].join('|');
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  const rows: DesempenhoCultivar[] = [...m.values()].map((ps) => {
    const area = ps.reduce((a, p) => a + p.area, 0);
    const kg = ps.reduce((a, p) => a + p.kg, 0);
    const prod = (p: { kg: number }) => (ps[0].silagem ? p.kg / 1000 : sacas(p.kg));
    const produtividades = ps.map((p) => div(prod(p), p.area));
    const custo = ps.reduce((a, p) => a + p.sementes + p.outrosHa * p.area, 0);
    const receita = ps[0].silagem ? 0 : ps.reduce((a, p) => a + sacas(p.kg) * p.preco, 0);
    return {
      cultivar: ps[0].cultivar, cultura: ps[0].cultura, safra: ps[0].safra, silagem: ps[0].silagem, talhoes: new Set(ps.map((p) => p.talhao)).size, area, kg,
      producao: prod({ kg }), produtividade: div(prod({ kg }), area), max: Math.max(...produtividades), min: Math.min(...produtividades),
      custoSementesHa: div(ps.reduce((a, p) => a + p.sementes, 0), area), custoHa: div(custo, area), receita, lucroHa: receita ? div(receita - custo, area) : 0,
    };
  });
  return { rows: rows.sort((a, b) => Number(a.silagem) - Number(b.silagem) || b.produtividade - a.produtividade), pendentes };
}

// ---------------- Histórico de preços dos insumos ----------------
export interface PrecoInsumo {
  id: string;
  data: string;
  safra: string;
  produto: string;
  categoria: string;
  fornecedor: string;
  nota: string;
  tipo: string; // Compra ou Cotação
  quantidade: number; // na unidade de controle (L, kg, mil sementes, un)
  unidade: string;
  total: number; // já com desconto
  desconto: number;
  precoUnit: number; // R$ por unidade de controle
}
/** Preços pagos (e cotados) por produto, normalizados por L, kg ou mil sementes, já descontados. */
export function historicoPrecos(db: Db): PrecoInsumo[] {
  return linhasCompra(db)
    .filter((l) => has(l.produto) && n(l.quantidade) > 0 && n(l.total) > 0)
    .map((l) => {
      let quantidade: number, unidade: string;
      if (l.categoria === 'Sementes') {
        const porEmb = n(l.sementesEmb);
        if (porEmb > 0) {
          quantidade = (n(l.quantidade) * porEmb) / 1000;
          unidade = 'mil sementes';
        } else {
          quantidade = n(l.quantidade);
          unidade = l.unidade || 'un';
        }
      } else {
        const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
        quantidade = n(l.quantidade) * b.fator;
        unidade = b.unidade;
      }
      const total = n(l.total);
      return {
        id: l.id, data: l.data, safra: l.safra || safraDaData(l.data), produto: l.produto.trim(), categoria: l.categoria, fornecedor: l.fornecedor || '—', nota: l.nota, tipo: l.tipo,
        quantidade, unidade, total, desconto: n(l.desconto), precoUnit: div(total, quantidade),
      };
    })
    .sort((a, b) => a.data.localeCompare(b.data));
}
/** Mínimo, máximo, média ponderada pela quantidade, último preço e variação entre o primeiro e o último. */
export function resumoPrecos(xs: PrecoInsumo[]) {
  if (!xs.length) return null;
  const ord = [...xs].sort((a, b) => a.data.localeCompare(b.data));
  const q = ord.reduce((a, x) => a + x.quantidade, 0);
  const precos = ord.map((x) => x.precoUnit);
  return {
    min: Math.min(...precos),
    max: Math.max(...precos),
    media: div(ord.reduce((a, x) => a + x.total, 0), q),
    ultimo: ord.at(-1)!.precoUnit,
    primeiro: ord[0].precoUnit,
    variacao: variacao(ord[0].precoUnit, ord.at(-1)!.precoUnit),
    compras: ord.length,
    quantidade: q,
  };
}

// ---------------- Simulação de rentabilidade ----------------
export interface CenarioSimulacao {
  area: number;
  scHa: number;
  preco: number; // R$/sc
  custoHa: number;
}
export function simular(c: CenarioSimulacao) {
  const producao = c.area * c.scHa;
  const receita = producao * c.preco;
  const custo = c.area * c.custoHa;
  const lucro = receita - custo;
  return {
    producao,
    receita,
    custo,
    lucro,
    lucroHa: div(lucro, c.area),
    receitaHa: c.scHa * c.preco,
    custoSaca: div(c.custoHa, c.scHa),
    equilibrioScHa: div(c.custoHa, c.preco),
    precoMinimo: div(c.custoHa, c.scHa),
    margem: receita ? (lucro / receita) * 100 : null,
  };
}
/** Custo por hectare real (lançado) de uma cultura numa safra, opcionalmente num talhão. */
export function custoHaReal(db: Db, cultura: string, safra: string, talhao?: string) {
  const linhas = results(db).filter((r) => !r.pastagem && r.safra === safra && mesma(r.cultura, cultura) && (!talhao || r.talhao === talhao));
  const area = linhas.reduce((a, r) => a + r.area, 0);
  const col = linhas.filter((r) => r.colhido);
  return {
    custoHa: div(
      linhas.reduce((a, r) => a + r.custo, 0),
      area,
    ),
    scHa: div(
      col.reduce((a, r) => a + r.sacas, 0),
      col.reduce((a, r) => a + r.area, 0),
    ),
    area,
    temCusto: allCosts(db).some((c) => c.safra === safra && mesma(c.cultura, cultura)),
  };
}

// ---------------- Comparativo entre safras: séries e indicadores ----------------
export const INDICADORES_COMPARATIVO = [
  { chave: 'area', nome: 'Área cultivada', unidade: 'ha', menorMelhor: false },
  { chave: 'scHa', nome: 'Produtividade', unidade: 'sc/ha', menorMelhor: false },
  { chave: 'custoHa', nome: 'Custo por hectare', unidade: 'R$/ha', menorMelhor: true },
  { chave: 'custo', nome: 'Custo total', unidade: 'R$', menorMelhor: true },
  { chave: 'custoSaca', nome: 'Custo por saca', unidade: 'R$/sc', menorMelhor: true },
  { chave: 'receita', nome: 'Receita bruta', unidade: 'R$', menorMelhor: false },
  { chave: 'lucro', nome: 'Lucro total', unidade: 'R$', menorMelhor: false },
  { chave: 'lucroHa', nome: 'Lucro por hectare', unidade: 'R$/ha', menorMelhor: false },
  { chave: 'margem', nome: 'Margem de lucro', unidade: '%', menorMelhor: false },
  { chave: 'diesel', nome: 'Consumo de diesel', unidade: 'L', menorMelhor: true },
  { chave: 'chuva', nome: 'Precipitação', unidade: 'mm', menorMelhor: false },
] as const;
export type ChaveIndicador = (typeof INDICADORES_COMPARATIVO)[number]['chave'];
/** Valor de cada indicador numa safra; null = sem registro (diferente de zero). */
export type ValoresSafra = Record<ChaveIndicador, number | null>;
export type GrupoComparativo = 'consolidado' | 'cultura' | 'talhao' | 'propriedade';
export interface FonteComparativo {
  id: string;
  nome: string;
  db: Db;
  preco: (cultura: string, safra: string) => number;
}
export interface FiltroComparativo {
  safras: string[];
  culturas?: string[];
  /** Nomes dos talhões (o mesmo talhão tem um id por safra). */
  talhoes?: string[];
  tipo?: string;
}
export interface SerieComparativo {
  id: string;
  rotulo: string;
  /** Média ponderada pela área de todas as séries (no modo individual). */
  media?: boolean;
  culturas: string[];
  valores: Record<string, ValoresSafra>;
}

/** Séries do comparativo: uma por propriedade, cultura ou talhão (ou uma só, consolidada), em cada safra. */
export function comparativoSeries(fontes: FonteComparativo[], f: FiltroComparativo, grupo: GrupoComparativo, comMedia = true): { safras: string[]; series: SerieComparativo[] } {
  type Linha = ResultRow & { fonte: string; nomeTalhao: string };
  type Diesel = { fonte: string; safra: string; nomeTalhao: string; cultura: string; litros: number };
  const linhas: Linha[] = [];
  const diesel: Diesel[] = [];
  const chuva = new Map<string, { mm: number; dias: number }>(); // fonte|safra
  const okCultura = (c?: string) => !f.culturas?.length || f.culturas.some((x) => mesma(x, c));
  const okTalhao = (nome: string) => !f.talhoes?.length || f.talhoes.includes(nome);
  for (const fo of fontes) {
    const nome = new Map((fo.db.areas ?? []).map((a) => [a.id!, a.nome ?? '']));
    for (const r of results(fo.db, fo.preco)) {
      if (r.pastagem || !f.safras.includes(r.safra) || !okCultura(r.cultura) || !okTalhao(nome.get(r.talhao) ?? '')) continue;
      if (f.tipo && tipoDoRegistro('colheitas', r as unknown as Rec, fo.db) !== f.tipo) continue;
      linhas.push({ ...r, fonte: fo.id, nomeTalhao: nome.get(r.talhao) ?? '' });
    }
    for (const sec of SECOES_OPERACAO)
      for (const r of fo.db[sec] ?? []) {
        const litros = maquinasDaOperacao(r).reduce((a, x) => a + n(x.litros), 0);
        const safra = r.safra || safraDaData(r.data);
        const nt = nome.get(r.talhao ?? '') ?? '';
        if (!(litros > 0) || !f.safras.includes(safra) || !okCultura(r.cultura) || !okTalhao(nt)) continue;
        if (f.tipo && has(r.cultura) && tipoDoRegistro(sec, r, fo.db) !== f.tipo) continue;
        diesel.push({ fonte: fo.id, safra, nomeTalhao: nt, cultura: culturaPadrao(r.cultura), litros });
      }
    for (const s of f.safras) chuva.set(`${fo.id}|${s}`, chuvaDaSafra(fo.db, s));
  }
  const multi = fontes.length > 1;
  const nomeFonte = new Map(fontes.map((x) => [x.id, x.nome]));
  const chave = (x: { fonte: string; nomeTalhao: string; cultura: string }): [string, string] =>
    grupo === 'consolidado' ? ['total', 'Consolidado'] : grupo === 'propriedade' ? [x.fonte, nomeFonte.get(x.fonte) ?? ''] : grupo === 'cultura' ? [semAcento(culturaPadrao(x.cultura)), culturaPadrao(x.cultura)] : [`${x.fonte}|${x.nomeTalhao}`, multi ? `${x.nomeTalhao} (${nomeFonte.get(x.fonte)})` : x.nomeTalhao];
  const grupos = new Map<string, { rotulo: string; linhas: Linha[]; diesel: Diesel[]; fontes: Set<string> }>();
  const pegar = (k: [string, string]) => grupos.get(k[0]) ?? grupos.set(k[0], { rotulo: k[1], linhas: [], diesel: [], fontes: new Set() }).get(k[0])!;
  for (const l of linhas) {
    const g = pegar(chave(l));
    g.linhas.push(l);
    g.fontes.add(l.fonte);
  }
  for (const d of diesel) {
    const k = chave(d);
    if (grupos.has(k[0]) || grupo !== 'cultura' || d.cultura) pegar(k).diesel.push(d);
  }
  const calcular = (ls: Linha[], ds: Diesel[], fs: Set<string>, safra: string): ValoresSafra => {
    const xs = ls.filter((r) => r.safra === safra);
    const col = xs.filter((r) => r.colhido);
    const area = xs.reduce((a, r) => a + r.area, 0);
    const areaCol = col.reduce((a, r) => a + r.area, 0);
    const sc = col.reduce((a, r) => a + r.sacas, 0);
    const custo = xs.reduce((a, r) => a + r.custo, 0);
    const custoCol = col.reduce((a, r) => a + r.custo, 0);
    const receita = xs.reduce((a, r) => a + r.receita, 0);
    const receitaCol = col.reduce((a, r) => a + r.receita, 0);
    const lucro = col.reduce((a, r) => a + r.lucro, 0);
    const litros = ds.filter((d) => d.safra === safra);
    const chs = [...fs].map((fo) => chuva.get(`${fo}|${safra}`)).filter((c) => c && c.dias > 0) as { mm: number }[];
    return {
      area: xs.length ? area : null,
      scHa: col.length && areaCol > 0 ? sc / areaCol : null,
      custoHa: xs.length && area > 0 ? custo / area : null,
      custo: xs.length ? custo : null,
      custoSaca: sc > 0 ? custoCol / sc : null,
      receita: col.length || receita > 0 ? receita : null,
      lucro: col.length ? lucro : null,
      lucroHa: col.length && areaCol > 0 ? lucro / areaCol : null,
      margem: col.length && receitaCol > 0 ? (lucro / receitaCol) * 100 : null,
      diesel: litros.length ? litros.reduce((a, d) => a + d.litros, 0) : null,
      chuva: chs.length ? chs.reduce((a, c) => a + c.mm, 0) / chs.length : null,
    };
  };
  const safras = [...f.safras].sort();
  const series: SerieComparativo[] = [...grupos.entries()]
    .sort((a, b) => a[1].rotulo.localeCompare(b[1].rotulo, 'pt-BR', { numeric: true }))
    .map(([id, g]) => ({
      id,
      rotulo: g.rotulo,
      culturas: [...new Set(g.linhas.map((l) => culturaPadrao(l.cultura)))],
      valores: Object.fromEntries(safras.map((s) => [s, calcular(g.linhas, g.diesel, g.fontes.size ? g.fontes : new Set(fontes.map((x) => x.id)), s)])),
    }));
  // sem nenhuma lavoura, a consolidada ainda mostra chuva e diesel da propriedade
  if (grupo === 'consolidado' && !series.length && fontes.length)
    series.push({ id: 'total', rotulo: 'Consolidado', culturas: [], valores: Object.fromEntries(safras.map((s) => [s, calcular([], diesel, new Set(fontes.map((x) => x.id)), s)])) });
  if (comMedia && grupo !== 'consolidado' && series.length > 1)
    series.push({
      id: 'media',
      rotulo: 'Total / média ponderada',
      media: true,
      culturas: [...new Set(linhas.map((l) => culturaPadrao(l.cultura)))],
      valores: Object.fromEntries(safras.map((s) => [s, calcular(linhas, diesel, new Set(fontes.map((x) => x.id)), s)])),
    });
  return { safras, series };
}
