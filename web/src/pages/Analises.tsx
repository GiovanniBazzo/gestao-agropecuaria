import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import {
  CATEGORIAS_INSUMO,
  results,
  breakEven,
  allCosts,
  custoTotal,
  isValidSafra,
  fmt,
  fmtDate,
  money,
  n,
  sum,
  type Rec,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { PageHeader, Panel, Metrics, Select, NumberInput, Empty, printPage, uniq } from '../components/ui.tsx';
import { BarChart, PALETA } from '../components/charts.tsx';

// ---------------- Resultados ----------------
export function Resultados() {
  const { db, rows, nameOf, farm } = useApp();
  const filtered = useMemo(() => ({ ...db, colheitas: rows('colheitas'), financeiro: rows('financeiro') }), [db, rows]);
  const { rows: res, semGrupo } = results(filtered);
  const bens = (db.patrimonio ?? []).filter((p) => p.tipo === 'Bem');
  const dividas = (db.patrimonio ?? []).filter((p) => p.tipo === 'Dívida');
  const saldoContratos = sum(db.contratos ?? [], 'saldo');
  const [custoHa, setCustoHa] = useState('');
  const [preco, setPreco] = useState('');
  const pe = breakEven(n(custoHa), n(preco));

  return (
    <>
      <PageHeader
        title="Resultados"
        desc="Receitas e despesas realizadas da agricultura cruzadas com a produção colhida, por safra, talhão e cultura."
        sector="financeiro"
        actions={
          <button className="btn" onClick={() => printPage(`Resultados — ${farm.nome}`)}>
            Exportar PDF
          </button>
        }
      />
      <Panel title="Resultado por talhão e cultura">
        {res.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Talhão</th>
                  <th>Cultura</th>
                  <th className="n">Área</th>
                  <th className="n">sc/ha</th>
                  <th className="n">Receita</th>
                  <th className="n">Despesa</th>
                  <th className="n">Saldo</th>
                  <th className="n">R$/ha</th>
                  <th className="n">Custo R$/sc</th>
                </tr>
              </thead>
              <tbody>
                {res.map((r) => (
                  <tr key={r.safra + r.talhao + r.cultura}>
                    <td>{r.safra}</td>
                    <td>{nameOf('areas', r.talhao)}</td>
                    <td>{r.cultura}</td>
                    <td className="n">{fmt(r.area)} ha</td>
                    <td className="n">{fmt(r.scHa, 1)}</td>
                    <td className="n">{money(r.receita)}</td>
                    <td className="n">{money(r.despesa)}</td>
                    <td className="n" style={{ color: r.saldo < 0 ? 'var(--alerta)' : 'var(--ok)' }}>
                      <strong>{money(r.saldo)}</strong>
                    </td>
                    <td className="n">{money(r.porHa)}</td>
                    <td className="n">{money(r.porSaca)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Sem colheitas no período.">
            Lance <Link to="/m/colheitas">colheitas</Link> e informe safra, talhão e cultura nos lançamentos do <Link to="/m/financeiro">financeiro</Link>.
          </Empty>
        )}
        {res.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <BarChart title="Saldo por talhão" data={res.map((r) => ({ label: `${nameOf('areas', r.talhao)} · ${r.cultura}`, value: r.saldo }))} format={money} />
          </div>
        )}
      </Panel>
      {semGrupo.length > 0 && (
        <Panel title="Despesas agrícolas sem talhão ou cultura">
          <p className="muted small" style={{ marginBottom: 10 }}>
            Estas despesas realizadas não entram no resultado por talhão porque falta safra, talhão ou cultura, ou não houve colheita correspondente.
          </p>
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th>Safra</th>
                  <th className="n">Valor</th>
                </tr>
              </thead>
              <tbody>
                {semGrupo.map((r) => (
                  <tr key={r.id}>
                    <td>{fmtDate(r.data)}</td>
                    <td>{r.descricao}</td>
                    <td>{r.categoria}</td>
                    <td>{r.safra || '—'}</td>
                    <td className="n">{money(n(r.valor))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <div className="grade" style={{ '--min': '340px' } as CSSProperties}>
        <Panel title="Patrimônio">
          <Metrics
            items={[
              { label: 'Bens', value: money(sum(bens, 'valor')) },
              { label: 'Dívidas', value: money(sum(dividas, 'valor') + saldoContratos) },
              {
                label: 'Patrimônio líquido',
                value: money(sum(bens, 'valor') - sum(dividas, 'valor') - saldoContratos),
                tone: sum(bens, 'valor') - sum(dividas, 'valor') - saldoContratos >= 0 ? 'positivo' : 'negativo',
              },
            ]}
          />
          <p className="muted small" style={{ marginTop: 8 }}>
            Dívidas incluem o saldo devedor dos <Link to="/m/contratos">contratos</Link>.
          </p>
        </Panel>
        <Panel title="Ponto de equilíbrio">
          <div className="campos">
            <NumberInput label="Custo por hectare (R$)" value={custoHa} onChange={setCustoHa} />
            <NumberInput label="Preço da saca (R$)" value={preco} onChange={setPreco} />
          </div>
          <p style={{ marginTop: 12 }}>
            {pe ? (
              <>
                É preciso colher <strong className="num">{fmt(pe, 1)} sc/ha</strong> para cobrir o custo.
              </>
            ) : (
              <span className="muted">Informe o custo por hectare e o preço da saca.</span>
            )}
          </p>
        </Panel>
      </div>
    </>
  );
}

// ---------------- Comparação de preços ----------------
export function Comparacao() {
  const { db } = useApp();
  const rows = (db.precos ?? []).filter((r) => n(r.quantidade) > 0 && r.produto && r.unidade);
  const period = (r: Rec) => (r.safra && isValidSafra(r.safra) ? r.safra : (r.data ?? '').slice(0, 4));
  const periods = uniq(rows.map(period).filter(Boolean)).sort();
  const [antes, setAntes] = useState(periods.at(-2) ?? '');
  const [agora, setAgora] = useState(periods.at(-1) ?? '');
  const [cat, setCat] = useState('');
  const [tipo, setTipo] = useState('Compra');
  const [qtd, setQtd] = useState('');
  const key = (r: Rec) => JSON.stringify([r.produto.trim().toLowerCase(), r.categoria, r.unidade]);
  const avg = (rs: Rec[]) => (rs.length ? sum(rs, 'valor') / sum(rs, 'quantidade') : null);
  const filtered = rows.filter((r) => !cat || r.categoria === cat);
  const keys = uniq(filtered.map(key));

  return (
    <>
      <PageHeader
        title="Comparação de preços"
        desc="Preço médio ponderado pela quantidade, do mesmo produto e unidade, entre dois períodos. O período anterior considera só compras. Valores nominais, sem inflação, frete ou prazo."
        sector="estoque"
        actions={
          <Link className="btn" to="/m/precos">
            Cadastrar compra ou cotação
          </Link>
        }
      />
      <Panel title="Filtros">
        <div className="campos">
          <Select label="Período anterior" value={antes} onChange={setAntes} options={periods} empty="Selecione" />
          <Select label="Período atual" value={agora} onChange={setAgora} options={periods} empty="Selecione" />
          <Select label="Categoria" value={cat} onChange={setCat} options={CATEGORIAS_INSUMO} empty="Todas" />
          <Select label="Registro atual" value={tipo} onChange={setTipo} options={['Compra', 'Cotação']} />
          <NumberInput label="Quantidade para simular" value={qtd} onChange={setQtd} hint="Na unidade base do produto" />
        </div>
      </Panel>
      <Panel title="Comparativo">
        {keys.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produto / unidade</th>
                  <th className="n">Anterior (compra)</th>
                  <th className="n">Atual</th>
                  <th className="n">Variação</th>
                  <th className="n">Diferença/unidade</th>
                  <th className="n">Impacto na quantidade</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => {
                  const rr = filtered.filter((r) => key(r) === k);
                  const a = avg(rr.filter((r) => period(r) === antes && r.tipo === 'Compra'));
                  const b = avg(rr.filter((r) => period(r) === agora && (r.tipo || 'Compra') === tipo));
                  const diff = a !== null && b !== null ? b - a : null;
                  const color = diff === null ? undefined : diff > 0 ? 'var(--alerta)' : diff < 0 ? 'var(--ok)' : undefined;
                  return (
                    <tr key={k}>
                      <td>
                        {rr[0].produto} / {rr[0].unidade}
                      </td>
                      <td className="n">{a === null ? '—' : money(a)}</td>
                      <td className="n">{b === null ? '—' : money(b)}</td>
                      <td className="n" style={{ color }}>
                        {diff === null || !a ? '—' : `${diff > 0 ? '+' : ''}${fmt((diff / a) * 100, 1)}%`}
                      </td>
                      <td className="n" style={{ color }}>
                        {diff === null ? '—' : money(diff)}
                      </td>
                      <td className="n">{diff === null || !n(qtd) ? '—' : money(diff * n(qtd))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Nenhum preço cadastrado.">Cadastre compras e cotações para comparar.</Empty>
        )}
      </Panel>
    </>
  );
}

// ---------------- Resumo de custos ----------------
export function ResumoCustos() {
  const { db, nameOf, farm, safraFiltro } = useApp();
  const todos = allCosts(db);
  const [f, setF] = useState({ safra: safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : '', talhao: '', cultura: '', area: '', prod: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const rows = todos.filter((r) => (['safra', 'talhao', 'cultura'] as const).every((k) => !f[k] || r[k] === f[k]));
  const total = rows.reduce((a, r) => a + custoTotal(r), 0);
  const by = (k: string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r[k] || '—', (m.get(r[k] || '—') ?? 0) + custoTotal(r));
    return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  const area = n(f.area);
  const prod = n(f.prod);

  return (
    <>
      <PageHeader
        title="Resumo de custos"
        desc="Custos de consumo (lançados e automáticos), separados do fluxo de caixa. Informe a área de referência para não somar áreas de aplicações repetidas."
        sector="agricultura"
        actions={
          <button className="btn" onClick={() => printPage(`Resumo de custos — ${farm.nome}`)}>
            Exportar PDF
          </button>
        }
      />
      <Panel title="Filtros e área de referência">
        <div className="campos">
          <Select label="Safra" value={f.safra} onChange={set('safra')} options={uniq(todos.map((r) => r.safra)).sort()} empty="Todas" />
          <Select label="Talhão" value={f.talhao} onChange={set('talhao')} options={uniq(todos.map((r) => r.talhao)).map((t) => [t, nameOf('areas', t)] as [string, string])} empty="Todos" />
          <Select label="Cultura" value={f.cultura} onChange={set('cultura')} options={uniq(todos.map((r) => r.cultura)).sort()} empty="Todas" />
          <NumberInput label="Área de referência (ha)" value={f.area} onChange={set('area')} />
          <NumberInput label="Produtividade (sc/ha)" value={f.prod} onChange={set('prod')} />
        </div>
      </Panel>
      <Panel title="Totais">
        <Metrics
          items={[
            { label: 'Custo total', value: money(total) },
            { label: 'Custo por hectare', value: area ? money(total / area) : '—' },
            { label: 'Custo por saca', value: area && prod ? money(total / area / prod) : '—' },
            { label: 'Lançamentos', value: String(rows.length) },
          ]}
        />
        {!area && <p className="muted small" style={{ marginTop: 8 }}>Informe a área de referência para calcular R$/ha e R$/saca.</p>}
      </Panel>
      <div className="grade">
        <Panel title="Por categoria">
          <BarChart title="Custo por categoria" data={by('categoria')} format={money} />
        </Panel>
        <Panel title="Por etapa">
          <BarChart title="Custo por etapa" data={by('fase')} format={money} color={PALETA[1]} />
        </Panel>
      </div>
    </>
  );
}
