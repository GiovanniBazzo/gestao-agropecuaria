// Identidade Integrare: três chevrons (campo, cultivo, colheita) com o ponto de conexão no topo.

export const BRAND = {
  nome: 'Integrare',
  subtitulo: 'Gestão & inteligência agropecuária',
  slogan: 'O campo conectado. A gestão simplificada.',
};

const CORES = {
  claro: { externo: '#1F4A36', meio: '#6B9A5E', interno: '#BE9F5C' }, // sobre fundo claro
  escuro: { externo: '#F4F4F1', meio: '#8DBB7E', interno: '#D2B36C' }, // sobre fundo verde
};

export function LogoMark(props: { size?: number; tone?: 'claro' | 'escuro'; title?: string }) {
  const c = CORES[props.tone ?? 'claro'];
  const s = props.size ?? 40;
  return (
    <svg
      width={s}
      height={s * 0.82}
      viewBox="0 0 100 82"
      role={props.title ? 'img' : undefined}
      aria-label={props.title}
      aria-hidden={props.title ? undefined : true}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="50" cy="7" r="5.5" fill={c.externo} />
      <path d="M9 77 50 19l41 58" stroke={c.externo} strokeWidth="7.5" />
      <path d="M24 77 50 41l26 36" stroke={c.meio} strokeWidth="7.5" />
      <path d="M38 77 50 60l12 17" stroke={c.interno} strokeWidth="7.5" />
    </svg>
  );
}

/** Símbolo + nome lado a lado (cabeçalho, menu). */
export function Wordmark(props: { tone?: 'claro' | 'escuro'; size?: number }) {
  const tone = props.tone ?? 'claro';
  return (
    <span className={`marca marca-${tone}`}>
      <LogoMark size={props.size ?? 30} tone={tone} />
      <span className="marca-nome">{BRAND.nome}</span>
    </span>
  );
}
