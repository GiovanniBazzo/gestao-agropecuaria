// Leitura de mapas do Google Earth (KML e KMZ) e medidas geográficas.
import type { Rec } from '@agro/shared';

/** Um contorno: lista de pontos [lat, lng]. */
export type Poly = [number, number][];
export interface Area {
  nome: string;
  polys: Poly[];
}

export const MAX_MAPA = 5 * 1024 * 1024;

/** Contorno salvo no talhão (campo `geo`). */
export function parseGeo(r?: Rec): Poly[] {
  try {
    const g = JSON.parse(r?.geo || '[]');
    return Array.isArray(g) ? g : [];
  } catch {
    return [];
  }
}

// 7 casas decimais ≈ 1 cm: precisão de sobra e arquivo menor.
const r7 = (v: number) => Math.round(v * 1e7) / 1e7;

/** Lê os polígonos de um KML, agrupados por marcador (cada marcador vira um talhão). */
export function parseKml(text: string): Area[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Arquivo KML inválido.');
  const tags = (n: Document | Element, t: string) => Array.from(n.getElementsByTagNameNS('*', t));
  const ring = (n: Element | undefined): Poly => {
    const txt = (n && tags(n, 'coordinates')[0]?.textContent) || '';
    return txt
      .trim()
      .split(/\s+/)
      .map((t) => t.split(',').map(Number))
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90)
      .map(([lng, lat]) => [r7(lat), r7(lng)] as [number, number]);
  };
  const marcadores = tags(doc, 'Placemark');
  const areas: Area[] = [];
  marcadores.forEach((p, i) => {
    const polys = tags(p, 'Polygon')
      .map((x) => ring(tags(x, 'outerBoundaryIs')[0] ?? x))
      .filter((r) => r.length >= 3);
    if (polys.length) areas.push({ nome: tags(p, 'name')[0]?.textContent?.trim() || `Talhão ${i + 1}`, polys });
  });
  if (!areas.length) throw new Error('Nenhum polígono encontrado no arquivo. Desenhe o talhão como polígono no Google Earth.');
  return areas;
}

/** Extrai o .kml de dentro de um .kmz (que é um zip). */
async function kmlDoKmz(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf);
  let fim = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  if (fim < 0) throw new Error('Arquivo KMZ inválido.');
  const total = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const nomes = new TextDecoder();
  const entradas: { nome: string; metodo: number; tamanho: number; local: number }[] = [];
  for (let k = 0; k < total && v.getUint32(p, true) === 0x02014b50; k++) {
    const nLen = v.getUint16(p + 28, true);
    entradas.push({
      metodo: v.getUint16(p + 10, true),
      tamanho: v.getUint32(p + 20, true),
      local: v.getUint32(p + 42, true),
      nome: nomes.decode(new Uint8Array(buf, p + 46, nLen)),
    });
    p += 46 + nLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const kmls = entradas.filter((e) => /\.kml$/i.test(e.nome));
  const e = kmls.find((x) => /(^|\/)doc\.kml$/i.test(x.nome)) ?? kmls[0];
  if (!e) throw new Error('Nenhum KML encontrado dentro do KMZ.');
  const ini = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
  const dados = new Uint8Array(buf, ini, e.tamanho);
  if (e.metodo === 0) return new TextDecoder().decode(dados);
  if (e.metodo !== 8) throw new Error('Compressão do KMZ não suportada. Salve como KML.');
  const stream = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/** Lê um arquivo .kml ou .kmz escolhido pelo usuário. */
export async function lerMapa(file: File): Promise<Area[]> {
  if (file.size > MAX_MAPA) throw new Error('Arquivo maior que 5 MB.');
  const buf = await file.arrayBuffer();
  const zip = buf.byteLength > 4 && new DataView(buf).getUint32(0, true) === 0x04034b50;
  return parseKml(zip ? await kmlDoKmz(buf) : new TextDecoder().decode(buf));
}

const R = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;
/** Área (ha) e perímetro (m) com geometria esférica. */
export function geoStats(polys: Poly[]) {
  let area = 0;
  let per = 0;
  for (const p of polys) {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const [la1, lo1] = p[i];
      const [la2, lo2] = p[(i + 1) % p.length];
      a += rad(lo2 - lo1) * (2 + Math.sin(rad(la1)) + Math.sin(rad(la2)));
      const dLat = rad(la2 - la1);
      const dLon = rad(lo2 - lo1);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(dLon / 2) ** 2;
      per += 2 * R * Math.asin(Math.sqrt(h));
    }
    area += Math.abs((a * R * R) / 2);
  }
  return { ha: area / 10000, perimetro: per };
}
