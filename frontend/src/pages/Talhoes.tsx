import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fmt, fmtDate, harvestGroups, money, n, sacas, scHa, sum, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { useTela } from '../tela.ts';
import { ModulePage } from './ModulePage.tsx';
import { geoStats, lerMapa, parseGeo, type Area, type Poly } from '../geo.ts';
import { Empty, Metrics, PageHeader, Panel } from '../components/ui.tsx';

const rad = (d: number) => (d * Math.PI) / 180;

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

const SATELITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const NOMES = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

/** Mapa com imagem de satélite (Esri) e os contornos dos talhões por cima. */
function MapView({ areas, height = 420, onClick }: { areas: Rec[]; height?: number; onClick?: (r: Rec) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const tela = useTela();
  // mapa mais baixo em telas pequenas para não ocupar a tela toda
  const altura = tela.celular ? Math.min(height, 280) : tela.tablet ? Math.min(height, 360) : height;
  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { scrollWheelZoom: false });
    L.tileLayer(SATELITE, { maxZoom: 19, maxNativeZoom: 18, attribution: 'Imagens © Esri' }).addTo(map);
    // nomes de cidades e divisas por cima do satélite, para se localizar
    L.tileLayer(NOMES, { maxZoom: 19, maxNativeZoom: 18, opacity: 0.85 }).addTo(map);
    const group = L.featureGroup().addTo(map);
    for (const a of areas)
      for (const p of parseGeo(a)) {
        const poly = L.polygon(p, { color: '#D9B45A', weight: 2, fillColor: '#2E6A48', fillOpacity: 0.25 }).addTo(group);
        poly.bindTooltip(`${a.nome} · ${fmt(n(a.area))} ha`, { sticky: true });
        if (onClick) poly.on('click', () => onClick(a));
      }
    if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [20, 20] });
    else map.setView([-15.8, -50], 4);
    return () => {
      map.remove();
    };
  }, [areas, onClick, altura]);
  return <div ref={el} className="mapa" style={{ height: altura }} />;
}

const ACEITA = '.kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz';

/** Importa um KML/KMZ do Google Earth: cada polígono vira um talhão novo ou atualiza um existente. */
function ImportarMapa() {
  const { db, farm, reload, toast } = useApp();
  const [arquivo, setArquivo] = useState('');
  const [itens, setItens] = useState<(Area & { chave: number; nomeEdit: string; destino: string; previa: Rec[]; salvando?: boolean })[]>([]);
  const areas = db.areas ?? [];

  async function escolher(file?: File) {
    if (!file) return;
    try {
      const lidas = await lerMapa(file);
      setArquivo(file.name);
      setItens(
        lidas.map((a, i) => ({
          ...a,
          chave: Date.now() + i,
          nomeEdit: a.nome,
          // objeto fixo: o mapa só é redesenhado quando o arquivo muda
          previa: [{ nome: a.nome, area: String(geoStats(a.polys).ha), geo: JSON.stringify(a.polys) }],
          // se já existe um talhão com o mesmo nome, sugere atualizar o contorno dele
          destino: areas.find((x) => x.nome.trim().toLowerCase() === a.nome.trim().toLowerCase())?.id ?? '',
        })),
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.', 'erro');
    }
  }

  const mudar = (chave: number, patch: Partial<(typeof itens)[number]>) =>
    setItens((xs) => xs.map((x) => (x.chave === chave ? { ...x, ...patch } : x)));

  async function salvar(item: (typeof itens)[number]) {
    const geo = JSON.stringify(item.polys);
    const ha = Math.round(geoStats(item.polys).ha * 100) / 100;
    mudar(item.chave, { salvando: true });
    try {
      const alvo = areas.find((a) => a.id === item.destino);
      if (alvo) {
        if (parseGeo(alvo).length && !confirm(`O talhão "${alvo.nome}" já tem contorno. Substituir?`)) {
          mudar(item.chave, { salvando: false });
          return;
        }
        await api.update(farm.id, 'areas', alvo.id!, { ...alvo, geo });
        toast(`Contorno de ${alvo.nome} atualizado.`);
      } else {
        const nome = item.nomeEdit.trim();
        if (!nome) throw new Error('Informe o nome do talhão.');
        await api.create(farm.id, 'areas', { nome, area: String(ha), uso: 'Lavoura', geo });
        toast(`Talhão ${nome} criado com ${fmt(ha)} ha.`);
      }
      setItens((xs) => xs.filter((x) => x.chave !== item.chave));
      await reload();
    } catch (e) {
      mudar(item.chave, { salvando: false });
      const msg = e instanceof ApiError && e.fields ? Object.values(e.fields)[0] : e instanceof Error ? e.message : '';
      toast(msg || 'Não foi possível salvar.', 'erro');
    }
  }

  return (
    <Panel
      title="Importar mapa do Google Earth"
      className="no-print"
      aside={
        <label className="btn primario" style={{ cursor: 'pointer' }}>
          Escolher arquivo KML/KMZ
          <input
            type="file"
            accept={ACEITA}
            className="sr-only"
            onChange={(e) => {
              escolher(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      }
    >
      {!itens.length ? (
        <p className="muted small" style={{ margin: 0 }}>
          No Google Earth, desenhe cada talhão como polígono e salve a pasta como KML ou KMZ. Cada polígono do arquivo vira um talhão,
          com a área medida no mapa de satélite.
        </p>
      ) : (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            {arquivo}: {itens.length} {itens.length === 1 ? 'área encontrada' : 'áreas encontradas'}. Confira e salve cada uma.
          </p>
          <div className="grade" style={{ '--min': '300px' } as CSSProperties}>
            {itens.map((it) => {
              const st = geoStats(it.polys);
              const novo = !it.destino;
              return (
                <div key={it.chave} className="import-mapa">
                  <MapView areas={it.previa} height={220} />
                  <div className="muted small">
                    {fmt(st.ha)} ha · {fmt(st.perimetro / 1000, 2)} km de perímetro
                  </div>
                  <label className="campo">
                    <span>Salvar como</span>
                    <select value={it.destino} onChange={(e) => mudar(it.chave, { destino: e.target.value })}>
                      <option value="">Novo talhão</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          Contorno de: {a.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  {novo && (
                    <label className="campo">
                      <span>Nome do talhão</span>
                      <input value={it.nomeEdit} onChange={(e) => mudar(it.chave, { nomeEdit: e.target.value })} />
                    </label>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn primario" disabled={it.salvando} onClick={() => salvar(it)}>
                      {it.salvando ? 'Salvando…' : novo ? 'Criar talhão' : 'Atualizar contorno'}
                    </button>
                    <button className="btn texto" onClick={() => setItens((xs) => xs.filter((x) => x.chave !== it.chave))}>
                      Ignorar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Panel>
  );
}

export function Talhoes() {
  const { db } = useApp();
  const nav = useNavigate();
  const areas = [...(db.areas ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const comGeo = useMemo(() => (db.areas ?? []).filter((a) => parseGeo(a).length), [db.areas]);
  const abrir = useMemo(() => (a: Rec) => nav(`/talhoes/${a.id}`), [nav]);
  const usos = ['Lavoura', 'Pastagem', 'Reserva', 'Outro'];
  return (
    <ModulePage
      section="areas"
      onOpen={(r) => nav(`/talhoes/${r.id}`)}
      before={
        <>
          {areas.length > 0 && (
            <Metrics
              items={[
                { label: 'Talhões', value: String(areas.length) },
                { label: 'Área cadastrada', value: fmt(sum(areas, 'area')), unit: 'ha' },
                ...usos.map((u) => ({ label: u, value: fmt(sum(areas.filter((a) => a.uso === u), 'area')), unit: 'ha' })),
              ]}
            />
          )}
          <Panel
            title="Mapa da propriedade"
            className="no-print"
            aside={
              <span className="muted small">
                {comGeo.length ? 'Clique num talhão para abrir' : 'Importe um KML/KMZ para ver os talhões aqui'}
              </span>
            }
          >
            <MapView areas={comGeo} onClick={abrir} />
          </Panel>
          <ImportarMapa />
          {areas.length > 0 && (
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
          )}
        </>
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
    try {
      const p = (await lerMapa(file)).flatMap((a) => a.polys);
      const { ha } = geoStats(p);
      await api.update(farm.id, 'areas', t!.id!, { ...t!, geo: JSON.stringify(p) });
      await reload();
      toast(`Contorno importado: ${fmt(ha)} ha medidos no mapa.`);
    } catch (e) {
      toast(e instanceof ApiError || e instanceof Error ? e.message : 'Erro ao importar o mapa.', 'erro');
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
              Importar KML/KMZ
              <input type="file" accept={ACEITA} className="sr-only" onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])} />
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
          <Empty title="Sem contorno.">No Google Earth, desenhe o talhão como polígono, salve como KML ou KMZ e use “Importar KML/KMZ”.</Empty>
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
