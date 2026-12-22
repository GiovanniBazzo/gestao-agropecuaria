// Chuva diária: em cada dia, a soma de cada ponto pluviométrico e, com todos os pontos, a média entre os que registraram.
import { addDays, has, n } from './calc.ts';
import type { Rec } from './sections.ts';

export interface DiaChuva {
  data: string;
  /** mm do dia (no ponto escolhido ou média dos pontos que registraram). */
  mm: number;
  /** Pontos que registraram no dia. */
  pontos: number;
  /** Pontos em operação no dia (entre o primeiro e o último registro de cada um). */
  esperados: number;
  /** O valor é a média de mais de um ponto. */
  media: boolean;
}

const nomePonto = (r: Rec) => (r.local ?? '').trim();

/**
 * Chuva de cada dia. Com um ponto: a soma das leituras desse ponto no dia. Com todos os pontos: primeiro a soma
 * de cada ponto no dia e depois a média entre os pontos que registraram — pontos sem leitura não entram como 0 mm.
 */
export function chuvaDiaria(registros: Rec[], ponto?: string): Map<string, DiaChuva> {
  const porPonto = new Map<string, Map<string, number>>(); // ponto → data → mm
  for (const r of registros) {
    if (!r.data || !has(r.mm)) continue;
    const p = nomePonto(r);
    if (ponto && p !== ponto) continue;
    const m = porPonto.get(p) ?? new Map<string, number>();
    m.set(r.data, (m.get(r.data) ?? 0) + n(r.mm));
    porPonto.set(p, m);
  }
  const faixa = [...porPonto.values()].map((m) => {
    const ds = [...m.keys()].sort();
    return [ds[0], ds[ds.length - 1]] as const;
  });
  const dias = new Map<string, number[]>();
  for (const m of porPonto.values()) for (const [d, mm] of m) dias.set(d, [...(dias.get(d) ?? []), mm]);
  const out = new Map<string, DiaChuva>();
  for (const d of [...dias.keys()].sort()) {
    const v = dias.get(d)!;
    const esperados = faixa.filter(([a, b]) => d >= a && d <= b).length;
    out.set(d, { data: d, mm: v.reduce((a, b) => a + b, 0) / v.length, pontos: v.length, esperados: Math.max(esperados, v.length), media: porPonto.size > 1 });
  }
  return out;
}

/** Período padrão de uma safra "AAAA/AA": de 1º de julho a 30 de junho. */
export function periodoDaSafra(safra: string): { de: string; ate: string } | null {
  const a = Number(safra.slice(0, 4));
  if (!a) return null;
  return { de: `${a}-07-01`, ate: `${a + 1}-06-30` };
}

export interface ResumoDiasChuva {
  /** Dias decorridos no período (sem contar datas futuras). */
  diasPeriodo: number;
  diasComChuva: number;
  /** Dias com leitura de 0 mm. */
  diasZero: number;
  /** Dias decorridos sem nenhuma leitura (não contam como secos). */
  diasSemRegistro: number;
  /** % dos dias decorridos que têm leitura. */
  pctRegistro: number | null;
  /** Dias em que a média usou menos pontos do que os em operação. */
  diasIncompletos: number;
  mm: number;
}

/** Contagem dos dias do período: só até hoje; dias sem leitura ficam separados dos dias com 0 mm. */
export function resumoDiasChuva(diaria: Map<string, DiaChuva>, de: string, ate: string, hoje: string): ResumoDiasChuva {
  const fim = ate && ate < hoje ? ate : hoje;
  const r: ResumoDiasChuva = { diasPeriodo: 0, diasComChuva: 0, diasZero: 0, diasSemRegistro: 0, pctRegistro: null, diasIncompletos: 0, mm: 0 };
  for (const d of diaria.values()) {
    if ((de && d.data < de) || (ate && d.data > ate)) continue;
    r.mm += d.mm;
    if (d.data > fim) continue;
    if (d.mm > 0) r.diasComChuva++;
    else r.diasZero++;
    if (d.pontos < d.esperados) r.diasIncompletos++;
  }
  if (de && fim >= de) {
    let k = 0;
    for (let d = de; d <= fim && k < 40000; d = addDays(d, 1)) k++;
    r.diasPeriodo = k;
    r.diasSemRegistro = Math.max(0, k - r.diasComChuva - r.diasZero);
    r.pctRegistro = k ? ((r.diasComChuva + r.diasZero) / k) * 100 : null;
  }
  return r;
}
