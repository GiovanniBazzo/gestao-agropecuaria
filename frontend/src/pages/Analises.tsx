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
  type LinhaCompra,
  tipoDoRegistro,
  has,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { usePrecosSaca } from '../precoSaca.ts';
import { PageHeader, Panel, Metrics, Select, NumberInput, Empty, printPage, uniq } from '../components/ui.tsx';
import { BarChart, PALETA } from '../components/charts.tsx';

// ---------------- Resultados ----------------
export function Resultados() {
  const { db, nameOf, farm, safraFiltro, tipoFiltro } = useApp();
  // preço da saca por safra e cultura: o único valor digitado; salvo sozinho na propriedade
  const precos = usePrecosSaca();
  const todas = results(db, precos.preco);
  const daSafra = todas.filter((r) => (safraFiltro === '*' || (safraFiltro === '-' ? !r.safra : r.safra === safraFiltro)) && (!tipoFiltro || tipoDoRegistro('colheitas', r as never, db) === tipoFiltro));
  // pastagens são da atividade pecuária: sem preço da saca, produtividade em sacas nem custo por saca
  const res = daSafra.filter((r) => !r.pastagem);
  const pastagens = daSafra.filter((r) => r.pastagem);
  const combos = [...new Map(res.map((r) => [`${r.safra}|${r.cultura.trim().toLowerCase()}`, { safra: r.safra, cultura: r.cultura }])).values()].sort(
    (a, b) => b.safra.localeCompare(a.safra) || a.cultura.localeCompare(b.cultura, 'pt-BR'),
  );
  const variasSafras = new Set(combos.map((c) => c.safra)).size > 1;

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
      <Panel title="Preço da saca (R$/sc)" aside={combos.length ? <span className="muted small">Salvo automaticamente</span> : undefined}>
        {combos.length ? (
          <div className="campos">
            {combos.map(({ safra, cultura }) => {
              const herdado = precos.herdado(cultura, safra);
              return (
                <NumberInput
                  key={safra + cultura}
                  label={`Saca de ${cultura}${variasSafras ? ` · ${safra}` : ''} (R$/sc)`}
                  value={precos.valor(cultura, safra) || (herdado ? String(herdado) : '')}
                  onChange={(v) => precos.alterar(cultura, safra, v)}
                  onBlur={() => void precos.salvar()}
                  hint={herdado && !precos.valor(cultura, safra) ? 'Preço salvo antes por cultura; altere para fixar o desta safra' : `Safra ${safra || 'sem safra'}`}
                />
              );
            })}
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
                  <th className="n" title="Receita bruta">Receita bruta</th>
                  <th className="n">Lucro/prejuízo</th>
                  <th className="n">Margem</th>
                  <th className="n" title="Produtividade necessária para cobrir os custos">Equilíbrio</th>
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
          Equilíbrio: produtividade (sc/ha) que paga os custos ao preço informado. Entram os custos de produção: sementes e adubo dos plantios, aplicações e custos detalhados. Compras e lançamentos do financeiro ficam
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
  // (kg, L, mil sementes…) pelo peso ou quantidade real de cada embalagem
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
  const unidadeCurta = (u: string) => (u === 'mil sementes' ? 'mil sem.' : u);

  return (
    <>
      <PageHeader
        title="Comparação de preços"
        desc="Compara o preço médio do mesmo produto entre duas safras, ponderado pela quantidade. Embalagens diferentes são convertidas para a mesma unidade pelo peso real (kg, L ou mil sementes). Valores nominais, sem inflação, frete ou prazo."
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
          <NumberInput label="Quantidade para simular o impacto" value={qtd} onChange={setQtd} hint="Na unidade de cada produto (kg, L ou mil sementes)" />
        </div>
        <p className="muted small" style={{ margin: '8px 0 0' }}>A safra anterior usa só compras. Os números são atualizados sempre que uma compra ou cotação é cadastrada, alterada ou excluída.</p>
      </Panel>
      <Panel title="Comparativo de preços">
        {comparativo.length ? (
          <div className="tabela-wrap">
            <table className="tabela-comparacao">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th className="n">Unidade</th>
                  <th className="n">Preço médio {antes || 'safra anterior'}</th>
                  <th className="n">Preço médio {agora || 'safra atual'}</th>
                  <th className="n">Variação</th>
                  <th className="n">Diferença/unidade</th>
                  <th className="n">Impacto financeiro</th>
                </tr>
              </thead>
              <tbody>
                {comparativo.map(({ k, x, a, b, qAnt, qAtu }) => {
                  const diff = a !== null && b !== null ? b - a : null;
                  const color = diff === null ? undefined : diff > 0 ? 'var(--alerta)' : diff < 0 ? 'var(--ok)' : undefined;
                  const qSim = n(qtd) || qAtu;
                  const u = unidadeCurta(x.b.unidade);
                  return (
                    <tr key={k}>
                      <td className="produto">
                        <strong>{x.l.produto}</strong>
                        <small>{x.l.categoria}</small>
                      </td>
                      <td className="n">{u}</td>
                      <td className="n">
                        {a === null ? '—' : `${money(a)}/${u}`}
                        {a !== null && <small>{fmt(qAnt, 0)} {u}</small>}
                      </td>
                      <td className="n">
                        {b === null ? '—' : `${money(b)}/${u}`}
                        {b !== null && <small>{fmt(qAtu, 0)} {u}</small>}
                      </td>
                      <td className="n" style={{ color }}>
                        {diff === null || !a ? '—' : `${diff > 0 ? '+' : ''}${fmt((diff / a) * 100, 1)}%`}
                      </td>
                      <td className="n" style={{ color }}>
                        {diff === null ? '—' : `${money(diff)}/${u}`}
                      </td>
                      <td className="n" style={{ color }}>{diff === null || !qSim ? '—' : money(diff * qSim)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="muted small" style={{ marginTop: 8 }}>
              Preços convertidos para a mesma unidade: kg para fertilizantes e produtos sólidos, L para líquidos e mil sementes para sementes. Abaixo do preço, a quantidade comprada na safra. Sem quantidade para simular, o impacto usa a quantidade da safra atual.
            </p>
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
  const { db, nameOf, farm, safraFiltro, tipoFiltro } = useApp();
  const todos = allCosts(db).filter((c) => !tipoFiltro || !has(c.cultura) || tipoDoRegistro('custos', c as never, db) === tipoFiltro);
  const [f, setF] = useState({ safra: safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : '', talhao: '', cultura: '', area: '', prod: '' });
  // trocar safra, talhão ou cultura volta a área e a produtividade para o cálculo automático
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v, ...(k === 'safra' || k === 'talhao' || k === 'cultura' ? { area: '', prod: '' } : {}) }));
  const igual = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const casa = (x: object) => { const r = x as { safra?: string; talhao?: string; cultura?: string }; return (!f.safra || r.safra === f.safra) && (!f.talhao || r.talhao === f.talhao) && (!f.cultura || igual(r.cultura, f.cultura)); };
  const rows = todos.filter(casa);
  const total = rows.reduce((a, r) => a + custoTotal(r), 0);
  const by = (k: string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r[k] || '—', (m.get(r[k] || '—') ?? 0) + custoTotal(r));
    return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  // área cultivada: uma vez por talhão e cultura na safra (maior área plantada ou colhida), sem somar aplicações repetidas
  const grupos = results(db).filter((g) => casa(g) && g.area > 0 && (!tipoFiltro || tipoDoRegistro('colheitas', g as never, db) === tipoFiltro));
  const areaAuto = grupos.reduce((a, g) => a + g.area, 0);
  const colhidos = grupos.filter((g) => g.colhido);
  const areaColhida = colhidos.reduce((a, g) => a + g.area, 0);
  const prodReal = areaColhida ? colhidos.reduce((a, g) => a + g.sacas, 0) / areaColhida : 0;
  const tudoColhido = grupos.length > 0 && colhidos.length === grupos.length;
  const area = f.area !== '' ? n(f.area) : areaAuto;
  const prod = f.prod !== '' ? n(f.prod) : tudoColhido ? prodReal : 0;
  const fonteProd = f.prod !== '' ? (tudoColhido ? 'informada (há colheita: ' + fmt(prodReal, 1) + ' sc/ha)' : 'estimada') : tudoColhido ? 'real da colheita' : '';
  const daSafra = todos.filter((r) => !f.safra || r.safra === f.safra);
  const talhoes = uniq(daSafra.map((r) => r.talhao).filter(Boolean)).map((t) => [t, nameOf('areas', t)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const culturas = uniq(daSafra.filter((r) => !f.talhao || r.talhao === f.talhao).map((r) => (r.cultura ?? '').trim()).filter(Boolean)).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  return (
    <>
      <PageHeader
        title="Resumo de custos"
        desc="Custos de consumo (lançados e automáticos), separados do fluxo de caixa. A área de referência vem dos plantios do talhão e da cultura na safra, contada uma vez só."
        sector="agricultura"
        actions={
          <button
            className="btn"
            onClick={() =>
              printPage(
                `Resumo de custos — ${farm.nome}`,
                [f.safra ? `safra ${f.safra}` : 'todas as safras', f.talhao ? `talhão ${nameOf('areas', f.talhao)}` : '', f.cultura, area ? `${fmt(area)} ha` : ''].filter(Boolean).join(' · '),
              )
            }
          >
            Exportar PDF
          </button>
        }
      />
      <Panel title="Filtros e área de referência">
        <div className="campos">
          <Select label="Safra" value={f.safra} onChange={set('safra')} options={uniq(todos.map((r) => r.safra)).filter(Boolean).sort()} empty="Todas" />
          <Select label="Talhão" value={f.talhao} onChange={set('talhao')} options={talhoes} empty="Todos" />
          <Select label="Cultura" value={f.cultura} onChange={set('cultura')} options={culturas} empty="Todas" />
          <NumberInput
            label="Área de referência (ha)"
            value={f.area !== '' ? f.area : areaAuto ? String(Math.round(areaAuto * 100) / 100) : ''}
            onChange={set('area')}
            hint={f.area !== '' ? `Ajustada à mão · automática: ${fmt(areaAuto)} ha` : areaAuto ? 'Automática: área plantada (ou colhida) de cada talhão e cultura' : 'Sem plantio nesse filtro: informe a área'}
          />
          <NumberInput
            label={tudoColhido && f.prod === '' ? 'Produtividade real (sc/ha)' : 'Produtividade estimada (sc/ha)'}
            value={f.prod !== '' ? f.prod : tudoColhido ? String(Math.round(prodReal * 10) / 10) : ''}
            onChange={set('prod')}
            hint={tudoColhido ? (f.prod !== '' ? `Real da colheita: ${fmt(prodReal, 1)} sc/ha` : 'Da colheita registrada') : colhidos.length ? `Colhido em parte: ${fmt(prodReal, 1)} sc/ha em ${fmt(areaColhida)} ha` : 'Antes da colheita, informe a estimativa'}
          />
        </div>
        {(f.area !== '' || f.prod !== '') && (
          <button className="btn texto" style={{ marginTop: 6 }} onClick={() => setF((x) => ({ ...x, area: '', prod: '' }))}>
            Voltar ao cálculo automático
          </button>
        )}
      </Panel>
      <Panel title="Totais">
        <Metrics
          items={[
            { label: 'Custo total', value: money(total), sub: `${rows.length} lançamento(s)` },
            { label: 'Área de referência', value: area ? fmt(area) : '—', unit: area ? 'ha' : undefined },
            { label: 'Custo por hectare', value: area ? money(total / area) : '—' },
            { label: 'Produtividade', value: prod ? fmt(prod, 1) : '—', unit: prod ? 'sc/ha' : undefined, sub: prod ? fonteProd : undefined },
            { label: 'Custo por saca', value: area && prod ? money(total / area / prod) : '—', sub: area && prod ? (tudoColhido && f.prod === '' ? 'com a produtividade real' : 'com a produtividade estimada') : undefined },
          ]}
        />
        {!area && <p className="muted small" style={{ marginTop: 8 }}>Sem área: cadastre o plantio do talhão na safra ou informe a área de referência.</p>}
        {area > 0 && !prod && <p className="muted small" style={{ marginTop: 8 }}>Informe a produtividade estimada para calcular o custo por saca.</p>}
      </Panel>
      {rows.length > 0 && (
        <div className="grade" style={{ ['--min' as string]: '340px' }}>
          <Panel title="Custo por categoria">
            <BarChart title="Custo por categoria" data={by('categoria')} format={money} />
          </Panel>
          <Panel title="Custo por etapa">
            <BarChart title="Custo por etapa" data={by('fase')} format={money} color={PALETA[1]} />
          </Panel>
        </div>
      )}
    </>
  );
}
