import { useEffect, useRef, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fmt, fmtDate, harvestGroups, money, n, sacas, scHa, sum, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { useTela } from '../tela.ts';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel } from '../components/ui.tsx';

type Poly = [number, number][]; // [lat, lng]

export function parseGeo(r?: Rec): Poly[] {
  try {
    const g = JSON.parse(r?.geo || '[]');
    return Array.isArray(g) ? g : [];
  } catch {
    return [];
  }
}

/** Lê os polígonos de um KML (Google Earth). */
export function parseKml(text: string): Poly[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Arquivo KML inválido.');
  const polys: Poly[] = [];
  doc.querySelectorAll('Polygon').forEach((p) => {
    const c = p.querySelector('outerBoundaryIs coordinates') ?? p.querySelector('coordinates');
    if (!c?.textContent) return;
    const pts = c.textContent
      .trim()
      .split(/\s+/)
      .map((t) => t.split(',').map(Number))
      .filter((x) => x.length >= 2 && x.every((v, i) => i > 1 || Number.isFinite(v)))
      .map(([lng, lat]) => [lat, lng] as [number, number]);
    if (pts.length >= 3) polys.push(pts);
  });
  if (!polys.length) throw new Error('Nenhum polígono encontrado no KML.');
  return polys;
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

function Outline({ polys, w = 230, h = 120 }: { polys: Poly[]; w?: number; h?: number }) {
  const pts = polys.flat();
  if (!pts.length)
    return (
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fontSize="12" fill="#6f8077">
          Sem contorno
        </text>
      </svg>
    );
  const lats = pts.map((p) => p[0]);
  const lngs = pts.map((p) => p[1]);
  const [minLa, maxLa, minLo, maxLo] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const k = Math.cos(rad((minLa + maxLa) / 2));
  const sw = (maxLo - minLo) * k || 1e-9;
  const sh = maxLa - minLa || 1e-9;
  const s = Math.min((w - 20) / sw, (h - 20) / sh);
  const ox = (w - sw * s) / 2;
  const oy = (h - sh * s) / 2;
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {polys.map((p, i) => (
        <polygon
          key={i}
          points={p.map(([la, lo]) => `${ox + (lo - minLo) * k * s},${oy + (maxLa - la) * s}`).join(' ')}
          fill="rgba(46,106,72,.25)"
          stroke="#1E4A35"
          strokeWidth="1.6"
        />
      ))}
    </svg>
  );
}

function MapView({ areas, height = 420, onClick }: { areas: Rec[]; height?: number; onClick?: (r: Rec) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const tela = useTela();
  // mapa mais baixo em telas pequenas para não ocupar a tela toda
  const altura = tela.celular ? Math.min(height, 280) : tela.tablet ? Math.min(height, 360) : height;
  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { scrollWheelZoom: false });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Imagens © Esri',
    }).addTo(map);
    const group = L.featureGroup().addTo(map);
    for (const a of areas)
      for (const p of parseGeo(a)) {
        const poly = L.polygon(p, { color: '#D9B45A', weight: 2, fillColor: '#2E6A48', fillOpacity: 0.25 }).addTo(group);
        poly.bindTooltip(`${a.nome} · ${a.area} ha`, { sticky: true });
        if (onClick) poly.on('click', () => onClick(a));
      }
    if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [20, 20] });
    else map.setView([-15.8, -47.9], 4);
    return () => {
      map.remove();
    };
  }, [areas, onClick, altura]);
  return <div ref={el} className="mapa" style={{ height: altura }} />;
}

export function Talhoes() {
  const { db } = useApp();
  const nav = useNavigate();
  const areas = [...(db.areas ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const comGeo = areas.filter((a) => parseGeo(a).length);
  const usos = ['Lavoura', 'Pastagem', 'Reserva', 'Outro'];
  return (
    <ModulePage
      section="areas"
      onOpen={(r) => nav(`/talhoes/${r.id}`)}
      before={
        areas.length > 0 && (
          <>
            <Metrics
              items={[
                { label: 'Talhões', value: String(areas.length) },
                { label: 'Área cadastrada', value: fmt(sum(areas, 'area')), unit: 'ha' },
                ...usos.map((u) => ({ label: u, value: fmt(sum(areas.filter((a) => a.uso === u), 'area')), unit: 'ha' })),
              ]}
            />
            {comGeo.length > 0 && (
              <Panel title="Mapa da propriedade" className="no-print" aside={<span className="muted small">Clique num talhão para abrir</span>}>
                <MapView areas={comGeo} onClick={(a) => nav(`/talhoes/${a.id}`)} />
              </Panel>
            )}
            <div className="talhoes no-print" style={{ margin: '16px 0' }}>
              {areas.map((a) => (
                <Link key={a.id} to={`/talhoes/${a.id}`} className="talhao-card">
                  <Outline polys={parseGeo(a)} />
                  <div>
                    <strong>{a.nome}</strong>
                    <div className="muted small">
                      {fmt(n(a.area))} ha · {a.uso || 'uso não informado'} {a.posse ? `· ${a.posse}` : ''}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </>
        )
      }
    />
  );
}

export function FichaTalhao() {
  const { id } = useParams();
  const { db, farm, reload, toast } = useApp();
  const t = (db.areas ?? []).find((a) => a.id === id);
  if (!t) return <Empty title="Talhão não encontrado." />;
  const polys = parseGeo(t);
  const geo = geoStats(polys);
  const plantios = (db.plantios ?? []).filter((r) => r.talhao === id).sort((a, b) => b.data.localeCompare(a.data));
  const aplic = (db.aplicacoes ?? []).filter((r) => r.talhao === id).sort((a, b) => b.data.localeCompare(a.data));
  const colh = harvestGroups((db.colheitas ?? []).filter((r) => r.talhao === id));

  async function importar(file: File) {
    if (file.size > 5 * 1024 * 1024) return toast('Arquivo maior que 5 MB.', 'erro');
    try {
      const p = parseKml(await file.text());
      const { ha } = geoStats(p);
      await api.update(farm.id, 'areas', t!.id!, { ...t!, geo: JSON.stringify(p) });
      await reload();
      toast(`Contorno importado: ${fmt(ha)} ha medidos no mapa.`);
    } catch (e) {
      toast(e instanceof ApiError || e instanceof Error ? e.message : 'Erro ao importar KML.', 'erro');
    }
  }
  async function removerGeo() {
    await api.update(farm.id, 'areas', t!.id!, { ...t!, geo: '' });
    await reload();
  }

  return (
    <>
      <PageHeader
        title={t.nome}
        desc={`${t.uso || 'Uso não informado'}${t.posse ? ' · ' + t.posse : ''}${t.obs ? ' · ' + t.obs : ''}`}
        sector="agricultura"
        actions={
          <>
            <label className="btn" style={{ cursor: 'pointer' }}>
              Importar KML
              <input type="file" accept=".kml,application/vnd.google-earth.kml+xml" className="sr-only" onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])} />
            </label>
            {polys.length > 0 && (
              <button className="btn" onClick={removerGeo}>
                Remover contorno
              </button>
            )}
            <Link className="btn" to="/talhoes">
              Voltar aos talhões
            </Link>
          </>
        }
      />
      <Metrics
        items={[
          { label: 'Área cadastrada', value: fmt(n(t.area)), unit: 'ha' },
          { label: 'Área medida no mapa', value: polys.length ? fmt(geo.ha) : '—', unit: polys.length ? 'ha' : '' },
          { label: 'Perímetro', value: polys.length ? fmt(geo.perimetro / 1000, 2) : '—', unit: polys.length ? 'km' : '' },
          { label: 'Plantios', value: String(plantios.length) },
          { label: 'Aplicações', value: String(aplic.length) },
        ]}
      />
      <div style={{ marginTop: 16 }} />
      {polys.length ? (
        <Panel title="Mapa">
          <MapView areas={[t]} height={380} />
        </Panel>
      ) : (
        <Panel title="Mapa">
          <Empty title="Sem contorno.">No Google Earth, desenhe o talhão como polígono, salve como KML e use “Importar KML”.</Empty>
        </Panel>
      )}
      <div className="grade" style={{ '--min': '420px' } as CSSProperties}>
        <Panel title="Colheitas">
          {colh.length ? (
            <table>
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Cultura</th>
                  <th className="n">Produção</th>
                  <th className="n">sc/ha</th>
                </tr>
              </thead>
              <tbody>
                {colh.map((g) => (
                  <tr key={g.safra + g.cultura}>
                    <td>{g.safra}</td>
                    <td>{g.cultura}</td>
                    <td className="n">{fmt(sacas(g.kg), 0)} sc</td>
                    <td className="n">
                      <strong>{fmt(scHa(g), 1)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">Nenhuma colheita.</p>
          )}
        </Panel>
        <Panel title="Plantios">
          {plantios.length ? (
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Safra</th>
                  <th>Cultura</th>
                  <th className="n">Área</th>
                </tr>
              </thead>
              <tbody>
                {plantios.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.data)}</td>
                    <td>{p.safra}</td>
                    <td>
                      {p.cultura} {p.cultivar && <span className="muted">· {p.cultivar}</span>}
                    </td>
                    <td className="n">{fmt(n(p.area))} ha</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted small">Nenhum plantio.</p>
          )}
        </Panel>
      </div>
      <Panel title="Aplicações">
        {aplic.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Operação</th>
                  <th>Produto</th>
                  <th className="n">Dose/ha</th>
                  <th className="n">Área</th>
                  <th className="n">Custo</th>
                </tr>
              </thead>
              <tbody>
                {aplic.map((a) => (
                  <tr key={a.id}>
                    <td>{fmtDate(a.data)}</td>
                    <td>{a.tipo}</td>
                    <td>{a.produto}</td>
                    <td className="n">{a.doseNum ? `${fmt(n(a.doseNum), 3)} ${a.unidade ?? ''}` : a.sacasCob ? `${a.sacasCob} sc` : '—'}</td>
                    <td className="n">{fmt(n(a.area))} ha</td>
                    <td className="n">{a.custo ? money(n(a.custo)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Nenhuma aplicação.</p>
        )}
      </Panel>
    </>
  );
}
