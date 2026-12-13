// Rascunhos de formulário guardados no navegador: nada vai para o servidor (nem estoque, nem financeiro)
// até o produtor salvar. Sobrevivem à troca de aba, à atualização e ao fechamento da página.
import type { Rec } from '@agro/shared';

const PREFIXO = 'agro:rascunho:';
export const chaveRascunho = (farmId: string, section: string, id?: string, defaults?: Rec) =>
  `${PREFIXO}${farmId}:${section}:${id ?? 'novo'}${defaults && Object.keys(defaults).length ? ':' + JSON.stringify(defaults) : ''}`;
/** Guarda qual registro estava sendo editado, para reabrir a edição ao voltar à aba. */
export const chaveEdicao = (farmId: string, section: string) => `agro:rascunho-edicao:${farmId}:${section}`;

export function lerRascunho(chave: string): { rec: Rec; em: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(chave) ?? 'null');
    return v && typeof v === 'object' && v.rec ? v : null;
  } catch {
    return null;
  }
}
export function gravarRascunho(chave: string, rec: Rec) {
  try {
    localStorage.setItem(chave, JSON.stringify({ rec, em: Date.now() }));
  } catch {
    // armazenamento cheio (ex.: fotos grandes): segue sem rascunho
  }
}
export const apagarRascunho = (chave: string) => localStorage.removeItem(chave);
export const ler = (chave: string) => localStorage.getItem(chave);
export const gravar = (chave: string, v: string) => localStorage.setItem(chave, v);
