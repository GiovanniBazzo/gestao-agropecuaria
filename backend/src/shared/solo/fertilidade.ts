// Interpretação da análise de solo, calagem e adubação com base no Manual RS/SC 2016 (dados em manual2016.ts).
// Todos os cálculos são feitos aqui, sem serviços externos. Módulo Beta: as recomendações devem ser revisadas
// e aprovadas pelo responsável técnico.
import {
  ARGILA,
  MO,
  CTC,
  FOSFORO,
  POTASSIO,
  CA,
  MG,
  ENXOFRE,
  MICRO,
  SMP,
  CALAGEM,
  CULTURAS_MANUAL,
  CORRECAO_TOTAL,
  EXPORTACAO,
  MANUTENCAO,
  GRAOS,
  ESTRATEGIA,
  type Classe,
  type Ref,
  type CulturaManual,
  type Anterior,
} from './manual2016.ts';

type Rec = Record<string, string> & { id?: string };
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const x = Number(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
};

/** Número no padrão brasileiro para a memória de cálculo. */
const br = (x: number, d = 2) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d }).format(x);
const refTxt = (r: Ref) => `Tabela ${r.tabela}, p. ${r.pagina}`;

export const PROFUNDIDADES = ['0–10 cm', '10–20 cm', '0–20 cm', '20–40 cm', 'Outra'];
export const SISTEMAS_CULTIVO = ['Convencional', 'Plantio direto — implantação', 'Plantio direto consolidado'];
export const ANTERIORES: Anterior[] = ['Leguminosa', 'Consorciação ou pousio', 'Gramínea'];
export const CULTURAS_RECOMENDACAO = Object.keys(CULTURAS_MANUAL) as CulturaManual[];
export { FONTE, CULTURAS_MANUAL } from './manual2016.ts';

/** Nível de cor: 1 vermelho (muito baixo) … 5 verde-escuro (muito alto). */
export const NIVEL: Record<Classe, number> = { 'Muito baixo': 1, Baixo: 2, Médio: 3, Alto: 4, 'Muito alto': 5 };
export interface Interpretacao {
  valor: number | null;
  classe: Classe | null;
  /** Rótulo exibido (ex.: "Classe 3", "Média"). */
  rotulo: string;
  ref: Ref | null;
  nota?: string;
}
const vazio = (valor: number | null = null, nota?: string): Interpretacao => ({ valor, classe: null, rotulo: '', ref: null, nota });

const cinco = (v: number, lim: readonly number[]): Classe => (v <= lim[0] ? 'Muito baixo' : v <= lim[1] ? 'Baixo' : v <= lim[2] ? 'Médio' : v <= lim[3] ? 'Alto' : 'Muito alto');
const tres = (v: number, faixa: readonly [number, number]): Classe => (v < faixa[0] ? 'Baixo' : v <= faixa[1] ? 'Médio' : 'Alto');

export function classeArgila(argila: number | null): number | null {
  if (argila === null) return null;
  return argila <= ARGILA.limites[0] ? 4 : argila <= ARGILA.limites[1] ? 3 : argila <= ARGILA.limites[2] ? 2 : 1;
}
export function classeCtc(ctc: number | null): number | null {
  if (ctc === null) return null;
  return ctc <= CTC.limites[0] ? 0 : ctc <= CTC.limites[1] ? 1 : ctc <= CTC.limites[2] ? 2 : 3;
}
const NOME_CTC = ['Baixa', 'Média', 'Alta', 'Muito alta'];
const CLASSE_CTC: Classe[] = ['Baixo', 'Médio', 'Alto', 'Muito alto'];

export interface Calculados {
  classeArgila: number | null;
  sb: number | null; // soma de bases (cmolc/dm³)
  ctcEfetiva: number | null;
  ctcPh7: number | null;
  hal: number | null;
  halEstimado: boolean;
  v: number | null; // saturação por bases %
  m: number | null; // saturação por Al %
  satCa: number | null;
  satMg: number | null;
  satK: number | null;
}
/**
 * Valores calculados. K informado em mg/dm³ (Mehlich-1) é convertido para cmolc/dm³ dividindo por 391.
 * Sem H+Al informado, ele é estimado pelo índice SMP: H+Al = e^(10,665 − 1,1483·SMP)/10 (estimativa usada pelos laboratórios do RS/SC).
 */
export function calcular(r: Rec): Calculados {
  const ca = num(r.ca), mg = num(r.mg), kMg = num(r.k), al = num(r.al), smp = num(r.smp);
  let hal = num(r.hal);
  let halEstimado = false;
  if (hal === null && smp !== null) {
    hal = Math.exp(10.665 - 1.1483 * smp) / 10;
    halEstimado = true;
  }
  const kc = kMg !== null ? kMg / 391 : null;
  const sb = ca !== null && mg !== null && kc !== null ? ca + mg + kc : null;
  const ctcEfetiva = sb !== null && al !== null ? sb + al : null;
  const ctcPh7 = sb !== null && hal !== null ? sb + hal : null;
  const pct = (a: number | null, b: number | null) => (a !== null && b ? (a / b) * 100 : null);
  return {
    classeArgila: classeArgila(num(r.argila)),
    sb,
    ctcEfetiva,
    ctcPh7,
    hal,
    halEstimado,
    v: pct(sb, ctcPh7),
    m: pct(al, ctcEfetiva),
    satCa: pct(ca, ctcPh7),
    satMg: pct(mg, ctcPh7),
    satK: pct(kc, ctcPh7),
  };
}

/** Interpreta cada parâmetro. Sem dados suficientes, a classe fica vazia (célula sem cor). */
export function interpretar(r: Rec): Record<string, Interpretacao> {
  const c = calcular(r);
  const out: Record<string, Interpretacao> = {};
  const argila = num(r.argila);
  out.argila = argila === null ? vazio() : { valor: argila, classe: null, rotulo: `Classe ${c.classeArgila}`, ref: ARGILA.ref };
  const mo = num(r.mo);
  out.mo = mo === null ? vazio() : { valor: mo, classe: mo <= MO.baixo ? 'Baixo' : mo <= MO.medio ? 'Médio' : 'Alto', rotulo: '', ref: MO.ref };
  const ctcCl = classeCtc(c.ctcPh7);
  out.ctcPh7 = ctcCl === null ? vazio(c.ctcPh7) : { valor: c.ctcPh7, classe: CLASSE_CTC[ctcCl], rotulo: NOME_CTC[ctcCl], ref: CTC.ref };
  const p = num(r.p);
  out.p =
    p === null ? vazio()
      : c.classeArgila === null ? vazio(p, 'Informe a argila para interpretar o fósforo.')
        : { valor: p, classe: cinco(p, FOSFORO.porClasse[c.classeArgila]), rotulo: '', ref: FOSFORO.ref, nota: `Argila classe ${c.classeArgila} · grupo 2 (grãos e forrageiras)` };
  const k = num(r.k);
  out.k =
    k === null ? vazio()
      : ctcCl === null ? vazio(k, 'Informe Ca, Mg, K e H+Al (ou SMP) para calcular a CTC e interpretar o potássio.')
        : { valor: k, classe: cinco(k, POTASSIO.porCtc[ctcCl]), rotulo: '', ref: POTASSIO.ref, nota: `CTC pH 7 ${NOME_CTC[ctcCl].toLowerCase()}` };
  const simples = (campo: string, faixa: readonly [number, number], ref: Ref) => {
    const v = num(r[campo]);
    out[campo] = v === null ? vazio() : { valor: v, classe: tres(v, faixa), rotulo: '', ref };
  };
  simples('ca', CA.faixa, CA.ref);
  simples('mg', MG.faixa, MG.ref);
  simples('s', ENXOFRE.faixa, ENXOFRE.ref);
  simples('cu', MICRO.cu, MICRO.ref);
  simples('zn', MICRO.zn, MICRO.ref);
  simples('mn', MICRO.mn, MICRO.ref);
  const b = num(r.b);
  out.b =
    b === null ? vazio()
      : b <= MICRO.b.baixoAte ? { valor: b, classe: 'Baixo', rotulo: '', ref: MICRO.ref }
        : b < MICRO.b.medio[0] ? vazio(b, 'Entre 0,1 e 0,2 mg/dm³: a Tabela 6.12 (p. 98) não classifica esse intervalo.')
          : { valor: b, classe: b <= MICRO.b.medio[1] ? 'Médio' : 'Alto', rotulo: '', ref: MICRO.ref };
  out.fe = { ...vazio(num(r.fe)), nota: 'O manual não interpreta o ferro (só para arroz irrigado).' };
  // Indicadores de acidez: no manual de 2016 servem só como critério de decisão da calagem (Cap. 5), sem classes.
  const refAcidez: Ref = { tabela: '5.3', pagina: 75 };
  const ph = num(r.phAgua);
  out.phAgua = { ...vazio(ph), ref: ph !== null ? refAcidez : null, nota: ph !== null ? (ph < CALAGEM.phDecisao ? 'Abaixo de 5,5: critério de calagem atingido.' : 'Igual ou acima de 5,5.') : undefined };
  out.v = { ...vazio(c.v), ref: c.v !== null ? refAcidez : null, nota: c.v !== null ? 'Usada na decisão da calagem (V ≥ 65% dispensa no plantio direto consolidado).' : undefined };
  out.m = { ...vazio(c.m), ref: c.m !== null ? refAcidez : null, nota: c.m !== null ? 'Usada na decisão da calagem (m < 10% / m ≥ 30%).' : undefined };
  for (const k2 of ['smp', 'al', 'hal', 'ctcEfetiva', 'sb', 'satCa', 'satMg', 'satK'] as const) {
    const v = k2 in c ? (c as unknown as Record<string, number | null>)[k2] : num(r[k2]);
    out[k2] = vazio(v ?? num(r[k2]));
  }
  if (c.halEstimado) out.hal.nota = 'Estimado pelo índice SMP.';
  return out;
}

// ---------------- Calagem ----------------
/** Dose (t/ha, PRNT 100%, 0–20 cm) da tabela SMP para o pH desejado; SMP com uma casa decimal. */
export function doseSmp(smp: number, ph: 5.5 | 6.0 | 6.5 = 6.0, mo?: number | null, al?: number | null): { t: number; ref: Ref; metodo: string; calculo: string } {
  const col = ph === 5.5 ? 1 : ph === 6.0 ? 2 : 3;
  if (smp > 6.3 && mo != null && al != null) {
    const [a, b, c] = SMP.poucoTamponado[ph === 5.5 ? 'ph55' : ph === 6.0 ? 'ph60' : 'ph65'];
    const t = Math.max(0, a + b * mo + c * al);
    return { t, ref: SMP.poucoTamponado.ref, metodo: 'equação para solos pouco tamponados (SMP > 6,3), com MO e Al', calculo: `NC = a + b·MO + c·Al = ${br(a, 3)} + ${br(b, 3)} × ${br(mo)} + ${br(c, 3)} × ${br(al)} = ${br(t, 3)} t/ha (pH ${br(ph, 1)}; equações da p. 72)` };
  }
  const s = Math.round(smp * 10) / 10;
  const linha = s <= 4.4 ? SMP.tabela[0] : s >= 7.1 ? SMP.tabela[SMP.tabela.length - 1] : SMP.tabela.find((l) => Math.abs(l[0] - s) < 1e-9)!;
  return { t: linha[col], ref: SMP.ref, metodo: `tabela SMP (índice ${s.toFixed(1).replace('.', ',')})`, calculo: `Índice SMP ${br(smp)} → ${br(s, 1)} na tabela → ${br(linha[col])} t/ha de calcário PRNT 100% para pH ${br(ph, 1)} (${refTxt(SMP.ref)})` };
}

export interface RecomendacaoCalagem {
  indicada: boolean;
  motivo: string;
  doseT100: number; // t/ha PRNT 100%
  doseT: number; // t/ha corrigida pelo PRNT
  modo: string;
  amostragem: string;
  refs: Ref[];
  avisos: string[];
  /** Memória de cálculo: critérios, fórmulas com os valores e arredondamentos. */
  memoria: string[];
}
/**
 * Necessidade de calagem para grãos e forrageiras anuais (pH de referência 6,0) — Tabela 5.3, p. 75.
 * `camada1020`: análise 10–20 cm do mesmo talhão e data (plantio direto consolidado).
 */
export function calagem(r: Rec, camada1020?: Rec | null): RecomendacaoCalagem {
  const sistema = r.sistema || 'Convencional';
  const ph = num(r.phAgua), smp = num(r.smp), mo = num(r.mo), al = num(r.al);
  const c = calcular(r);
  const prnt = num(r.prnt) ?? 100;
  const refs: Ref[] = [CALAGEM.ref];
  const avisos: string[] = [];
  const mem: string[] = [];
  const sem = (motivo: string, amostragem = ''): RecomendacaoCalagem => {
    mem.push(`Resultado: ${motivo}`);
    return { indicada: false, motivo, doseT100: 0, doseT: 0, modo: '', amostragem, refs, avisos, memoria: mem };
  };
  if (ph === null || smp === null) return sem('Informe o pH em água e o índice SMP para calcular a calagem.');
  mem.push(`Sistema de cultivo: ${sistema} · camada analisada: ${r.profundidade || 'não informada'} · pH em água ${br(ph, 1)} · índice SMP ${br(smp, 1)}${c.v !== null ? ` · V ${br(c.v, 0)}%` : ''}${c.m !== null ? ` · m ${br(c.m, 0)}%` : ''}.`);
  mem.push(`Critério de decisão (${refTxt(CALAGEM.ref)}): calagem indicada quando o pH em água < 5,5 (pH de referência 6,0 para grãos).`);
  const fim = (t100: number, modo: string, amostragem: string, motivo: string): RecomendacaoCalagem => {
    if (prnt !== 100) refs.push(CALAGEM.prnt.ref);
    const bruto = (t100 * 100) / prnt;
    mem.push(`Correção pelo PRNT: dose = ${br(t100, 3)} × 100 ÷ ${br(prnt, 1)} = ${br(bruto, 4)} t/ha → arredondado ${br(Math.round(bruto * 100) / 100)} t/ha.`);
    mem.push(`Aplicação: ${modo}.`);
    return { indicada: t100 > 0, motivo, doseT100: t100, doseT: bruto, modo, amostragem, refs, avisos, memoria: mem };
  };
  if (sistema === 'Plantio direto consolidado') {
    // camada 10–20 cm com restrição (pH < 5,5 e m ≥ 30%): reiniciar com 1 SMP, média das camadas, incorporado
    if (camada1020) {
      const c2 = calcular(camada1020);
      const ph2 = num(camada1020.phAgua), smp2 = num(camada1020.smp);
      if (ph2 !== null && smp2 !== null) mem.push(`Camada 10–20 cm: pH ${br(ph2, 1)} e m ${br(c2.m ?? 0, 0)}% → ${ph2 < CALAGEM.phDecisao && (c2.m ?? 0) >= CALAGEM.restricao.m ? 'com restrição (pH < 5,5 e m ≥ 30%)' : 'sem restrição em profundidade'}.`);
      if (ph2 !== null && smp2 !== null && ph2 < CALAGEM.phDecisao && (c2.m ?? 0) >= CALAGEM.restricao.m) {
        mem.push(`SMP médio das camadas = (${br(smp, 1)} + ${br(smp2, 1)}) ÷ 2 = ${br((smp + smp2) / 2, 2)}.`);
        const d = doseSmp((smp + smp2) / 2, 6.0);
        mem.push(d.calculo);
        refs.push(d.ref);
        return fim(d.t, 'Incorporado (reiniciar o plantio direto)', '10–20 cm', `Camada 10–20 cm com restrição (pH ${ph2.toFixed(1).replace('.', ',')} e saturação por Al ${(c2.m ?? 0).toFixed(0)}%): 1 SMP para pH 6,0 com a média do SMP das camadas (${d.metodo}).`);
      }
    } else avisos.push('Sem análise da camada 10–20 cm: não foi possível verificar restrição em profundidade.');
    if (ph >= CALAGEM.phDecisao) return sem(`pH ${ph.toFixed(1).replace('.', ',')} ≥ 5,5: calagem não indicada.`, '0–10 cm');
    if (c.v !== null && c.m !== null && c.v >= CALAGEM.pdConsolidado.excecaoV && c.m < CALAGEM.pdConsolidado.excecaoM)
      return sem(`pH abaixo de 5,5, mas V ${c.v.toFixed(0)}% ≥ 65% e saturação por Al ${c.m.toFixed(0)}% < 10%: não aplicar (nota 1 da Tabela 5.3).`, '0–10 cm');
    const d = doseSmp(smp, 6.0, mo, al);
    mem.push(d.calculo);
    refs.push(d.ref);
    const t = Math.min(d.t * CALAGEM.pdConsolidado.fracao, CALAGEM.pdConsolidado.maxT);
    mem.push(`Plantio direto consolidado: dose = ¼ × ${br(d.t, 3)} = ${br(d.t * CALAGEM.pdConsolidado.fracao, 3)} t/ha${d.t * CALAGEM.pdConsolidado.fracao > CALAGEM.pdConsolidado.maxT ? ' → limitada a 5 t/ha' : ''} (PRNT 100%).`);
    if (d.t * CALAGEM.pdConsolidado.fracao > CALAGEM.pdConsolidado.maxT) avisos.push('Dose limitada a 5 t/ha (PRNT 100%) na aplicação superficial.');
    return fim(t, 'Superficial, sem incorporar', '0–10 cm', `pH < 5,5: ¼ da dose SMP para pH 6,0 (${d.metodo}).`);
  }
  if (ph >= CALAGEM.phDecisao) return sem(`pH ${ph.toFixed(1).replace('.', ',')} ≥ 5,5: calagem não indicada.`, '0–20 cm');
  const d = doseSmp(smp, 6.0, mo, al);
  mem.push(d.calculo, `Sistema convencional / implantação: 1 SMP = ${br(d.t, 3)} t/ha (PRNT 100%), incorporado em 0–20 cm.`);
  refs.push(d.ref);
  if (r.profundidade && r.profundidade !== '0–20 cm') avisos.push('A tabela SMP vale para a camada 0–20 cm; esta amostra é de ' + r.profundidade + '.');
  return fim(d.t, 'Incorporado', '0–20 cm', `pH < 5,5: 1 SMP para pH 6,0 (${d.metodo}).`);
}

// ---------------- Adubação ----------------
export interface RecomendacaoAdubacao {
  cultura: CulturaManual;
  expectativa: number;
  n: number | null;
  nFaixa: string;
  p: number;
  k: number;
  pAte: boolean; // valor "até" (muito alto no 2º cultivo)
  kAte: boolean;
  classeP: Classe | null;
  classeK: Classe | null;
  refs: Ref[];
  notas: string[];
  detalheP: NutrienteRecomendado;
  detalheK: NutrienteRecomendado;
  estrategia: 'Correção total' | 'Correção gradual';
  memoriaN: string[];
}
const IDX: Record<Classe, number> = { 'Muito baixo': 0, Baixo: 1, Médio: 2, Alto: 3, 'Muito alto': 4 };

/** Recomendação de N, P₂O₅ e K₂O (kg/ha) pela cultura, classes de P e K, cultivo e expectativa de produtividade. */
/** Cultura anterior informada → coluna da tabela de N do manual. */
export const ANTERIORES_OPCOES = ['Gramínea', 'Leguminosa', 'Oleaginosa', 'Brassicácea', 'Consórcio', 'Pousio'];
function colunaAnterior(ant: string | undefined): Anterior {
  switch (ant) {
    case 'Leguminosa':
    case 'Brassicácea': // nabo forrageiro: tratado como leguminosa (p. 126)
      return 'Leguminosa';
    case 'Consórcio':
    case 'Pousio':
    case 'Oleaginosa':
    case 'Consorciação ou pousio':
      return 'Consorciação ou pousio';
    default:
      return 'Gramínea';
  }
}

export type TipoAdubacao = 'Correção total + manutenção' | 'Correção gradual + manutenção' | 'Manutenção' | 'Reposição' | 'Não aplicar';
export interface NutrienteRecomendado {
  nutriente: 'P₂O₅' | 'K₂O';
  classe: Classe | null;
  tipo: TipoAdubacao | null;
  correcao: number;
  manutencao: number;
  reposicao: number;
  total: number;
  ate: boolean; // valor máximo ("até"), muito alto no 2º cultivo
  explicacao: string;
  /** Tabela do manual usada para este nutriente. */
  ref: Ref | null;
  /** Memória de cálculo do nutriente. */
  memoria: string[];
}

/**
 * P₂O₅ ou K₂O pela classe do nutriente (cada um avaliado separadamente):
 * - Muito baixo, Baixo e Médio: correção + manutenção. Correção total (Tabela 6.1.1) no 1º cultivo, só manutenção no 2º;
 *   correção gradual = valores das tabelas da cultura (2/3 da correção no 1º, 1/3 no 2º, com a manutenção).
 * - Alto: manutenção. Muito alto: não aplicar no 1º cultivo (até a manutenção no 2º) ou reposição pela Tabela 6.1.3.
 * A manutenção cresce com a expectativa acima da referência; a correção não.
 */
function nutriente(
  cultura: CulturaManual,
  nome: 'P₂O₅' | 'K₂O',
  classe: Classe | null,
  t: (typeof CULTURAS_MANUAL)[CulturaManual],
  tab: { primeiro: readonly number[]; segundo: readonly number[] },
  incremento: number,
  extra: number,
  segundo: boolean,
  total: boolean,
  reposicao: { kgT: number; exp: number } | null,
): NutrienteRecomendado {
  const mem: string[] = [];
  const vazio: NutrienteRecomendado = { nutriente: nome, classe, tipo: null, correcao: 0, manutencao: 0, reposicao: 0, total: 0, ate: false, explicacao: '', ref: null, memoria: mem };
  if (!classe) {
    mem.push('Sem classe de teor: não é possível calcular.');
    return vazio;
  }
  const exp = t.referencia + extra;
  const inc = extra > 0 ? ` + (${br(exp, 2)} − ${br(t.referencia, 2)}) × ${br(incremento, 1)}` : '';
  const cultivo = segundo ? '2º cultivo' : '1º cultivo';
  // manutenção: Tabela 6.1.2 nos grãos (igual à classe Alto da tabela da cultura); nas demais culturas, a classe Alto
  const m612 = MANUTENCAO.porCultura[cultura];
  const manut = m612 ? (nome === 'P₂O₅' ? m612.p : m612.k) + extra * incremento : tab.primeiro[IDX.Alto] + extra * incremento;
  const refManut: Ref = m612 ? MANUTENCAO.ref : t.ref;
  const baseManut = m612 ? (nome === 'P₂O₅' ? m612.p : m612.k) : tab.primeiro[IDX.Alto];
  const linhaManut = `Manutenção = ${br(baseManut, 1)}${inc} = ${br(manut, 2)} kg/ha (${refTxt(refManut)}${extra > 0 ? `; incremento da ${refTxt(t.ref)}` : ''}).`;
  if (classe === 'Muito alto') {
    if (reposicao) {
      const rep = reposicao.kgT * reposicao.exp;
      mem.push(`Critério: teor muito alto → reposição do exportado pelos grãos.`, `Reposição = ${br(reposicao.kgT, 2)} kg/t × ${br(reposicao.exp, 2)} t/ha = ${br(rep, 2)} kg/ha (${refTxt(EXPORTACAO.ref)}).`);
      return { ...vazio, tipo: 'Reposição', reposicao: rep, total: rep, ref: EXPORTACAO.ref, explicacao: `Teor muito alto: repõe o que os grãos exportam, ${reposicao.kgT} kg/t × ${reposicao.exp} t.` };
    }
    const v = segundo ? tab.segundo[IDX['Muito alto']] + extra * incremento : 0;
    mem.push(segundo ? `Critério: muito alto no 2º cultivo → até ${br(tab.segundo[IDX['Muito alto']], 1)}${inc} = ${br(v, 2)} kg/ha (${refTxt(t.ref)}).` : `Critério: muito alto no 1º cultivo → não aplicar (${refTxt(ESTRATEGIA.ref)}).`);
    return segundo
      ? { ...vazio, tipo: 'Manutenção', manutencao: v, total: v, ate: true, ref: t.ref, explicacao: 'Muito alto no 2º cultivo: até a dose de manutenção.' }
      : { ...vazio, tipo: 'Não aplicar', ref: ESTRATEGIA.ref, explicacao: 'Muito alto: não aplicar no 1º cultivo (ou 20–30 kg/ha na semeadura, p. 109–110).' };
  }
  if (classe === 'Alto') mem.push('Critério: teor alto → só manutenção.', linhaManut);
  if (classe === 'Alto') return { ...vazio, tipo: 'Manutenção', manutencao: manut, total: manut, ref: refManut, explicacao: 'Teor alto: só manutenção (repõe o que a cultura retira).' };
  if (total) {
    const corr = segundo ? 0 : (classe === 'Médio' ? (nome === 'P₂O₅' ? CORRECAO_TOTAL.p.Médio : CORRECAO_TOTAL.k.Médio) : nome === 'P₂O₅' ? CORRECAO_TOTAL.p[classe] : CORRECAO_TOTAL.k[classe]);
    mem.push(
      `Critério: teor ${classe.toLowerCase()} com correção total → ${segundo ? 'correção feita no 1º cultivo; agora só manutenção' : 'correção total no 1º cultivo + manutenção'}.`,
      ...(segundo ? [] : [`Correção total (classe ${classe.toLowerCase()}) = ${br(corr, 1)} kg/ha (${refTxt(CORRECAO_TOTAL.ref)}).`]),
      linhaManut,
      `Total = ${br(corr, 1)} + ${br(manut, 2)} = ${br(corr + manut, 2)} kg/ha.`,
    );
    return {
      ...vazio,
      tipo: segundo ? 'Manutenção' : 'Correção total + manutenção',
      correcao: corr,
      manutencao: manut,
      total: corr + manut,
      ref: segundo ? refManut : CORRECAO_TOTAL.ref,
      explicacao: segundo ? 'Correção total feita no 1º cultivo: agora só manutenção.' : `Correção total de ${corr} kg/ha (Tabela 6.1.1, p. 105) + manutenção de ${Math.round(manut)} kg/ha.`,
    };
  }
  const daTabela = (segundo ? tab.segundo : tab.primeiro)[IDX[classe]];
  const v = daTabela + extra * incremento;
  const corr = Math.max(0, v - manut);
  mem.push(
    `Critério: teor ${classe.toLowerCase()} → ${corr > 0 ? 'correção gradual + manutenção' : 'manutenção'} (${refTxt(ESTRATEGIA.ref)}).`,
    `Dose = ${br(daTabela, 1)} (${refTxt(t.ref)}, classe ${classe.toLowerCase()}, ${cultivo})${inc} = ${br(v, 2)} kg/ha.`,
    linhaManut,
    ...(corr > 0 ? [`Correção = dose − manutenção = ${br(v, 2)} − ${br(manut, 2)} = ${br(corr, 2)} kg/ha.`] : []),
  );
  return {
    ...vazio,
    tipo: corr > 0 ? 'Correção gradual + manutenção' : 'Manutenção',
    correcao: corr,
    manutencao: manut,
    total: v,
    ref: t.ref,
    explicacao: corr > 0 ? `Correção gradual (${segundo ? '1/3' : classe === 'Médio' ? 'total' : '2/3'} da correção) + manutenção, Tabela ${t.ref.tabela}.` : 'Manutenção.',
  };
}

/** Recomendação de N, P₂O₅ e K₂O (kg/ha) pela cultura, classes de P e K, cultivo, estratégia de correção e expectativa. */
export function adubacao(r: Rec): RecomendacaoAdubacao | null {
  const cultura = r.culturaRec as CulturaManual;
  const t = CULTURAS_MANUAL[cultura];
  if (!t) return null;
  const it = interpretar(r);
  const exp = num(r.expectativa) ?? t.referencia;
  const segundo = r.cultivo === '2º cultivo';
  const extra = Math.max(0, exp - t.referencia);
  const notas = [...t.obs];
  const refs: Ref[] = [t.ref];
  const cp = it.p.classe;
  const ck = it.k.classe;
  const graos = GRAOS.includes(cultura);
  const cls = calcular(r);
  const soloLeve = (num(r.argila) ?? 100) < 20 || (cls.ctcPh7 ?? 100) < 7.5;
  let total = r.estrategia === 'Correção total';
  if (total && !graos) {
    total = false;
    notas.push('Correção total disponível só para grãos (Tabela 6.1.1); usada a tabela da cultura.');
  }
  if (total && soloLeve) {
    total = false;
    notas.push('Argila < 20% ou CTC < 7,5: correção total não recomendada (p. 104); usada a correção gradual.');
  }
  const exportacao = EXPORTACAO.porCultura[cultura];
  // muito alto: reposição automática pela Tabela 6.1.3 (só grãos), a menos que o produtor escolha não aplicar
  const repo = r.muitoAlto !== 'Não aplicar' && exportacao ? exportacao : null;
  if ((cp === 'Muito alto' || ck === 'Muito alto') && !exportacao) notas.push('Teor muito alto: a Tabela 6.1.3 (reposição) não se aplica a esta cultura; usada a tabela da cultura.');
  const np = nutriente(cultura, 'P₂O₅', cp, t, t.p, t.incremento.p, extra, segundo, total, repo ? { kgT: repo.p, exp } : null);
  const nk = nutriente(cultura, 'K₂O', ck, t, t.k, t.incremento.k, extra, segundo, total, repo ? { kgT: repo.k, exp } : null);
  if (total) refs.push(CORRECAO_TOTAL.ref);
  if (MANUTENCAO.porCultura[cultura] && [np, nk].some((x) => x.manutencao > 0)) refs.push(MANUTENCAO.ref);
  if (repo && (cp === 'Muito alto' || ck === 'Muito alto')) refs.push(EXPORTACAO.ref);
  refs.push(ESTRATEGIA.ref);
  if (!cp) notas.push('Fósforo sem interpretação: informe P e argila.');
  if (!ck) notas.push('Potássio sem interpretação: informe K, Ca, Mg e H+Al (ou SMP).');
  if (extra > 0) notas.push(`Expectativa ${exp} ${t.unidadeRendimento}: manutenção somada de ${t.incremento.p} kg de P₂O₅ e ${t.incremento.k} kg de K₂O por tonelada acima de ${t.referencia}.`);
  let n: number | null = null;
  let nFaixa = '';
  const memoriaN: string[] = [];
  if (!t.n) memoriaN.push(cultura === 'Soja' || cultura === 'Feijão' ? 'Leguminosa: N não recomendado (fixação biológica; inocular as sementes).' : 'Sem tabela de N para esta cultura.');
  if (t.n) {
    const mo = num(r.mo);
    if (mo === null) notas.push('Nitrogênio: informe a matéria orgânica.');
    else {
      const i = t.n.mo.findIndex((lim) => mo <= lim);
      const ci = i < 0 ? t.n.mo.length : i;
      const ant = colunaAnterior(r.anterior);
      const tab = t.n.doses.todas ?? t.n.doses[ant] ?? t.n.doses.Gramínea!;
      const d = tab[ci];
      const inc = t.n.incremento.todas ?? t.n.incremento[ant] ?? 0;
      const faixaMo = ci === 0 ? `≤ ${br(t.n.mo[0], 1)}%` : ci >= t.n.mo.length ? `> ${br(t.n.mo[t.n.mo.length - 1], 1)}%` : `${br(t.n.mo[ci - 1], 1)}–${br(t.n.mo[ci], 1)}%`;
      if (Array.isArray(d)) {
        // faixa: menor valor após leguminosa, maior nos demais casos
        const [lo, hi] = d as readonly [number, number];
        n = ant === 'Leguminosa' ? lo : hi;
        nFaixa = `${lo}–${hi}`;
      } else n = d as number;
      memoriaN.push(`MO ${br(mo, 1)}% (faixa ${faixaMo}) · cultura anterior: ${r.anterior || 'Gramínea'} (coluna ${t.n.doses.todas ? 'única' : ant.toLowerCase()}) → ${Array.isArray(d) ? `faixa ${nFaixa}, usado ${n}` : n} kg N/ha (${refTxt(t.ref)}).`);
      if (extra > 0 && inc) memoriaN.push(`Expectativa: ${br(n, 1)} + (${br(exp, 2)} − ${br(t.referencia, 2)}) × ${br(inc, 1)} = ${br(n + extra * inc, 2)} kg N/ha.`);
      n += extra * inc;
      if (extra > 0 && inc) notas.push(`N: somados ${inc} kg por tonelada acima de ${t.referencia}.`);
      // matéria seca da cultura anterior (milho e silagem, p. 126–127 e 149–150)
      const ms = num(r.msAnterior);
      const a = r.anterior || 'Gramínea';
      if (ms !== null && (cultura === 'Milho' || cultura === 'Milho para silagem')) {
        let aj = 0;
        if (cultura === 'Milho') {
          if (a === 'Leguminosa' && ms > 3) aj = -20;
          else if ((a === 'Brassicácea' || a === 'Consórcio') && ms <= 4) aj = 20;
          else if (a === 'Gramínea' && ms > 4) aj = ms > 6 ? 40 : 20;
        } else if ((a === 'Leguminosa' && ms > 3) || (a === 'Brassicácea' && ms > 4)) aj = -25;
        if (aj) {
          memoriaN.push(`Matéria seca da cultura anterior (${br(ms, 1)} t/ha): ${br(n, 2)} ${aj > 0 ? '+' : '−'} ${Math.abs(aj)} = ${br(n + aj, 2)} kg N/ha.`);
          n += aj;
          notas.push(`Cultura anterior ${a.toLowerCase()} com ${ms} t/ha de matéria seca: ${aj > 0 ? '+' : ''}${aj} kg N/ha (faixa do manual, p. ${cultura === 'Milho' ? '126–127' : '149–150'}).`);
        }
      } else if (ms !== null && t.n) notas.push('Matéria seca da cultura anterior: o manual só ajusta o N por ela no milho e na silagem.');
      if (a === 'Oleaginosa') notas.push('Oleaginosa (canola, girassol): o manual não tem coluna própria; usada a de consorciação/pousio.');
      if (a === 'Brassicácea') notas.push(`Nabo forrageiro tratado como leguminosa ${(num(r.mo) ?? 0) < 3 ? 'de baixa produção (MO < 3%)' : 'de média produção'} (p. 126).`);
      notas.push(t.n.obs);
      n = Math.max(0, n);
      memoriaN.push(`N recomendado: ${br(n, 2)} → arredondado ${Math.round(n)} kg/ha.`);
    }
  }
  if (cultura === 'Soja' || cultura === 'Feijão') {
    const s = num(r.s);
    if (s !== null && s <= ENXOFRE.leguminosas) notas.push(`S ${s} mg/dm³: para leguminosas o teor deve ser > 10 mg/dm³ (nota da Tabela 6.11).`);
  }
  for (const x of [np, nk]) if (x.classe) x.memoria.push(`Total ${x.nutriente}: ${br(x.total, 2)} → arredondado ${Math.round(x.total)} kg/ha${x.ate ? ' (valor máximo)' : ''}.`);
  return { cultura, expectativa: exp, n, nFaixa, p: Math.round(np.total), k: Math.round(nk.total), pAte: np.ate, kAte: nk.ate, classeP: cp, classeK: ck, refs, notas, detalheP: np, detalheK: nk, estrategia: total ? 'Correção total' : 'Correção gradual', memoriaN };
}
export { CORRECAO_TOTAL };

// ---------------- Formulações ----------------
export interface Formulacao {
  nome: string;
  n: number;
  p: number;
  k: number;
  precoKg: number; // R$/kg
}
export interface PlanoFormulacao {
  formulacao: Formulacao;
  doseHa: number; // kg/ha da formulação
  forneceN: number;
  forneceP: number;
  forneceK: number;
  complementoK: number; // kg/ha de KCl (60% K₂O)
  complementoN: number; // kg/ha de ureia (45% N), em cobertura
  custoHa: number;
  saldo: { n: number; p: number; k: number };
}
export const KCL = { nome: 'Cloreto de potássio (KCl)', k: 60 };
export const UREIA = { nome: 'Ureia', n: 45 };
/**
 * Dose da formulação para atender o P₂O₅ (ou o K₂O, se a fórmula não tiver P), com complemento de K por KCl
 * e de N por ureia. Preços do KCl e da ureia: os informados (R$/kg).
 */
export function planejarFormulacao(rec: { n: number | null; p: number; k: number }, f: Formulacao, precoKcl: number, precoUreia: number): PlanoFormulacao {
  const necN = rec.n ?? 0;
  const dose = f.p > 0 ? (rec.p / f.p) * 100 : f.k > 0 ? (rec.k / f.k) * 100 : f.n > 0 ? (necN / f.n) * 100 : 0;
  const forneceN = (dose * f.n) / 100;
  const forneceP = (dose * f.p) / 100;
  const forneceK = (dose * f.k) / 100;
  const complementoK = Math.max(0, rec.k - forneceK) / (KCL.k / 100);
  const complementoN = Math.max(0, necN - forneceN) / (UREIA.n / 100);
  const custoHa = dose * f.precoKg + complementoK * precoKcl + complementoN * precoUreia;
  return {
    formulacao: f,
    doseHa: dose,
    forneceN,
    forneceP,
    forneceK,
    complementoK,
    complementoN,
    custoHa,
    saldo: { n: forneceN + complementoN * (UREIA.n / 100) - necN, p: forneceP - rec.p, k: forneceK + complementoK * (KCL.k / 100) - rec.k },
  };
}
/** "05-20-20" → { n: 5, p: 20, k: 20 } */
export function lerFormula(s: string): { n: number; p: number; k: number } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/.exec(s);
  return m ? { n: Number(m[1].replace(',', '.')), p: Number(m[2].replace(',', '.')), k: Number(m[3].replace(',', '.')) } : null;
}

// ---------------- Diagnóstico ----------------
export function diagnostico(r: Rec): string[] {
  const it = interpretar(r);
  const c = calcular(r);
  const out: string[] = [];
  const nome: Record<string, string> = { mo: 'Matéria orgânica', p: 'Fósforo', k: 'Potássio', ca: 'Cálcio', mg: 'Magnésio', s: 'Enxofre', cu: 'Cobre', zn: 'Zinco', b: 'Boro', mn: 'Manganês' };
  const baixos = Object.keys(nome).filter((k) => it[k]?.classe && NIVEL[it[k].classe!] <= 2);
  const altos = Object.keys(nome).filter((k) => it[k]?.classe && NIVEL[it[k].classe!] >= 4);
  if (c.classeArgila) out.push(`Solo de argila classe ${c.classeArgila}${c.ctcPh7 !== null ? `, CTC pH 7 ${c.ctcPh7.toFixed(1).replace('.', ',')} cmolc/dm³ (${it.ctcPh7.rotulo.toLowerCase()})` : ''}.`);
  const ph = num(r.phAgua);
  if (ph !== null) out.push(ph < CALAGEM.phDecisao ? `Acidez: pH ${ph.toFixed(1).replace('.', ',')} abaixo de 5,5${c.m !== null ? `, saturação por Al ${c.m.toFixed(0)}%` : ''}${c.v !== null ? `, V ${c.v.toFixed(0)}%` : ''}. Avaliar calagem.` : `Acidez: pH ${ph.toFixed(1).replace('.', ',')}, sem necessidade de calagem pelo critério do pH.`);
  if (baixos.length) out.push(`Teores baixos ou muito baixos: ${baixos.map((k) => `${nome[k]} (${it[k].classe!.toLowerCase()})`).join(', ')}.`);
  if (altos.length) out.push(`Teores altos ou muito altos: ${altos.map((k) => `${nome[k]} (${it[k].classe!.toLowerCase()})`).join(', ')}.`);
  if (!baixos.length && !altos.length && Object.keys(nome).some((k) => it[k]?.classe)) out.push('Teores interpretados na faixa média.');
  if (!out.length) out.push('Preencha a análise para gerar o diagnóstico.');
  return out;
}

// ---------------- Coleta com várias profundidades ----------------
/** Mesma coleta: campo "coleta" ou, nos registros antigos, mesmo talhão, data e amostra. */
export const chaveColeta = (r: Rec) => r.coleta || `${r.talhao}|${r.data}|${(r.amostra ?? '').trim().toLowerCase()}`;
export const PARAMETROS_QUIMICOS = ['argila', 'mo', 'phAgua', 'smp', 'al', 'hal', 'p', 'k', 'ca', 'mg', 's', 'cu', 'zn', 'b', 'mn', 'fe'];
const ordemProf = (p?: string) => { const i = PROFUNDIDADES.indexOf(p ?? ''); return i < 0 ? 99 : i; };
export const ordenarProfundidades = (rs: Rec[]) => [...rs].sort((a, b) => ordemProf(a.profundidade) - ordemProf(b.profundidade) || (a.profundidade ?? '').localeCompare(b.profundidade ?? ''));

/**
 * Camada de referência do manual para calagem e adubação (Tabela 5.3, p. 75):
 * plantio direto consolidado → 0–10 cm (a 10–20 cm verifica restrição em profundidade);
 * convencional e implantação do plantio direto → 0–20 cm; sem ela, a média das camadas 0–10 e 10–20 cm.
 */
export function amostraReferencia(camadas: Rec[]): { rec: Rec; camada1020: Rec | null; descricao: string } | null {
  if (!camadas.length) return null;
  const por = (p: string) => camadas.find((c) => c.profundidade === p) ?? null;
  const base = camadas[0];
  const sistema = camadas.find((c) => c.sistema)?.sistema ?? 'Convencional';
  const c010 = por('0–10 cm');
  const c1020 = por('10–20 cm');
  const c020 = por('0–20 cm');
  if (sistema === 'Plantio direto consolidado') {
    const rec = c010 ?? c020 ?? base;
    return { rec, camada1020: c1020, descricao: rec.profundidade === '0–10 cm' ? 'camada 0–10 cm (plantio direto consolidado)' : `camada ${rec.profundidade} (o manual pede 0–10 cm no plantio direto consolidado)` };
  }
  if (c020) return { rec: c020, camada1020: null, descricao: 'camada 0–20 cm' };
  if (c010 && c1020) {
    // média das duas camadas de 10 cm equivale à amostra de 0–20 cm
    const media: Rec = { ...c010, profundidade: '0–20 cm' };
    for (const k of PARAMETROS_QUIMICOS) {
      const a = num(c010[k]), b = num(c1020[k]);
      if (a !== null && b !== null) media[k] = String((a + b) / 2);
      else if (a !== null || b !== null) media[k] = String(a ?? b);
    }
    return { rec: media, camada1020: null, descricao: 'média das camadas 0–10 e 10–20 cm (equivale à 0–20 cm do manual)' };
  }
  return { rec: c010 ?? base, camada1020: null, descricao: `camada ${(c010 ?? base).profundidade} (o manual pede 0–20 cm neste sistema)` };
}

// ---------------- Memória de cálculo ----------------
export interface BlocoMemoria {
  titulo: string;
  linhas: string[];
}
/** Memória de cálculo completa (dados usados, interpretação de P e K, calagem e adubação), na ordem do cálculo. */
export function memoriaCalculo(r: Rec, cal: RecomendacaoCalagem, adub: RecomendacaoAdubacao | null, camada?: string): BlocoMemoria[] {
  const c = calcular(r);
  const it = interpretar(r);
  const out: BlocoMemoria[] = [];
  out.push({
    titulo: 'Dados considerados',
    linhas: [
      `Profundidade da análise usada: ${camada ?? r.profundidade ?? 'não informada'}.`,
      `Sistema de cultivo: ${r.sistema || 'Convencional (não informado)'} · cultura: ${r.culturaRec || 'não informada'} · ${r.cultivo || '1º cultivo'}.`,
      ...(adub ? [`Expectativa de produtividade: ${br(adub.expectativa, 2)} ${CULTURAS_MANUAL[adub.cultura].unidadeRendimento} (referência do manual: ${br(CULTURAS_MANUAL[adub.cultura].referencia, 1)}).`] : []),
      `Estratégia de correção de P e K: ${adub?.estrategia ?? r.estrategia ?? 'Automático'} · teor muito alto: ${r.muitoAlto || 'Automático'}.`,
    ],
  });
  const kc = num(r.k);
  const interp: string[] = [];
  const p = num(r.p);
  if (p !== null) {
    if (c.classeArgila === null) interp.push(`Fósforo ${br(p, 1)} mg/dm³: sem argila não há classe (${refTxt(ARGILA.ref)}).`);
    else {
      const lim = FOSFORO.porClasse[c.classeArgila];
      interp.push(`Argila ${br(num(r.argila) ?? 0, 0)}% → classe ${c.classeArgila} (${refTxt(ARGILA.ref)}).`);
      interp.push(`Fósforo Mehlich-1 ${br(p, 1)} mg/dm³, grupo 2 (grãos e forrageiras), classe de argila ${c.classeArgila}: MB ≤ ${br(lim[0], 1)} · B ≤ ${br(lim[1], 1)} · M ≤ ${br(lim[2], 1)} · A ≤ ${br(lim[3], 1)} · MA > ${br(lim[3], 1)} → ${it.p.classe} (${refTxt(FOSFORO.ref)}).`);
    }
  }
  if (kc !== null) {
    if (c.ctcPh7 === null) interp.push(`Potássio ${br(kc, 0)} mg/dm³: sem Ca, Mg, K e H+Al (ou SMP) não há CTC para classificar.`);
    else {
      const cl = classeCtc(c.ctcPh7)!;
      const lim = POTASSIO.porCtc[cl];
      interp.push(`CTC pH 7 = Ca + Mg + K/391 + H+Al = ${br(num(r.ca) ?? 0)} + ${br(num(r.mg) ?? 0)} + ${br(kc / 391, 3)} + ${br(c.hal ?? 0)}${c.halEstimado ? ' (H+Al estimado pelo SMP: e^(10,665 − 1,1483 × SMP) ÷ 10)' : ''} = ${br(c.ctcPh7)} cmolc/dm³ → ${NOME_CTC[cl].toLowerCase()} (${refTxt(CTC.ref)}).`);
      interp.push(`Potássio ${br(kc, 0)} mg/dm³, CTC ${NOME_CTC[cl].toLowerCase()}: MB ≤ ${lim[0]} · B ≤ ${lim[1]} · M ≤ ${lim[2]} · A ≤ ${lim[3]} · MA > ${lim[3]} → ${it.k.classe} (${refTxt(POTASSIO.ref)}).`);
    }
  }
  if (interp.length) out.push({ titulo: 'Interpretação do fósforo e do potássio', linhas: interp });
  out.push({ titulo: 'Calagem', linhas: cal.memoria });
  if (adub) {
    out.push({ titulo: 'Nitrogênio (N)', linhas: adub.memoriaN.length ? adub.memoriaN : ['Informe a matéria orgânica para calcular o N.'] });
    out.push({ titulo: 'Fósforo (P₂O₅)', linhas: adub.detalheP.memoria });
    out.push({ titulo: 'Potássio (K₂O)', linhas: adub.detalheK.memoria });
  }
  return out;
}
