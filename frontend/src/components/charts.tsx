// Gráficos SVG leves, sem biblioteca externa.
import { useCallback, useRef, useState } from 'react';
import { fmt } from '@agro/shared';

/** Largura atual do elemento (para desenhar o SVG no tamanho real, sem encolher o texto). */
function useLargura(inicial = 520) {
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
