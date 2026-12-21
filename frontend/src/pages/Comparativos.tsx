// Comparativo entre safras, ranking de talhões, desempenho de cultivares, histórico de preços e simulação de rentabilidade.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CATEGORIAS_COMPRA,
  TIPOS_SAFRA,
  comparativoSafras,
  culturaPadrao,
  custoHaReal,
  desempenhoCultivares,
  fmt,
  fmtDate,
  historicoPrecos,
  money,
  rankingTalhoes,
  resumoPrecos,
  simular,
  variacao,
  type FiltroAnalise,
  type PrecoInsumo,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { usePrecosSaca } from '../precoSaca.ts';
import { Empty, Metrics, PageHeader, Panel, Select, Tabs, printPage, uniq } from '../components/ui.tsx';
import { ColunasChart } from '../components/charts.tsx';
import { baixarXlsx, type Secao } from '../exportar.ts';

const VERDE = '#205740';
const pct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${fmt(v, 1)}%`);
const tomPct = (v: number | null, maiorMelhor = true) => (v === null || Math.abs(v) < 0.05 ? '' : (v > 0) === maiorMelhor ? 'positivo' : 'negativo');

/** Filtros comuns: safras (várias), talhão (pelo nome, em todas as safras), cultura e tipo de safra. */
function useFiltros(variasSafras = true, culturaObrigatoria = false) {
  const { db, farm, safraFiltro } = useApp();
  const safraAtual = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  const [safras, setSafras] = useState<string[]>(() => (variasSafras ? farm.safras.slice(-3) : [safraAtual]));
  const [talhao, setTalhao] = useState('');
  const [culturaEscolhida, setCultura] = useState('');
  const [tipo, setTipo] = useState('');
  const areas = db.areas ?? [];
  const nomes = uniq(areas.map((a) => a.nome)).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  const culturas = uniq([...(db.plantios ?? []), ...(db.colheitas ?? [])].map((r) => culturaPadrao(r.cultura)).filter(Boolean)).sort();
  // a cultura com mais colheitas vem primeiro quando a análise exige uma cultura só
  const maisColhida = [...culturas].sort((a, b) => (db.colheitas ?? []).filter((c) => culturaPadrao(c.cultura) === b).length - (db.colheitas ?? []).filter((c) => culturaPadrao(c.cultura) === a).length)[0] ?? '';
  const cultura = culturaEscolhida || (culturaObrigatoria ? maisColhida : '');
  const filtro: FiltroAnalise = {
    safras,
    talhoes: talhao ? areas.filter((a) => a.nome === talhao).map((a) => a.id!) : undefined,
    cultura,
    tipo,
  };
  const texto = [safras.length ? `Safras ${safras.join(', ')}` : 'Todas as safras', talhao && `Talhão ${talhao}`, cultura && `Cultura ${cultura}`, tipo && `Tipo ${tipo}`].filter(Boolean).join(' · ');
  const ui = (
    <>
      <div className="campos">
        {!variasSafras && <Select label="Safra" value={safras[0] ?? ''} onChange={(v) => setSafras(v ? [v] : [])} options={[...farm.safras].reverse()} empty="Todas" />}
        <Select label="Talhão" value={talhao} onChange={setTalhao} options={nomes} empty="Todos" />
        {culturaObrigatoria ? <Select label="Cultura" value={cultura} onChange={setCultura} options={culturas} /> : <Select label="Cultura" value={cultura} onChange={setCultura} options={culturas} empty="Todas" />}
        <Select label="Tipo de safra" value={tipo} onChange={setTipo} options={[...TIPOS_SAFRA]} empty="Todos" />
      </div>
      {variasSafras && (
        <fieldset className="lista-talhoes no-print">
          <legend>Safras comparadas ({safras.length})</legend>
          {farm.safras.map((s) => (
            <label key={s}>
              <input type="checkbox" checked={safras.includes(s)} onChange={(e) => setSafras(e.target.checked ? [...safras, s].sort() : safras.filter((x) => x !== s))} />
              {s}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
  return { filtro, ui, texto, safras };
}

function BotoesExportar(props: { titulo: string; info: string; secoes: () => Secao[] }) {
  return (
    <>
      <button className="btn" onClick={() => printPage(props.titulo, props.info)}>
        Exportar PDF
      </button>
      <button className="btn" onClick={() => baixarXlsx(props.titulo, props.secoes())}>
        Excel
      </button>
    </>
  );
}

// ---------------- Comparativo entre safras ----------------
const INDICADORES = [
  ['scHa', 'Produtividade', 'sc/ha'],
  ['custoHa', 'Custo por hectare', 'R$/ha'],
  ['custoSaca', 'Custo por saca', 'R$/sc'],
  ['lucroHa', 'Lucro por hectare', 'R$/ha'],
  ['receita', 'Receita', 'R$'],
  ['area', 'Área', 'ha'],
  ['dieselHa', 'Diesel por hectare', 'L/ha'],
  ['chuvaMm', 'Chuva na safra', 'mm'],
] as const;
type Ind = (typeof INDICADORES)[number][0];

export function ComparativoSafras() {
  const { db } = useApp();
  const precos = usePrecosSaca();
  const f = useFiltros(true);
  const [ind, setInd] = useState<Ind>('scHa');
  const rows = comparativoSafras(db, precos.preco, f.filtro);
  const meta = INDICADORES.find((i) => i[0] === ind)!;
  const dinheiro = meta[2].startsWith('R$');
  const val = (v: number, u: string) => (u.startsWith('R$') ? money(v) + (u.length > 2 ? u.slice(2) : '') : `${fmt(v, u === 'mm' || u === 'ha' ? 1 : 2)} ${u}`);
  const base = rows[0];
  const cols: [Ind | 'sacas' | 'custo' | 'lucro', string, string][] = [
    ['area', 'Área', 'ha'],
    ['sacas', 'Produção', 'sc'],
    ['scHa', 'Produtividade', 'sc/ha'],
    ['custo', 'Custo total', 'R$'],
    ['custoHa', 'Custo/ha', 'R$/ha'],
    ['custoSaca', 'Custo/saca', 'R$/sc'],
    ['receita', 'Receita', 'R$'],
    ['lucro', 'Lucro', 'R$'],
    ['dieselHa', 'Diesel', 'L/ha'],
    ['chuvaMm', 'Chuva', 'mm'],
  ];
  const telaCols = cols.filter(([k]) => k !== 'custo' && k !== 'sacas');
  const menorMelhor = new Set(['custoHa', 'custoSaca', 'custo', 'dieselHa']);
  const secoes = (): Secao[] => [
    {
      titulo: 'Comparativo entre safras',
      colunas: [{ titulo: 'Safra' }, ...cols.map(([, t, u]) => ({ titulo: `${t} (${u})`, tipo: (u.startsWith('R$') ? 'dinheiro' : 'numero') as 'numero', casas: 2 }))],
      linhas: rows.map((r) => [r.safra, ...cols.map(([k]) => r[k as keyof typeof r] as number)]),
    },
    {
      titulo: `Diferença em relação à safra ${base?.safra ?? ''} (%)`,
      colunas: [{ titulo: 'Safra' }, ...cols.map(([, t]) => ({ titulo: t, centro: true }))],
      linhas: rows.slice(1).map((r) => [r.safra, ...cols.map(([k]) => pct(variacao(base[k as keyof typeof base] as number, r[k as keyof typeof r] as number)))]),
    },
  ];
  return (
    <>
      <PageHeader title="Comparativo entre safras" desc="Área, produtividade, custos, receita, lucro, diesel e chuva de cada safra, com a diferença em relação à primeira safra selecionada." sector="agricultura" actions={<BotoesExportar titulo="Comparativo entre safras" info={f.texto} secoes={secoes} />} />
      <Panel title="Filtros">{f.ui}</Panel>
      {!rows.length ? (
        <Empty title="Nenhum resultado para os filtros escolhidos" />
      ) : (
        <>
          <Panel title="Indicadores por safra">
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>Safra</th>
                    {telaCols.map(([, t, u]) => (
                      <th key={t}>
                        {t}
                        <small className="unidade-th">{u}</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.safra}>
                      <td>
                        <strong>{r.safra}</strong>
                      </td>
                      {telaCols.map(([k, , u]) => {
                        const v = r[k as keyof typeof r] as number;
                        const d = i ? variacao(base[k as keyof typeof base] as number, v) : null;
                        return (
                          <td key={k}>
                            {u.startsWith('R$') ? money(v) : fmt(v, u === 'mm' ? 1 : 2)}
                            {i > 0 && d !== null && <div className={'small ' + tomPct(d, !menorMelhor.has(k))}>{pct(d)}</div>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Percentuais em relação à safra {base.safra}. Produtividade e custo por saca consideram só os talhões colhidos; diesel vem das operações com máquinas.</p>
          </Panel>
          <Panel title="Gráfico" aside={<Select label="Indicador" value={ind} onChange={(v) => setInd(v as Ind)} options={INDICADORES.map(([k, t]) => [k, t])} />}>
            <ColunasChart
              title={`${meta[1]} por safra`}
              unidade={meta[2]}
              linha
              cor={VERDE}
              legenda={`${meta[1]} (${meta[2]})`}
              data={rows.map((r) => ({ label: r.safra, value: r[ind], detalhe: val(r[ind], meta[2]) }))}
            />
            {dinheiro && <p className="muted small">Valores em reais.</p>}
          </Panel>
        </>
      )}
    </>
  );
}

// ---------------- Ranking de talhões ----------------
type OrdemRanking = 'scHa' | 'lucroHa' | 'custoSaca';
export function RankingTalhoes() {
  const { db, nameOf } = useApp();
  const precos = usePrecosSaca();
  const f = useFiltros(false, true);
  const [ordem, setOrdem] = useState<OrdemRanking>('scHa');
  const r = rankingTalhoes(db, precos.preco, f.filtro);
  const lucroHa = (x: (typeof r.rows)[number]) => (x.area ? x.lucro / x.area : 0);
  const rows = [...r.rows].sort((a, b) => (ordem === 'scHa' ? b.scHa - a.scHa : ordem === 'lucroHa' ? lucroHa(b) - lucroHa(a) : (a.custoSaca || Infinity) - (b.custoSaca || Infinity)));
  // histórico: produtividade do mesmo talhão (pelo nome) em cada safra
  const hist = rankingTalhoes(db, precos.preco, { ...f.filtro, safras: [] }).rows;
  const safrasHist = uniq(hist.map((x) => x.safra)).sort();
  const nomesHist = uniq(hist.map((x) => nameOf('areas', x.talhao))).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  const valorHist = (nome: string, s: string) => {
    const xs = hist.filter((x) => x.safra === s && nameOf('areas', x.talhao) === nome);
    const a = xs.reduce((t, x) => t + x.area, 0);
    return a ? xs.reduce((t, x) => t + x.sacas, 0) / a : null;
  };
  const secoes = (): Secao[] => [
    {
      titulo: 'Ranking de talhões',
      colunas: [{ titulo: 'Posição', tipo: 'numero', casas: 0 }, { titulo: 'Talhão' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Cultivares' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Produção (sc)', tipo: 'numero' }, { titulo: 'sc/ha', tipo: 'numero' }, { titulo: 'Dif. da média', centro: true }, { titulo: 'Lucro/ha', tipo: 'dinheiro' }, { titulo: 'Custo/saca', tipo: 'dinheiro' }],
      linhas: rows.map((x, i) => [i + 1, nameOf('areas', x.talhao), x.safra, x.cultura, x.cultivares, x.area, x.sacas, x.scHa, pct(x.difMedia), lucroHa(x), x.custoSaca]),
    },
    {
      titulo: 'Histórico de produtividade (sc/ha)',
      colunas: [{ titulo: 'Talhão' }, ...safrasHist.map((s) => ({ titulo: s, tipo: 'numero' as const }))],
      linhas: nomesHist.map((nm) => [nm, ...safrasHist.map((s) => valorHist(nm, s))]),
    },
  ];
  return (
    <>
      <PageHeader title="Ranking de produtividade dos talhões" desc="Produção líquida dividida pela área cultivada, comparada com a média da propriedade ponderada pela área." sector="agricultura" actions={<BotoesExportar titulo="Ranking de talhões" info={f.texto} secoes={secoes} />} />
      <Panel title="Filtros">{f.ui}</Panel>
      {!rows.length ? (
        <Empty title="Nenhum talhão colhido para os filtros escolhidos" />
      ) : (
        <>
          <Metrics
            items={[
              { label: 'Média ponderada', value: fmt(r.media, 2), unit: 'sc/ha' },
              { label: 'Área colhida', value: fmt(r.area, 2), unit: 'ha' },
              { label: 'Lucro médio', value: money(r.lucroHaMedio), unit: '/ha' },
              { label: 'Custo médio', value: money(r.custoSacaMedio), unit: '/sc' },
            ]}
          />
          <Panel title="Ranking" aside={<Tabs value={ordem} onChange={setOrdem} options={[['scHa', 'Produtividade'], ['lucroHa', 'Lucro por ha'], ['custoSaca', 'Custo por saca']]} />}>
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Talhão</th>
                    <th>Safra</th>
                    <th>Cultura</th>
                    <th>Cultivares</th>
                    <th>Área (ha)</th>
                    <th>Produção (sc)</th>
                    <th>sc/ha</th>
                    <th>Média</th>
                    <th>Lucro/ha</th>
                    <th>Custo/saca</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x, i) => (
                    <tr key={x.safra + x.talhao + x.cultura}>
                      <td>{i + 1}º</td>
                      <td>
                        <Link to={`/talhoes/${x.talhao}`}>{nameOf('areas', x.talhao)}</Link>
                      </td>
                      <td>{x.safra}</td>
                      <td>{x.cultura}</td>
                      <td className="small">{x.cultivares || '—'}</td>
                      <td>{fmt(x.area, 2)}</td>
                      <td>{fmt(x.sacas, 1)}</td>
                      <td>
                        <strong>{fmt(x.scHa, 2)}</strong>
                      </td>
                      <td className={tomPct(x.difMedia)}>
                        {x.difMedia !== null && (x.difMedia >= 0 ? 'Acima ' : 'Abaixo ')}
                        {pct(x.difMedia)}
                      </td>
                      <td className={lucroHa(x) < 0 ? 'negativo' : ''}>{x.preco ? money(lucroHa(x)) : '—'}</td>
                      <td>{x.custoSaca ? money(x.custoSaca) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.some((x) => !x.preco) && <p className="muted small">Lucro por hectare depende do preço da saca informado em Resultados.</p>}
          </Panel>
          <Panel title="Produtividade por talhão (sc/ha)">
            <ColunasChart title="Produtividade por talhão" unidade="sc/ha" cor={VERDE} legenda="Produtividade (sc/ha)" data={rows.map((x) => ({ label: `${nameOf('areas', x.talhao)}${f.safras.length === 1 ? '' : ' ' + x.safra}`, value: x.scHa }))} />
          </Panel>
          {safrasHist.length > 1 && (
            <Panel title="Histórico entre safras (sc/ha)">
              <div className="tabela-wrap">
                <table className="tabela-centro">
                  <thead>
                    <tr>
                      <th>Talhão</th>
                      {safrasHist.map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {nomesHist.map((nm) => (
                      <tr key={nm}>
                        <td>{nm}</td>
                        {safrasHist.map((s) => {
                          const v = valorHist(nm, s);
                          return <td key={s}>{v === null ? '—' : fmt(v, 2)}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </>
  );
}

// ---------------- Cultivares ----------------
export function Cultivares() {
  const { db, nameOf } = useApp();
  const precos = usePrecosSaca();
  const f = useFiltros(true);
  const { rows, pendentes } = desempenhoCultivares(db, precos.preco, f.filtro);
  const graos = rows.filter((r) => !r.silagem);
  const silagem = rows.filter((r) => r.silagem);
  const colunas = (sil: boolean) => [
    { titulo: 'Cultivar' }, { titulo: 'Cultura' }, { titulo: 'Safra' }, { titulo: 'Talhões', tipo: 'numero' as const, casas: 0 }, { titulo: 'Área (ha)', tipo: 'numero' as const },
    { titulo: sil ? 'Produção (t MV)' : 'Produção (sc)', tipo: 'numero' as const }, { titulo: sil ? 't/ha' : 'sc/ha', tipo: 'numero' as const }, { titulo: 'Máx.', tipo: 'numero' as const }, { titulo: 'Mín.', tipo: 'numero' as const },
    { titulo: 'Sementes (R$/ha)', tipo: 'dinheiro' as const }, { titulo: 'Custo (R$/ha)', tipo: 'dinheiro' as const }, ...(sil ? [] : [{ titulo: 'Lucro (R$/ha)', tipo: 'dinheiro' as const }]),
  ];
  const linhas = (xs: typeof rows) => xs.map((r) => [r.cultivar, r.cultura, r.safra, r.talhoes, r.area, r.producao, r.produtividade, r.max, r.min, r.custoSementesHa, r.custoHa, ...(r.silagem ? [] : [r.lucroHa])]);
  const secoes = (): Secao[] => [
    { titulo: 'Grãos', colunas: colunas(false), linhas: linhas(graos) },
    ...(silagem.length ? [{ titulo: 'Silagem', colunas: colunas(true), linhas: linhas(silagem) }] : []),
  ];
  const tabela = (xs: typeof rows, sil: boolean) => (
    <div className="tabela-wrap">
      <table className="tabela-centro">
        <thead>
          <tr>
            <th>#</th>
            {colunas(sil).map((c) => (
              <th key={c.titulo}>{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {xs.map((r, i) => (
            <tr key={r.cultivar + r.safra + r.cultura}>
              <td>{i + 1}º</td>
              <td>
                <strong>{r.cultivar}</strong>
              </td>
              <td>{r.cultura}</td>
              <td>{r.safra}</td>
              <td>{r.talhoes}</td>
              <td>{fmt(r.area, 2)}</td>
              <td>{fmt(r.producao, 1)}</td>
              <td>
                <strong>{fmt(r.produtividade, 2)}</strong>
              </td>
              <td>{fmt(r.max, 2)}</td>
              <td>{fmt(r.min, 2)}</td>
              <td>{money(r.custoSementesHa)}</td>
              <td>{money(r.custoHa)}</td>
              {!sil && <td className={r.lucroHa < 0 ? 'negativo' : ''}>{r.receita ? money(r.lucroHa) : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <PageHeader title="Desempenho de cultivares" desc="Produtividade média ponderada pela área de cada cultivar, com custos e lucro. Grãos e silagem ficam separados." sector="agricultura" actions={<BotoesExportar titulo="Desempenho de cultivares" info={f.texto} secoes={secoes} />} />
      <Panel title="Filtros">{f.ui}</Panel>
      {pendentes.length > 0 && (
        <div className="aviso-inventario">
          <span>
            <strong>Colheitas sem cultivar:</strong> {pendentes.map((p) => `${nameOf('areas', p.talhao)} ${p.safra} (${p.cultivares.join(', ')})`).join('; ')}. Esses talhões têm mais de uma cultivar: informe a cultivar em cada carga da colheita para entrarem no comparativo. A produtividade do talhão não é repartida entre as cultivares.
          </span>
        </div>
      )}
      {!rows.length ? (
        <Empty title="Nenhuma cultivar com colheita para os filtros escolhidos" />
      ) : (
        <>
          {graos.length > 0 && (
            <Panel title="Grãos (sc/ha)">
              {tabela(graos, false)}
              <ColunasChart title="Produtividade por cultivar" unidade="sc/ha" cor={VERDE} legenda="Produtividade (sc/ha)" data={graos.map((r) => ({ label: `${r.cultivar}${f.safras.length > 1 ? ' ' + r.safra : ''}`, value: r.produtividade }))} />
            </Panel>
          )}
          {silagem.length > 0 && (
            <Panel title="Silagem (t de matéria verde/ha)">
              {tabela(silagem, true)}
              <ColunasChart title="Silagem por cultivar" unidade="t/ha" cor="#8A6D1E" legenda="Produtividade (t MV/ha)" data={silagem.map((r) => ({ label: `${r.cultivar} ${r.safra}`, value: r.produtividade }))} />
            </Panel>
          )}
        </>
      )}
    </>
  );
}

// ---------------- Histórico de preços dos insumos ----------------
const precoU = (x: { precoUnit: number; unidade: string }) => `${money(x.precoUnit)}/${x.unidade}`;
export function HistoricoPrecos() {
  const { db, farm } = useApp();
  const todos = historicoPrecos(db);
  const [categoria, setCategoria] = useState('');
  const [produto, setProduto] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [safra, setSafra] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [cotacoes, setCotacoes] = useState(false);
  const base = todos.filter((x) => (cotacoes || x.tipo === 'Compra') && (!categoria || x.categoria === categoria) && (!fornecedor || x.fornecedor === fornecedor) && (!safra || x.safra === safra) && (!de || x.data >= de) && (!ate || x.data <= ate));
  const produtos = uniq(base.map((x) => x.produto)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const sel = produto && produtos.includes(produto) ? produto : '';
  const lista = sel ? base.filter((x) => x.produto === sel) : base;
  // resumo por produto (e unidade)
  const grupos = new Map<string, PrecoInsumo[]>();
  for (const x of lista) grupos.set(`${x.produto}|${x.unidade}`, [...(grupos.get(`${x.produto}|${x.unidade}`) ?? []), x]);
  const resumo = [...grupos.values()].map((xs) => ({ x: xs[0], r: resumoPrecos(xs)! })).sort((a, b) => a.x.produto.localeCompare(b.x.produto, 'pt-BR'));
  const porFornecedor = sel ? [...new Map(lista.map((x) => [x.fornecedor, lista.filter((y) => y.fornecedor === x.fornecedor)])).entries()].map(([fo, xs]) => ({ fo, r: resumoPrecos(xs)!, un: xs[0].unidade })) : [];
  const porSafra = sel ? uniq(lista.map((x) => x.safra)).sort().map((s) => ({ s, r: resumoPrecos(lista.filter((x) => x.safra === s))! })) : [];
  const info = [categoria, sel, fornecedor, safra && `Safra ${safra}`, de && `de ${fmtDate(de)}`, ate && `até ${fmtDate(ate)}`].filter(Boolean).join(' · ') || 'Todos os produtos';
  const secoes = (): Secao[] => [
    {
      titulo: 'Resumo por produto',
      colunas: [{ titulo: 'Produto' }, { titulo: 'Unidade' }, { titulo: 'Compras', tipo: 'numero', casas: 0 }, { titulo: 'Mínimo', tipo: 'dinheiro' }, { titulo: 'Máximo', tipo: 'dinheiro' }, { titulo: 'Média ponderada', tipo: 'dinheiro' }, { titulo: 'Último', tipo: 'dinheiro' }, { titulo: 'Variação', centro: true }],
      linhas: resumo.map(({ x, r }) => [x.produto, x.unidade, r.compras, r.min, r.max, r.media, r.ultimo, pct(r.variacao)]),
    },
    {
      titulo: 'Compras',
      colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Produto' }, { titulo: 'Categoria' }, { titulo: 'Fornecedor' }, { titulo: 'NF' }, { titulo: 'Quantidade', tipo: 'numero' }, { titulo: 'Unidade' }, { titulo: 'Desconto', tipo: 'dinheiro' }, { titulo: 'Total', tipo: 'dinheiro' }, { titulo: 'Preço unitário', tipo: 'dinheiro', casas: 4 }],
      linhas: [...lista].reverse().map((x) => [x.data, x.safra, x.produto, x.categoria, x.fornecedor, x.nota, x.quantidade, x.unidade, x.desconto, x.total, x.precoUnit]),
    },
  ];
  return (
    <>
      <PageHeader title="Histórico de preços dos insumos" desc="Preços pagos em cada compra, por litro, quilo ou mil sementes, já com descontos. Compare fornecedores e safras." sector="agricultura" actions={<BotoesExportar titulo="Histórico de preços dos insumos" info={info} secoes={secoes} />} />
      <Panel title="Filtros">
        <div className="campos">
          <Select label="Categoria" value={categoria} onChange={setCategoria} options={CATEGORIAS_COMPRA.filter((c) => todos.some((x) => x.categoria === c))} empty="Todas" />
          <Select label="Produto" value={sel} onChange={setProduto} options={produtos} empty="Todos" />
          <Select label="Fornecedor" value={fornecedor} onChange={setFornecedor} options={uniq(todos.map((x) => x.fornecedor)).sort()} empty="Todos" />
          <Select label="Safra" value={safra} onChange={setSafra} options={[...farm.safras].reverse()} empty="Todas" />
          <label className="campo">
            <span>De</span>
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          </label>
          <label className="campo">
            <span>Até</span>
            <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
          </label>
        </div>
        <label className="campo-check no-print">
          <input type="checkbox" checked={cotacoes} onChange={(e) => setCotacoes(e.target.checked)} /> Incluir cotações
        </label>
      </Panel>
      {!lista.length ? (
        <Empty title="Nenhuma compra para os filtros escolhidos" />
      ) : (
        <>
          {sel && resumo[0] && (
            <Metrics
              items={[
                { label: 'Último preço', value: precoU({ precoUnit: resumo[0].r.ultimo, unidade: resumo[0].x.unidade }) },
                { label: 'Média ponderada', value: precoU({ precoUnit: resumo[0].r.media, unidade: resumo[0].x.unidade }) },
                { label: 'Mínimo / máximo', value: `${money(resumo[0].r.min)} / ${money(resumo[0].r.max)}` },
                { label: 'Variação no período', value: pct(resumo[0].r.variacao), tone: (resumo[0].r.variacao ?? 0) > 0 ? 'negativo' : 'positivo' },
              ]}
            />
          )}
          {sel && (
            <Panel title={`Evolução do preço · ${sel}`}>
              <ColunasChart title={`Preço de ${sel}`} unidade={`R$/${lista[0].unidade}`} linha cor={VERDE} legenda={`Preço (R$/${lista[0].unidade})`} data={lista.map((x) => ({ label: `${fmtDate(x.data)}${porFornecedor.length > 1 ? ' ' + x.fornecedor : ''}`, value: Math.round(x.precoUnit * 100) / 100, detalhe: precoU(x) }))} />
            </Panel>
          )}
          {sel && (porFornecedor.length > 1 || porSafra.length > 1) && (
            <div className="grade-2">
              {porFornecedor.length > 1 && (
                <Panel title="Por fornecedor">
                  <TabelaResumo linhas={porFornecedor.map((x) => [x.fo, x.r, x.un])} />
                </Panel>
              )}
              {porSafra.length > 1 && (
                <Panel title="Por safra">
                  <TabelaResumo linhas={porSafra.map((x) => [x.s, x.r, lista[0].unidade])} />
                </Panel>
              )}
            </div>
          )}
          <Panel title="Resumo por produto">
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Compras</th>
                    <th>Mínimo</th>
                    <th>Máximo</th>
                    <th>Média ponderada</th>
                    <th>Último</th>
                    <th>Variação</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.map(({ x, r }) => (
                    <tr key={x.produto + x.unidade}>
                      <td>
                        <button className="btn texto" onClick={() => setProduto(x.produto)}>
                          {x.produto}
                        </button>
                        <div className="muted small">{x.categoria}</div>
                      </td>
                      <td>{r.compras}</td>
                      <td>{precoU({ precoUnit: r.min, unidade: x.unidade })}</td>
                      <td>{precoU({ precoUnit: r.max, unidade: x.unidade })}</td>
                      <td>{precoU({ precoUnit: r.media, unidade: x.unidade })}</td>
                      <td>{precoU({ precoUnit: r.ultimo, unidade: x.unidade })}</td>
                      <td className={tomPct(r.variacao, false)}>{pct(r.variacao)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Compras">
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Produto</th>
                    <th>Fornecedor</th>
                    <th>NF</th>
                    <th>Quantidade</th>
                    <th>Desconto</th>
                    <th>Total</th>
                    <th>Preço unitário</th>
                  </tr>
                </thead>
                <tbody>
                  {[...lista].reverse().map((x, i) => (
                    <tr key={x.id + i}>
                      <td>{fmtDate(x.data)}</td>
                      <td>
                        {x.produto}
                        {x.tipo !== 'Compra' && <span className="etiqueta" style={{ marginLeft: 6 }}>Cotação</span>}
                      </td>
                      <td>{x.fornecedor}</td>
                      <td>{x.nota || '—'}</td>
                      <td>
                        {fmt(x.quantidade, 2)} {x.unidade}
                      </td>
                      <td>{x.desconto ? money(x.desconto) : '—'}</td>
                      <td>{money(x.total)}</td>
                      <td>
                        <strong>{precoU(x)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </>
  );
}
function TabelaResumo({ linhas }: { linhas: [string, NonNullable<ReturnType<typeof resumoPrecos>>, string][] }) {
  return (
    <div className="tabela-wrap">
      <table className="tabela-centro">
        <thead>
          <tr>
            <th />
            <th>Compras</th>
            <th>Média ponderada</th>
            <th>Mínimo</th>
            <th>Último</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(([k, r, un]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{r.compras}</td>
              <td>
                <strong>
                  {money(r.media)}/{un}
                </strong>
              </td>
              <td>{money(r.min)}</td>
              <td>{money(r.ultimo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- Simulação de rentabilidade ----------------
type Cenario = { scHa: string; preco: string };
export function Simulacao() {
  const { db, farm, safraFiltro } = useApp();
  const precos = usePrecosSaca();
  const safraBase = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  const culturas = uniq([...(db.plantios ?? []), ...(db.colheitas ?? [])].map((r) => culturaPadrao(r.cultura)).filter(Boolean)).sort();
  const [safra, setSafra] = useState(safraBase);
  const [cultura, setCultura] = useState(culturas[0] ?? 'Soja');
  const [talhao, setTalhao] = useState('');
  const talhoes = (db.areas ?? []).filter((a) => !a.safra || a.safra === safra);
  const real = custoHaReal(db, cultura, safra, talhao || undefined);
  const areaAuto = talhao ? Number(talhoes.find((t) => t.id === talhao)?.area ?? 0) : real.area || talhoes.reduce((a, t) => a + Number(t.area || 0), 0);
  const [area, setArea] = useState('');
  const [custoHa, setCustoHa] = useState('');
  const precoSalvo = precos.preco(cultura, safra);
  const prodBase = real.scHa || 60;
  const precoBase = precoSalvo || 120;
  const [cen, setCen] = useState<Record<'pessimista' | 'intermediario' | 'otimista', Cenario>>({ pessimista: { scHa: '', preco: '' }, intermediario: { scHa: '', preco: '' }, otimista: { scHa: '', preco: '' } });
  const padrao = { pessimista: { scHa: prodBase * 0.85, preco: precoBase * 0.9 }, intermediario: { scHa: prodBase, preco: precoBase }, otimista: { scHa: prodBase * 1.1, preco: precoBase * 1.1 } };
  const a = Number(area) || areaAuto;
  const c = Number(custoHa) || real.custoHa;
  const nomes = { pessimista: 'Pessimista', intermediario: 'Intermediário', otimista: 'Otimista' } as const;
  const cenarios = (Object.keys(nomes) as (keyof typeof nomes)[]).map((k) => {
    const scHa = Number(cen[k].scHa) || Math.round(padrao[k].scHa * 10) / 10;
    const preco = Number(cen[k].preco) || Math.round(padrao[k].preco * 100) / 100;
    return { k, nome: nomes[k], scHa, preco, s: simular({ area: a, scHa, preco, custoHa: c }) };
  });
  // comparar culturas: cenário intermediário de cada cultura com o custo real dela
  const comparacao = culturas.filter((cu) => !/silagem/i.test(cu)).map((cu) => {
    const r = custoHaReal(db, cu, safra);
    const p = precos.preco(cu, safra);
    return { cultura: cu, r, p, s: r.custoHa && r.scHa && p ? simular({ area: r.area, scHa: r.scHa, preco: p, custoHa: r.custoHa }) : null };
  });
  const linha = (rot: string, f: (x: (typeof cenarios)[number]) => ReactNode) => (
    <tr>
      <th>{rot}</th>
      {cenarios.map((x) => (
        <td key={x.k}>{f(x)}</td>
      ))}
    </tr>
  );
  const secoes = (): Secao[] => [
    {
      titulo: 'Cenários',
      colunas: [{ titulo: 'Indicador' }, ...cenarios.map((x) => ({ titulo: x.nome, centro: true }))],
      linhas: [
        ['Produtividade (sc/ha)', ...cenarios.map((x) => fmt(x.scHa, 1))],
        ['Preço (R$/sc)', ...cenarios.map((x) => money(x.preco))],
        ['Produção (sc)', ...cenarios.map((x) => fmt(x.s.producao, 0))],
        ['Receita', ...cenarios.map((x) => money(x.s.receita))],
        ['Custo', ...cenarios.map((x) => money(x.s.custo))],
        ['Lucro', ...cenarios.map((x) => money(x.s.lucro))],
        ['Lucro por ha', ...cenarios.map((x) => money(x.s.lucroHa))],
        ['Custo por saca', ...cenarios.map((x) => money(x.s.custoSaca))],
        ['Ponto de equilíbrio (sc/ha)', ...cenarios.map((x) => fmt(x.s.equilibrioScHa, 1))],
        ['Margem', ...cenarios.map((x) => pct(x.s.margem).replace('+', ''))],
      ],
    },
  ];
  return (
    <>
      <PageHeader
        title="Simulação de rentabilidade"
        desc="Teste produtividades e preços em três cenários. A simulação não altera nenhum dado real."
        sector="financeiro"
        actions={<BotoesExportar titulo={`Simulação de rentabilidade · ${cultura}`} info={`Safra ${safra} · Área ${fmt(a, 2)} ha · Custo ${money(c)}/ha`} secoes={secoes} />}
      />
      <Panel title="Base da simulação">
        <div className="campos">
          <Select label="Safra" value={safra} onChange={setSafra} options={[...farm.safras].reverse()} />
          <Select label="Cultura" value={cultura} onChange={setCultura} options={uniq([...culturas, 'Soja', 'Milho', 'Trigo'])} />
          <Select label="Talhão" value={talhao} onChange={setTalhao} options={talhoes.map((t) => [t.id!, t.nome] as [string, string])} empty="Todos da cultura" />
          <label className="campo">
            <span>Área (ha)</span>
            <input type="number" step="any" min="0" value={area} placeholder={fmt(areaAuto, 2)} onChange={(e) => setArea(e.target.value)} />
            <small className="dica">Vazio = {talhao ? 'área do talhão' : 'área plantada da cultura'}</small>
          </label>
          <label className="campo">
            <span>Custo (R$/ha)</span>
            <input type="number" step="any" min="0" value={custoHa} placeholder={fmt(real.custoHa, 2)} onChange={(e) => setCustoHa(e.target.value)} />
            <small className="dica">{real.custoHa ? 'Vazio = custo real lançado' : 'Sem custos lançados: informe uma estimativa'}</small>
          </label>
        </div>
      </Panel>
      <Panel title="Cenários">
        <div className="tabela-wrap">
          <table className="tabela-centro tabela-cenarios">
            <thead>
              <tr>
                <th />
                {cenarios.map((x) => (
                  <th key={x.k}>{x.nome}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linha('Produtividade (sc/ha)', (x) => (
                <input type="number" step="any" min="0" aria-label={`Produtividade ${x.nome}`} value={cen[x.k].scHa} placeholder={fmt(x.scHa, 1)} onChange={(e) => setCen({ ...cen, [x.k]: { ...cen[x.k], scHa: e.target.value } })} />
              ))}
              {linha('Preço (R$/sc)', (x) => (
                <input type="number" step="any" min="0" aria-label={`Preço ${x.nome}`} value={cen[x.k].preco} placeholder={fmt(x.preco, 2)} onChange={(e) => setCen({ ...cen, [x.k]: { ...cen[x.k], preco: e.target.value } })} />
              ))}
              {linha('Produção', (x) => `${fmt(x.s.producao, 0)} sc`)}
              {linha('Receita', (x) => money(x.s.receita))}
              {linha('Custo', (x) => money(x.s.custo))}
              {linha('Lucro', (x) => <strong className={x.s.lucro < 0 ? 'negativo' : 'positivo'}>{money(x.s.lucro)}</strong>)}
              {linha('Lucro por hectare', (x) => money(x.s.lucroHa))}
              {linha('Custo por saca', (x) => money(x.s.custoSaca))}
              {linha('Ponto de equilíbrio', (x) => `${fmt(x.s.equilibrioScHa, 1)} sc/ha`)}
              {linha('Preço mínimo', (x) => `${money(x.s.precoMinimo)}/sc`)}
              {linha('Margem', (x) => pct(x.s.margem).replace('+', ''))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          Valores sugeridos: produtividade {real.scHa ? 'colhida' : 'de referência'} ({fmt(prodBase, 1)} sc/ha) e preço {precoSalvo ? 'informado em Resultados' : 'de referência'} ({money(precoBase)}), com −15%/−10% no pessimista e +10% no otimista. Ponto de equilíbrio: produtividade que paga o custo ao preço do cenário. Preço mínimo: preço que paga o custo com a produtividade do cenário.
        </p>
        <ColunasChart title="Lucro por cenário" unidade="R$" cor={VERDE} legenda="Lucro (R$)" data={cenarios.map((x) => ({ label: x.nome, value: Math.round(x.s.lucro), detalhe: money(x.s.lucro) }))} />
      </Panel>
      <Panel title={`Comparação entre culturas · safra ${safra}`}>
        <div className="tabela-wrap">
          <table className="tabela-centro">
            <thead>
              <tr>
                <th>Cultura</th>
                <th>Área (ha)</th>
                <th>sc/ha</th>
                <th>Preço</th>
                <th>Custo/ha</th>
                <th>Lucro/ha</th>
                <th>Equilíbrio</th>
              </tr>
            </thead>
            <tbody>
              {comparacao.map((x) => (
                <tr key={x.cultura}>
                  <td>{x.cultura}</td>
                  <td>{fmt(x.r.area, 2)}</td>
                  <td>{x.r.scHa ? fmt(x.r.scHa, 1) : '—'}</td>
                  <td>{x.p ? money(x.p) : '—'}</td>
                  <td>{x.r.custoHa ? money(x.r.custoHa) : '—'}</td>
                  <td className={x.s && x.s.lucroHa < 0 ? 'negativo' : ''}>{x.s ? money(x.s.lucroHa) : '—'}</td>
                  <td>{x.s ? `${fmt(x.s.equilibrioScHa, 1)} sc/ha` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Com a produtividade colhida, o custo lançado e o preço da saca informado em Resultados de cada cultura.</p>
      </Panel>
    </>
  );
}
