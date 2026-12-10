import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { animalMetrics, animaisAtivos, lotes, fmt, fmtDate, money, n, daysBetween, today } from '@agro/shared';
import { useApp } from '../state.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel } from '../components/ui.tsx';
import { BarChart, Donut, LineChart, PALETA } from '../components/charts.tsx';
import { tone } from '../components/RecordTable.tsx';

export function Rebanho() {
  const { db } = useApp();
  const nav = useNavigate();
  const ls = lotes(db);
  const [lote, setLote] = useState<string | null>(null);
  const atual = ls.find((l) => l.nome === lote);
  const ativos = (db.rebanho ?? []).filter((a) => a.situacao === 'Ativo');
  const porEspecie = new Map<string, number>();
  for (const a of ativos) porEspecie.set(a.especie, (porEspecie.get(a.especie) ?? 0) + (n(a.quantidade) || 1));

  return (
    <ModulePage
      section="rebanho"
      onOpen={(r) => nav(`/rebanho/${r.id}`)}
      before={
        ls.length > 0 && (
          <>
            <Metrics
              items={[
                { label: 'Cabeças ativas', value: fmt(animaisAtivos(db), 0) },
                { label: 'Lotes', value: String(ls.length) },
                { label: 'Vendidos', value: String((db.rebanho ?? []).filter((a) => a.situacao === 'Vendido').length) },
                { label: 'Óbitos', value: String((db.rebanho ?? []).filter((a) => a.situacao === 'Óbito').length) },
              ]}
            />
            <div className="grade no-print" style={{ '--min': '340px', marginTop: 16 } as CSSProperties}>
              <Panel title="Lotes" aside={<span className="muted small">Clique para ver os animais</span>}>
                <div className="tabela-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Lote</th>
                        <th>Espécie</th>
                        <th className="n">Cabeças</th>
                        <th className="n">Peso médio</th>
                        <th className="n">GMD médio</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ls.map((l) => (
                        <tr key={l.nome} className={lote === l.nome ? 'editando' : ''}>
                          <td>
                            <button className="btn texto" style={{ padding: 0 }} onClick={() => setLote(lote === l.nome ? null : l.nome)}>
                              {l.nome}
                            </button>
                          </td>
                          <td>{l.especies}</td>
                          <td className="n">{l.cabecas}</td>
                          <td className="n">{l.pesoMedio ? fmt(l.pesoMedio, 0) + ' kg' : '—'}</td>
                          <td className="n">{l.gmdMedio !== null ? fmt(l.gmdMedio, 3) + ' kg/d' : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel title="Cabeças por espécie">
                <Donut title="Cabeças por espécie" data={[...porEspecie].map(([label, value]) => ({ label, value }))} format={(v) => fmt(v, 0)} />
              </Panel>
            </div>
            {atual && (
              <Panel title={`Lote ${atual.nome}`} aside={<button className="btn texto" onClick={() => setLote(null)}>Fechar</button>}>
                <div className="tabela-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Brinco</th>
                        <th>Sexo</th>
                        <th>Finalidade</th>
                        <th>Situação</th>
                        <th className="n">Peso atual</th>
                        <th className="n">GMD</th>
                        <th className="n">Custo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {atual.animais.map((a) => {
                        const m = animalMetrics(db, a);
                        return (
                          <tr key={a.id}>
                            <td>
                              <Link to={`/rebanho/${a.id}`}>{a.idAnimal}</Link>
                            </td>
                            <td>{a.sexo}</td>
                            <td>{a.finalidade}</td>
                            <td>
                              <span className={'etiqueta ' + tone(a.situacao)}>{a.situacao}</span>
                            </td>
                            <td className="n">{m.pesoAtual ? fmt(m.pesoAtual, 0) + ' kg' : '—'}</td>
                            <td className="n">{m.gmd !== null ? fmt(m.gmd, 3) : '—'}</td>
                            <td className="n">{money(m.custoTotal)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{ marginTop: 14 }}>
                  <BarChart
                    title="Peso atual por animal"
                    data={atual.animais.filter((a) => a.situacao === 'Ativo').map((a) => ({ label: a.idAnimal, value: animalMetrics(db, a).pesoAtual }))}
                    format={(v) => fmt(v, 0) + ' kg'}
                    color={PALETA[3]}
                  />
                </div>
              </Panel>
            )}
          </>
        )
      }
    />
  );
}

export function FichaAnimal() {
  const { id } = useParams();
  const { db, nameOf } = useApp();
  const a = (db.rebanho ?? []).find((x) => x.id === id);
  if (!a) return <Empty title="Animal não encontrado." />;
  const m = animalMetrics(db, a);
  const manejos = (db.manejos ?? []).filter((x) => x.animal === id).sort((x, y) => y.data.localeCompare(x.data));
  const alim = (db.alimentacao ?? []).filter((x) => x.animal === id);
  const crias = (db.crias ?? []).filter((x) => x.mae === id || x.pai === id);
  const idade = a.nascimento ? daysBetween(a.nascimento, a.saida || today()) : null;

  return (
    <>
      <PageHeader
        title={`Animal ${a.idAnimal}`}
        desc={[a.especie, a.raca, a.sexo, a.finalidade, a.lote && `lote ${a.lote}`].filter(Boolean).join(' · ')}
        sector="pecuaria"
        actions={
          <>
            <Link className="btn" to="/m/pesagens">
              Lançar pesagem
            </Link>
            <Link className="btn" to="/rebanho">
              Voltar ao rebanho
            </Link>
          </>
        }
      />
      <Metrics
        items={[
          { label: 'Situação', value: a.situacao },
          { label: 'Peso atual', value: m.pesoAtual ? fmt(m.pesoAtual, 0) : '—', unit: m.pesoAtual ? 'kg' : '' },
          { label: 'GMD', value: m.gmd !== null ? fmt(m.gmd, 3) : '—', unit: m.gmd !== null ? 'kg/dia' : '' },
          { label: 'Ganho total', value: m.ganho !== null ? fmt(m.ganho, 0) : '—', unit: m.ganho !== null ? 'kg' : '' },
          { label: 'Idade', value: idade !== null ? fmt(idade / 30.4, 0) : '—', unit: idade !== null ? 'meses' : '' },
          { label: 'Custo acumulado', value: money(m.custoTotal) },
          ...(m.lucro !== null ? [{ label: 'Resultado da venda', value: money(m.lucro), tone: (m.lucro >= 0 ? 'positivo' : 'negativo') as 'positivo' | 'negativo' }] : []),
        ]}
      />
      <div className="grade" style={{ '--min': '380px', marginTop: 16 } as CSSProperties}>
        <Panel title="Evolução de peso">
          <LineChart
            title="Peso"
            data={[
              ...(n(a.pesoInicial) && (a.chegada || a.nascimento) ? [{ label: fmtDate(a.chegada || a.nascimento).slice(0, 5), value: n(a.pesoInicial) }] : []),
              ...m.pesagens.map((p) => ({ label: fmtDate(p.data).slice(0, 5), value: n(p.peso) })),
            ]}
            format={(v) => fmt(v, 0) + ' kg'}
            color={PALETA[3]}
          />
        </Panel>
        <Panel title="Composição do custo">
          <Donut
            title="Custo"
            data={[
              { label: 'Compra', value: n(a.compra) },
              { label: 'Manejos', value: m.custoManejo },
              { label: 'Alimentação', value: m.custoAlimentacao },
              { label: 'Outros', value: n(a.outros) },
            ]}
            format={money}
          />
        </Panel>
      </div>
      <Panel title="Manejos">
        {manejos.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Tipo</th>
                  <th>Produto</th>
                  <th>Próximo</th>
                  <th className="n">Custo</th>
                </tr>
              </thead>
              <tbody>
                {manejos.map((x) => (
                  <tr key={x.id}>
                    <td>{fmtDate(x.data)}</td>
                    <td>{x.tipo}</td>
                    <td>{x.produto || x.descricao}</td>
                    <td>{fmtDate(x.proximo)}</td>
                    <td className="n">{x.custo ? money(n(x.custo)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Nenhum manejo registrado.</p>
        )}
      </Panel>
      <div className="grade">
        <Panel title="Genealogia">
          <p>Mãe: {a.mae ? <Link to={`/rebanho/${a.mae}`}>{nameOf('rebanho', a.mae)}</Link> : '—'}</p>
          <p>Pai: {a.pai ? <Link to={`/rebanho/${a.pai}`}>{nameOf('rebanho', a.pai)}</Link> : '—'}</p>
          {crias.length > 0 && <p style={{ marginTop: 8 }}>Crias: {crias.map((c) => c.cria).join(', ')}</p>}
        </Panel>
        <Panel title="Alimentação">
          <p>
            {fmt(alim.reduce((s, x) => s + n(x.kg), 0), 0)} kg fornecidos · {money(m.custoAlimentacao)}
          </p>
        </Panel>
      </div>
    </>
  );
}
