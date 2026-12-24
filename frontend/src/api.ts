import type { BoiBrasil, CotacaoGrao, MercadoRS, Rec, RespostaMet } from '@agro/shared';

export interface User {
  id: string;
  email: string;
  nome: string;
}
export interface Farm {
  id: string;
  nome: string;
  propriedade: Record<string, any>;
  safras: string[];
  safra_ativa: string;
  logo: string;
}
export type Records = Record<string, Rec[]>;

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Verifique se a API está rodando.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error ?? 'Erro inesperado.', json.fields);
  return json as T;
}

export const api = {
  me: () => request<{ user: User; farms: Farm[] }>('GET', '/auth/me'),
  login: (email: string, senha: string) => request<{ user: User; farms: Farm[] }>('POST', '/auth/login', { email, senha }),
  register: (d: { email: string; senha: string; nome: string; fazenda: string }) =>
    request<{ user: User; farms: Farm[] }>('POST', '/auth/register', d),
  logout: () => request('POST', '/auth/logout'),

  createFarm: (d: Partial<Farm>) => request<Farm>('POST', '/farms', d),
  updateFarm: (id: string, d: Partial<Farm>) => request<Farm>('PUT', `/farms/${id}`, d),
  deleteFarm: (id: string) => request('DELETE', `/farms/${id}`),

  previsao: (lat: number, lon: number) => request<{ lat: number; lon: number; corpo: RespostaMet; desatualizada: boolean; fonte: string }>('GET', `/previsao?lat=${lat}&lon=${lon}`),
  mercadoGraos: () =>
    request<{ fonte: string; itens: { cotacao: CotacaoGrao; consultadoEm: number; desatualizado: boolean }[]; historico: Record<string, { dia: string; preco: number; contrato: string }[]> }>('GET', '/mercado/graos'),
  mercadoBoi: () =>
    request<{ fonte: string; dados: BoiBrasil | null; consultadoEm: number; desatualizado: boolean; historico: { cepea: { dia: string; valor: number }[]; estados: { dia: string; boi: Record<string, number> }[] } }>('GET', '/mercado/boi'),
  mercadoRS: () =>
    request<{ fonte: string; dados: MercadoRS | null; anterior: MercadoRS | null; historico: { dia: string; dados: MercadoRS }[]; historicoAtivo: boolean; consultadoEm: number; desatualizado: boolean }>('GET', '/mercado/pecuaria-rs'),
  localidade: (lat: number, lon: number) => request<{ municipio: string; uf: string; fonte: string }>('GET', `/localidade?lat=${lat}&lon=${lon}`),
  records: (farmId: string) => request<Records>('GET', `/farms/${farmId}/records`),
  create: (farmId: string, section: string, data: Rec) => request<Rec>('POST', `/farms/${farmId}/records/${section}`, data),
  update: (farmId: string, section: string, id: string, data: Rec) =>
    request<Rec>('PUT', `/farms/${farmId}/records/${section}/${id}`, data),
  remove: (farmId: string, section: string, id: string) => request('DELETE', `/farms/${farmId}/records/${section}/${id}`),
  saveMany: (farmId: string, section: string, registros: Rec[]) => request<{ salvos: Rec[] }>('POST', `/farms/${farmId}/records/${section}/lote`, { registros }),
  removeMany: (farmId: string, section: string, ids: string[]) => request<{ excluidos: number }>('POST', `/farms/${farmId}/records/${section}/excluir`, { ids }),
  lixeira: (farmId: string) => request<Rec[]>('GET', `/farms/${farmId}/lixeira`),
  restaurar: (farmId: string, ids: string[]) => request<{ restaurados: number; problemas: string[] }>('POST', `/farms/${farmId}/lixeira/restaurar`, { ids }),
  apagarLixeira: (farmId: string, ids?: string[]) => request<{ apagados: number }>('POST', `/farms/${farmId}/lixeira/apagar`, ids ? { ids } : {}),

  importarFinanceiro: (farmId: string) => request<{ criados: number }>('POST', `/farms/${farmId}/financeiro/importar`),
  excluirSafra: (farmId: string, safra: string) => request<{ removidos: number; farm: Farm }>('POST', `/farms/${farmId}/safras/excluir`, { safra }),

  backup: (farmId: string) => request<unknown>('GET', `/farms/${farmId}/backup`),
  restore: (farmId: string, data: unknown) => request<{ count: number }>('POST', `/farms/${farmId}/restore`, data),
};
