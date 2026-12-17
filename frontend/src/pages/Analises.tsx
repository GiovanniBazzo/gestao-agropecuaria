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
  bemAtivo,
  precoBaseLinha,
  safraDaData,
  unidadeExtenso,
  type LinhaCompra,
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
  const daSafra = todas.filter((r) => safraFiltro === '*' || (safraFiltro === '-' ? !r.safra : r.safra === safraFiltro));
  // pastagens são da atividade pecuária: sem preço da saca, produtividade em sacas nem custo por saca
  const res = daSafra.filter((r) => !r.pastagem);
  const pastagens = daSafra.filter((r) => r.pastagem);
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
  const custoPastagens = pastagens.reduce((a, r) => a + r.custo, 0);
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
          <button className="btn" onClick={() => printPage(`Resultados — ${farm.nome}`, safraFiltro === '*' ? 'todas as safras' : `safra ${safraFiltro}`)}>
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
      {daSafra.length > 0 && (
        <Metrics
          items={[
            { label: 'Custo total da propriedade', value: money(soma('custo') + custoPastagens), sub: custoPastagens ? `lavouras ${money(soma('custo'))} · pastagens ${money(custoPastagens)}` : undefined },
            { label: 'Receita bruta das lavouras', value: receita ? money(receita) : '—' },
            { label: receita ? (lucro >= 0 ? 'Lucro das lavouras' : 'Prejuízo das lavouras') : 'Lucro / prejuízo', value: receita ? money(lucro) : '—', tone: receita ? (lucro >= 0 ? 'positivo' : 'negativo') : undefined },
            { label: 'Margem de lucro', value: receita ? `${fmt((lucro / receita) * 100, 1)}%` : '—' },
            { label: 'Produção', value: fmt(soma('sacas'), 0), unit: 'sc' },
          ]}
        />
      )}
      <Panel title="Lavouras: resultado por talhão e cultura">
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
      {pastagens.length > 0 && (
        <Panel title="Pastagens (atividade pecuária)">
          <div className="tabela-wrap">
            <table className="tabela-resultados">
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Talhão</th>
                  <th>Forrageira</th>
                  <th className="n">Área</th>
                  <th className="n">Implantação</th>
                  <th className="n">Manutenção</th>
                  <th className="n">Custo total</th>
                  <th className="n">Custo/ha</th>
                </tr>
              </thead>
              <tbody>
                {pastagens.map((r) => (
                  <tr key={r.safra + r.talhao + r.cultura}>
                    <td>{r.safra}</td>
                    <td>
                      <Link to={`/talhoes/${r.talhao}`}>{nameOf('areas', r.talhao)}</Link>
                    </td>
                    <td>{r.cultura}</td>
                    <td className="n">{fmt(r.area)} ha</td>
                    <td className="n">{money(r.implantacao)}</td>
                    <td className="n">{money(r.manutencao)}</td>
                    <td className="n">
                      <strong>{money(r.custo)}</strong>
                    </td>
                    <td className="n">{money(r.custoHa)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th colSpan={3}>Total das pastagens</th>
                  <th className="n">{fmt(pastagens.reduce((a, r) => a + r.area, 0))} ha</th>
                  <th className="n">{money(pastagens.reduce((a, r) => a + r.implantacao, 0))}</th>
                  <th className="n">{money(pastagens.reduce((a, r) => a + r.manutencao, 0))}</th>
                  <th className="n">{money(custoPastagens)}</th>
                  <th className="n">{money(custoPastagens / (pastagens.reduce((a, r) => a + r.area, 0) || 1))}</th>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>
            O custo das pastagens entra no custo total da propriedade uma vez só e é da atividade pecuária. Lotação e período de uso estão na ficha de cada talhão e em{' '}
            <Link to="/m/ocupacoes">Utilização das pastagens</Link>.
          </p>
        </Panel>
      )}
      <PatrimonioPainel />
    </>
  );
}

function PatrimonioPainel() {
  const { db } = useApp();
  const bens = sum((db.patrimonio ?? []).filter(bemAtivo), 'valor');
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
  // só registros válidos (existentes) com preço; o preço é convertido para a unidade de controle
  // (quilograma, litro, mil sementes…) pelo peso ou quantidade real de cada embalagem
  const linhas = linhasCompra(db)
    .map((l) => ({ l, b: precoBaseLinha(l) }))
    .filter((x): x is { l: LinhaCompra; b: NonNullable<ReturnType<typeof precoBaseLinha>> } => !!x.b && !!x.l.produto.trim());
  const period = (l: LinhaCompra) => (l.safra && isValidSafra(l.safra) ? l.safra : safraDaData(l.data));
  const periods = uniq(linhas.map((x) => period(x.l)).filter(Boolean)).sort();
  const [antesSel, setAntes] = useState('');
  const [agoraSel, setAgora] = useState('');
  const antes = periods.includes(antesSel) ? antesSel : (periods.at(-2) ?? '');
  const agora = periods.includes(agoraSel) ? agoraSel : (periods.at(-1) ?? '');
  const [cat, setCat] = useState('');
  const [tipo, setTipo] = useState('Compra');
  const [qtd, setQtd] = useState('');
  const key = (x: (typeof linhas)[number]) => JSON.stringify([x.l.produto.trim().toLowerCase(), x.l.categoria, x.b.unidade]);
  const media = (xs: typeof linhas) => {
    const q = xs.reduce((a, x) => a + x.b.quantidade, 0);
    return q > 0 ? xs.reduce((a, x) => a + n(x.l.total), 0) / q : null;
  };
  const filtradas = linhas.filter((x) => !cat || x.l.categoria === cat);
  const comparativo = uniq(filtradas.map(key))
    .map((k) => {
      const xs = filtradas.filter((x) => key(x) === k);
      const ant = xs.filter((x) => period(x.l) === antes && x.l.tipo === 'Compra');
      const atu = xs.filter((x) => period(x.l) === agora && (x.l.tipo || 'Compra') === tipo);
      return { k, x: xs[0], a: media(ant), b: media(atu), qAnt: ant.reduce((s, y) => s + y.b.quantidade, 0), qAtu: atu.reduce((s, y) => s + y.b.quantidade, 0) };
    })
    // produtos sem registro em nenhum dos dois períodos saem do comparativo
    .filter((c) => c.a !== null || c.b !== null)
    .sort((p, q) => p.x.l.produto.localeCompare(q.x.l.produto, 'pt-BR', { numeric: true }));
  const unidadeTexto = (u: string) => (u === 'mil sementes' ? 'mil sementes' : unidadeExtenso(u, 1));

  return (
    <>
      <PageHeader
        title="Comparação de preços"
        desc="Compara o preço médio do mesmo produto entre duas safras, ponderado pela quantidade. Embalagens diferentes são convertidas para a mesma unidade pelo peso real (quilograma, litro ou mil sementes). Valores nominais, sem inflação, frete ou prazo."
        sector="estoque"
        actions={
          <Link className="btn" to="/compras">
            Ver compras e cotações
          </Link>
        }
      />
      <Panel title="O que comparar">
        <div className="campos">
          <Select label="Safra anterior" value={antes} onChange={setAntes} options={periods} empty="Selecione" />
          <Select label="Safra atual" value={agora} onChange={setAgora} options={periods} empty="Selecione" />
          <Select label="Categoria" value={cat} onChange={setCat} options={CATEGORIAS_COMPRA} empty="Todas" />
          <Select label="Comparar a safra atual com" value={tipo} onChange={setTipo} options={[['Compra', 'Compras'], ['Cotação', 'Cotações']]} />
          <NumberInput label="Quantidade para simular o impacto" value={qtd} onChange={setQtd} hint="Na unidade de cada produto (quilograma, litro ou mil sementes)" />
        </div>
        <p className="muted small" style={{ margin: '8px 0 0' }}>A safra anterior usa só compras. Os números são atualizados sempre que uma compra ou cotação é cadastrada, alterada ou excluída.</p>
      </Panel>
      <Panel title="Comparativo de preços">
        {comparativo.length ? (
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Unidade de comparação</th>
                  <th className="n">Preço médio em {antes || 'safra anterior'}</th>
                  <th className="n">Preço médio em {agora || 'safra atual'}</th>
                  <th className="n">Variação</th>
                  <th className="n">Diferença por unidade</th>
                  <th className="n">Impacto financeiro</th>
                </tr>
              </thead>
              <tbody>
                {comparativo.map(({ k, x, a, b, qAnt, qAtu }) => {
                  const diff = a !== null && b !== null ? b - a : null;
                  const color = diff === null ? undefined : diff > 0 ? 'var(--alerta)' : diff < 0 ? 'var(--ok)' : undefined;
                  const qSim = n(qtd) || qAtu;
                  return (
                    <tr key={k}>
                      <td>
                        {x.l.produto} <span className="muted small">· {x.l.categoria}</span>
                      </td>
                      <td>{unidadeTexto(x.b.unidade)}</td>
                      <td className="n">{a === null ? '—' : money(a)}{a !== null && <small className="muted"> ({fmt(qAnt, 0)})</small>}</td>
                      <td className="n">{b === null ? '—' : money(b)}{b !== null && <small className="muted"> ({fmt(qAtu, 0)})</small>}</td>
                      <td className="n" style={{ color }}>
                        {diff === null || !a ? '—' : `${diff > 0 ? '+' : ''}${fmt((diff / a) * 100, 1)}%`}
                      </td>
                      <td className="n" style={{ color }}>
                        {diff === null ? '—' : money(diff)}
                      </td>
                      <td className="n" style={{ color }}>{diff === null || !qSim ? '—' : money(diff * qSim)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small">Entre parênteses: quantidade comprada na unidade de comparação. Sem quantidade para simular, o impacto usa a quantidade da safra atual.</p>
          </div>
        ) : (
          <Empty title="Nada para comparar nessas safras.">Cadastre compras e cotações em Compra X Preço, ou escolha outras safras.</Empty>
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
          <button className="btn" onClick={() => printPage(`Resumo de custos — ${farm.nome}`, safraFiltro === '*' ? 'todas as safras' : `safra ${safraFiltro}`)}>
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
