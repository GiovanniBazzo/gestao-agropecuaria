import { definirContextoPdf } from './pdf.ts';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SECTIONS, SECOES_TIPO_SAFRA, talhaoNaSafra, safrasArrendamento, tipoDoRegistro, type CiclosPropriedade, type Rec } from '@agro/shared';
import { api, type Farm, type Records, type User } from './api.ts';

/** Filtro de safra: uma safra, todas ('*') ou sem safra ('-'). */
export type SafraFiltro = string;

interface Ctx {
  user: User;
  farms: Farm[];
  farm: Farm;
  db: Records;
  loading: boolean;
  safraFiltro: SafraFiltro;
  setSafraFiltro: (s: SafraFiltro) => void;
  /** Tipo de safra em consulta (Verão, Safrinha, Inverno) ou vazio para todos. */
  tipoFiltro: string;
  setTipoFiltro: (t: string) => void;
  /** Ciclos (tipos) de cada safra e se estão finalizados. */
  ciclos: CiclosPropriedade;
  selectFarm: (id: string) => void;
  setFarms: (f: Farm[]) => void;
  reload: () => Promise<unknown>;
  /** Registros de um módulo já filtrados pela safra em consulta (se o módulo tiver safra). */
  rows: (section: string) => Rec[];
  nameOf: (section: string, id?: string) => string;
  logout: () => Promise<void>;
  toast: (msg: string, kind?: 'ok' | 'erro') => void;
}

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp fora do provider');
  return c;
};

export function hasSafra(section: string) {
  return SECTIONS[section]?.fields.some((f) => f.name === 'safra') ?? false;
}

export function AppProvider(props: {
  user: User;
  farms: Farm[];
  setFarms: (f: Farm[]) => void;
  onLogout: () => void;
  toast: Ctx['toast'];
  children: ReactNode;
}) {
  const { user, farms, setFarms, onLogout, toast } = props;
  const [farmId, setFarmId] = useState(() => {
    const saved = localStorage.getItem('agro:farm');
    return farms.some((f) => f.id === saved) ? saved! : farms[0].id;
  });
  const farm = farms.find((f) => f.id === farmId) ?? farms[0];
  const [filtros, setFiltros] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('agro:safra-consulta') ?? '{}');
    } catch {
      return {};
    }
  });
  const salvo = filtros[farm.id];
  const safraFiltro = salvo && (salvo === '*' || salvo === '-' || farm.safras.includes(salvo)) ? salvo : (farm.safra_ativa ?? '*');
  const [tipos, setTipos] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('agro:tipo-consulta') ?? '{}');
    } catch {
      return {};
    }
  });
  const tipoFiltro = tipos[farm.id] ?? '';
  const ciclos = (farm.propriedade.ciclos ?? {}) as unknown as CiclosPropriedade;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['records', farm.id], queryFn: () => api.records(farm.id) });
  const db = useMemo(() => q.data ?? ({} as Records), [q.data]);

  const nameIndex = useMemo(() => {
    const m = new Map<string, string>();
    for (const [section, list] of Object.entries(db)) {
      const lf = SECTIONS[section]?.labelField;
      if (lf) for (const r of list) m.set(r.id!, r[lf] ?? '');
    }
    return m;
  }, [db]);

  const rows = useCallback(
    (section: string) => {
      const lista = porSafra(section);
      if (!tipoFiltro || !SECOES_TIPO_SAFRA.includes(section)) return lista;
      // custos gerais (sem cultura) continuam visíveis em qualquer tipo de safra
      return lista.filter((r) => { const t = tipoDoRegistro(section, r, db); return !t || t === tipoFiltro; });
    },
    [db, safraFiltro, tipoFiltro],
  );
  function porSafra(section: string) {
    {
      const list = db[section] ?? [];
      // talhões: os da safra em consulta (antigos, sem safra, aparecem em todas até serem copiados)
      if (section === 'areas') return safraFiltro === '*' || safraFiltro === '-' ? list : list.filter((t) => talhaoNaSafra(t, safraFiltro, list));
      if (!hasSafra(section) || safraFiltro === '*') return list;
      if (safraFiltro === '-') return list.filter((r) => !r.safra);
      // contratos de várias safras aparecem em todas elas
      if (section === 'arrendamentos') return list.filter((r) => safrasArrendamento(r).includes(safraFiltro));
      // Em módulos onde a safra é opcional, lançamentos sem safra (ex.: contas gerais) continuam visíveis.
      const opcional = !SECTIONS[section].fields.find((f) => f.name === 'safra')?.required;
      return list.filter((r) => r.safra === safraFiltro || (opcional && !r.safra));
    }
  }

  // nome, logo e safra da propriedade para o cabeçalho dos relatórios em PDF e Excel
  definirContextoPdf({ propriedade: farm.nome, logo: farm.logo ?? undefined, safra: safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : undefined });
  const value: Ctx = {
    user,
    farms,
    farm,
    db,
    loading: q.isLoading,
    safraFiltro,
    setSafraFiltro: (s) =>
      setFiltros((f) => {
        const novo = { ...f, [farm.id]: s };
        sessionStorage.setItem('agro:safra-consulta', JSON.stringify(novo));
        return novo;
      }),
    tipoFiltro,
    setTipoFiltro: (t) =>
      setTipos((x) => {
        const novo = { ...x, [farm.id]: t };
        sessionStorage.setItem('agro:tipo-consulta', JSON.stringify(novo));
        return novo;
      }),
    ciclos,
    selectFarm: (id) => {
      localStorage.setItem('agro:farm', id);
      setFarmId(id);
    },
    setFarms,
    reload: () => qc.invalidateQueries({ queryKey: ['records', farm.id] }),
    rows,
    nameOf: (_section, id) => (id ? (nameIndex.get(id) ?? '—') : ''),
    logout: async () => {
      await api.logout().catch(() => {});
      qc.clear();
      onLogout();
    },
    toast,
  };
  return <AppCtx.Provider value={value}>{props.children}</AppCtx.Provider>;
}
