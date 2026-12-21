import { ciclosDaSafra, type CiclosPropriedade, type EstadoCiclo, type TipoSafra } from '@agro/shared';
import { api } from './api.ts';
import { useApp } from './state.tsx';

const hoje = () => new Date().toISOString().slice(0, 10);

/** Ciclos (Verão, Safrinha, Inverno) de cada safra: cadastrar, finalizar, reabrir e marcar o estoque como conferido. */
export function useCiclos() {
  const { farm, farms, setFarms, db, ciclos } = useApp();

  async function gravar(mudar: (c: CiclosPropriedade) => CiclosPropriedade) {
    const atual = (farm.propriedade.ciclos ?? {}) as CiclosPropriedade;
    const novo = mudar(structuredClone(atual));
    const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, ciclos: novo } });
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
    return f;
  }
  /** Garante a safra salva com os tipos que já aparecem nela (para não perder os ciclos herdados dos plantios). */
  const base = (c: CiclosPropriedade, safra: string) => (c[safra] ??= { tipos: ciclosDaSafra(c, safra, db).tipos, estado: {} });
  const estado = (c: CiclosPropriedade, safra: string, tipo: TipoSafra, e: Partial<EstadoCiclo>) => {
    const s = base(c, safra);
    if (!s.tipos.includes(tipo)) s.tipos.push(tipo);
    s.estado[tipo] = { ...(s.estado[tipo] ?? { status: 'ativa' }), ...e } as EstadoCiclo;
    return c;
  };

  return {
    ciclos,
    da: (safra: string) => ciclosDaSafra(ciclos, safra, db),
    definirTipos: (safra: string, tipos: TipoSafra[]) =>
      gravar((c) => {
        c[safra] = { tipos, estado: c[safra]?.estado ?? {} };
        return c;
      }),
    adicionar: (safra: string, tipo: TipoSafra) => gravar((c) => estado(c, safra, tipo, {})),
    remover: (safra: string, tipo: TipoSafra) =>
      gravar((c) => {
        const s = base(c, safra);
        s.tipos = s.tipos.filter((t) => t !== tipo);
        delete s.estado[tipo];
        return c;
      }),
    finalizar: (safra: string, tipo: TipoSafra) => gravar((c) => estado(c, safra, tipo, { status: 'finalizada', finalizadaEm: hoje(), estoque: c[safra]?.estado?.[tipo]?.estoque === 'conferido' ? 'conferido' : 'nao_conferido' })),
    reabrir: (safra: string, tipo: TipoSafra) => gravar((c) => estado(c, safra, tipo, { status: 'ativa', reabertaEm: hoje() })),
    conferido: (safra: string, tipo: TipoSafra, data: string, inventario: string) => gravar((c) => estado(c, safra, tipo, { estoque: 'conferido', conferidoEm: data, inventario })),
  };
}
