// Gráficos SVG leves, sem biblioteca externa.
import { useCallback, useRef, useState } from 'react';
import { fmt } from '@agro/shared';

/** Largura atual do elemento (para desenhar o SVG no tamanho real, sem encolher o texto). */
export function useLargura(inicial = 520) {
  const [w, setW] = useState(inicial);
  const obs = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    obs.current?.disconnect();
    if (!el) return;
    obs.current = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    obs.current.observe(el);
  }, []);
  return [ref, w] as const;
}

export const PALETA = ['#2E6A48', '#B9821C', '#3F7896', '#7A5538', '#7E9437', '#A85A45', '#3A7E80', '#6B6290'];

export interface Ponto {
  label: string;
  value: number;
  color?: string;
}

/** Barras horizontais em HTML: o texto mantém o tamanho legível em qualquer tela. */
export function BarChart(props: { data: Ponto[]; format?: (v: number) => string; color?: string; title: string }) {
  const { data } = props;
  const f = props.format ?? ((v: number) => fmt(v));
  if (!data.length) return <p className="muted small">Sem dados para o gráfico.</p>;
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  return (
    <ul className="barras" role="img" aria-label={props.title}>
      {data.map((d, i) => (
        <li key={d.label + i}>
          <span className="barra-rotulo" title={d.label}>
            {d.label}
          </span>
          <span className="barra-trilho" title={`${d.label}: ${f(d.value)}`}>
            <span
              className="barra"
              style={{
                width: `${Math.max(1.5, (Math.abs(d.value) / max) * 100)}%`,
                background: d.color ?? (d.value < 0 ? '#A62A22' : (props.color ?? PALETA[0])),
              }}
            />
          </span>
          <span className="barra-valor">{f(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Donut(props: { data: Ponto[]; format?: (v: number) => string; title: string }) {
  const data = props.data.filter((d) => d.value > 0);
  const f = props.format ?? ((v: number) => fmt(v));
  const total = data.reduce((a, d) => a + d.value, 0);
  if (!total) return <p className="muted small">Sem dados para o gráfico.</p>;
  const r = 52;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
      <svg className="grafico" viewBox="0 0 140 140" width={140} height={140} role="img" aria-label={props.title}>
        <g transform="rotate(-90 70 70)">
          {data.map((d, i) => {
            const len = (d.value / total) * c;
            const el = (
              <circle
                key={d.label}
                cx={70}
                cy={70}
                r={r}
                fill="none"
                stroke={d.color ?? PALETA[i % PALETA.length]}
                strokeWidth={22}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-acc}
              />
            );
            acc += len;
            return el;
          })}
        </g>
      </svg>
      <ul className="legenda" style={{ flexDirection: 'column', listStyle: 'none', padding: 0, margin: 0 }}>
        {data.map((d, i) => (
          <li key={d.label}>
            <i style={{ background: d.color ?? PALETA[i % PALETA.length] }} />
            {d.label}: <strong>{f(d.value)}</strong> ({fmt((d.value / total) * 100, 1)}%)
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LineChart(props: { data: Ponto[]; format?: (v: number) => string; title: string; color?: string }) {
  const { data } = props;
  const [ref, w] = useLargura();
  const f = props.format ?? ((v: number) => fmt(v));
  if (data.length < 2) return <p className="muted small">São necessários pelo menos dois pontos.</p>;
  const h = 180;
  const pad = { l: 46, r: 14, t: 14, b: 28 };
  const vals = data.map((d) => d.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => pad.l + (i / (data.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / span) * (h - pad.t - pad.b);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(' ');
  const step = Math.ceil(data.length / Math.max(2, Math.floor(w / 80)));
  return (
    <div ref={ref}>
    <svg className="grafico" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={props.title}>
      {[min, (min + max) / 2, max].map((v, gi) => (
        <g key={gi}>
          <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="#D3DDD5" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
            {f(v)}
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke={props.color ?? PALETA[0]} strokeWidth={2.2} />
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(d.value)} r={3.2} fill={props.color ?? PALETA[0]}>
            <title>{`${d.label}: ${f(d.value)}`}</title>
          </circle>
          {i % step === 0 && (
            <text x={x(i)} y={h - 8} textAnchor="middle">
              {d.label}
            </text>
          )}
        </g>
      ))}
    </svg>
    </div>
  );
}

// ---------------- Colunas verticais (com linha opcional) ----------------
export const AZUL_CHUVA = '#2F6FA7';
export interface PontoColuna {
  label: string;
  /** null = período sem nenhum registro (diferente de 0 mm registrado). */
  value: number | null;
  /** Texto extra do tooltip (ex.: "3 registros"). */
  detalhe?: string;
}

/** Escala "redonda" para o eixo vertical: 0, passo, 2·passo… até cobrir o máximo. */
export function escalaEixo(max: number, divisoes = 4) {
  if (!(max > 0)) return { topo: 10, passo: 2.5 };
  const bruto = max / divisoes;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot;
  return { topo: passo * Math.ceil(max / passo), passo };
}

/**
 * Colunas verticais azuis com o valor de cada período; com `linha`, uma linha liga o topo das colunas
 * (sem acumular). Períodos sem registro aparecem tracejados, separados dos que registraram 0 mm.
 */
export function ColunasChart(props: { data: PontoColuna[]; title: string; unidade?: string; linha?: boolean; cor?: string; legenda?: string; altura?: number }) {
  const { data } = props;
  const [ref, w] = useLargura(640);
  const [foco, setFoco] = useState<number | null>(null);
  const un = props.unidade ?? 'mm';
  const cor = props.cor ?? AZUL_CHUVA;
  if (!data.length) return <p className="muted small">Sem registros no período.</p>;
  const estreito = w < 520;
  const h = props.altura ?? (estreito ? 220 : 260);
  const rot = data.length > (estreito ? 6 : 14);
  const max = Math.max(0, ...data.map((d) => d.value ?? 0));
  const min = Math.min(0, ...data.map((d) => d.value ?? 0));
  // valores negativos (ex.: prejuízo) descem abaixo do zero, na mesma escala
  const esc = escalaEixo(Math.max(max, -min));
  const passo = esc.passo;
  const topo = max > 0 ? Math.ceil(max / passo - 1e-9) * passo || passo : min < 0 ? 0 : esc.topo;
  const fundo = min < 0 ? -Math.ceil(-min / passo - 1e-9) * passo : 0;
  const maiorRotulo = Math.max(fmt(topo, 0).length, fmt(fundo, 0).length);
  const pad = { l: Math.max(estreito ? 38 : 46, 22 + maiorRotulo * 6.4), r: 10, t: 16, b: rot ? (estreito ? 54 : 58) : 30 };
  const larg = w - pad.l - pad.r;
  const banda = larg / data.length;
  const bw = Math.max(2, Math.min(46, banda * 0.62));
  const cx = (i: number) => pad.l + banda * i + banda / 2;
  const y = (v: number) => pad.t + ((topo - v) / (topo - fundo || 1)) * (h - pad.t - pad.b);
  const base = y(0);
  const passoRotulo = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(larg / (rot ? 22 : 64)))));
  const mostrarValores = data.length <= (estreito ? 8 : 18);
  const ticks = [...Array(Math.round((topo - fundo) / passo) + 1).keys()].map((k) => fundo + k * passo);
  const fv = (v: number) => fmt(v, v >= 100 || Number.isInteger(v) ? 0 : 1);
  // segmentos da linha: liga só períodos vizinhos com registro
  const segmentos: string[] = [];
  let atual = '';
  data.forEach((d, i) => {
    if (d.value === null) {
      if (atual) segmentos.push(atual);
      atual = '';
    } else atual += `${atual ? 'L' : 'M'}${cx(i).toFixed(1)},${y(d.value).toFixed(1)}`;
  });
  if (atual) segmentos.push(atual);
  const f = foco !== null ? data[foco] : null;
  return (
    <div ref={ref} className="colunas-grafico" data-grafico={JSON.stringify({ titulo: props.title, unidade: un, linha: !!props.linha, cor, legenda: props.legenda, itens: data.map((d) => ({ rotulo: d.label, valor: d.value })) })}>
      <div className="legenda-grafico" aria-hidden="true">
        <span><i style={{ background: cor }} />{props.legenda ?? `Precipitação (${un})`}</span>
        {data.some((d) => d.value === null) && <span><i className="sem-registro" />Sem registro</span>}
      </div>
      <div style={{ position: 'relative' }}>
        <svg className="grafico" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={props.title} onMouseLeave={() => setFoco(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v ? '#E3E9E4' : '#9AAA9F'} />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#4A5A50">
                {fv(v)}
              </text>
            </g>
          ))}
          <text x={12} y={pad.t + (h - pad.t - pad.b) / 2} transform={`rotate(-90 12 ${pad.t + (h - pad.t - pad.b) / 2})`} textAnchor="middle" fontSize={10.5} fill="#4A5A50">
            {un}
          </text>
          {data.map((d, i) => {
            const x = cx(i) - bw / 2;
            const realce = foco === i;
            return (
              <g key={i} onMouseEnter={() => setFoco(i)} onClick={() => setFoco(i)}>
                <rect x={pad.l + banda * i} y={pad.t} width={banda} height={h - pad.t - pad.b} fill={realce ? 'rgba(47,111,167,.06)' : 'transparent'} />
                {d.value === null ? (
                  <rect x={x} y={base - 10} width={bw} height={10} fill="none" stroke="#9AAA9F" strokeDasharray="3 2" />
                ) : (
                  <rect x={x} y={d.value < 0 ? base : Math.min(y(d.value), base - 1.5)} width={bw} height={Math.max(1.5, Math.abs(base - y(d.value)))} rx={Math.min(3, bw / 4)} fill={cor} opacity={props.linha ? 0.55 : realce ? 1 : 0.9} />
                )}
                {mostrarValores && d.value !== null && (
                  <text x={cx(i)} y={d.value < 0 ? y(d.value) + 13 : Math.min(y(d.value), base - 1.5) - (props.linha ? 9 : 5)} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#14261C">
                    {fv(d.value)}
                  </text>
                )}
                {i % passoRotulo === 0 &&
                  (rot ? (
                    <text x={cx(i)} y={y(fundo) + 12} transform={`rotate(-40 ${cx(i)} ${y(fundo) + 12})`} textAnchor="end" fontSize={10.5} fill="#4A5A50">
                      {d.label}
                    </text>
                  ) : (
                    <text x={cx(i)} y={y(fundo) + 17} textAnchor="middle" fontSize={11} fill="#4A5A50">
                      {d.label}
                    </text>
                  ))}
              </g>
            );
          })}
          {props.linha && (
            <g pointerEvents="none">
              {segmentos.map((p, k) => (
                <path key={k} d={p} fill="none" stroke={cor} strokeWidth={2.2} strokeLinejoin="round" />
              ))}
              {data.map((d, i) => d.value !== null && <circle key={i} cx={cx(i)} cy={y(d.value)} r={foco === i ? 5 : 3.4} fill="#FFFFFF" stroke={cor} strokeWidth={2} />)}
            </g>
          )}
        </svg>
        {f && foco !== null && (
          <div className="tooltip-grafico" style={{ left: Math.min(Math.max(cx(foco), 70), w - 70), top: Math.max(0, (f.value === null ? base - 10 : y(f.value)) - 46) }}>
            <strong>{f.label}</strong>
            <span>{f.value === null ? 'Sem registro' : `${fmt(f.value, 1)} ${un}`}</span>
            {f.detalhe && <small>{f.detalhe}</small>}
          </div>
        )}
      </div>
    </div>
  );
}

export interface LinhaSerie {
  id: string;
  rotulo: string;
  cor: string;
  /** Padrão de traço (strokeDasharray) para distinguir séries da mesma cor. */
  traco?: string;
  /** Só pontos, sem ligar (categorias diferentes, como talhões na mesma safra). */
  soltos?: boolean;
  valores: (number | null)[];
}

/**
 * Várias linhas sobre as mesmas safras, com ponto e valor em cada safra. A legenda liga e desliga cada linha
 * e, ao passar o mouse (ou tocar) numa safra, aparecem os valores exatos de todas as linhas visíveis.
 * Safras sem registro ficam sem ponto (a linha é interrompida), diferente de um zero real.
 */
export function LinhasMultiChart(props: { rotulos: string[]; linhas: LinhaSerie[]; titulo: string; unidade: string; formato: (v: number) => string; altura?: number }) {
  const { rotulos } = props;
  const [ref, w] = useLargura(640);
  const [foco, setFoco] = useState<number | null>(null);
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const visiveis = props.linhas.filter((l) => !ocultas.has(l.id));
  const todos = visiveis.flatMap((l) => l.valores.filter((v): v is number => v !== null));
  const estreito = w < 520;
  const h = props.altura ?? (estreito ? 230 : 270);
  const max = Math.max(0, ...todos);
  const min = Math.min(0, ...todos);
  const esc = escalaEixo(Math.max(max, -min));
  const passo = esc.passo;
  const topo = max > 0 ? Math.ceil(max / passo - 1e-9) * passo || passo : min < 0 ? 0 : esc.topo;
  const fundo = min < 0 ? -Math.ceil(-min / passo - 1e-9) * passo : 0;
  const fv = (v: number) => (Math.abs(v) >= 1000 ? fmt(v / 1000, Math.abs(v) >= 10000 ? 0 : 1) + ' mil' : fmt(v, Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : 1));
  const maiorRotulo = Math.max(fv(topo).length, fv(fundo).length);
  const pad = { l: Math.max(estreito ? 40 : 48, 22 + maiorRotulo * 6.2), r: estreito ? 16 : 26, t: 18, b: 30 };
  const larg = w - pad.l - pad.r;
  const banda = larg / Math.max(1, rotulos.length);
  const cx = (i: number) => pad.l + banda * i + banda / 2;
  const y = (v: number) => pad.t + ((topo - v) / (topo - fundo || 1)) * (h - pad.t - pad.b);
  const ticks = [...Array(Math.round((topo - fundo) / passo) + 1).keys()].map((k) => fundo + k * passo);
  // valores escritos ao lado dos pontos só quando há poucas linhas e safras (senão ficam no tooltip)
  const escreverValores = (visiveis.length <= 2 || visiveis.every((l) => l.soltos)) && rotulos.length <= (estreito ? 4 : 8);
  const caminhos = (l: LinhaSerie) => {
    const seg: string[] = [];
    let atual = '';
    l.valores.forEach((v, i) => {
      if (v === null) {
        if (atual) seg.push(atual);
        atual = '';
      } else atual += `${atual ? 'L' : 'M'}${cx(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    if (atual) seg.push(atual);
    return seg;
  };
  const alternar = (id: string) => setOcultas((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  return (
    <div ref={ref} className="linhas-grafico">
      <div className="legenda-grafico legenda-interativa">
        {props.linhas.map((l) => (
          <button key={l.id} type="button" className={ocultas.has(l.id) ? 'oculta' : ''} aria-pressed={!ocultas.has(l.id)} title={ocultas.has(l.id) ? 'Mostrar linha' : 'Ocultar linha'} onClick={() => alternar(l.id)}>
            <svg width="22" height="10" aria-hidden="true">
              <line x1="1" x2="21" y1="5" y2="5" stroke={l.cor} strokeWidth="2.4" strokeDasharray={l.traco} />
              <circle cx="11" cy="5" r="3" fill="#fff" stroke={l.cor} strokeWidth="1.8" />
            </svg>
            {l.rotulo}
          </button>
        ))}
      </div>
      <div style={{ position: 'relative' }}>
        <svg className="grafico" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={props.titulo} onMouseLeave={() => setFoco(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v ? '#E3E9E4' : '#9AAA9F'} />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#4A5A50">
                {fv(v)}
              </text>
            </g>
          ))}
          <text x={12} y={pad.t + (h - pad.t - pad.b) / 2} transform={`rotate(-90 12 ${pad.t + (h - pad.t - pad.b) / 2})`} textAnchor="middle" fontSize={10.5} fill="#4A5A50">
            {props.unidade}
          </text>
          {rotulos.map((r, i) => (
            <g key={r} onMouseEnter={() => setFoco(i)} onClick={() => setFoco(i)}>
              <rect x={pad.l + banda * i} y={pad.t} width={banda} height={h - pad.t - pad.b} fill={foco === i ? 'rgba(32,87,64,.06)' : 'transparent'} />
              <text x={cx(i)} y={h - pad.b + 18} textAnchor="middle" fontSize={11} fill="#4A5A50">
                {r}
              </text>
            </g>
          ))}
          <g pointerEvents="none">
            {visiveis.map((l) => (
              <g key={l.id}>
                {!l.soltos && caminhos(l).map((p, k) => (
                  <path key={k} d={p} fill="none" stroke={l.cor} strokeWidth={2.4} strokeDasharray={l.traco} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {l.valores.map(
                  (v, i) =>
                    v !== null && (
                      <g key={i}>
                        <circle cx={cx(i)} cy={y(v)} r={foco === i ? (l.soltos ? 6.5 : 5.2) : l.soltos ? 5 : 3.8} fill="#FFFFFF" stroke={l.cor} strokeWidth={2.2} />
                        {escreverValores && (
                          <text x={cx(i)} y={y(v) - 9} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={l.cor} stroke="#fff" strokeWidth={3} paintOrder="stroke">
                            {fv(v)}
                          </text>
                        )}
                      </g>
                    ),
                )}
              </g>
            ))}
          </g>
        </svg>
        {foco !== null && visiveis.length > 0 && (
          <div className="tooltip-grafico tooltip-linhas" style={{ left: Math.min(Math.max(cx(foco), 90), w - 90), top: 4 }}>
            <strong>{rotulos[foco]}</strong>
            {visiveis.map((l) => (
              <span key={l.id}>
                <i style={{ background: l.cor }} />
                {l.rotulo}: {l.valores[foco] === null ? 'sem registro' : props.formato(l.valores[foco]!)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export interface SerieTempo {
  id: string;
  rotulo: string;
  cor: string;
  /** Pontos por dia (AAAA-MM-DD), em qualquer ordem. */
  pontos: { dia: string; valor: number }[];
}
const diaCurto = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
/**
 * Evolução no tempo de uma ou mais séries (cotações): o eixo vertical acompanha a faixa dos valores (não começa no zero,
 * para que pequenas variações de preço apareçam) e, ao passar o mouse ou tocar, mostra a data e os valores do dia.
 */
export function SerieTempoChart(props: { series: SerieTempo[]; titulo: string; formato: (v: number) => string; altura?: number; compacto?: boolean }) {
  const [ref, w] = useLargura(320);
  const [foco, setFoco] = useState<number | null>(null);
  const dias = [...new Set(props.series.flatMap((s) => s.pontos.map((p) => p.dia)))].sort();
  const valores = props.series.flatMap((s) => s.pontos.map((p) => p.valor));
  if (dias.length < 2 || !valores.length) return null;
  const h = props.altura ?? (props.compacto ? 90 : 220);
  const m = props.compacto ? { t: 6, r: 6, b: 16, l: 6 } : { t: 12, r: 12, b: 26, l: 52 };
  let min = Math.min(...valores), max = Math.max(...valores);
  if (max - min < 1e-9) [min, max] = [min - 1, max + 1];
  const folga = (max - min) * 0.08;
  [min, max] = [min - folga, max + folga];
  const t0 = Date.parse(dias[0]), t1 = Date.parse(dias[dias.length - 1]);
  const x = (d: string) => m.l + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (w - m.l - m.r);
  const y = (v: number) => m.t + (1 - (v - min) / (max - min)) * (h - m.t - m.b);
  const ticks = props.compacto ? [] : [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
  const fd = foco !== null ? dias[foco] : null;
  return (
    <div className="serie-tempo" ref={ref}>
      <svg width={w} height={h} role="img" aria-label={props.titulo} onMouseLeave={() => setFoco(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = e.clientX - r.left;
          let melhor = 0;
          dias.forEach((d, i) => { if (Math.abs(x(d) - px) < Math.abs(x(dias[melhor]) - px)) melhor = i; });
          setFoco(melhor);
        }}
        onTouchStart={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = e.touches[0].clientX - r.left;
          let melhor = 0;
          dias.forEach((d, i) => { if (Math.abs(x(d) - px) < Math.abs(x(dias[melhor]) - px)) melhor = i; });
          setFoco(melhor);
        }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke="#E3E8E4" />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#6B7A70">{props.formato(v)}</text>
          </g>
        ))}
        {!props.compacto && [dias[0], dias[dias.length - 1]].map((d, i) => (
          <text key={d} x={x(d)} y={h - 8} textAnchor={i ? 'end' : 'start'} fontSize="11" fill="#6B7A70">{diaCurto(d)}/{d.slice(2, 4)}</text>
        ))}
        {props.compacto && <text x={m.l} y={h - 3} fontSize="10" fill="#6B7A70">{diaCurto(dias[0])}</text>}
        {props.compacto && <text x={w - m.r} y={h - 3} textAnchor="end" fontSize="10" fill="#6B7A70">{diaCurto(dias[dias.length - 1])}</text>}
        {props.series.map((s) => {
          const ps = [...s.pontos].sort((a, b) => a.dia.localeCompare(b.dia));
          return (
            <g key={s.id}>
              <polyline fill="none" stroke={s.cor} strokeWidth={2} strokeLinejoin="round" points={ps.map((p) => `${x(p.dia)},${y(p.valor)}`).join(' ')} />
              {ps.length <= 40 && ps.map((p) => <circle key={p.dia} cx={x(p.dia)} cy={y(p.valor)} r={2.5} fill={s.cor} />)}
            </g>
          );
        })}
        {fd && <line x1={x(fd)} x2={x(fd)} y1={m.t} y2={h - m.b} stroke="#9AA6A0" strokeDasharray="3 3" />}
      </svg>
      {fd && (
        <div className="serie-tempo-dica" role="status">
          <strong>{diaCurto(fd)}/{fd.slice(0, 4)}</strong>
          {props.series.map((s) => {
            const p = s.pontos.find((q) => q.dia === fd);
            return p ? <span key={s.id}><i style={{ background: s.cor }} />{props.series.length > 1 ? `${s.rotulo}: ` : ''}{props.formato(p.valor)}</span> : null;
          })}
        </div>
      )}
    </div>
  );
}
