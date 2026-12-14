// Painel "Próximas aplicações": a próxima entrada prevista de cada talhão e cultura, com cores por prazo.
import { useState } from 'react';
import { Link } from 'react-router';
import { proximasAplicacoes, intervalosAplicacao, fmtDate, listaJSON, addDays, type ProximaAplicacao } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

const ROTULO = { programada: 'Programada', proxima: 'Próxima', hoje: 'Hoje', atrasada: 'Atrasada' };
const diasTexto = (p: ProximaAplicacao) =>
  p.dias === 0 ? 'hoje' : p.dias > 0 ? `em ${p.dias} ${p.dias === 1 ? 'dia' : 'dias'}` : `${-p.dias} ${p.dias === -1 ? 'dia' : 'dias'} de atraso`;

export function ProximasAplicacoes() {
  const { db, farm, safraFiltro, nameOf, reload, toast } = useApp();
  const safra = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : undefined;
  const lista = proximasAplicacoes(db, safra);
  const [editando, setEditando] = useState('');
  const [data, setData] = useState('');
  const [busy, setBusy] = useState(false);

  async function salvar(p: ProximaAplicacao, mudanca: Record<string, string>) {
    setBusy(true);
    try {
      await api.update(farm.id, 'aplicacoes', p.id, { ...p.ultima, ...mudanca });
      await reload();
      toast(mudanca.semProxima ? 'Próxima aplicação cancelada.' : 'Próxima aplicação reagendada.');
      setEditando('');
    } catch (e) {
      toast(e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : 'Não foi possível salvar.', 'erro');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Próximas aplicações" aside={<Link to="/m/aplicacoes" className="muted small">Registrar aplicação</Link>}>
      {lista.length ? (
        <ul className="proximas">
          {lista.map((p) => {
            const iv = intervalosAplicacao(p.ultima);
            const agenda = listaJSON(p.ultima.agenda);
            return (
              <li key={p.id} className={'proxima ' + p.situacao}>
                <div className="proxima-topo">
                  <strong>
                    {nameOf('areas', p.talhao)} · {p.cultura}
                  </strong>
                  <span className={'etiqueta-situacao ' + p.situacao}>{ROTULO[p.situacao]}</span>
                </div>
                <div className="small">
                  Próxima: <strong>{fmtDate(p.data)}</strong> ({diasTexto(p)}) · última: {p.ultima.tipo} em {fmtDate(p.ultima.data)} ({p.ultima.produto})
                </div>
                {(iv.reentrada > 0 || iv.carencia > 0) && (
                  <div className="muted small">
                    {iv.reentrada > 0 && `Reentrada: ${iv.reentrada} h após a última aplicação. `}
                    {iv.carencia > 0 && `Carência: colheita liberada a partir de ${fmtDate(iv.colheitaLiberada)}.`}
                  </div>
                )}
                {agenda.length > 1 && <div className="muted small">Reagendada {agenda.filter((a) => a.evento === 'Reagendada').length} vez(es).</div>}
                {editando === p.id ? (
                  <div className="proxima-acoes">
                    <input type="date" aria-label="Nova data da próxima aplicação" value={data} min={p.ultima.data} onChange={(e) => setData(e.target.value)} />
                    <button className="btn primario" disabled={busy || !data} onClick={() => salvar(p, { proximaData: data, semProxima: 'Com data prevista' })}>
                      Salvar
                    </button>
                    <button className="btn texto" onClick={() => setEditando('')}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="proxima-acoes">
                    <button
                      className="btn texto"
                      onClick={() => {
                        setEditando(p.id);
                        setData(p.data < addDays(p.ultima.data, 0) ? p.ultima.data : p.data);
                      }}
                    >
                      Reagendar
                    </button>
                    <button className="btn texto" disabled={busy} onClick={() => salvar(p, { semProxima: 'Sem próxima aplicação prevista' })}>
                      Sem próxima aplicação
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted small">Nenhuma aplicação programada. Informe a “Data da próxima aplicação” ao registrar uma aplicação.</p>
      )}
      <p className="muted small legenda-proximas">
        <span className="ponto programada" /> programada <span className="ponto proxima" /> em até 3 dias <span className="ponto hoje" /> hoje <span className="ponto atrasada" /> atrasada
      </p>
    </Panel>
  );
}
