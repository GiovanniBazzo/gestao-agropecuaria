// Previsão do tempo (MET Norway): agora, próximas horas e próximos dias. Separada dos registros de chuva.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { condicaoTempo, coordenadasPropriedade, centroTalhoes, coordValida, coordenadasManuaisTalhao, diasPrevisao, direcaoVento, fmt, horaLocal, horasPrevisao, kmh, talhaoTemMapa, truncarCoord, type HoraPrevisao, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Metrics, PageHeader, Panel, Select, Tabs } from '../components/ui.tsx';
import { ColunasChart } from '../components/charts.tsx';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const diaSemana = (d: string) => DIAS[new Date(d + 'T12:00:00').getDay()];
const t = (v: number | null) => (v === null ? '—' : `${fmt(v, 0)}°`);

/** Ícone simples da condição do tempo (desenho próprio). */
export function IconeTempo({ simbolo, tamanho = 28 }: { simbolo: string; tamanho?: number }) {
  const noite = simbolo.endsWith('_night');
  const chuva = /rain|sleet|snow/.test(simbolo);
  const trovao = /thunder/.test(simbolo);
  const nuvem = /cloudy|rain|sleet|snow|fog|fair/.test(simbolo) && !/^clearsky/.test(simbolo);
  const sol = /clearsky|fair|partlycloudy/.test(simbolo);
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" aria-hidden className="icone-tempo">
      {sol && !noite && (
        <g transform={nuvem ? 'translate(-4 -4)' : ''}>
          <circle cx="16" cy="16" r="6" fill="#F2B632" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <line key={a} x1="16" y1="5" x2="16" y2="8" stroke="#F2B632" strokeWidth="2" strokeLinecap="round" transform={`rotate(${a} 16 16)`} />
          ))}
        </g>
      )}
      {sol && noite && <path d={nuvem ? 'M10 4a7 7 0 1 0 8 9 6 6 0 0 1-8-9Z' : 'M13 6a10 10 0 1 0 12 13 8 8 0 0 1-12-13Z'} fill="#9DB4CF" />}
      {nuvem && <path d="M9 24h14a5 5 0 0 0 0-10 7 7 0 0 0-13.4 2A4 4 0 0 0 9 24Z" fill={chuva || trovao ? '#7F8C96' : '#C9D2D9'} />}
      {/fog/.test(simbolo) && <path d="M6 27h20M8 30h16" stroke="#9AA6AE" strokeWidth="2" strokeLinecap="round" />}
      {chuva && <path d="M12 26l-1.5 4M17 26l-1.5 4M22 26l-1.5 4" stroke="#2F6FA7" strokeWidth="2" strokeLinecap="round" />}
      {trovao && <path d="M17 22l-3 5h3l-2 4" stroke="#F2B632" strokeWidth="2" fill="none" strokeLinejoin="round" />}
    </svg>
  );
}

/** Seta que aponta para onde o vento vai (vem de `graus`). */
const SetaVento = ({ graus }: { graus: number | null }) =>
  graus === null ? null : (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden style={{ transform: `rotate(${graus + 180}deg)`, verticalAlign: '-2px' }}>
      <path d="M7 1v12M3 5l4-4 4 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );

type Fonte = 'propriedade' | 'talhao' | 'atual';
interface Atual {
  lat: number;
  lon: number;
  precisao: number;
}
/** Coordenadas escolhidas: a propriedade (ou o centro dos talhões), um talhão com contorno ou a localização atual do aparelho. */
function useLocal(talhao: string, atual?: Atual | null) {
  const { farm, rows } = useApp();
  const areas = rows('areas');
  if (atual) return { lat: truncarCoord(atual.lat), lon: truncarCoord(atual.lon), origem: 'atual' as const, nome: 'Localização atual' };
  if (talhao) {
    const a = areas.find((x) => x.id === talhao);
    const c = a ? centroTalhoes([a]) : null;
    return c ? { lat: truncarCoord(c.lat), lon: truncarCoord(c.lon), origem: 'talhao' as const, nome: a!.nome } : null;
  }
  const c = coordenadasPropriedade(farm.propriedade, areas);
  return c ? { ...c, nome: farm.nome } : null;
}

export function usePrevisao(lat?: number, lon?: number) {
  return useQuery({
    queryKey: ['previsao', lat, lon],
    queryFn: () => api.previsao(lat!, lon!),
    enabled: lat !== undefined && lon !== undefined,
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    retry: 1,
  });
}

const Atribuicao = ({ lat, lon, atualizado }: { lat: number; lon: number; atualizado?: string }) => (
  <p className="muted small fonte-previsao">
    Previsão: dados de{' '}
    <a href="https://www.met.no/en" target="_blank" rel="noreferrer">
      MET Norway
    </a>{' '}
    (
    <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
      CC BY 4.0
    </a>
    ), resumidos pelo Integrare{atualizado ? ` · atualizada em ${new Date(atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''} ·{' '}
    <a href={`https://www.yr.no/en/forecast/daily-table/${lat},${lon}`} target="_blank" rel="noreferrer">
      ver no Yr
    </a>
  </p>
);

/** Resumo para a visão geral. */
export function PrevisaoResumo() {
  const local = useLocal('');
  const q = usePrevisao(local?.lat, local?.lon);
  if (!local) return null;
  const dias = q.data ? diasPrevisao(q.data.corpo).slice(0, 5) : [];
  const agora = q.data ? horasPrevisao(q.data.corpo)[0] : null;
  return (
    <Panel title="Previsão do tempo" aside={<Link to="/previsao">Ver previsão completa</Link>}>
      {q.isLoading && <p className="muted small">Carregando previsão…</p>}
      {q.isError && <p className="muted small">Previsão indisponível no momento.</p>}
      {agora && (
        <div className="previsao-resumo">
          <div className="previsao-agora">
            <IconeTempo simbolo={agora.simbolo} tamanho={44} />
            <div>
              <strong className="previsao-temp">{t(agora.temp)}</strong>
              <div className="small">{condicaoTempo(agora.simbolo)}</div>
              <div className="muted small">
                Vento {fmt(kmh(agora.vento) ?? 0, 0)} km/h {direcaoVento(agora.direcao)} · Umidade {fmt(agora.umidade ?? 0, 0)}%
              </div>
            </div>
          </div>
          <div className="previsao-dias">
            {dias.map((d) => (
              <div key={d.data} className="previsao-dia">
                <span className="small">{diaSemana(d.data)}</span>
                <IconeTempo simbolo={d.simbolo} />
                <span className="small">
                  <strong>{t(d.max)}</strong> {t(d.min)}
                </span>
                <span className="small chuva-dia">{d.chuva > 0 ? `${fmt(d.chuva, 1)} mm` : '0 mm'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {q.data && <Atribuicao lat={q.data.lat} lon={q.data.lon} atualizado={q.data.corpo.properties.meta.updated_at} />}
    </Panel>
  );
}

/** Talhão sem contorno no mapa: permite informar latitude e longitude sem refazer o cadastro. */
function CoordenadasTalhao({ talhao }: { talhao: Rec }) {
  const { farm, reload, toast } = useApp();
  const [lat, setLat] = useState(String(talhao.latitude ?? ''));
  const [lon, setLon] = useState(String(talhao.longitude ?? ''));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const la = Number(lat.replace(',', '.'));
    const lo = Number(lon.replace(',', '.'));
    if (!lat.trim() || !lon.trim() || !coordValida(la, lo)) {
      setErro('Informe latitude (−90 a 90) e longitude (−180 a 180) válidas. Ex.: -28,2629 e -52,4067.');
      return;
    }
    setErro('');
    setSalvando(true);
    try {
      await api.update(farm.id, 'areas', talhao.id!, { ...talhao, latitude: lat.trim(), longitude: lon.trim() });
      await reload();
      toast('Coordenadas do talhão salvas.');
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar as coordenadas.');
    } finally {
      setSalvando(false);
    }
  }
  return (
    <form className="coord-talhao" onSubmit={salvar}>
      <p className="small">
        <strong>{talhao.nome}</strong> ainda não tem contorno no mapa. Informe a latitude e a longitude de um ponto do talhão para ver a previsão, ou importe o contorno (KML/KMZ) em <Link to="/talhoes">Talhões</Link>.
      </p>
      <div className="campos">
        <label className="campo">
          <span>Latitude</span>
          <input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-28,2629" />
        </label>
        <label className="campo">
          <span>Longitude</span>
          <input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="-52,4067" />
        </label>
        <button type="submit" className="btn primario" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar coordenadas'}
        </button>
      </div>
      {erro && <p className="form-erro" role="alert">{erro}</p>}
    </form>
  );
}

export function Previsao() {
  const { rows, farm } = useApp();
  const talhoes = [...rows('areas')].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const [fonte, setFonte] = useState<Fonte>('propriedade');
  const [talhaoEscolhido, setTalhao] = useState('');
  const [atual, setAtual] = useState<Atual | null>(null);
  const [geo, setGeo] = useState<{ estado: 'parado' | 'buscando' | 'erro'; msg?: string }>({ estado: 'parado' });
  const preferido = talhoes.find((a) => centroTalhoes([a])) ?? talhoes[0];
  const talhao = fonte === 'talhao' ? (talhoes.some((a) => a.id === talhaoEscolhido) ? talhaoEscolhido : preferido?.id || '') : '';
  const talhaoAtual = talhoes.find((a) => a.id === talhao);
  const escolhido = useLocal(talhao, fonte === 'atual' ? atual : null);
  // sem a localização autorizada, nada é mostrado na opção atual (a propriedade continua na sua aba)
  const local = (fonte === 'atual' && !atual) || (fonte === 'talhao' && !talhao) ? null : escolhido;
  const lugar = useQuery({
    queryKey: ['localidade', atual && Math.round(atual.lat * 100) / 100, atual && Math.round(atual.lon * 100) / 100],
    queryFn: () => api.localidade(atual!.lat, atual!.lon),
    enabled: fonte === 'atual' && !!atual,
    staleTime: Infinity,
    retry: 2,
    retryDelay: 1500,
  });
  /** Pede a localização uma única vez (sem acompanhar em segundo plano) e não altera a propriedade. */
  function usarLocalizacao() {
    setFonte('atual');
    if (!('geolocation' in navigator) || !window.isSecureContext) {
      setGeo({ estado: 'erro', msg: 'Este navegador não permite obter a localização. Use a propriedade ou um talhão.' });
      return;
    }
    setGeo({ estado: 'buscando' });
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setAtual({ lat: p.coords.latitude, lon: p.coords.longitude, precisao: p.coords.accuracy });
        setGeo({ estado: 'parado' });
      },
      (e) =>
        setGeo({
          estado: 'erro',
          msg:
            e.code === e.PERMISSION_DENIED
              ? 'Permissão de localização negada. As previsões da propriedade e dos talhões continuam disponíveis; para usar a localização, libere-a nas configurações do navegador.'
              : e.code === e.TIMEOUT
                ? 'A localização demorou para responder. Tente de novo em um lugar com melhor sinal.'
                : 'Não foi possível obter a localização agora. Tente de novo.',
        }),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    );
  }
  const q = usePrevisao(local?.lat, local?.lon);
  const horas: HoraPrevisao[] = q.data ? horasPrevisao(q.data.corpo) : [];
  const dias = q.data ? diasPrevisao(q.data.corpo) : [];
  const agora = horas[0];
  const proximas = horas.filter((h) => h.horas === 1).slice(0, 24);
  const atualizado = q.data?.corpo.properties.meta.updated_at;
  const velha = !!atualizado && Date.now() - Date.parse(atualizado) > 6 * 3600 * 1000;
  return (
    <>
      <PageHeader title="Previsão do tempo" desc="Previsão para a propriedade, um talhão ou a sua localização atual. É só uma previsão: a chuva registrada continua sendo a lançada em Chuvas." sector="clima" />
      <Panel title="Local">
        <Tabs<Fonte>
          label="Previsão para"
          value={fonte}
          onChange={(v) => (v === 'atual' && !atual ? usarLocalizacao() : setFonte(v))}
          options={[
            ['propriedade', 'Propriedade'],
            ['talhao', 'Talhão'],
            ['atual', 'Minha localização'],
          ]}
        />
        {fonte === 'talhao' && !talhoes.length && (
          <p className="muted small">
            Nenhum talhão cadastrado nesta safra. Cadastre ou importe os talhões (KML/KMZ) em <Link to="/talhoes">Talhões</Link>.
          </p>
        )}
        {fonte === 'talhao' && talhoes.length > 0 && (
          <div className="campos">
            <Select
              label="Talhão"
              value={talhao}
              onChange={setTalhao}
              options={talhoes.map((a) => [a.id!, `${a.nome}${Number(a.area) > 0 ? ` · ${fmt(Number(a.area), 2)} ha` : ''}${talhaoTemMapa(a) ? '' : coordenadasManuaisTalhao(a) ? ' · coordenadas informadas' : ' · sem mapa'}`] as [string, string])}
            />
          </div>
        )}
        {fonte === 'talhao' && talhaoAtual && !centroTalhoes([talhaoAtual]) && <CoordenadasTalhao key={talhaoAtual.id} talhao={talhaoAtual} />}
        {fonte === 'atual' && (
          <div className="previsao-geo">
            <button type="button" className="btn primario" onClick={usarLocalizacao} disabled={geo.estado === 'buscando'}>
              {geo.estado === 'buscando' ? 'Obtendo localização…' : atual ? 'Atualizar minha localização' : 'Usar minha localização atual'}
            </button>
            {atual && (
              <span className="small">
                {lugar.data?.municipio ? <strong>{lugar.data.municipio}{lugar.data.uf ? ` / ${lugar.data.uf}` : ''}</strong> : lugar.isLoading ? 'Identificando o município…' : 'Município não identificado'}
                {lugar.data?.municipio && <span className="muted"> (município: © OpenStreetMap)</span>}
              </span>
            )}
            {geo.estado === 'erro' && <p className="form-erro" role="alert">{geo.msg}</p>}
            <p className="muted small">A localização só é lida quando você toca no botão: não fica sendo acompanhada e não altera as coordenadas da propriedade.</p>
          </div>
        )}
        {(fonte === 'atual' && !atual) || (fonte === 'talhao' && (!talhao || !local)) ? null : local ? (
          <p className="muted small">
            Coordenadas {fmt(local.lat, 4)}, {fmt(local.lon, 4)} ·{' '}
            {local.origem === 'atual' ? `localização atual do aparelho${atual && atual.precisao > 0 ? ` (precisão de cerca de ${fmt(atual.precisao, 0)} m)` : ''}` : local.origem === 'propriedade' ? 'informadas na propriedade' : local.origem === 'talhoes' ? 'centro dos talhões (informe latitude e longitude em Propriedade para ajustar)' : `${local.nome}${Number(talhaoAtual?.area) > 0 ? ` (${fmt(Number(talhaoAtual!.area), 2)} ha)` : ''} · ${talhaoAtual && talhaoTemMapa(talhaoAtual) ? 'centro do contorno do talhão no mapa' : 'coordenadas informadas no talhão'}`}
          </p>
        ) : (
          <p className="form-erro">
            Sem localização: informe a latitude e a longitude em <Link to="/propriedade">Propriedade</Link> ou desenhe/importe o contorno dos talhões.
          </p>
        )}
      </Panel>
      {q.isLoading && <Panel><p className="muted">Carregando previsão…</p></Panel>}
      {q.isError && (
        <Panel>
          <p className="form-erro">{q.error instanceof ApiError ? q.error.message : 'Previsão do tempo indisponível no momento.'}</p>
        </Panel>
      )}
      {(q.data?.desatualizada || velha) && <div className="aviso-inventario">A previsão pode estar desatualizada: não foi possível buscar a versão mais recente agora.</div>}
      {agora && local && (
        <>
          <div className="previsao-topo">
            <IconeTempo simbolo={agora.simbolo} tamanho={64} />
            <div>
              <strong className="previsao-temp grande">{t(agora.temp)}</strong>
              <div>{condicaoTempo(agora.simbolo)}</div>
            </div>
            <Metrics
              items={[
                { label: 'Hoje', value: `${t(dias[0]?.max ?? null)} / ${t(dias[0]?.min ?? null)}`, sub: 'máxima / mínima' },
                { label: 'Chuva prevista hoje', value: fmt(dias[0]?.chuva ?? 0, 1), unit: 'mm' },
                { label: 'Vento', value: fmt(kmh(agora.vento) ?? 0, 0), unit: 'km/h', sub: <>
                    <SetaVento graus={agora.direcao} /> de {direcaoVento(agora.direcao)}
                    {agora.rajada ? ` · rajadas ${fmt(kmh(agora.rajada)!, 0)} km/h` : ''}
                  </> },
                { label: 'Umidade', value: fmt(agora.umidade ?? 0, 0), unit: '%' },
              ]}
            />
          </div>
          <Panel title="Próximos dias">
            <div className="previsao-dias largos">
              {dias.slice(0, 10).map((d) => (
                <div key={d.data} className="previsao-dia">
                  <span className="small">
                    <strong>{diaSemana(d.data)}</strong> {d.data.slice(8, 10)}/{d.data.slice(5, 7)}
                  </span>
                  <IconeTempo simbolo={d.simbolo} tamanho={34} />
                  <span className="small">{condicaoTempo(d.simbolo)}</span>
                  <span>
                    <strong>{t(d.max)}</strong> <span className="muted">{t(d.min)}</span>
                  </span>
                  <span className="small chuva-dia">{fmt(d.chuva, 1)} mm</span>
                  <span className="muted small">vento até {fmt(kmh(d.ventoMax) ?? 0, 0)} km/h</span>
                </div>
              ))}
            </div>
            <ColunasChart title="Chuva prevista por dia" unidade="mm" legenda="Chuva prevista (mm)" data={dias.slice(0, 10).map((d) => ({ label: `${diaSemana(d.data)} ${d.data.slice(8, 10)}`, value: d.chuva }))} />
          </Panel>
          <Panel title="Próximas horas">
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Condição</th>
                    <th>Temperatura</th>
                    <th>Chuva (mm)</th>
                    <th>Vento (km/h)</th>
                    <th>Umidade</th>
                  </tr>
                </thead>
                <tbody>
                  {proximas.map((h) => (
                    <tr key={h.hora}>
                      <td>{horaLocal(h.hora)}</td>
                      <td>
                        <span className="condicao-hora">
                          <IconeTempo simbolo={h.simbolo} tamanho={22} /> {condicaoTempo(h.simbolo)}
                        </span>
                      </td>
                      <td>{t(h.temp)}</td>
                      <td>{fmt(h.chuva, 1)}</td>
                      <td>
                        {fmt(kmh(h.vento) ?? 0, 0)} <SetaVento graus={h.direcao} /> {direcaoVento(h.direcao)}
                      </td>
                      <td>{fmt(h.umidade ?? 0, 0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Atribuicao lat={local.lat} lon={local.lon} atualizado={atualizado} />
        </>
      )}
    </>
  );
}
