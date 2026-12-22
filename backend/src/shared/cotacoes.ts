// Cotações agrícolas da Bolsa de Chicago (CBOT): contratos, horário do pregão e vencimento do contrato futuro.

export interface Commodity {
  /** Nome na fonte de dados (API Ninjas). */
  chave: 'soybean' | 'corn' | 'wheat';
  nome: string;
  simbolo: 'ZS' | 'ZC' | 'ZW';
  /** Página da commodity no Investing.com (Brasil). */
  investing: string;
}
export const COMMODITIES: Commodity[] = [
  { chave: 'soybean', nome: 'Soja', simbolo: 'ZS', investing: 'https://br.investing.com/commodities/us-soybeans' },
  { chave: 'corn', nome: 'Milho', simbolo: 'ZC', investing: 'https://br.investing.com/commodities/us-corn' },
  { chave: 'wheat', nome: 'Trigo', simbolo: 'ZW', investing: 'https://br.investing.com/commodities/us-wheat' },
];
export const INVESTING_GRAOS = 'https://br.investing.com/commodities/grains';

export interface Cotacao {
  chave: string;
  /** US¢ por bushel. */
  preco: number;
  anterior: number | null;
  variacao: number | null;
  variacaoPct: number | null;
  /** Unix (s) da última atualização na fonte. */
  atualizado: number;
  contrato: string;
  /** "AAAA-MM" do vencimento. */
  vencimento: string;
}

/** Períodos do gráfico histórico: intervalo das velas e duração. */
export const PERIODOS_COTACAO = {
  '1d': { rotulo: '1 dia', intervalo: '5m', segundos: 86400 },
  '7d': { rotulo: '7 dias', intervalo: '30m', segundos: 7 * 86400 },
  '30d': { rotulo: '30 dias', intervalo: '4h', segundos: 30 * 86400 },
  '6m': { rotulo: '6 meses', intervalo: '1d', segundos: 183 * 86400 },
  '1a': { rotulo: '1 ano', intervalo: '1d', segundos: 365 * 86400 },
} as const;
export type PeriodoCotacao = keyof typeof PERIODOS_COTACAO;

const MESES_CONTRATO: Record<string, number> = { F: 1, G: 2, H: 3, J: 4, K: 5, M: 6, N: 7, Q: 8, U: 9, V: 10, X: 11, Z: 12 };
const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Vencimento do contrato futuro ("ZSF27" → "jan/2027"); usa o mês informado pela fonte quando houver. */
export function vencimentoContrato(contrato: string, mesFonte?: string): string {
  if (mesFonte && /^\d{4}-\d{2}$/.test(mesFonte)) return `${NOMES_MES[Number(mesFonte.slice(5)) - 1]}/${mesFonte.slice(0, 4)}`;
  const m = /([FGHJKMNQUVXZ])(\d{1,2})$/.exec(contrato.trim().toUpperCase());
  if (!m) return '';
  return `${NOMES_MES[MESES_CONTRATO[m[1]] - 1]}/${2000 + Number(m[2].padStart(2, '0').slice(-2))}`;
}

/** Dia da semana (0 = domingo) e minutos do dia no horário de Chicago. */
export function horaChicago(d: Date): { dia: number; minutos: number } {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(v('weekday'));
  return { dia, minutos: Number(v('hour')) * 60 + Number(v('minute')) };
}
/**
 * Pregão eletrônico dos grãos na CBOT (horário de Chicago): domingo a sexta das 19h às 7h45 e
 * segunda a sexta das 8h30 às 13h20. Feriados americanos não são considerados.
 */
export function mercadoCbotAberto(d: Date): boolean {
  const { dia, minutos } = horaChicago(d);
  const noite = minutos >= 19 * 60; // abre à noite para o dia seguinte
  const madrugada = minutos < 7 * 60 + 45;
  const dia_ = minutos >= 8 * 60 + 30 && minutos < 13 * 60 + 20;
  if (noite) return dia >= 0 && dia <= 4; // domingo a quinta à noite
  if (madrugada || dia_) return dia >= 1 && dia <= 5; // segunda a sexta
  return false;
}
