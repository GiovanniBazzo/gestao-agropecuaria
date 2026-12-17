import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { fmt, fmtDate, listaJSON, produtosAplicacao, unidadeExtenso, aplicacaoNoTalhao, talhoesAplicacao, fracaoTalhao, harvestGroups, money, n, sacas, scHa, sum, resultadoTalhao, culturaPadrao, isValidSafra, arrendamentoNoTalhao, resultadoPastagem, safraDaData, today, type Rec } from '@agro/shared';
import { ResultadoFinanceiroTalhao } from '../components/ResultadoTalhao.tsx';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { useTela } from '../tela.ts';
import { ModulePage } from './ModulePage.tsx';
import { geoStats, lerMapa, parseGeo, type Poly } from '../geo.ts';
import { Empty, Metrics, PageHeader, Panel } from '../components/ui.tsx';
import { relatorioTalhao, familiaDoTalhao } from '../relatorioTalhao.ts';
import { FertilidadeDoTalhao } from './Fertilidade.tsx';
import { baixar, gerarXlsx, imprimirRelatorio } from '../exportar.ts';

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

/** Mapa pequeno de satélite do talhão (sem arrastar); clicar amplia. */
function MiniMapa({ area, onAmpliar }: { area: Rec; onAmpliar: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const map = L.map(el.current, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false });
    L.tileLayer(SATELITE, { maxZoom: 19, maxNativeZoom: 18 }).addTo(map);
    const g = L.featureGroup().addTo(map);
    for (const p of parseGeo(area)) L.polygon(p, { color: '#F2C94C', weight: 2, fillColor: '#2E6A48', fillOpacity: 0.15, interactive: false }).addTo(g);
    const ajustar = () => {
      map.invalidateSize();
      if (g.getLayers().length) map.fitBounds(g.getBounds(), { padding: [10, 10] });
      else map.setView([-15.8, -50], 3);
    };
    ajustar();
    // o tamanho real do cartão só existe depois do layout: reajusta
    const t = setTimeout(ajustar, 50);
    return () => {
      clearTimeout(t);
      map.remove();
    };
  }, [area]);
  return (
    <div
      role="button"
      tabIndex={0}
      className="mini-mapa"
      onClick={onAmpliar}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onAmpliar())}
      aria-label={`Ampliar o mapa de ${area.nome}`}
    >
      <div ref={el} className="mini-mapa-mapa" />
      <span className="mini-mapa-dica">Ampliar</span>
    </div>
  );
}

/** Mapa ampliado de um talhão, sobre a página. */
function MapaAmpliado({ area, onFechar }: { area: Rec; onFechar: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);
  return (
    <div className="dialogo-fundo" role="presentation" onClick={onFechar}>
      <div className="dialogo dialogo-mapa" role="dialog" aria-modal="true" aria-label={`Mapa de ${area.nome}`} onClick={(e) => e.stopPropagation()}>
        <div className="linhas-topo">
          <h2>
            {area.nome} · {fmt(n(area.area))} ha
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="btn" to={`/talhoes/${area.id}`}>
              Abrir talhão
            </Link>
            <button type="button" className="btn" onClick={onFechar}>
              Fechar
            </button>
          </div>
        </div>
        <MapView areas={[area]} height={560} />
      </div>
    </div>
  );
}

const ACEITA = '.kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz';

/** Importa um KML/KMZ do Google Earth: cria os talhões e desenha os contornos automaticamente. */
function ImportarMapa() {
  const { rows, farm, reload, toast, safraFiltro } = useApp();
  const safra = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  const [busy, setBusy] = useState(false);
  const [resultado, setResultado] = useState<{ arquivo: string; criados: string[]; ignorados: string[]; falhas: string[] } | null>(null);

  async function importar(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const lidas = await lerMapa(file);
      const doSafra = rows('areas').filter((a) => !a.safra || a.safra === safra || safraFiltro === '*');
      const existentes = new Map(doSafra.map((a) => [a.nome.trim().toLowerCase(), a]));
      const usados = new Set(existentes.keys());
      const r = { arquivo: file.name, criados: [] as string[], ignorados: [] as string[], falhas: [] as string[] };
      for (const a of lidas) {
        const geo = JSON.stringify(a.polys);
        const chave = a.nome.trim().toLowerCase();
        try {
          if (existentes.has(chave)) {
            // nunca substitui um talhão já cadastrado
            r.ignorados.push(existentes.get(chave)!.nome);
          } else {
            let nome = a.nome.trim();
            for (let i = 2; usados.has(nome.toLowerCase()); i++) nome = `${a.nome.trim()} (${i})`;
            usados.add(nome.toLowerCase());
            const salvo = await api.create(farm.id, 'areas', { nome, uso: 'Lavoura', geo, safra });
            r.criados.push(`${nome} (${fmt(n(salvo.area))} ha)`);
          }
        } catch (e) {
          const msg = e instanceof ApiError && e.fields ? Object.values(e.fields)[0] : e instanceof Error ? e.message : 'erro';
          r.falhas.push(`${a.nome}: ${msg}`);
        }
      }
      setResultado(r);
      await reload();
      const total = r.criados.length;
      if (total) toast(`${total} ${total === 1 ? 'talhão importado' : 'talhões importados'} do mapa.`);
      else toast('Nenhum talhão foi importado.', 'erro');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.', 'erro');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Importar mapa do Google Earth"
      className="no-print"
      aside={
        <label className="btn primario" style={{ cursor: busy ? 'wait' : 'pointer' }} aria-disabled={busy}>
          {busy ? 'Importando…' : 'Importar KML/KMZ'}
          <input
            type="file"
            accept={ACEITA}
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              importar(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      }
    >
      <p className="muted small" style={{ margin: 0 }}>
        No Google Earth, desenhe cada talhão como polígono e salve como KML. Ao importar, cada polígono vira um talhão da safra{' '}
        <strong>{safra}</strong>, com a área medida no mapa de satélite. Talhões já cadastrados nunca são alterados pela importação.
      </p>
      {resultado && (
        <div className="import-resultado" role="status">
          <strong>{resultado.arquivo}</strong>
          {resultado.criados.length > 0 && <p>Criados: {resultado.criados.join(', ')}.</p>}
          {resultado.ignorados.length > 0 && (
            <p className="erro-texto">Já cadastrados, não foram alterados: {resultado.ignorados.join(', ')}. Para trocar o desenho, exclua o talhão e importe de novo.</p>
          )}
          {resultado.falhas.length > 0 && <p className="erro-texto">Não importados: {resultado.falhas.join('; ')}.</p>}
        </div>
      )}
    </Panel>
  );
}

export function Talhoes() {
  const { rows } = useApp();
  const nav = useNavigate();
  const daSafra = rows('areas');
  const areas = [...daSafra].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const [ampliado, setAmpliado] = useState<Rec | null>(null);
  const usos = ['Lavoura', 'Pastagem', 'Reserva', 'Outro'];
  return (
    <ModulePage
      section="areas"
      onOpen={(r) => nav(`/talhoes/${r.id}`)}
      semCadastro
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
          <ImportarMapa />
          {areas.length > 0 && (
            <div className="talhoes no-print" style={{ margin: '16px 0' }}>
              {areas.map((a) => (
                <div key={a.id} className="talhao-card">
                  {parseGeo(a).length ? <MiniMapa area={a} onAmpliar={() => setAmpliado(a)} /> : <Outline polys={[]} />}
                  <Link to={`/talhoes/${a.id}`}>
                    <strong>{a.nome}</strong>
                    <div className="muted small">
                      {fmt(n(a.area))} ha · {a.uso || 'uso não informado'} {a.posse ? `· ${a.posse}` : ''}
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          )}
          {ampliado && <MapaAmpliado area={ampliado} onFechar={() => setAmpliado(null)} />}
        </>
      }
    />
  );
}

export function FichaTalhao() {
  const { id } = useParams();
  const { db, farm, toast, safraFiltro } = useApp();
  const t = (db.areas ?? []).find((a) => a.id === id);
  if (!t) return <Empty title="Talhão não encontrado." />;
  const polys = parseGeo(t);
  const geo = geoStats(polys);
  const plantios = (db.plantios ?? []).filter((r) => r.talhao === id).sort((a, b) => b.data.localeCompare(a.data));
  // aplicações que passaram por este talhão (inclusive as de vários talhões), com a área e o custo dele
  const aplic = (db.aplicacoes ?? []).filter((r) => aplicacaoNoTalhao(r, id!)).sort((a, b) => b.data.localeCompare(a.data));
  const areaAqui = (a: Rec) => talhoesAplicacao(a).find((x) => x.talhao === id)?.area ?? n(a.area);
  const colh = harvestGroups((db.colheitas ?? []).filter((r) => r.talhao === id));
  const familia = familiaDoTalhao(db.areas ?? [], t.id!);
  const precoSaca = (farm.propriedade?.precoSaca ?? {}) as Record<string, string>;
  const resultados = resultadoTalhao(db, familia, (c) => n(precoSaca[culturaPadrao(c)] ?? precoSaca[c]));
  const safraAtual = [safraFiltro, t.safra, resultados[0]?.safra].find((x) => x && isValidSafra(x) && resultados.some((r) => r.safra === x)) ?? resultados[0]?.safra;
  const daSafra = resultados.filter((r) => r.safra === safraAtual);
  const custoSafra = daSafra.reduce((a, r) => a + r.custo, 0);
  const areaSafra = Math.max(0, ...daSafra.map((r) => r.area)) || n(t.area);
  // pastagem: indicadores da produção pecuária (sem sacas, comercialização nem custo por saca)
  const pastagem = t.uso === 'Pastagem';
  const safraPasto = [safraFiltro, t.safra].find((x) => x && isValidSafra(x)) ?? safraDaData(today());
  const rp = pastagem ? resultadoPastagem(db, familia, safraPasto) : null;
  const arrendado = t.posse === 'Arrendada' || (db.arrendamentos ?? []).some((a) => arrendamentoNoTalhao(a, db, familia));

  return (
    <>
      <PageHeader
        title={t.nome}
        desc={`${t.safra ? 'Safra ' + t.safra + ' · ' : ''}${t.uso || 'Uso não informado'}${t.posse ? ' · ' + t.posse : ''}${t.obs ? ' · ' + t.obs : ''}`}
        sector="agricultura"
        actions={
          <>
            <button
              className="btn"
              onClick={() => {
                const ok = imprimirRelatorio(`Talhão ${t.nome} — ${farm.nome}`, `Relatório completo do talhão · emitido em ${new Date().toLocaleDateString('pt-BR')}`, relatorioTalhao(db, t, farm.propriedade?.precoSaca ?? {}));
                if (!ok) toast('Libere as janelas pop-up deste site para gerar o PDF.', 'erro');
              }}
            >
              Exportar PDF
            </button>
            <button
              className="btn"
              onClick={() => baixar(gerarXlsx(relatorioTalhao(db, t, farm.propriedade?.precoSaca ?? {})), `talhao-${t.nome.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.xlsx`)}
            >
              Exportar Excel
            </button>
            <Link className="btn" to="/talhoes">
              Voltar aos talhões
            </Link>
          </>
        }
      />
      {rp ? (
        <Metrics
          items={[
            { label: polys.length ? 'Área medida no mapa' : 'Área (sem mapa)', value: fmt(n(t.area)), unit: 'ha' },
            { label: `Custo total · ${rp.safra}`, value: money(rp.custo) },
            { label: 'Custo por hectare', value: money(rp.custoHa) },
            { label: 'Implantação', value: money(rp.implantacao) },
            { label: 'Manutenção', value: money(rp.manutencao) },
            { label: 'Animais na área', value: fmt(rp.animais, 0), unit: 'cab', sub: rp.animais ? `${fmt(rp.ua, 1)} UA` : 'área vazia' },
            { label: 'Lotação atual', value: fmt(rp.lotacaoUaHa, 2), unit: 'UA/ha', sub: `${fmt(rp.lotacaoCabHa, 2)} cab/ha` },
            { label: 'Dias de uso na safra', value: fmt(rp.diasUso, 0), sub: rp.uaHaMedia ? `média ${fmt(rp.uaHaMedia, 2)} UA/ha` : undefined },
          ]}
        />
      ) : (
      <Metrics
        items={[
          { label: polys.length ? 'Área medida no mapa' : 'Área (sem mapa)', value: fmt(n(t.area)), unit: 'ha' },
          { label: 'Perímetro', value: polys.length ? fmt(geo.perimetro / 1000, 2) : '—', unit: polys.length ? 'km' : '' },
          { label: safraAtual ? `Custo por hectare · ${safraAtual}` : 'Custo por hectare', value: safraAtual ? money(areaSafra ? custoSafra / areaSafra : 0) : '—', sub: daSafra.map((r) => r.cultura).join(' + ') || undefined },
          { label: 'Custo total na safra', value: safraAtual ? money(custoSafra) : '—', sub: daSafra.some((r) => r.custoArrendamento) ? `${money(daSafra.reduce((a, r) => a + r.custoArrendamento, 0))} de arrendamento` : undefined },
          ...daSafra.filter((r) => r.colhido).slice(0, 1).map((r) => ({ label: `Resultado ${r.situacao.toLowerCase()}`, value: money(r.lucro), tone: (r.lucro >= 0 ? 'positivo' : 'negativo') as 'positivo' | 'negativo', sub: `${money(r.lucroHa)} por ha` })),
          { label: 'Plantios', value: String(plantios.length) },
          { label: 'Aplicações', value: String(aplic.length) },
        ]}
      />
      )}
      <div style={{ marginTop: 16 }} />
      {polys.length ? (
        <Panel title="Mapa">
          <MapView areas={[t]} height={380} />
        </Panel>
      ) : (
        <Panel title="Mapa">
          <Empty title="Sem contorno.">Este talhão foi cadastrado antes da importação por KML. Para ter o mapa e a área medida, exclua-o e importe o KML na página de Talhões.</Empty>
        </Panel>
      )}
      <div className="grade" style={{ '--min': '420px' } as CSSProperties}>
        {rp ? (
          <Panel title={`Custos da pastagem · ${rp.safra}`}>
            {rp.porCategoria.length ? (
              <div className="tabela-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th className="n">Custo</th>
                      <th className="n">Por ha</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rp.porCategoria.map((c) => (
                      <tr key={c.categoria}>
                        <td>{c.categoria}</td>
                        <td className="n">{money(c.valor)}</td>
                        <td className="n">{rp.area ? money(c.valor / rp.area) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="n">{money(rp.custo)}</th>
                      <th className="n">{money(rp.custoHa)}</th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="muted small">Sem custos na safra. Sementes, fertilizantes, defensivos e operações lançados no talhão entram aqui.</p>
            )}
          </Panel>
        ) : (
        <Panel title="Colheitas">
          {colh.length ? (
            <div className="tabela-wrap">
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
            </div>
          ) : (
            <p className="muted small">Nenhuma colheita.</p>
          )}
        </Panel>
        )}
        <Panel title={pastagem ? 'Implantação (plantios)' : 'Plantios'}>
          {plantios.length ? (
            <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Início</th>
                  <th>Término</th>
                  <th>Safra</th>
                  <th>Cultura</th>
                  <th className="n">Área</th>
                </tr>
              </thead>
              <tbody>
                {plantios.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.data)}</td>
                    <td>{p.dataFim ? fmtDate(p.dataFim) : <span className="muted">em andamento</span>}</td>
                    <td>{p.safra}</td>
                    <td>
                      {p.cultura} {(p.cultivar || p.cultivares) && <span className="muted">· {p.cultivar || listaJSON(p.cultivares).map((c) => c.cultivar).join(', ')}</span>}
                    </td>
                    <td className="n">{fmt(n(p.area))} ha</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <p className="muted small">Nenhum plantio.</p>
          )}
        </Panel>
      </div>
      {pastagem ? (
        <>
          <h2 className="secao-titulo">Utilização pecuária</h2>
          <ModulePage section="ocupacoes" semTitulo filtro={(r) => familia.has(r.talhao)} defaults={{ talhao: t.id!, safra: safraPasto, tipoAnimal: 'Bovinos de corte' }} />
        </>
      ) : (
        <ResultadoFinanceiroTalhao key={safraAtual} resultados={resultados} safraInicial={safraAtual} />
      )}
      {arrendado && (
        <>
          <h2 className="secao-titulo">Arrendamento</h2>
          {t.posse !== 'Arrendada' && <p className="muted small">Este talhão não está mais marcado como arrendado; os contratos anteriores ficam no histórico.</p>}
          <ModulePage section="arrendamentos" semTitulo filtro={(r) => arrendamentoNoTalhao(r, db, familia)} defaults={{ talhoes: JSON.stringify([{ talhao: t.id!, area: t.area ?? '' }]), safra: t.safra ?? '', formaPagamento: 'Em dinheiro', modalidade: 'Sacas por hectare' }} />
        </>
      )}
      <h2 className="secao-titulo">Fertilidade do solo</h2>
      <FertilidadeDoTalhao ids={familiaDoTalhao(db.areas ?? [], t.id!)} link />
      <Panel title="Aplicações">
        {aplic.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Entrada</th>
                  <th>Produto</th>
                  <th className="n">Dose por hectare</th>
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
                    <td className="n">{produtosAplicacao(a).map((p) => `${fmt(n(p.dose), 3)} ${unidadeExtenso(p.unidade)}`).join(' + ') || '—'}</td>
                    <td className="n">{fmt(areaAqui(a))} ha</td>
                    <td className="n">{a.custo ? money(n(a.custo) * fracaoTalhao(a, id!)) : '—'}</td>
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
