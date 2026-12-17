// Painéis da administração: financeiro (contas, fluxo de caixa, categorias), patrimônio e receitas passivas.
import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import {
  financeTotals,
  fluxoDeCaixa,
  somaFinanceira,
  naturezaFinanceira,
  lancamentosPendentes,
  ocorrenciasReceita,
  chaveRecebimento,
  receitaPassivaMensal,
  resumoPatrimonio,
  valorEstimado,
  bemAtivo,
  addDays,
  today,
  money,
  fmt,
  fmtDate,
  n,
  has,
  resumoFinanciamento,
  parcelasDe,
  valorParcela,
  situacaoParcela,
  evolucaoEndividamento,
  type Parcela,
  type Rec,
} from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { BarChart, Donut, LineChart } from './charts.tsx';
import { Metrics, Panel } from './ui.tsx';

/** Valor curto para eixos de gráfico: R$ 1,6 mi, R$ 97 mil. */
const moneyCurto = (v: number) => {
  const a = Math.abs(v);
  const sinal = v < 0 ? '−' : '';
  if (a >= 1e6) return `${sinal}R$ ${fmt(a / 1e6, 1)} mi`;
  if (a >= 1e3) return `${sinal}R$ ${fmt(a / 1e3, 0)} mil`;
  return money(v);
};
const mesTexto = (m: string) => {
  const [y, mm] = m.split('-');
  return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(mm) - 1]}/${y.slice(2)}`;
};

/** Recebimentos previstos das receitas passivas que ainda não foram confirmados (atrasados e próximos 60 dias). */
function previstosPassivas(db: Record<string, Rec[]>, ate = addDays(today(), 60)) {
  const confirmados = new Set((db.financeiro ?? []).map((f) => f.origem).filter(Boolean));
  return (db.receitas ?? [])
    .flatMap((r) => ocorrenciasReceita(r, ate).map((o) => ({ r, ...o, chave: chaveRecebimento(r, o.data) })))
    .filter((o) => !confirmados.has(o.chave) && o.data >= addDays(today(), -365))
    .sort((a, b) => a.data.localeCompare(b.data));
}

function useConfirmarRecebimento() {
  const { farm, reload, toast } = useApp();
  const [busy, setBusy] = useState('');
  return {
    busy,
    confirmar: async (r: Rec, data: string, valor: number) => {
      setBusy(chaveRecebimento(r, data));
      try {
        await api.create(farm.id, 'financeiro', {
          tipo: 'Receita',
          categoria: 'Receitas passivas',
          status: 'Realizado',
          // recebimento atrasado confirmado agora: entra na data prevista (o produtor ajusta se foi outra)
          data: data < today() ? data : today(),
          valor: String(valor),
          atividade: 'Geral',
          descricao: `${r.descricao} (${r.fonte}) · previsto para ${fmtDate(data)}`,
          origem: chaveRecebimento(r, data),
        });
        await reload();
        toast('Recebimento confirmado e lançado no financeiro.');
      } catch (e) {
        toast(e instanceof ApiError ? e.message : 'Não foi possível confirmar.', 'erro');
      } finally {
        setBusy('');
      }
    },
  };
}

// ---------------- Financeiro ----------------
export function FinanceiroPainel({ rows }: { rows: Rec[] }) {
  const { db, farm, reload, toast, safraFiltro } = useApp();
  const t = financeTotals(rows);
  const pendentesOrigem = lancamentosPendentes(db);
  const previstos = previstosPassivas(db);
  const { busy, confirmar } = useConfirmarRecebimento();
  const [importando, setImportando] = useState(false);
  const [baixando, setBaixando] = useState('');
  const hoje = today();
  const contas = rows.filter((r) => r.status === 'Pendente').sort((a, b) => (a.vencimento ?? '9999').localeCompare(b.vencimento ?? '9999'));
  // recebimentos futuros das receitas passivas entram como "a receber" no fluxo (12 meses)
  const futurasPassivas = previstosPassivas(db, addDays(hoje, 365))
    .filter((p) => p.data >= hoje)
    .map((p) => ({ tipo: 'Receita', status: 'Pendente', vencimento: p.data, valor: String(p.valor) }) as Rec);
  const fluxo = fluxoDeCaixa([...rows, ...futurasPassivas]);
  const recentes = fluxo.filter((m) => m.mes >= addDays(hoje, -365).slice(0, 7));
  const todos = db.financeiro ?? [];

  async function importar() {
    setImportando(true);
    try {
      const r = await api.importarFinanceiro(farm.id);
      await reload();
      toast(`${r.criados} lançamento(s) criados a partir de compras e vendas.`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível importar.', 'erro');
    } finally {
      setImportando(false);
    }
  }
  async function darBaixa(r: Rec) {
    setBaixando(r.id!);
    try {
      await api.update(farm.id, 'financeiro', r.id!, { ...r, status: 'Realizado', data: today() });
      await reload();
      toast(r.tipo === 'Receita' ? 'Recebimento registrado.' : 'Pagamento registrado.');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível registrar.', 'erro');
    } finally {
      setBaixando('');
    }
  }

  const aReceberPassivas = previstos.filter((p) => p.data <= addDays(hoje, 30)).reduce((a, p) => a + p.valor, 0);
  return (
    <>
      <Panel title="Resumo financeiro" aside={<span className="muted small">{safraFiltro === '*' ? 'Todas as safras' : `Safra ${safraFiltro} e lançamentos sem safra`}</span>}>
        <Metrics
          items={[
            { label: 'Receitas realizadas', value: money(t.receitas) },
            { label: 'Despesas realizadas', value: money(t.despesas) },
            { label: 'Saldo de caixa', value: money(t.saldo), tone: t.saldo >= 0 ? 'positivo' : 'negativo' },
            { label: 'A receber', value: money(t.aReceber + aReceberPassivas) },
            { label: 'A pagar', value: money(t.aPagar) },
          ]}
        />
        {pendentesOrigem.length > 0 && (
          <div className="aviso-rascunho" style={{ marginTop: 12 }}>
            <span>
              {pendentesOrigem.length} compra(s) e venda(s) cadastradas antes da integração ainda não estão no financeiro (
              {money(pendentesOrigem.reduce((a, l) => a + l.valor, 0))}). Se você já lançou esses valores à mão, não importe, para não duplicar.
            </span>{' '}
            <button type="button" className="btn" disabled={importando} onClick={importar}>
              {importando ? 'Importando…' : 'Importar para o financeiro'}
            </button>
          </div>
        )}
      </Panel>

      <Panel title="Contas a pagar e a receber">
        {contas.length || previstos.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vencimento</th>
                  <th>Tipo</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th className="n">Valor</th>
                  <th className="acoes" />
                </tr>
              </thead>
              <tbody>
                {contas.map((r) => (
                  <tr key={r.id} className={r.vencimento && r.vencimento < hoje ? 'atrasado' : ''}>
                    <td>
                      {r.vencimento ? fmtDate(r.vencimento) : '—'}
                      {r.vencimento && r.vencimento < hoje && <span className="etiqueta alerta">vencida</span>}
                    </td>
                    <td>{r.tipo === 'Receita' ? 'A receber' : 'A pagar'}</td>
                    <td>{r.descricao}</td>
                    <td>{r.categoria}</td>
                    <td className="n">{money(n(r.valor))}</td>
                    <td className="acoes">
                      <button type="button" className="btn texto" disabled={baixando === r.id} onClick={() => darBaixa(r)}>
                        {r.tipo === 'Receita' ? 'Registrar recebimento' : 'Registrar pagamento'}
                      </button>
                    </td>
                  </tr>
                ))}
                {previstos.map((p) => (
                  <tr key={p.chave} className={p.data < hoje ? 'atrasado' : ''}>
                    <td>
                      {fmtDate(p.data)} {p.data < hoje && <span className="etiqueta alerta">atrasada</span>}
                    </td>
                    <td>A receber (prevista)</td>
                    <td>
                      {p.r.descricao} <span className="muted">· {p.r.fonte}</span>
                    </td>
                    <td>Receitas passivas</td>
                    <td className="n">{money(p.valor)}</td>
                    <td className="acoes">
                      <button type="button" className="btn texto" disabled={busy === p.chave} onClick={() => confirmar(p.r, p.data, p.valor)}>
                        Confirmar recebimento
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Nenhuma conta pendente. Lançamentos com situação “Pendente” e vencimento aparecem aqui.</p>
        )}
      </Panel>

      {recentes.length > 0 && (
        <Panel title="Fluxo de caixa">
          <LineChart title="Saldo acumulado" data={recentes.map((m) => ({ label: mesTexto(m.mes), value: m.acumulado }))} format={moneyCurto} />
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="n">Entradas</th>
                  <th className="n">Saídas</th>
                  <th className="n">Saldo do mês</th>
                  <th className="n">Saldo acumulado</th>
                  <th className="n">A receber</th>
                  <th className="n">A pagar</th>
                </tr>
              </thead>
              <tbody>
                {recentes.map((m) => (
                  <tr key={m.mes}>
                    <td>{mesTexto(m.mes)}</td>
                    <td className="n">{money(m.receitas)}</td>
                    <td className="n">{money(m.despesas)}</td>
                    <td className={'n ' + (m.saldo < 0 ? 'negativo' : '')}>{money(m.saldo)}</td>
                    <td className={'n ' + (m.acumulado < 0 ? 'negativo' : '')}>{money(m.acumulado)}</td>
                    <td className="n">{m.aReceber ? money(m.aReceber) : '—'}</td>
                    <td className="n">{m.aPagar ? money(m.aPagar) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <div className="grade">
        <TabelaSoma titulo="Por categoria" linhas={somaFinanceira(rows, (r) => r.categoria)} />
        <TabelaSoma titulo="Por natureza" linhas={somaFinanceira(rows, (r) => r.natureza || naturezaFinanceira(r))} nota="Investimentos em bens ficam fora dos custos de produção." />
      </div>
      <TabelaSoma titulo="Por safra (todas)" linhas={somaFinanceira(todos, (r) => r.safra || 'Sem safra').sort((a, b) => b.chave.localeCompare(a.chave))} />
      <div className="grade">
        <Panel title="Despesas por categoria">
          <Donut title="Despesas por categoria" data={somaFinanceira(rows, (r) => r.categoria).filter((x) => x.despesas).map((x) => ({ label: x.chave, value: x.despesas }))} format={money} />
        </Panel>
        <Panel title="Receitas por categoria">
          <Donut title="Receitas por categoria" data={somaFinanceira(rows, (r) => r.categoria).filter((x) => x.receitas).map((x) => ({ label: x.chave, value: x.receitas }))} format={money} />
        </Panel>
      </div>
    </>
  );
}

function TabelaSoma(props: { titulo: string; linhas: { chave: string; receitas: number; despesas: number; saldo: number }[]; nota?: string }) {
  if (!props.linhas.length) return null;
  return (
    <Panel title={props.titulo}>
      <div className="tabela-wrap">
        <table>
          <thead>
            <tr>
              <th />
              <th className="n">Receitas</th>
              <th className="n">Despesas</th>
              <th className="n">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {props.linhas.map((x) => (
              <tr key={x.chave}>
                <td>{x.chave}</td>
                <td className="n">{x.receitas ? money(x.receitas) : '—'}</td>
                <td className="n">{x.despesas ? money(x.despesas) : '—'}</td>
                <td className={'n ' + (x.saldo < 0 ? 'negativo' : '')}>{money(x.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {props.nota && <p className="muted small">{props.nota}</p>}
    </Panel>
  );
}

// ---------------- Patrimônio ----------------
export function PatrimonioResumo({ rows }: { rows: Rec[] }) {
  const { db } = useApp();
  if (!rows.length) return null;
  const p = resumoPatrimonio(rows);
  const contratos = (db.contratos ?? []).reduce((a, c) => a + n(c.saldo), 0);
  const bens = rows.filter(bemAtivo);
  return (
    <>
      <Panel title="Valor do patrimônio">
        <Metrics
          items={[
            { label: 'Bens (valor de mercado)', value: money(p.totalBens) },
            { label: 'Dívidas', value: money(p.totalDividas + contratos) },
            { label: 'Patrimônio líquido', value: money(p.totalBens - p.totalDividas - contratos), tone: p.totalBens - p.totalDividas - contratos >= 0 ? 'positivo' : 'negativo' },
            { label: 'Bens ativos', value: String(bens.length) },
          ]}
        />
        {contratos > 0 && (
          <p className="muted small">
            Dívidas incluem {money(contratos)} de saldo devedor dos <Link to="/m/contratos">contratos</Link>.
          </p>
        )}
      </Panel>
      <Panel title="Distribuição por categoria">
          <Donut title="Distribuição por categoria" data={p.porCategoria.map((c) => ({ label: c.categoria, value: c.mercado }))} format={money} />
      </Panel>
      <Panel title="Por categoria">
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th className="n">Bens</th>
                  <th className="n">Aquisição</th>
                  <th className="n">Valor de mercado</th>
                  <th className="n">Valor estimado</th>
                </tr>
              </thead>
              <tbody>
                {p.porCategoria.map((c) => (
                  <tr key={c.categoria}>
                    <td>{c.categoria}</td>
                    <td className="n">{c.qtd}</td>
                    <td className="n">{c.aquisicao ? money(c.aquisicao) : '—'}</td>
                    <td className="n">{money(c.mercado)}</td>
                    <td className="n">{money(c.estimado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </Panel>
      <Panel title="Depreciação e valorização">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Bem</th>
                <th>Compra</th>
                <th className="n">Aquisição</th>
                <th className="n">Valor estimado hoje</th>
                <th className="n">Valor de mercado</th>
                <th className="n">Variação</th>
              </tr>
            </thead>
            <tbody>
              {bens.map((b) => {
                const est = valorEstimado(b);
                const v = n(b.valorAquisicao) ? ((n(b.valor) - n(b.valorAquisicao)) / n(b.valorAquisicao)) * 100 : null;
                return (
                  <tr key={b.id}>
                    <td>
                      {b.nome} <span className="muted small">· {b.categoria}</span>
                    </td>
                    <td>{b.dataCompra ? fmtDate(b.dataCompra) : '—'}</td>
                    <td className="n">{b.valorAquisicao ? money(n(b.valorAquisicao)) : '—'}</td>
                    <td className="n">{est !== null ? money(est) : '—'}</td>
                    <td className="n">{money(n(b.valor))}</td>
                    <td className={'n ' + (v !== null && v < 0 ? 'negativo' : '')}>{v !== null ? `${v > 0 ? '+' : ''}${fmt(v, 1)}%` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Valor estimado: depreciação linear pela taxa da categoria (mínimo de 10% do valor de compra) ou, para terras e imóveis, valorização anual informada.
        </p>
      </Panel>
    </>
  );
}

// ---------------- Receitas passivas ----------------
export function ReceitasPainel({ rows }: { rows: Rec[] }) {
  const { db } = useApp();
  const { busy, confirmar } = useConfirmarRecebimento();
  if (!rows.length) return null;
  const mensal = receitaPassivaMensal(rows);
  const recebidas = (db.financeiro ?? []).filter((f) => f.status === 'Realizado' && (f.categoria === 'Receitas passivas' || (f.origem ?? '').startsWith('receitas:')));
  const hoje = today();
  const meses: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(hoje.slice(0, 7) + '-15T12:00:00');
    d.setMonth(d.getMonth() - i);
    meses.push(d.toISOString().slice(0, 7));
  }
  const porMes = meses.map((m) => ({ label: mesTexto(m), value: recebidas.filter((f) => (f.data ?? '').startsWith(m)).reduce((a, f) => a + n(f.valor), 0) }));
  const ano = recebidas.filter((f) => (f.data ?? '') >= addDays(hoje, -365)).reduce((a, f) => a + n(f.valor), 0);
  const previstos = previstosPassivas(db, addDays(hoje, 90));
  return (
    <>
      <Panel title="Receitas passivas">
        <Metrics
          items={[
            { label: 'Receita mensal prevista', value: money(mensal) },
            { label: 'Receita anual prevista', value: money(mensal * 12) },
            { label: 'Recebido nos últimos 12 meses', value: money(ano) },
            { label: 'Fontes ativas', value: String(rows.filter((r) => r.situacao === 'Ativa').length) },
            { label: 'Total previsto nos contratos', value: money(rows.reduce((a, r) => a + n(r.previsto), 0)), sub: 'indeterminados: próximos 12 meses' },
            { label: 'Recebido', value: money(rows.reduce((a, r) => a + n(r.recebido), 0)) },
            { label: 'A receber', value: money(rows.reduce((a, r) => a + n(r.pendente), 0)) },
          ]}
        />
        {(() => {
          const vencendo = rows.filter((r) => r.situacao === 'Ativa' && r.termino && r.termino <= addDays(hoje, 180));
          return vencendo.length ? (
            <p className="aviso-rascunho small">
              Contrato(s) terminando em até 6 meses: {vencendo.map((r) => `${r.descricao} (${fmtDate(r.termino)})`).join(', ')}. Para renovar ou prorrogar, edite e aumente a duração.
            </p>
          ) : null;
        })()}
        <p className="muted small">Entram no resultado financeiro da propriedade (natureza “Receita passiva”), separadas dos resultados da produção agrícola.</p>
      </Panel>
      <Panel title="Recebimentos previstos">
        {previstos.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data prevista</th>
                  <th>Origem</th>
                  <th className="n">Valor previsto</th>
                  <th className="acoes" />
                </tr>
              </thead>
              <tbody>
                {previstos.map((p) => (
                  <tr key={p.chave} className={p.data < hoje ? 'atrasado' : ''}>
                    <td>
                      {fmtDate(p.data)} {p.data < hoje && <span className="etiqueta alerta">atrasado</span>}
                    </td>
                    <td>
                      {p.r.descricao} <span className="muted">· {p.r.fonte}</span>
                    </td>
                    <td className="n">{money(p.valor)}</td>
                    <td className="acoes">
                      <button type="button" className="btn texto" disabled={busy === p.chave} onClick={() => confirmar(p.r, p.data, p.valor)}>
                        Confirmar recebimento
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted small">Nenhum recebimento previsto nos próximos 90 dias.</p>
        )}
        <p className="muted small">Ao confirmar, o valor entra no financeiro como recebido. Se o valor recebido for diferente, ajuste o lançamento no financeiro.</p>
      </Panel>
      <Panel title="Evolução das receitas passivas (recebidas)">
        <BarChart title="Recebido por mês" data={porMes} format={money} />
      </Panel>
    </>
  );
}

// ---------------- Financiamentos ----------------
export function FinanciamentosPainel({ rows }: { rows: Rec[] }) {
  const { farm, reload, toast } = useApp();
  const [pagando, setPagando] = useState('');
  const hoje = today();
  const resumos = rows.map((r) => ({ r, x: resumoFinanciamento(r, hoje) }));
  const ativos = resumos.filter(({ x }) => !x.quitado);
  const tot = (k: 'saldo' | 'totalPago' | 'totalAPagar' | 'jurosAPagar' | 'valorAtrasado' | 'atrasadas') => resumos.reduce((a, { x }) => a + x[k], 0);
  const proximas = rows
    .flatMap((r) => parcelasDe(r).filter((p) => p.situacao !== 'Paga').map((p) => ({ r, p })))
    .sort((a, b) => a.p.vencimento.localeCompare(b.p.vencimento))
    .filter(({ p }, i) => p.vencimento < hoje || i < 12);
  const evolucao = evolucaoEndividamento(rows, hoje);
  // pagamentos previstos por ano (amortização + juros + encargos)
  const porAno = new Map<string, number>();
  for (const r of rows) for (const p of parcelasDe(r)) if (p.situacao !== 'Paga') porAno.set(p.vencimento.slice(0, 4), (porAno.get(p.vencimento.slice(0, 4)) ?? 0) + valorParcela(p));
  const agrupar = (k: (r: Rec) => string) => {
    const m = new Map<string, number>();
    for (const { r, x } of ativos) m.set(k(r) || 'Outros', (m.get(k(r) || 'Outros') ?? 0) + x.saldo);
    return [...m].map(([label, value]) => ({ label, value })).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  };

  async function pagar(r: Rec, p: Parcela) {
    const chave = r.id + ':' + p.n;
    setPagando(chave);
    try {
      const ps = parcelasDe(r).map((x) => (x.n === p.n ? { ...x, situacao: 'Paga' as const, dataPagamento: p.vencimento < hoje ? p.vencimento : hoje } : x));
      await api.update(farm.id, 'financiamentos', r.id!, { ...r, parcelas: JSON.stringify(ps) });
      await reload();
      toast(`Parcela ${p.n} paga e lançada no financeiro.`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível registrar.', 'erro');
    } finally {
      setPagando('');
    }
  }

  if (!rows.length) return null;
  return (
    <>
      <Panel title="Resumo dos financiamentos" aside={<span className="muted small">Todas as safras · {ativos.length} ativo(s)</span>}>
        <Metrics
          items={[
            { label: 'Total financiado', value: money(rows.reduce((a, r) => a + n(r.valor), 0)) },
            { label: 'Total pago', value: money(tot('totalPago')) },
            { label: 'Total a pagar', value: money(tot('totalAPagar')), sub: `${money(tot('jurosAPagar'))} de juros` },
            { label: 'Saldo devedor', value: money(tot('saldo')) },
            { label: 'Parcelas atrasadas', value: String(tot('atrasadas')), sub: tot('atrasadas') ? money(tot('valorAtrasado')) : undefined, tone: tot('atrasadas') ? 'negativo' : undefined },
          ]}
        />
      </Panel>
      {proximas.length > 0 && (
        <Panel title="Próximas parcelas">
          <div className="tabela-wrap">
            <table className="tabela-detalhe">
              <thead>
                <tr>
                  <th className="c">Vencimento</th>
                  <th>Financiamento</th>
                  <th className="c">Parcela</th>
                  <th className="c">Amortização</th>
                  <th className="c">Juros e encargos</th>
                  <th className="c">Valor</th>
                  <th className="c">Situação</th>
                  <th className="acoes">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {proximas.map(({ r, p }) => {
                  const sit = situacaoParcela(p, hoje);
                  return (
                    <tr key={r.id + p.n}>
                      <td className="c">{fmtDate(p.vencimento)}</td>
                      <td>
                        {r.instituicao} <span className="muted small">· {r.finalidade || r.categoria}</span>
                      </td>
                      <td className="c">
                        {p.n}/{parcelasDe(r).length}
                      </td>
                      <td className="c">{has(p.amortizacao) ? money(n(p.amortizacao)) : '—'}</td>
                      <td className="c">{money(n(p.juros) + n(p.encargos))}</td>
                      <td className="c">
                        <strong>{money(valorParcela(p))}</strong>
                      </td>
                      <td className="c">
                        <span className={'etiqueta ' + (sit === 'Atrasada' ? 'alerta' : 'grao')}>{sit}</span>
                      </td>
                      <td className="acoes">
                        <button type="button" className="btn texto" disabled={pagando === r.id + ':' + p.n} onClick={() => pagar(r, p)}>
                          Registrar pagamento
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <div className="grade" style={{ '--min': '360px' } as CSSProperties}>
        <Panel title="Evolução do saldo devedor">
          <LineChart title="Saldo devedor" data={evolucao.map((e) => ({ label: mesTexto(e.mes), value: e.saldo }))} format={moneyCurto} />
          <p className="muted small">Inclui as parcelas futuras previstas no contrato.</p>
        </Panel>
        <Panel title="Pagamentos previstos por ano">
          <BarChart title="A pagar por ano" data={[...porAno].sort().map(([label, value]) => ({ label, value }))} format={money} />
        </Panel>
        <Panel title="Endividamento por classificação">
          <Donut title="Saldo devedor por classificação" data={agrupar((r) => r.categoria)} format={money} />
        </Panel>
        <Panel title="Endividamento por instituição">
          <BarChart title="Saldo devedor por instituição" data={agrupar((r) => r.instituicao)} format={money} />
        </Panel>
      </div>
    </>
  );
}
