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
/**
 * Indicadores sem células vazias: numa linha só quando cabem; senão em duas linhas equilibradas
 * (ou duas colunas no celular), com o último ocupando o espaço que sobra.
 */
export function Metrics({ items, colunas }: { items: Metric[]; /** Colunas na tela média (padrão: metade dos indicadores). */ colunas?: number }) {
  const n = items.length;
  const meio = Math.min(n, colunas ?? Math.ceil(n / 2));
  const span = (c: number) => (n % c ? c - (n % c) + 1 : 1);
  const estilo = { '--n': n, '--meio': meio, '--span-meio': span(meio), '--span-2': span(Math.min(2, n)) } as CSSProperties;
  return (
    <div className="metricas-caixa">
      <dl className={'metricas n-' + Math.min(n, 9)} style={estilo}>
        {items.map((m, i) => (
          <div key={m.label} className={'metrica ' + (m.tone ?? '') + (i === n - 1 ? ' ultima' : '')}>
            <dt>{m.label}</dt>
            <dd>
              {m.value}
              {m.unit && <small>{m.unit}</small>}
            </dd>
            {m.sub && <dd className="metrica-sub">{m.sub}</dd>}
          </div>
        ))}
      </dl>
    </div>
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
/**
 * Imprime a página (salvar como PDF). A orientação vem da tabela mais larga: paisagem quando ela não cabe
 * em retrato; as tabelas saem inteiras (sem rolagem), sem botões nem campos de edição.
 */
export function printPage(title: string, info?: string) {
  const old = document.title;
  document.title = title;
  // identificação no topo (propriedade, safra e data de emissão) quando a página não tem a sua
  const conteudo = document.querySelector('.conteudo') ?? document.body;
  let cab: HTMLDivElement | null = null;
  if (!conteudo.querySelector('.print-only')) {
    cab = document.createElement('div');
    cab.className = 'print-only print-cabecalho';
    cab.textContent = [title, info, 'emitido em ' + new Date().toLocaleDateString('pt-BR')].filter(Boolean).join(' · ');
    conteudo.prepend(cab);
  }
  const tabelas = [...document.querySelectorAll<HTMLTableElement>('main table, .conteudo table')].filter((t) => t.offsetParent !== null && !t.closest('.no-print'));
  const colunas = Math.max(0, ...tabelas.map((t) => t.querySelector('tr')?.children.length ?? 0));
  const largura = Math.max(0, ...tabelas.map((t) => t.scrollWidth));
  const paisagem = colunas > 8 || largura > 1000;
  const estilo = document.createElement('style');
  estilo.id = 'orientacao-impressao';
  estilo.textContent = `@page { size: A4 ${paisagem ? 'landscape' : 'portrait'}; margin: 10mm; }${colunas > 11 ? ' @media print { table { font-size: 7.5pt !important; } }' : colunas > 8 ? ' @media print { table { font-size: 8.5pt !important; } }' : ''}`;
  document.getElementById('orientacao-impressao')?.remove();
  document.head.appendChild(estilo);
  window.print();
  document.title = old;
  setTimeout(() => {
    estilo.remove();
    cab?.remove();
  }, 1000);
}

export const uniq = <T,>(xs: T[]) => [...new Set(xs)];
