import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import {
  CATEGORIAS_INSUMO,
  results,
  linhasCompra,
  CATEGORIAS_COMPRA,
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
import { api } from '../api.ts';
import { PageHeader, Panel, Metrics, Select, NumberInput, Empty, printPage, uniq } from '../components/ui.tsx';
import { BarChart, PALETA } from '../components/charts.tsx';

// ---------------- Resultados ----------------
const chaveCultura = (c: string) => c.trim().toLowerCase();

export function Resultados() {
  const { db, nameOf, farm, farms, setFarms, safraFiltro, toast } = useApp();
  // preço da saca por cultura: o único valor digitado; fica salvo na propriedade
  const salvos = (farm.propriedade?.precoSaca ?? {}) as Record<string, string>;
  const [precos, setPrecos] = useState<Record<string, string>>(salvos);
  const precoDe = (cultura: string) => n(precos[chaveCultura(cultura)]);
  const todas = results(db, precoDe);
  const res = todas.filter((r) => safraFiltro === '*' || (safraFiltro === '-' ? !r.safra : r.safra === safraFiltro));
  const culturas = [...new Map(res.map((r) => [chaveCultura(r.cultura), r.cultura])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  async function guardar() {
    const atual = JSON.stringify(salvos);
    const limpo = Object.fromEntries(Object.entries(precos).filter(([, v]) => n(v) > 0));
    if (JSON.stringify(limpo) === atual) return;
    try {
      const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, precoSaca: limpo } });
      setFarms(farms.map((x) => (x.id === f.id ? f : x)));
    } catch {
      toast('Não foi possível salvar o preço da saca.', 'erro');
    }
  }

  const soma = (k: 'custo' | 'receita' | 'lucro' | 'area' | 'sacas') => res.reduce((a, r) => a + r[k], 0);
  const receita = soma('receita');
  const lucro = soma('lucro');
  const tom = (v: number) => (v < 0 ? 'var(--alerta)' : 'var(--ok)');

  return (
    <>
      <PageHeader
        title="Resultados"
        desc="Custos de plantios, aplicações e custos detalhados cruzados com a colheita, por safra, talhão e cultura. Informe só o preço da saca: o resto é calculado."
        sector="financeiro"
        actions={
          <button className="btn" onClick={() => printPage(`Resultados — ${farm.nome}`)}>
            Exportar PDF
          </button>
        }
      />
      <Panel title="Preço da saca (R$/sc)">
        {culturas.length ? (
          <div className="campos">
            {culturas.map((c) => (
              <NumberInput
                key={c}
                label={`Preço da saca de ${c} (R$/sc)`}
                value={precos[chaveCultura(c)] ?? ''}
                onChange={(v) => setPrecos((p) => ({ ...p, [chaveCultura(c)]: v }))}
                onBlur={guardar}
              />
            ))}
          </div>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>Os campos aparecem quando houver plantios, aplicações, custos ou colheitas na safra.</p>
        )}
      </Panel>
      {res.length > 0 && (
        <Metrics
          items={[
            { label: 'Custo total', value: money(soma('custo')) },
            { label: 'Receita bruta', value: receita ? money(receita) : '—' },
            { label: receita ? (lucro >= 0 ? 'Lucro' : 'Prejuízo') : 'Lucro / prejuízo', value: receita ? money(lucro) : '—', tone: receita ? (lucro >= 0 ? 'positivo' : 'negativo') : undefined },
            { label: 'Margem de lucro', value: receita ? `${fmt((lucro / receita) * 100, 1)}%` : '—' },
            { label: 'Produção', value: fmt(soma('sacas'), 0), unit: 'sc' },
          ]}
        />
      )}
      <Panel title="Resultado por talhão e cultura">
        {res.length ? (
          <div className="tabela-wrap">
            <table className="tabela-resultados">
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Talhão</th>
                  <th>Cultura</th>
                  <th className="n">Área</th>
                  <th className="n">Custo total</th>
                  <th className="n">Custo/ha</th>
                  <th className="n">Custo/sc</th>
                  <th className="n">Produtividade</th>
                  <th className="n">Receita bruta</th>
                  <th className="n">Lucro / prejuízo</th>
                  <th className="n">Margem</th>
                  <th className="n">Produtividade p/ cobrir custos</th>
                </tr>
              </thead>
              <tbody>
                {res.map((r) => (
                  <tr key={r.safra + r.talhao + r.cultura}>
                    <td>{r.safra}</td>
                    <td>{nameOf('areas', r.talhao)}</td>
                    <td>{r.cultura}</td>
                    <td className="n">{fmt(r.area)} ha</td>
                    <td className="n">{money(r.custo)}</td>
                    <td className="n">{money(r.custoHa)}</td>
                    <td className="n">{r.sacas ? money(r.custoSaca) : '—'}</td>
                    <td className="n">{r.colhido ? `${fmt(r.scHa, 1)} sc/ha` : <span className="muted">não colhido</span>}</td>
                    <td className="n">{r.preco ? money(r.receita) : '—'}</td>
                    <td className="n" style={{ color: r.preco && r.colhido ? tom(r.lucro) : undefined }}>
                      {r.preco && r.colhido ? <strong>{money(r.lucro)}</strong> : '—'}
                    </td>
                    <td className="n">{r.margem === null ? '—' : `${fmt(r.margem, 1)}%`}</td>
                    <td className="n">{r.preco ? `${fmt(r.scHaNecessaria, 1)} sc/ha` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Nada para calcular nesta safra.">
            Lance <Link to="/m/plantios">plantios</Link>, <Link to="/m/aplicacoes">aplicações</Link> e <Link to="/m/colheitas">colheitas</Link> com safra, talhão e cultura.
          </Empty>
        )}
        {res.some((r) => r.colhido && r.preco) && (
          <div style={{ marginTop: 14 }}>
            <BarChart
              title="Lucro ou prejuízo por talhão"
              data={res.filter((r) => r.colhido && r.preco).map((r) => ({ label: `${nameOf('areas', r.talhao)} · ${r.cultura}`, value: r.lucro }))}
              format={money}
            />
          </div>
        )}
        <p className="muted small" style={{ marginTop: 10 }}>
          Entram os custos de produção: sementes e adubo dos plantios, aplicações e custos detalhados. Compras e lançamentos do financeiro ficam
          de fora para o mesmo gasto não ser contado duas vezes.
        </p>
      </Panel>
      <PatrimonioPainel />
    </>
  );
}

function PatrimonioPainel() {
  const { db } = useApp();
  const bens = sum((db.patrimonio ?? []).filter((p) => p.tipo === 'Bem'), 'valor');
  const dividas = sum((db.patrimonio ?? []).filter((p) => p.tipo === 'Dívida'), 'valor') + sum(db.contratos ?? [], 'saldo');
  return (
    <Panel title="Patrimônio">
      <Metrics
        items={[
          { label: 'Bens', value: money(bens) },
          { label: 'Dívidas', value: money(dividas) },
          { label: 'Patrimônio líquido', value: money(bens - dividas), tone: bens - dividas >= 0 ? 'positivo' : 'negativo' },
        ]}
      />
      <p className="muted small" style={{ marginTop: 8 }}>
        Dívidas incluem o saldo devedor dos <Link to="/m/contratos">contratos</Link>.
      </p>
    </Panel>
  );
}

// ---------------- Comparação de preços ----------------
export function Comparacao() {
  const { db } = useApp();
  const rows = linhasCompra(db).filter((r) => n(r.quantidade) > 0 && r.produto && r.unidade) as unknown as Rec[];
  const period = (r: Rec) => (r.safra && isValidSafra(r.safra) ? r.safra : (r.data ?? '').slice(0, 4));
  const periods = uniq(rows.map(period).filter(Boolean)).sort();
  const [antes, setAntes] = useState(periods.at(-2) ?? '');
  const [agora, setAgora] = useState(periods.at(-1) ?? '');
  const [cat, setCat] = useState('');
  const [tipo, setTipo] = useState('Compra');
  const [qtd, setQtd] = useState('');
  const key = (r: Rec) => JSON.stringify([r.produto.trim().toLowerCase(), r.categoria, r.unidade]);
  const avg = (rs: Rec[]) => (rs.length ? sum(rs, 'total') / sum(rs, 'quantidade') : null);
  const filtered = rows.filter((r) => !cat || r.categoria === cat);
  const keys = uniq(filtered.map(key));

  return (
    <>
      <PageHeader
        title="Comparação de preços"
        desc="Preço médio ponderado pela quantidade, do mesmo produto e unidade, entre dois períodos. O período anterior considera só compras. Valores nominais, sem inflação, frete ou prazo."
        sector="estoque"
        actions={
          <Link className="btn" to="/compras">
            Cadastrar compra ou cotação
          </Link>
        }
      />
      <Panel title="Filtros">
        <div className="campos">
          <Select label="Período anterior" value={antes} onChange={setAntes} options={periods} empty="Selecione" />
          <Select label="Período atual" value={agora} onChange={setAgora} options={periods} empty="Selecione" />
          <Select label="Categoria" value={cat} onChange={setCat} options={CATEGORIAS_COMPRA} empty="Todas" />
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
