// Previsão do tempo (MET Norway / Locationforecast 2.0): coordenadas da propriedade, resumo por hora e por dia.
// A previsão é só consulta: não entra nos registros de chuva da propriedade.
import type { Rec } from './sections.ts';

/** Coordenadas truncadas em 4 casas, como pedem os termos de uso da MET Norway. */
export const truncarCoord = (v: number) => Math.trunc(v * 1e4) / 1e4;
export const coordValida = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

/** Centro dos contornos (GeoJSON) dos talhões. */
export function centroTalhoes(areas: Rec[]): { lat: number; lon: number } | null {
  let sLat = 0, sLon = 0, q = 0;
  const visitar = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') {
      sLon += c[0];
      sLat += c[1];
      q++;
    } else if (Array.isArray(c)) c.forEach(visitar);
  };
  for (const a of areas) {
    if (!a.geo) continue;
    try {
      const g = JSON.parse(a.geo);
      const geoms = g.type === 'FeatureCollection' ? g.features.map((f: { geometry: unknown }) => f.geometry) : g.type === 'Feature' ? [g.geometry] : [g];
      for (const x of geoms) visitar((x as { coordinates?: unknown })?.coordinates);
    } catch {
      /* contorno inválido: ignora */
    }
  }
  return q ? { lat: sLat / q, lon: sLon / q } : null;
}
/** Coordenadas usadas na previsão: as informadas na propriedade ou o centro dos talhões. */
export function coordenadasPropriedade(propriedade: Record<string, unknown>, areas: Rec[]) {
  const lat = Number(String(propriedade.latitude ?? '').replace(',', '.'));
  const lon = Number(String(propriedade.longitude ?? '').replace(',', '.'));
  if (String(propriedade.latitude ?? '').trim() && coordValida(lat, lon)) return { lat: truncarCoord(lat), lon: truncarCoord(lon), origem: 'propriedade' as const };
  const c = centroTalhoes(areas);
  return c && coordValida(c.lat, c.lon) ? { lat: truncarCoord(c.lat), lon: truncarCoord(c.lon), origem: 'talhoes' as const } : null;
}

// ---------------- Leitura da resposta ----------------
interface Detalhes {
  air_temperature?: number;
  relative_humidity?: number;
  wind_speed?: number;
  wind_from_direction?: number;
  wind_speed_of_gust?: number;
  precipitation_amount?: number;
  air_temperature_max?: number;
  air_temperature_min?: number;
  probability_of_precipitation?: number;
}
interface Periodo {
  summary?: { symbol_code?: string };
  details?: Detalhes;
}
export interface RespostaMet {
  properties: {
    meta: { updated_at: string };
    timeseries: { time: string; data: { instant: { details: Detalhes }; next_1_hours?: Periodo; next_6_hours?: Periodo; next_12_hours?: Periodo } }[];
  };
}
export interface HoraPrevisao {
  hora: string; // ISO UTC
  temp: number | null;
  umidade: number | null;
  vento: number | null; // m/s
  rajada: number | null;
  direcao: number | null; // graus (de onde vem)
  chuva: number; // mm na próxima hora (ou nas próximas 6 h, no trecho de 6 em 6 horas)
  horas: number; // período da chuva (1 ou 6)
  probabilidade: number | null;
  simbolo: string;
}
export interface DiaPrevisao {
  data: string; // AAAA-MM-DD no fuso da propriedade
  min: number | null;
  max: number | null;
  chuva: number;
  ventoMax: number | null;
  simbolo: string;
}

export function horasPrevisao(r: RespostaMet): HoraPrevisao[] {
  return r.properties.timeseries.map((t) => {
    const i = t.data.instant.details;
    const p = t.data.next_1_hours ?? t.data.next_6_hours;
    return {
      hora: t.time,
      temp: i.air_temperature ?? null,
      umidade: i.relative_humidity ?? null,
      vento: i.wind_speed ?? null,
      rajada: i.wind_speed_of_gust ?? null,
      direcao: i.wind_from_direction ?? null,
      chuva: p?.details?.precipitation_amount ?? 0,
      horas: t.data.next_1_hours ? 1 : t.data.next_6_hours ? 6 : 0,
      probabilidade: p?.details?.probability_of_precipitation ?? null,
      simbolo: (t.data.next_1_hours ?? t.data.next_6_hours ?? t.data.next_12_hours)?.summary?.symbol_code ?? '',
    };
  });
}

/** Data local (AAAA-MM-DD) de um horário UTC no fuso informado. */
export const dataLocal = (iso: string, fuso = 'America/Sao_Paulo') => new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
export const horaLocal = (iso: string, fuso = 'America/Sao_Paulo') => new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** Resumo diário: mínima e máxima, chuva somada sem contar o mesmo período duas vezes, vento máximo e condição do meio do dia. */
export function diasPrevisao(r: RespostaMet, fuso = 'America/Sao_Paulo'): DiaPrevisao[] {
  const m = new Map<string, { temps: number[]; chuva: number; vento: number[]; simbolos: { h: number; s: string }[] }>();
  for (const t of r.properties.timeseries) {
    const d = dataLocal(t.time, fuso);
    const x = m.get(d) ?? { temps: [], chuva: 0, vento: [], simbolos: [] };
    const i = t.data.instant.details;
    if (i.air_temperature !== undefined) x.temps.push(i.air_temperature);
    const s6 = t.data.next_6_hours?.details;
    if (s6?.air_temperature_max !== undefined) x.temps.push(s6.air_temperature_max);
    if (s6?.air_temperature_min !== undefined) x.temps.push(s6.air_temperature_min);
    if (i.wind_speed !== undefined) x.vento.push(i.wind_speed);
    // trecho horário usa a chuva da próxima hora; o trecho de 6 em 6 horas, a das próximas 6
    x.chuva += t.data.next_1_hours?.details?.precipitation_amount ?? t.data.next_6_hours?.details?.precipitation_amount ?? 0;
    const sim = (t.data.next_6_hours ?? t.data.next_1_hours)?.summary?.symbol_code;
    if (sim) x.simbolos.push({ h: Number(horaLocal(t.time, fuso).slice(0, 2)), s: sim });
    m.set(d, x);
  }
  return [...m.entries()].map(([data, x]) => ({
    data,
    min: x.temps.length ? Math.min(...x.temps) : null,
    max: x.temps.length ? Math.max(...x.temps) : null,
    chuva: Math.round(x.chuva * 10) / 10,
    ventoMax: x.vento.length ? Math.max(...x.vento) : null,
    simbolo: [...x.simbolos].sort((a, b) => Math.abs(a.h - 12) - Math.abs(b.h - 12))[0]?.s ?? '',
  }));
}

const CONDICOES: [RegExp, string][] = [
  [/thunder/, 'Trovoadas'],
  [/heavyrain/, 'Chuva forte'],
  [/lightrain/, 'Chuva fraca'],
  [/rainshowers/, 'Pancadas de chuva'],
  [/rain/, 'Chuva'],
  [/sleet/, 'Chuva com neve'],
  [/snow/, 'Neve'],
  [/fog/, 'Nevoeiro'],
  [/clearsky/, 'Céu limpo'],
  [/fair/, 'Poucas nuvens'],
  [/partlycloudy/, 'Parcialmente nublado'],
  [/cloudy/, 'Nublado'],
];
export const condicaoTempo = (simbolo: string) => CONDICOES.find(([r]) => r.test(simbolo))?.[1] ?? '—';
const PONTOS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
/** Direção de onde vem o vento, em pontos cardeais (N, NE, L…). */
export const direcaoVento = (graus: number | null) => (graus === null ? '' : PONTOS[Math.round(((graus % 360) + 360) % 360 / 45) % 8]);
export const kmh = (ms: number | null) => (ms === null ? null : ms * 3.6);
