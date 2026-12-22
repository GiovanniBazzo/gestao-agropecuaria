// Previsão do tempo (MET Norway / Locationforecast 2.0): coordenadas da propriedade, resumo por hora e por dia.
// A previsão é só consulta: não entra nos registros de chuva da propriedade.
import type { Rec } from './sections.ts';
import { parseGeoField } from './calc.ts';

/** Coordenadas truncadas em 4 casas, como pedem os termos de uso da MET Norway. */
export const truncarCoord = (v: number) => Math.trunc(v * 1e4) / 1e4;
export const coordValida = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

/** Centroide de um polígono [lat, lon] (pela área; vértices em média se o polígono for degenerado). */
function centroPoligono(p: [number, number][]): { lat: number; lon: number; peso: number } {
  let a2 = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [y1, x1] = p[i];
    const [y2, x2] = p[(i + 1) % p.length];
    const k = x1 * y2 - x2 * y1;
    a2 += k;
    cx += (x1 + x2) * k;
    cy += (y1 + y2) * k;
  }
  if (Math.abs(a2) < 1e-14) return { lat: p.reduce((s, q) => s + q[0], 0) / p.length, lon: p.reduce((s, q) => s + q[1], 0) / p.length, peso: 1e-9 };
  return { lat: cy / (3 * a2), lon: cx / (3 * a2), peso: Math.abs(a2) / 2 };
}
/** Polígonos do talhão em [lat, lon]: o formato salvo em Talhões (desenho, KML ou KMZ) ou GeoJSON antigo ([lon, lat]). */
function poligonosDoTalhao(geo?: string): [number, number][][] {
  const salvos = parseGeoField(geo);
  if (salvos.length) return salvos.map((p) => p.map((q) => [q[0], q[1]] as [number, number]));
  try {
    const g = JSON.parse(geo || 'null');
    if (!g || typeof g !== 'object' || Array.isArray(g)) return [];
    const geoms = g.type === 'FeatureCollection' ? g.features.map((f: { geometry: unknown }) => f.geometry) : g.type === 'Feature' ? [g.geometry] : [g];
    const out: [number, number][][] = [];
    const visitar = (c: unknown): void => {
      if (!Array.isArray(c)) return;
      if (Array.isArray(c[0]) && typeof c[0][0] === 'number') {
        const anel = (c as number[][]).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])).map((q) => [q[1], q[0]] as [number, number]);
        if (anel.length >= 3) out.push(anel);
        return;
      }
      c.forEach(visitar);
    };
    for (const x of geoms) visitar((x as { coordinates?: unknown })?.coordinates);
    return out;
  } catch {
    return [];
  }
}
/** Coordenadas informadas à mão no talhão (para talhões sem mapa). */
export function coordenadasManuaisTalhao(a: Rec): { lat: number; lon: number } | null {
  const lat = Number(String(a.latitude ?? '').replace(',', '.'));
  const lon = Number(String(a.longitude ?? '').replace(',', '.'));
  return String(a.latitude ?? '').trim() && String(a.longitude ?? '').trim() && coordValida(lat, lon) ? { lat, lon } : null;
}
export const talhaoTemMapa = (a: Rec) => poligonosDoTalhao(a.geo).length > 0;
/**
 * Centro dos talhões: centroide dos contornos (desenhados ou importados de KML/KMZ, ponderado pela área);
 * talhão sem mapa usa as coordenadas informadas à mão, se houver.
 */
export function centroTalhoes(areas: Rec[]): { lat: number; lon: number } | null {
  let sLat = 0, sLon = 0, peso = 0;
  for (const a of areas) {
    const polys = poligonosDoTalhao(a.geo);
    if (polys.length) {
      for (const p of polys) {
        const c = centroPoligono(p);
        sLat += c.lat * c.peso;
        sLon += c.lon * c.peso;
        peso += c.peso;
      }
      continue;
    }
    const m = coordenadasManuaisTalhao(a);
    if (m) {
      // sem área conhecida: pesa como um talhão pequeno
      sLat += m.lat * 1e-6;
      sLon += m.lon * 1e-6;
      peso += 1e-6;
    }
  }
  return peso > 0 ? { lat: sLat / peso, lon: sLon / peso } : null;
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
