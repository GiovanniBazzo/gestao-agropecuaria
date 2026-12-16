import type { CSSProperties, ReactNode } from 'react';
import { SECTORS, type SectorKey } from '@agro/shared';

export function PageHeader(props: { title: ReactNode; desc?: string; sector?: SectorKey; actions?: ReactNode }) {
  const style = props.sector ? ({ '--setor': SECTORS[props.sector].color } as CSSProperties) : undefined;
  return (
    <header className="pagina-topo" style={style}>
      <div>
        <h1>{props.title}</h1>
        {props.desc && <p>{props.desc}</p>}
      </div>
      {props.actions && <div className="acoes no-print">{props.actions}</div>}
    </header>
  );
}

export function Panel(props: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={'painel ' + (props.className ?? '')} id={props.id}>
      {(props.title || props.aside) && (
        <div className="painel-topo">
          {props.title && <h2>{props.title}</h2>}
          {props.aside}
        </div>
      )}
      {props.children}
    </section>
  );
}

export interface Metric {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: 'positivo' | 'negativo';
  /** Linha de apoio abaixo do valor. */
  sub?: ReactNode;
}
export function Metrics({ items, colunas }: { items: Metric[]; /** Colunas fixas em telas largas (ex.: 3 para 6 indicadores). */ colunas?: number }) {
  return (
    <dl className={'metricas' + (colunas ? ' col-' + colunas : '')}>
      {items.map((m) => (
        <div key={m.label} className={'metrica ' + (m.tone ?? '')}>
          <dt>{m.label}</dt>
          <dd>
            {m.value}
            {m.unit && <small>{m.unit}</small>}
          </dd>
          {m.sub && <dd className="metrica-sub">{m.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function Empty(props: { title: string; children?: ReactNode }) {
  return (
    <div className="vazio">
      <strong>{props.title}</strong>
      {props.children}
    </div>
  );
}

export function Tabs<T extends string>(props: { value: T; onChange: (v: T) => void; options: [T, string, number?][]; label?: string }) {
  return (
    <div className="abas no-print" role="tablist" aria-label={props.label}>
      {props.options.map(([v, label, qtd]) => (
        <button key={v} type="button" role="tab" aria-selected={props.value === v} onClick={() => props.onChange(v)}>
          {label}
          {qtd !== undefined && <span className="aba-qtd">{qtd}</span>}
        </button>
      ))}
    </div>
  );
}

export function Select(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: (string | [string, string])[];
  empty?: string;
}) {
  return (
    <label className="campo">
      <span>{props.label}</span>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.empty !== undefined && <option value="">{props.empty}</option>}
        {props.options.map((o) => {
          const [v, l] = Array.isArray(o) ? o : [o, o];
          return (
            <option key={v} value={v}>
              {l}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export function NumberInput(props: { label: string; value: string; onChange: (v: string) => void; hint?: string; onBlur?: () => void }) {
  return (
    <label className="campo">
      <span>{props.label}</span>
      <input type="number" inputMode="decimal" step="any" min="0" value={props.value} onChange={(e) => props.onChange(e.target.value)} onBlur={props.onBlur} />
      {props.hint && <small className="dica">{props.hint}</small>}
    </label>
  );
}

/** Abre a janela de impressão — o navegador salva como PDF. */
export function printPage(title: string) {
  const old = document.title;
  document.title = title;
  window.print();
  document.title = old;
}

export const uniq = <T,>(xs: T[]) => [...new Set(xs)];
