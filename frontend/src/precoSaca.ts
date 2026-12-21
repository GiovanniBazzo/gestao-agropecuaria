import { useEffect, useRef, useState } from 'react';
import { chavePrecoSaca, n, precoSacaSalvo } from '@agro/shared';
import { useApp } from './state.tsx';
import { api } from './api.ts';

/**
 * Preços da saca informados pelo produtor, por safra e cultura, salvos na propriedade.
 * Cada alteração é salva sozinha (sem botão), fica guardada ao trocar de aba ou reabrir o sistema
 * e vale também para a ficha e o relatório de cada talhão.
 */
export function usePrecosSaca() {
  const { farm, farms, setFarms, toast } = useApp();
  const salvos = (farm.propriedade?.precoSaca ?? {}) as Record<string, string>;
  const [edicoes, setEdicoes] = useState<{ farmId: string; valores: Record<string, string> }>({ farmId: farm.id, valores: {} });
  const minhas = edicoes.farmId === farm.id ? edicoes.valores : {};
  const atual = { ...salvos, ...minhas };
  const ref = useRef({ farms, setFarms, toast });
  ref.current = { farms, setFarms, toast };
  const pendente = useRef<{ farmId: string; valores: Record<string, string> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function salvar() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pendente.current;
    pendente.current = null;
    if (!p) return;
    const { farms: fs, setFarms: set, toast: avisar } = ref.current;
    const f = fs.find((x) => x.id === p.farmId);
    if (!f) return;
    const base = (f.propriedade?.precoSaca ?? {}) as Record<string, string>;
    const novo: Record<string, string> = { ...base };
    for (const [k, v] of Object.entries(p.valores)) {
      if (n(v) > 0) novo[k] = String(n(v));
      else delete novo[k];
    }
    if (JSON.stringify(novo) === JSON.stringify(base)) return;
    try {
      const salvo = await api.updateFarm(f.id, { propriedade: { ...f.propriedade, precoSaca: novo } });
      set(ref.current.farms.map((x) => (x.id === salvo.id ? salvo : x)));
    } catch {
      avisar('Não foi possível salvar o preço da saca.', 'erro');
    }
  }

  // ao trocar de propriedade ou sair da página, salva o que ainda estava pendente
  useEffect(() => () => void salvar(), [farm.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    /** Preço usado nos cálculos (o próprio da safra ou, se não houver, o antigo salvo só pela cultura). */
    preco: (cultura: string, safra: string) => precoSacaSalvo(atual, cultura, safra),
    /** Texto do campo: o valor da safra; vazio quando ainda não foi informado. */
    valor: (cultura: string, safra: string) => atual[chavePrecoSaca(cultura, safra)] ?? '',
    /** Preço antigo, salvo só pela cultura, usado enquanto a safra não tem o seu. */
    herdado: (cultura: string, safra: string) => (n(atual[chavePrecoSaca(cultura, safra)]) > 0 ? 0 : precoSacaSalvo(salvos, cultura, '\u0000')),
    alterar(cultura: string, safra: string, v: string) {
      const k = chavePrecoSaca(cultura, safra);
      const valores = { ...minhas, [k]: v };
      setEdicoes({ farmId: farm.id, valores });
      pendente.current = { farmId: farm.id, valores: { ...(pendente.current?.farmId === farm.id ? pendente.current.valores : {}), [k]: v } };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void salvar(), 700);
    },
    salvar,
  };
}
