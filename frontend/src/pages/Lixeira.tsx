// Lixeira: registros excluídos nos últimos 30 dias, que podem ser recuperados.
import { useEffect, useState } from 'react';
import { SECTIONS, type Rec } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Empty, PageHeader, Panel } from '../components/ui.tsx';
import { useFormat } from '../components/RecordTable.tsx';

export function Lixeira() {
  const { farm, reload, toast } = useApp();
  const format = useFormat();
  const [itens, setItens] = useState<Rec[] | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const carregar = () => api.lixeira(farm.id).then(setItens).catch(() => setItens([]));
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farm.id]);

  const resumo = (r: Rec) => {
    const s = SECTIONS[r._section];
    if (!s) return '';
    return s.fields
      .filter((f) => !f.computed && r[f.name] && !['textarea', 'photo', 'fotos', 'documentos'].includes(f.type))
      .slice(0, 5)
      .map((f) => format(f, r))
      .filter(Boolean)
      .join(' · ');
  };
  async function restaurar(ids: string[]) {
    setBusy(true);
    try {
      const r = await api.restaurar(farm.id, ids);
      await Promise.all([reload(), carregar()]);
      setMarcados(new Set());
      toast(r.problemas.length ? `${r.restaurados} restaurado(s). Não restaurados: ${r.problemas.join('; ')}` : `${r.restaurados} registro(s) restaurado(s).`, r.problemas.length ? 'erro' : 'ok');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível restaurar.', 'erro');
    } finally {
      setBusy(false);
    }
  }
  async function apagar(ids?: string[]) {
    if (!confirm(ids ? `Apagar ${ids.length} registro(s) definitivamente?` : 'Esvaziar a lixeira? Os registros serão apagados definitivamente.')) return;
    setBusy(true);
    try {
      await api.apagarLixeira(farm.id, ids);
      await carregar();
      setMarcados(new Set());
    } finally {
      setBusy(false);
    }
  }
  const sel = [...marcados];
  return (
    <>
      <PageHeader title="Lixeira" desc="Registros excluídos nos últimos 30 dias. Restaure o que foi excluído por engano; depois de 30 dias eles são apagados." sector="estoque" />
      <Panel
        title="Registros excluídos"
        aside={
          itens?.length ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {sel.length > 0 && (
                <>
                  <button className="btn primario" disabled={busy} onClick={() => restaurar(sel)}>
                    Restaurar selecionados ({sel.length})
                  </button>
                  <button className="btn perigo" disabled={busy} onClick={() => apagar(sel)}>
                    Apagar definitivamente
                  </button>
                </>
              )}
              <button className="btn perigo" disabled={busy} onClick={() => apagar()}>
                Esvaziar lixeira
              </button>
            </div>
          ) : null
        }
      >
        {itens === null ? (
          <p className="muted small">Carregando…</p>
        ) : !itens.length ? (
          <Empty title="A lixeira está vazia." />
        ) : (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th className="sel">
                    <input type="checkbox" aria-label="Selecionar todos" checked={sel.length === itens.length} onChange={(e) => setMarcados(e.target.checked ? new Set(itens.map((r) => r.id!)) : new Set())} />
                  </th>
                  <th>Excluído em</th>
                  <th>Módulo</th>
                  <th>Registro</th>
                  <th className="acoes" />
                </tr>
              </thead>
              <tbody>
                {itens.map((r) => (
                  <tr key={r.id}>
                    <td className="sel">
                      <input
                        type="checkbox"
                        aria-label="Selecionar"
                        checked={marcados.has(r.id!)}
                        onChange={(e) =>
                          setMarcados((m) => {
                            const x = new Set(m);
                            if (e.target.checked) x.add(r.id!);
                            else x.delete(r.id!);
                            return x;
                          })
                        }
                      />
                    </td>
                    <td>{new Date(r._excluidoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{SECTIONS[r._section]?.title ?? r._section}</td>
                    <td>{resumo(r)}</td>
                    <td className="acoes">
                      <button className="btn texto" disabled={busy} onClick={() => restaurar([r.id!])}>
                        Restaurar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
