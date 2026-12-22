// Estoque de insumos calculado: compras − uso em plantios e aplicações − ajustes.
// Por categoria e classificação, com lotes (validade), histórico de entradas e saídas, mínimo e alertas.
import { Fragment, useState } from 'react';
import {
  estoqueInsumos,
  estoqueNaSafra,
  alertasEstoque,
  textoSaldo,
  unidadeExtenso,
  qtdExtenso,
  textoComposicao,
  composicaoDoProduto,
  NUTRIENTES,
  CATEGORIAS_COMPRA,
  money,
  fmt,
  fmtDate,
  n,
  today,
  type SaldoInsumo,
} from '@agro/shared';
import { api } from '../api.ts';
import { useApp } from '../state.tsx';
import { Panel, Tabs } from './ui.tsx';

const precoTexto = (e: SaldoInsumo) => (e.unidade === 'sementes' ? `${money(e.preco * 1000)}/mil sementes` : `${money(e.preco)}/${e.unidade}`);
const TODAS = 'Todas';
/** "4.200.000 sementes" com "(70 sc)" embaixo. */
function Qtd({ e, q }: { e: SaldoInsumo; q: number }) {
  const t = textoSaldo(e, q);
  const i = t.indexOf(' (');
  return i < 0 ? <>{t}</> : <>{t.slice(0, i)}<small>{t.slice(i + 1)}</small></>;
}

export function SaldoInsumos(props: { categoria?: string; /** Várias categorias juntas (ex.: defensivos e adjuvantes). */ categorias?: string[]; titulo?: string }) {
  const { db, farm, farms, setFarms, safraFiltro, toast } = useApp();
  const todos = estoqueInsumos(db);
  const [aba, setAba] = useState(TODAS);
  const [classe, setClasse] = useState('');
  const [aberto, setAberto] = useState('');
  const fixas = props.categorias ?? (props.categoria ? [props.categoria] : null);
  const cats = fixas ?? (aba === TODAS ? [] : [aba]);
  const categoria = cats.length === 1 ? cats[0] : '';
  const daCategoria = todos.filter((e) => !cats.length || cats.includes(e.categoria));
  // classificação só faz sentido nos defensivos (herbicida, fungicida…)
  const comClasse = !cats.length || cats.some((c) => c === 'Defensivos agrícolas' || c === 'Adjuvantes');
  const classes = comClasse ? [...new Set(daCategoria.flatMap((e) => e.classificacoes))].sort((a, b) => a.localeCompare(b, 'pt-BR')) : [];
  const lista = daCategoria.filter((e) => !classe || e.classificacoes.includes(classe));
  const minimos = (farm.propriedade?.estoqueMinimo ?? {}) as Record<string, number>;
  // sementes, fertilizantes e inoculantes não têm estoque mínimo: a conferência é feita no plantio e na aplicação
  const SEM_MINIMO = ['Sementes', 'Fertilizantes', 'Inoculantes'];
  const comMinimo = cats.length > 0 && cats.every((c) => !SEM_MINIMO.includes(c));
  const minimosAtivos = Object.fromEntries(Object.entries(minimos).filter(([k]) => todos.some((e) => e.chave === k && !SEM_MINIMO.includes(e.categoria))));
  const alertas = alertasEstoque(lista, minimosAtivos);
  const safra = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : '';
  if (!todos.length) return null;

  async function salvarMinimo(chave: string, v: string) {
    const atual = { ...minimos };
    if (n(v) > 0) atual[chave] = n(v);
    else delete atual[chave];
    if (JSON.stringify(atual) === JSON.stringify(minimos)) return;
    const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, estoqueMinimo: atual } });
    setFarms(farms.map((x) => (x.id === f.id ? f : x)));
    toast('Estoque mínimo atualizado.');
  }

  const semente = categoria === 'Sementes';
  return (
    <Panel title={props.titulo ?? 'Estoque de insumos'} aside={<span className="muted small">Compras menos o usado em plantios, aplicações e ajustes</span>}>
      {!fixas && (
        <Tabs
          label="Categoria do estoque"
          value={aba}
          onChange={(v) => {
            setAba(v);
            setClasse('');
          }}
          options={[
            [TODAS, 'Todas', todos.length],
            ...CATEGORIAS_COMPRA.filter((c) => todos.some((e) => e.categoria === c)).map((c): [string, string, number] => [c, c, todos.filter((e) => e.categoria === c).length]),
          ]}
        />
      )}
      {classes.length > 0 && (
        <label className="campo filtro-classe">
          <span>Classificação</span>
          <select value={classe} onChange={(e) => setClasse(e.target.value)}>
            <option value="">Todas as classificações</option>
            {classes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      {alertas.length > 0 && (
        <ul className="alertas-estoque" role="status">
          {alertas.map((a, i) => (
            <li key={i} className={a.nivel}>
              {a.texto}
            </li>
          ))}
        </ul>
      )}
      <div className="tabela-wrap">
        <table className="tabela-saldo tabela-saldo-insumos">
          <thead>
            <tr>
              <th>{semente ? 'Cultivar' : 'Produto'}</th>
              {comClasse && <th>Classificação</th>}
              {safra ? (
                <>
                  <th className="n">Vindo da safra anterior</th>
                  <th className="n">Entradas na safra</th>
                  <th className="n">Saídas na safra</th>
                </>
              ) : (
                <>
                  <th className="n">Adquirido</th>
                  <th className="n">Utilizado</th>
                </>
              )}
              <th className="n">Disponível</th>
              <th className="n">Custo médio</th>
              {comMinimo && <th className="n">Mínimo</th>}
              <th className="acoes" />
            </tr>
          </thead>
          <tbody>
            {lista.map((e) => {
              const ns = safra ? estoqueNaSafra(e, safra) : null;
              const alerta = alertas.find((a) => a.chave === e.chave);
              return (
                <Fragment key={e.chave}>
                  <tr className={(e.saldo < -1e-6 ? 'negativo ' : '') + (alerta ? 'com-alerta' : '')}>
                    <td>
                      <strong>{e.produto}</strong>
                      <div className="muted small">
                        {[!categoria ? e.categoria : '', e.culturas.join(', '), e.categoria === 'Fertilizantes' ? textoComposicao(e.composicao) || composicaoReconhecida(e.produto) : ''].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    {comClasse && <td>{e.classificacoes.join(', ') || '—'}</td>}
                    {ns ? (
                      <>
                        <td className="n"><Qtd e={e} q={ns.anterior} /></td>
                        <td className="n">{ns.entradas ? <Qtd e={e} q={ns.entradas} /> : '—'}</td>
                        <td className="n">{ns.saidas ? <Qtd e={e} q={ns.saidas} /> : '—'}</td>
                      </>
                    ) : (
                      <>
                        <td className="n"><Qtd e={e} q={e.comprado} /></td>
                        <td className="n">{e.usado ? <Qtd e={e} q={e.usado} /> : '—'}</td>
                      </>
                    )}
                    <td className="n">
                      <strong><Qtd e={e} q={e.saldo} /></strong>
                    </td>
                    <td className="n">{precoTexto(e)}</td>
                    {comMinimo && (
                    <td className="n">
                      <input
                        className="minimo"
                        type="number"
                        min={0}
                        step="any"
                        aria-label={`Estoque mínimo de ${e.produto} (${unidadeExtenso(e.unidade)})`}
                        defaultValue={minimos[e.chave] ?? ''}
                        placeholder={unidadeExtenso(e.unidade)}
                        onBlur={(ev) => salvarMinimo(e.chave, ev.target.value)}
                      />
                    </td>
                    )}
                    <td className="acoes">
                      <button type="button" className="btn texto" aria-expanded={aberto === e.chave} onClick={() => setAberto(aberto === e.chave ? '' : e.chave)}>
                        {aberto === e.chave ? 'Fechar' : 'Detalhes'}
                      </button>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {lista.some((e) => e.chave === aberto) && (
        <div className="detalhe-insumo">
          <div className="linhas-topo">
            <strong>{lista.find((e) => e.chave === aberto)!.produto}: lotes e histórico</strong>
            <button type="button" className="btn texto" onClick={() => setAberto('')}>
              Fechar
            </button>
          </div>
          <DetalheInsumo e={lista.find((e) => e.chave === aberto)!} />
        </div>
      )}
      {safra && <p className="muted small">O saldo de uma safra passa para a seguinte com o custo de aquisição; o histórico continua aqui.</p>}
    </Panel>
  );
}

function DetalheInsumo({ e }: { e: SaldoInsumo }) {
  const hoje = today();
  return (
    <>
      {e.principioAtivo && (
        <p className="small" style={{ margin: 0 }}>
          Princípio ativo: <strong>{e.principioAtivo}</strong>
        </p>
      )}
      {e.microrganismos && e.categoria !== 'Sementes' && (
        <p className="small" style={{ margin: 0 }}>
          {e.categoria === 'Inoculantes' ? 'Microrganismos' : 'Agente biológico'}: <strong>{e.microrganismos}</strong>
        </p>
      )}
      <div className="tabela-wrap">
        <strong className="small">Lotes (o consumo sai primeiro do lote válido que vence antes)</strong>
        <table>
          <thead>
            <tr>
              <th>Lote</th>
              <th>Validade</th>
              <th>Compra</th>
              <th className="n">Adquirido</th>
              <th className="n">Utilizado</th>
              <th className="n">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {e.lotes.map((l, i) => (
              <tr key={i} className={l.validade && l.validade < hoje && l.saldo > 1e-6 ? 'vencido' : ''}>
                <td>{l.lote || '—'}</td>
                <td>{l.validade ? fmtDate(l.validade) : '—'}</td>
                <td>
                  {fmtDate(l.data)} {l.fornecedor && <span className="muted">· {l.fornecedor}</span>}
                </td>
                <td className="n">{textoSaldo(e, l.comprado)}</td>
                <td className="n">{l.usado ? textoSaldo(e, l.usado) : '—'}</td>
                <td className="n">{textoSaldo(e, l.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tabela-wrap">
        <strong className="small">Entradas e saídas</strong>
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Safra</th>
              <th>Movimento</th>
              <th>Cultura</th>
              <th>Talhão</th>
              <th>Lote</th>
              <th className="n">Quantidade</th>
            </tr>
          </thead>
          <tbody>
            {e.movimentos.map((m, i) => (
              <tr key={i}>
                <td>{fmtDate(m.data)}</td>
                <td>{m.safra}</td>
                <td>{m.descricao}</td>
                <td>{m.cultura || '—'}</td>
                <td>{m.talhao || '—'}</td>
                <td>{m.lote || '—'}</td>
                <td className={'n ' + (m.tipo === 'Entrada' ? 'mov-entrada' : 'mov-saida')}>
                  {`${m.tipo === 'Entrada' ? '+' : '−'}${qtdExtenso(m.quantidade, e.unidade, e.unidade === 'sementes' ? 0 : 3)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Composição deduzida do nome (fórmula N-P-K ou matéria-prima), quando a compra não trouxe a garantia. */
function composicaoReconhecida(produto: string) {
  const c = composicaoDoProduto(produto, null);
  if (!c) return 'sem composição';
  const t = Object.entries(c.teores).map(([k, v]) => `${NUTRIENTES.find((x) => x.chave === k)?.simbolo ?? k} ${v}%`).join(' · ');
  return `${t} (pela fórmula do nome)`;
}
