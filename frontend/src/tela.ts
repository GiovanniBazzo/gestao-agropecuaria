// Faixas de tamanho de tela. Os mesmos valores são usados nas @media de styles.css.
import { useSyncExternalStore, type ReactNode } from 'react';

export const FAIXAS = {
  tablet: 600, // 600px ou mais
  notebook: 861, // 861px ou mais (menu lateral fixo)
  desktop: 1440, // 1440px ou mais
} as const;

export type TipoTela = 'celular' | 'tablet' | 'notebook' | 'desktop';

function tipoAtual(): TipoTela {
  if (typeof window === 'undefined') return 'notebook';
  const w = window.innerWidth;
  if (w >= FAIXAS.desktop) return 'desktop';
  if (w >= FAIXAS.notebook) return 'notebook';
  if (w >= FAIXAS.tablet) return 'tablet';
  return 'celular';
}

function assinar(avisar: () => void) {
  // matchMedia só dispara quando cruza uma faixa (mais leve que ouvir todo resize)
  const consultas = Object.values(FAIXAS).map((px) => window.matchMedia(`(min-width: ${px}px)`));
  consultas.forEach((q) => q.addEventListener('change', avisar));
  return () => consultas.forEach((q) => q.removeEventListener('change', avisar));
}

/** Tamanho de tela atual, atualizado ao girar o aparelho ou redimensionar a janela. */
export function useTela() {
  const tipo = useSyncExternalStore(assinar, tipoAtual, () => 'notebook' as TipoTela);
  return {
    tipo,
    celular: tipo === 'celular',
    tablet: tipo === 'tablet',
    /** Celular ou tablet: menu em gaveta, toque como entrada principal. */
    compacta: tipo === 'celular' || tipo === 'tablet',
    /** Notebook ou desktop: menu lateral fixo. */
    ampla: tipo === 'notebook' || tipo === 'desktop',
    desktop: tipo === 'desktop',
  };
}

/** Exibe o conteúdo só nas faixas indicadas. */
export function NaTela(props: { em: TipoTela[]; children: ReactNode }) {
  const { tipo } = useTela();
  return props.em.includes(tipo) ? props.children : null;
}
