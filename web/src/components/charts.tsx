// Gráficos SVG leves, sem biblioteca externa.
import { fmt } from '@agro/shared';

export const PALETA = ['#2E6A48', '#B9821C', '#3F7896', '#7A5538', '#7E9437', '#A85A45', '#3A7E80', '#6B6290'];

export interface Ponto {
  label: string;
  value: number;
  color?: string;
}

/** Barras horizontais: rótulos legíveis mesmo com nomes longos. */
export function BarChart(props: { data: Ponto[]; format?: (v: number) => string; color?: string; title: string }) {
  const { data } = props;
  const f = props.format ?? ((v: number) => fmt(v));
  if (!data.length) return <p className="muted small">Sem dados para o gráfico.</p>;
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const row = 26;
  const labelW = 130;
  const w = 520;
  const h = data.length * row + 4;
  return (
    <svg className="grafico" viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ maxWidth: '100%', height: 'auto' }} role="img" aria-label={props.title}>
      {data.map((d, i) => {
        const bw = Math.max(2, (Math.abs(d.value) / max) * (w - labelW - 110));
        const y = i * row + 4;
        return (
          <g key={d.label + i}>
            <text x={labelW - 8} y={y + 13} textAnchor="end">
              {d.label.length > 20 ? d.label.slice(0, 19) + '…' : d.label}
            </text>
            <rect x={labelW} y={y + 2} width={bw} height={16} rx={3} fill={d.color ?? (d.value < 0 ? '#A62A22' : (props.color ?? PALETA[0]))} />
            <text className="valor" x={labelW + bw + 6} y={y + 14}>
              {f(d.value)}
            </text>
          </g>
        );
      })}
    </svg>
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
  const f = props.format ?? ((v: number) => fmt(v));
  if (data.length < 2) return <p className="muted small">São necessários pelo menos dois pontos.</p>;
  const w = 520;
  const h = 180;
  const pad = { l: 46, r: 14, t: 14, b: 28 };
  const vals = data.map((d) => d.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => pad.l + (i / (data.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / span) * (h - pad.t - pad.b);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.value)}`).join(' ');
  const step = Math.ceil(data.length / 6);
  return (
    <svg className="grafico" viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ maxWidth: '100%', height: 'auto' }} role="img" aria-label={props.title}>
      {[min, (min + max) / 2, max].map((v) => (
        <g key={v}>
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
  );
}
