// Sino de notificações no topo: avisos calculados dos registros, marcar como lido e antecedência configurável.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { notificacoes, type CiclosPropriedade, type Notificacao } from '@agro/shared';
import { api } from '../api.ts';
import { useApp } from '../state.tsx';

interface Config {
  lidas?: string[];
  antecedencia?: number;
}

export function useNotificacoes() {
  const { db, farm, nameOf, ciclos } = useApp();
  const cfg = (farm.propriedade.notificacoes ?? {}) as Config;
  const antecedencia = cfg.antecedencia ?? 7;
  const lista = useMemo(
    () =>
      notificacoes(db, nameOf, {
        antecedencia,
        ciclos: ciclos as CiclosPropriedade,
        minimos: (farm.propriedade.estoqueMinimo ?? {}) as Record<string, number>,
        safraAtiva: farm.safra_ativa,
      }),
    // nameOf muda junto com db
    [db, antecedencia, ciclos, farm.propriedade.estoqueMinimo, farm.safra_ativa], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lidas = new Set(cfg.lidas ?? []);
  return { lista, lidas, antecedencia, naoLidas: lista.filter((x) => !lidas.has(x.id)) };
}

export function SinoNotificacoes() {
  const { farm, farms, setFarms, toast } = useApp();
  const { lista, lidas, antecedencia, naoLidas } = useNotificacoes();
  const [aberto, setAberto] = useState(false);
  const [mostrarLidas, setMostrarLidas] = useState(false);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  // o painel fica no body (fora do cabeçalho, que recorta o conteúdo), logo abaixo do sino e dentro da tela
  useLayoutEffect(() => {
    if (!aberto) return;
    const posicionar = () => {
      const b = ref.current?.getBoundingClientRect();
      if (!b) return;
      const largura = Math.min(420, window.innerWidth - 24);
      // alinhado pela direita do sino; se não couber, pela esquerda — sempre dentro da tela
      const preferido = b.right - largura >= 12 ? b.right - largura : b.left;
      const left = Math.max(12, Math.min(preferido, window.innerWidth - largura - 12));
      const top = b.bottom + 8;
      setPos({ top, left, width: largura, maxHeight: Math.max(220, Math.min(560, window.innerHeight - top - 12)) });
    };
    posicionar();
    window.addEventListener('resize', posicionar);
    window.addEventListener('scroll', posicionar, true);
    return () => {
      window.removeEventListener('resize', posicionar);
      window.removeEventListener('scroll', posicionar, true);
    };
  }, [aberto]);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && !painel.current?.contains(e.target as Node) && setAberto(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      window.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  async function salvar(c: Config) {
    // guarda só as lidas que ainda existem: o que foi resolvido sai da lista sozinho
    const atuais = new Set(lista.map((x) => x.id));
    const novo = { ...((farm.propriedade.notificacoes ?? {}) as Config), ...c };
    novo.lidas = (novo.lidas ?? []).filter((id) => atuais.has(id));
    try {
      const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, notificacoes: novo } });
      setFarms(farms.map((x) => (x.id === f.id ? f : x)));
    } catch {
      toast('Não foi possível salvar.', 'erro');
    }
  }
  const marcar = (ids: string[]) => salvar({ lidas: [...new Set([...lidas, ...ids])] });
  const abrir = (x: Notificacao) => {
    setAberto(false);
    if (!lidas.has(x.id)) void marcar([x.id]);
    nav(x.link);
  };
  const visiveis = mostrarLidas ? lista : naoLidas;
  const grupos = [...new Set(visiveis.map((x) => x.grupo))];

  return (
    <div className="sino" ref={ref}>
      <button type="button" className="btn-sino" aria-label={`Notificações: ${naoLidas.length} não lida(s)`} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.2 17h13.6a1 1 0 0 0 .9-1.6L18 12.6V9a6 6 0 0 0-6-6Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M9.5 19.5a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {naoLidas.length > 0 && <span className="sino-qtd">{naoLidas.length > 99 ? '99+' : naoLidas.length}</span>}
      </button>
      {aberto &&
        createPortal(
        <div ref={painel} className="sino-painel" role="dialog" aria-label="Notificações" style={pos}>
          <div className="sino-topo">
            <strong>Notificações</strong>
            {naoLidas.length > 0 && (
              <button type="button" className="btn texto" onClick={() => marcar(naoLidas.map((x) => x.id))}>
                Marcar todas como lidas
              </button>
            )}
          </div>
          <div className="sino-config">
            <label>
              Avisar com
              <select value={antecedencia} onChange={(e) => salvar({ antecedencia: Number(e.target.value) })}>
                {[1, 3, 7, 15, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} dia{d > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
              de antecedência
            </label>
            <label className="campo-check">
              <input type="checkbox" checked={mostrarLidas} onChange={(e) => setMostrarLidas(e.target.checked)} /> Mostrar lidas
            </label>
          </div>
          <div className="sino-lista">
            {!visiveis.length && (
              <div className="sino-vazio">
                <strong>Nenhuma notificação{mostrarLidas ? '' : ' nova'}</strong>
                <span className="muted small">Você está em dia com seus alertas.</span>
              </div>
            )}
            {grupos.map((g) => (
              <section key={g}>
                <h4>{g}</h4>
                {visiveis
                  .filter((x) => x.grupo === g)
                  .map((x) => (
                    <div key={x.id} className={'sino-item ' + x.nivel + (lidas.has(x.id) ? ' lida' : '')}>
                      <button type="button" className="sino-link" onClick={() => abrir(x)}>
                        <span className={'sino-ponto ' + x.nivel} aria-hidden />
                        <span>{x.texto}</span>
                      </button>
                      {!lidas.has(x.id) && (
                        <button type="button" className="btn texto sino-ler" title="Marcar como lida" aria-label="Marcar como lida" onClick={() => marcar([x.id])}>
                          ✓
                        </button>
                      )}
                    </div>
                  ))}
              </section>
            ))}
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}
