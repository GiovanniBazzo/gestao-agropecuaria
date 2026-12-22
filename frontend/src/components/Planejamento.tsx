// Planejamento de safras: insumos previstos, necessidade x estoque, estimativas e planejado x realizado. Rotação de culturas.
import { useState } from 'react';
import { Link } from 'react-router';
import { Combo } from './Combo.tsx';
import {
  CULTURAS,
  CULTURAS_COBERTURA,
  culturasUnicas,
  cultivaresDaCultura,
  TIPOS_SAFRA,
  UNIDADES_PLANO,
  alertasRotacao,
  estimativaPlano,
  estoqueInsumos,
  fmt,
  fmtDate,
  linhasCompra,
  listaJSON,
  money,
  necessidadesPlano,
  qtdExtenso,
  realizadoDoPlano,
  rotacaoTalhoes,
  type Field,
  type Rec,
} from '@agro/shared';
import { api } from '../api.ts';
import { useApp } from '../state.tsx';
import { usePrecosSaca } from '../precoSaca.ts';
import { Metrics, PageHeader, Panel, Select, printPage } from './ui.tsx';
import { baixarXlsx, type Secao } from '../exportar.ts';

/** Produtos previstos por hectare (do estoque ou das compras; pode digitar um produto novo). */
export function InsumosPlanoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const xs = listaJSON(props.value);
  const salvar = (l: Record<string, string>[]) => props.onChange(l.length ? JSON.stringify(l) : '');
  const estoque = estoqueInsumos(db);
  const produtos = [...new Set([...estoque.map((e) => e.produto), ...linhasCompra(db).map((l) => l.produto)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const unidadePadrao = (produto: string) => {
    const e = estoque.find((x) => x.produto.toLowerCase() === produto.trim().toLowerCase());
    return !e ? 'kg' : e.unidade === 'sementes' ? 'mil sementes' : e.unidade === 'un' ? 'kg' : e.unidade;
  };
  const area = Number(props.rec.area) || 0;
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
        {xs.length > 0 && <span className="muted small">{xs.length} produto(s)</span>}
      </div>
      <datalist id="produtos-plano">
        {produtos.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      {xs.map((x, i) => (
        <div key={i} className="linha-plano">
          <input list="produtos-plano" placeholder="Produto" aria-label="Produto" value={x.produto ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, produto: e.target.value, unidade: y.unidade || unidadePadrao(e.target.value) } : y)))} onBlur={(e) => !x.unidade && salvar(xs.map((y, j) => (j === i ? { ...y, unidade: unidadePadrao(e.target.value) } : y)))} />
          <input type="number" inputMode="decimal" min={0} step="any" placeholder="Dose/ha" aria-label="Dose por hectare" value={x.dose ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, dose: e.target.value } : y)))} />
          <select aria-label="Unidade" value={x.unidade || 'kg'} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, unidade: e.target.value } : y)))}>
            {UNIDADES_PLANO.map((u) => (
              <option key={u} value={u}>
                {u}/ha
              </option>
            ))}
          </select>
          <span className="muted small">{area && Number(x.dose) ? `Total ${qtdExtenso(Number(x.dose) * area, x.unidade || 'kg')}` : ''}</span>
          <button type="button" className="btn texto" onClick={() => salvar(xs.filter((_, j) => j !== i))}>
            Remover
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn" onClick={() => salvar([...xs, { produto: '', dose: '', unidade: '' }])}>
          Adicionar insumo
        </button>
      </div>
      <small className="dica">Sementes em mil sementes por hectare. Nada é baixado do estoque: o planejamento só calcula a necessidade e o custo.</small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

const qtdNec = (q: number, un: string) => (un === 'sementes' ? `${fmt(q / 1000, 0)} mil sementes` : qtdExtenso(q, un));

export function PlanejamentoPainel({ rows }: { rows: Rec[] }) {
  const { db, farm, nameOf, reload, toast, safraFiltro } = useApp();
  const precos = usePrecosSaca();
  const [origem, setOrigem] = useState('');
  const [busy, setBusy] = useState(false);
  const destino = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa;
  const todas = db.planejamentos ?? [];
  const safrasComPlano = [...new Set(todas.map((p) => p.safra))].filter((s) => s !== destino).sort().reverse();
  const nec = necessidadesPlano(db, rows);
  const est = rows.map((p) => ({ p, e: estimativaPlano(db, p, precos.preco), r: realizadoDoPlano(db, p) }));
  const area = est.reduce((a, x) => a + x.e.area, 0);
  const custo = est.reduce((a, x) => a + x.e.custo, 0);
  const receita = est.reduce((a, x) => a + x.e.receita, 0);
  const comprar = nec.filter((x) => x.comprar > 1e-9);

  /** Copia o plano de outra safra para a safra em consulta (talhões pelo nome; não duplica o que já existe). */
  async function copiar() {
    if (!origem) return;
    const talhoesDestino = (db.areas ?? []).filter((a) => !a.safra || a.safra === destino);
    const doDestino = todas.filter((p) => p.safra === destino);
    const anos = Number(destino.slice(0, 4)) - Number(origem.slice(0, 4));
    const moverData = (d?: string) => (d ? `${Number(d.slice(0, 4)) + anos}${d.slice(4)}` : '');
    let n = 0;
    setBusy(true);
    try {
      for (const p of todas.filter((x) => x.safra === origem)) {
        const t = talhoesDestino.find((a) => a.nome === nameOf('areas', p.talhao)) ?? talhoesDestino.find((a) => a.id === p.talhao);
        if (!t || doDestino.some((d) => d.talhao === t.id && d.tipoSafra === p.tipoSafra)) continue;
        const { id: _id, ...resto } = p;
        void _id;
        await api.create(farm.id, 'planejamentos', { ...resto, safra: destino, talhao: t.id!, area: '', dataPlantio: moverData(p.dataPlantio), dataColheita: moverData(p.dataColheita) });
        n++;
      }
      await reload();
      toast(n ? `${n} plano(s) copiados de ${origem} para ${destino}.` : 'Nada novo para copiar.');
    } finally {
      setBusy(false);
    }
  }

  const secoes = (): Secao[] => [
    {
      titulo: 'Planejamento por talhão',
      colunas: [{ titulo: 'Talhão' }, { titulo: 'Tipo' }, { titulo: 'Cultura' }, { titulo: 'Cultivar' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Plantio', tipo: 'data' }, { titulo: 'sc/ha', tipo: 'numero' }, { titulo: 'Custo/ha', tipo: 'dinheiro' }, { titulo: 'Receita', tipo: 'dinheiro' }, { titulo: 'Lucro', tipo: 'dinheiro' }],
      linhas: est.map(({ p, e }) => [nameOf('areas', p.talhao), p.tipoSafra, p.cultura, p.cultivar, e.area, p.dataPlantio, Number(p.scHa) || null, e.custoHa, e.receita, e.lucro]),
    },
    {
      titulo: 'Insumos: necessidade x estoque',
      colunas: [{ titulo: 'Produto' }, { titulo: 'Categoria' }, { titulo: 'Necessário' }, { titulo: 'Em estoque' }, { titulo: 'Comprar' }, { titulo: 'Custo estimado', tipo: 'dinheiro' }],
      linhas: nec.map((x) => [x.produto, x.categoria, qtdNec(x.necessario, x.unidade), qtdNec(x.estoque, x.unidade), x.comprar > 1e-9 ? qtdNec(x.comprar, x.unidade) : '—', x.custo]),
    },
  ];

  return (
    <>
      <Panel
        title="Copiar planejamento"
        aside={
          <span className="botoes-linha no-print">
            <button className="btn" onClick={() => printPage(`Planejamento de safras ${destino}`, `${rows.length} plano(s)`)}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixarXlsx(`Planejamento de safras ${destino}`, secoes())}>
              Excel
            </button>
          </span>
        }
      >
        <div className="campos no-print" style={{ alignItems: 'flex-end' }}>
          <Select label="Copiar da safra" value={origem} onChange={setOrigem} options={safrasComPlano} empty="Escolha" />
          <button className="btn" disabled={!origem || busy} onClick={copiar}>
            {busy ? 'Copiando…' : `Copiar para ${destino}`}
          </button>
        </div>
        <p className="muted small">Copia culturas, cultivares, doses e custos previstos, ajustando as datas para o ano da safra {destino}. Talhões que já têm plano no mesmo ciclo não são alterados.</p>
      </Panel>
      {rows.length > 0 && (
        <>
          <Metrics
            items={[
              { label: 'Área planejada', value: fmt(area, 2), unit: 'ha' },
              { label: 'Custo estimado', value: money(custo), sub: area ? `${money(custo / area)}/ha` : undefined },
              { label: 'Receita estimada', value: money(receita) },
              { label: 'Lucro estimado', value: money(receita - custo), tone: receita - custo < 0 ? 'negativo' : 'positivo' },
            ]}
          />
          <Panel title="Planejado x realizado por talhão">
            <div className="tabela-wrap">
              <table className="tabela-centro">
                <thead>
                  <tr>
                    <th>Talhão</th>
                    <th>Ciclo</th>
                    <th>Cultura</th>
                    <th>Área (ha)</th>
                    <th>Plantio previsto</th>
                    <th>Custo/ha previsto</th>
                    <th>Receita</th>
                    <th>Lucro</th>
                    <th>Realizado</th>
                  </tr>
                </thead>
                <tbody>
                  {est.map(({ p, e, r }) => (
                    <tr key={p.id}>
                      <td>
                        <Link to={`/talhoes/${p.talhao}`}>{nameOf('areas', p.talhao)}</Link>
                      </td>
                      <td>{p.tipoSafra}</td>
                      <td>
                        {p.cultura}
                        {p.cultivar && <div className="muted small">{p.cultivar}</div>}
                      </td>
                      <td>{fmt(e.area, 2)}</td>
                      <td>{p.dataPlantio ? fmtDate(p.dataPlantio) : '—'}</td>
                      <td>{money(e.custoHa)}</td>
                      <td>{e.receita ? money(e.receita) : '—'}</td>
                      <td className={e.lucro < 0 ? 'negativo' : ''}>{e.receita ? money(e.lucro) : '—'}</td>
                      <td className="small">
                        {r.plantado ? (
                          <>
                            Plantado em {fmtDate(r.dataPlantio)} · {fmt(r.area, 2)} ha
                            {r.custoHa > 0 && <div>Custo real {money(r.custoHa)}/ha</div>}
                            {r.scHa > 0 && (
                              <div>
                                Colhido {fmt(r.scHa, 1)} sc/ha{Number(p.scHa) ? ` (previsto ${fmt(Number(p.scHa), 1)})` : ''}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="muted">Não plantado</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {est.some((x) => x.e.sacas && !x.e.preco) && <p className="muted small">A receita usa o preço da saca informado em Resultados para a cultura e a safra.</p>}
          </Panel>
          <Panel title="Insumos: necessidade x estoque" aside={comprar.length ? <span className="etiqueta alerta">{comprar.length} produto(s) a comprar</span> : <span className="etiqueta ok">Estoque suficiente</span>}>
            {nec.length ? (
              <div className="tabela-wrap">
                <table className="tabela-centro">
                  <thead>
                    <tr>
                      <th>Produto</th>
                      <th>Necessário</th>
                      <th>Em estoque</th>
                      <th>Comprar</th>
                      <th>Custo estimado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nec.map((x) => (
                      <tr key={x.chave} className={x.comprar > 1e-9 ? 'negativo' : ''}>
                        <td>
                          {x.produto}
                          <div className="muted small">{x.categoria || 'Sem compra registrada'}</div>
                        </td>
                        <td>{qtdNec(x.necessario, x.unidade)}</td>
                        <td>{qtdNec(x.estoque, x.unidade)}</td>
                        <td>{x.comprar > 1e-9 ? <strong>{qtdNec(x.comprar, x.unidade)}</strong> : '—'}</td>
                        <td>{x.custo ? money(x.custo) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted small">Adicione insumos previstos aos planos para calcular a necessidade.</p>
            )}
            <p className="muted small">O estoque considerado é o saldo atual. O custo usa o preço médio de compra; produtos sem compra registrada ficam sem custo.</p>
          </Panel>
        </>
      )}
    </>
  );
}

// ---------------- Rotação de culturas ----------------
const COR_FAMILIA: Record<string, string> = { Leguminosa: '#2E7D4F', Gramínea: '#C9962B', Crucífera: '#6B4FA0', Outra: '#6B7B72' };

export function Rotacao() {
  const { db, farm } = useApp();
  const mapa = rotacaoTalhoes(db);
  const nomes = [...mapa.keys()];
  const [talhao, setTalhao] = useState('');
  const visiveis = talhao ? nomes.filter((n) => n === talhao) : nomes;
  const colunas = [...new Set([...mapa.values()].flat().map((c) => `${c.safra}|${c.tipo}`))].sort((a, b) => {
    const o = (k: string) => `${k.split('|')[0]}|${TIPOS_SAFRA.indexOf(k.split('|')[1] as never)}`;
    return o(a).localeCompare(o(b));
  });
  const alertas = visiveis.flatMap((n) => alertasRotacao(mapa.get(n)!).map((a) => ({ talhao: n, a })));
  const texto = (k: string, n: string) =>
    mapa
      .get(n)!
      .find((c) => `${c.safra}|${c.tipo}` === k)
      ?.culturas.map((c) => `${c.cultura}${c.consorcio ? ' + ' + c.consorcio : ''}${c.origem === 'Planejado' ? ' (plan.)' : ''}`)
      .join(' + ') ?? '';
  const secoes = (): Secao[] => [
    { titulo: 'Rotação de culturas', colunas: [{ titulo: 'Talhão' }, ...colunas.map((k) => ({ titulo: k.replace('|', ' '), centro: true }))], linhas: visiveis.map((n) => [n, ...colunas.map((k) => texto(k, n) || '—')]) },
    { titulo: 'Alertas', colunas: [{ titulo: 'Talhão' }, { titulo: 'Alerta' }], linhas: alertas.map((x) => [x.talhao, x.a]), vazio: 'Nenhum alerta.' },
  ];
  return (
    <>
      <PageHeader
        title="Rotação de culturas"
        desc="Sequência de culturas de cada talhão: o histórico vem dos plantios e o futuro, do planejamento de safras. Culturas de cobertura aparecem destacadas."
        sector="agricultura"
        actions={
          <>
            <Link className="btn" to="/m/planejamentos">
              Planejar safra
            </Link>
            <button className="btn" onClick={() => printPage('Rotação de culturas', talhao || 'Todos os talhões')}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixarXlsx('Rotação de culturas', secoes())}>
              Excel
            </button>
          </>
        }
      />
      <Panel title="Filtro">
        <div className="campos">
          <Select label="Talhão" value={talhao} onChange={setTalhao} options={nomes} empty="Todos" />
        </div>
        <div className="legenda-grafico" style={{ marginTop: 6 }}>
          {Object.entries(COR_FAMILIA).map(([f, c]) => (
            <span key={f}>
              <i style={{ background: c }} />
              {f}
            </span>
          ))}
          <span>
            <i style={{ background: '#fff', border: '1px dashed #6B7B72' }} />
            Planejado
          </span>
        </div>
      </Panel>
      {alertas.length > 0 && (
        <Panel title={`Alertas de rotação (${alertas.length})`}>
          <ul className="lista-alertas">
            {alertas.map((x, i) => (
              <li key={i}>
                <strong>{x.talhao}:</strong> {x.a}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title={`Sequência por talhão · ${farm.nome}`}>
        {!visiveis.length ? (
          <p className="muted">Sem plantios ou planejamentos registrados.</p>
        ) : (
          <div className="tabela-wrap">
            <table className="tabela-centro tabela-rotacao">
              <thead>
                <tr>
                  <th>Talhão</th>
                  {colunas.map((k) => (
                    <th key={k}>
                      {k.split('|')[0]}
                      <small className="unidade-th">{k.split('|')[1]}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((n) => (
                  <tr key={n}>
                    <td>
                      <strong>{n}</strong>
                    </td>
                    {colunas.map((k) => {
                      const c = mapa.get(n)!.find((x) => `${x.safra}|${x.tipo}` === k);
                      return (
                        <td key={k}>
                          {c?.culturas.map((x) => (
                            <span
                              key={x.cultura}
                              className={'cultura-rot' + (x.origem === 'Planejado' ? ' planejado' : '') + (x.cobertura ? ' cobertura' : '')}
                              style={{ borderColor: COR_FAMILIA[x.familia], background: x.origem === 'Planejado' ? '#fff' : COR_FAMILIA[x.familia] + '22' }}
                              title={`${x.familia}${x.cobertura ? ' · cobertura' : ' · comercial'} · ${x.origem}`}
                            >
                              {x.cultura}
                              {x.consorcio && <small> + {x.consorcio}</small>}
                            </span>
                          )) ?? <span className="muted">—</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Atualiza sozinho: quando o plantio é lançado, o realizado substitui o planejado. Culturas de cobertura (aveia preta, nabo, ervilhaca, mix…) aparecem em itálico.</p>
      </Panel>
    </>
  );
}

/** Consórcio ou mix de culturas: cada cultura com a sua cultivar (opcional) e a participação. */
export function MixPlanoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const { db, farm } = useApp();
  const xs = listaJSON(props.value) as Record<string, string>[];
  const salvar = (l: Record<string, string>[]) => props.onChange(l.length ? JSON.stringify(l) : '');
  const culturas = culturasUnicas([...CULTURAS, ...CULTURAS_COBERTURA, ...((farm.propriedade.culturas ?? []) as { cultura?: string }[]).map((c) => c.cultura ?? '')]);
  const soma = xs.reduce((a, x) => a + (Number(String(x.proporcao ?? '').replace(',', '.')) || 0), 0);
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
        {xs.length > 0 && <span className="muted small">{xs.length} cultura(s){soma > 0 ? ` · ${fmt(soma, 0)}%` : ''}</span>}
      </div>
      {xs.map((x, i) => (
        <div key={i} className="linha-plano linha-mix">
          <select aria-label={`Cultura ${i + 1} do mix`} value={x.cultura ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, cultura: e.target.value, cultivar: e.target.value === y.cultura ? y.cultivar : '' } : y)))}>
            <option value="">Cultura</option>
            {culturas.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <Combo
            aria-label={`Cultivar ${i + 1} do mix`}
            placeholder={x.cultura ? 'Cultivar (opcional)' : 'Escolha a cultura'}
            value={x.cultivar ?? ''}
            onChange={(v) => salvar(xs.map((y, j) => (j === i ? { ...y, cultivar: v } : y)))}
            opcoes={cultivaresDaCultura(db, x.cultura)}
          />
          <input type="number" inputMode="decimal" min={0} max={100} step="any" placeholder="% do mix" aria-label={`Participação ${i + 1} (%)`} value={x.proporcao ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, proporcao: e.target.value } : y)))} />
          <button type="button" className="btn texto" onClick={() => salvar(xs.filter((_, j) => j !== i))}>
            Remover
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn" onClick={() => salvar([...xs, { cultura: '', cultivar: '', proporcao: '' }])}>
          Adicionar cultura ao mix
        </button>
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}
