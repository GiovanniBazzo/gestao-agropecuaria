import { Fragment, useMemo, useState } from 'react';
import { SECTIONS, linhasCompra, REF_TARGET, produtosAplicacao, talhoesAplicacao, unidadeExtenso, indicadores, categoriaCompra, baseInsumo, qtdExtenso, itensCompra, microsDe, listaJSON, fmtDate, money, fmt, n, type Field, type Rec, tipoDoPlantio } from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Empty } from './ui.tsx';
import { useTela } from '../tela.ts';

const isMoney = (f: Field) => /R\$/.test(f.label);
const isNum = (f: Field) => ['number', 'positive', 'integer'].includes(f.type);
const isHa = (f: Field) => /\(ha\)/.test(f.label);
const isSc = (f: Field) => /\(sc\)/.test(f.label);
/** Soma de uma coluna formatada: dinheiro, hectares, sacas ou número. */
const somaFmt = (f: Field, v: number) => (isMoney(f) ? money(v) : isHa(f) ? `${fmt(v, 2)} ha` : isSc(f) ? `${fmt(v, 2)} sc` : fmt(v));
/** Total da coluna: soma ou, nos valores por hectare, média ponderada (ex.: pela área), nunca a soma dos R$/ha. */
function agregar(f: Field, rows: Rec[]) {
  if (!f.mediaPor) return sumCol(rows, f.name);
  const peso = sumCol(rows, f.mediaPor);
  return peso ? rows.reduce((a, r) => a + n(r[f.name]) * n(r[f.mediaPor!]), 0) / peso : 0;
}
/** Número com duas casas (a unidade está no cabeçalho). */
const num2 = (v?: string | number) => Number(n(v as string)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const semUnidade = (l: string) => l.replace(/\s*\(.*\)$/, '');
/** Cabeçalho sem a unidade, a não ser que outra coluna tenha o mesmo nome (ex.: Total em R$ e em sacas). */
const cabecalho = (f: Field, cols: Field[]) => f.rotuloColuna ?? (cols.filter((c) => semUnidade(c.label) === semUnidade(f.label)).length > 1 ? f.label : semUnidade(f.label));
const rotuloTotal = (f: Field, cols: Field[]) => cabecalho(f, cols) + (f.mediaPor ? ' (média ponderada)' : '');

export function useFormat() {
  const { nameOf } = useApp();
  return (f: Field, r: Rec): string => {
    const v = r[f.name];
    // plantios antigos sem tipo: mostra o sugerido pela cultura e data
    if (f.name === 'tipoSafra' && !v && r.cultura) return tipoDoPlantio(r);
    if (v === undefined || v === '') return '';
    if (f.type === 'date') return fmtDate(v);
    if (REF_TARGET[f.type]) return nameOf(REF_TARGET[f.type]!, v);
    if (isMoney(f)) return money(n(v));
    if (/^unidade/i.test(f.name)) return unidadeExtenso(v);
    if (isNum(f)) return isHa(f) ? `${fmt(n(v), 2)} ha` : isSc(f) ? `${fmt(n(v), 2)} sc` : fmt(n(v), 3);
    if (f.type === 'photo') return 'foto';
    if (f.type === 'itens') {
      const itens = itensCompra(r);
      return itens.length ? itens[0].produto + (itens.length > 1 ? ` +${itens.length - 1}` : '') : '';
    }
    if (f.type === 'insumo') return r.produto ? `${r.produto} (${r.unidade})` : v;
    if (f.type === 'fotos' || f.type === 'documentos') {
      const q = listaJSON(v).length || (() => { try { return JSON.parse(v).length; } catch { return 0; } })();
      return q ? `${q} ${f.type === 'fotos' ? 'foto(s)' : 'documento(s)'}` : '';
    }
    if (f.type === 'cultivares') {
      const xs = listaJSON(v);
      return xs.map((c) => (xs.length > 1 ? `${c.cultivar} (${fmt(n(c.area))} ha)` : c.cultivar)).join(', ');
    }
    if (f.type === 'fertilizantes' || f.type === 'tratamentos') return listaJSON(v).map((x) => x.produto).join(', ');
    if (f.type === 'micros') return microsDe(r).map((m) => `${m.nome} ${fmt(n(m.pct), 2)}%`).join(' · ');
    return v;
  };
}

export function RecordTable(props: {
  section: string;
  rows: Rec[];
  onEdit?: (r: Rec) => void;
  editingId?: string;
  onOpen?: (r: Rec) => void;
}) {
  const { section, rows } = props;
  const s = SECTIONS[section];
  const { farm, db, reload, toast, nameOf } = useApp();
  const format = useFormat();
  const [q, setQ] = useState('');
  const statusField = s.fields.find((f) => f.name === 'status' || f.name === 'situacao');
  const [status, setStatus] = useState('');
  const cols = (s.columns ?? s.fields.filter((f) => !f.computed && f.type !== 'textarea' && f.type !== 'photo').slice(0, 6).map((f) => f.name))
    .map((c) => s.fields.find((f) => f.name === c)!)
    .filter(Boolean);

  // princípio ativo de cada produto, do cadastro das compras (o mais recente informado)
  const principios = useMemo(() => {
    const m = new Map<string, string>();
    if (section === 'aplicacoes') for (const l of linhasCompra(db)) if (l.principioAtivo?.trim() && l.categoria !== 'Adjuvantes') m.set(l.produto.trim().toLowerCase(), l.principioAtivo.trim());
    return m;
  }, [section, db]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    // aplicações: custo por hectare calculado (custo total ÷ hectares aplicados), também nos registros antigos
    return (section === 'aplicacoes' ? rows.map((r) => ({ ...r, custoHa: n(r.area) > 0 && n(r.custo) > 0 ? String(n(r.custo) / n(r.area)) : '' }) as Rec) : rows)
      .filter((r) => !status || r[statusField!.name] === status)
      .filter((r) => !term || s.fields.some((f) => format(f, r).toLowerCase().includes(term)))
      .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? '') || (a[s.labelField] ?? '').localeCompare(b[s.labelField] ?? '', 'pt-BR', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, status, db]);

  const showInd = ['plantios', 'custos', 'colheitas', 'graos', 'precos', 'rebanho', 'forragens', 'alimentacao', 'diesel', 'estoque', 'patrimonio', 'financiamentos'].includes(section);
  // arrendamentos: indicadores atrás do botão, para a tabela caber sem rolagem lateral
  // aplicações: a coluna Indicadores dá lugar aos produtos; tudo continua em "Ver indicadores"
  const indDetalhe = section === 'arrendamentos' || section === 'receitas' || section === 'aplicacoes';
  // tabela larga: a unidade fica no cabeçalho e as células mostram só o número
  const unidadeNoCabecalho = section === 'arrendamentos';

  // seleção para excluir vários; "Limpar tabela" exclui todos os registros visíveis (safra e filtros atuais)
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const visiveis = new Set(filtered.map((r) => r.id!));
  const selecionados = [...marcados].filter((id) => visiveis.has(id));
  const [confirmar, setConfirmar] = useState<{ ids: string[]; todos: boolean; etapa: 1 | 2 } | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const remove = (r: Rec) => setConfirmar({ ids: [r.id!], todos: false, etapa: 1 });
  const marcar = (id: string, v: boolean) =>
    setMarcados((m) => {
      const x = new Set(m);
      if (v) x.add(id);
      else x.delete(id);
      return x;
    });
  async function excluir(ids: string[]) {
    setExcluindo(true);
    try {
      if (ids.length === 1) await api.remove(farm.id, section, ids[0]);
      else await api.removeMany(farm.id, section, ids);
      await reload();
      setMarcados(new Set());
      toast(ids.length === 1 ? 'Registro movido para a lixeira.' : `${ids.length} registros movidos para a lixeira.`);
      setConfirmar(null);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Não foi possível excluir.', 'erro');
    } finally {
      setExcluindo(false);
    }
  }

  const tela = useTela();
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const alternar = (id: string) =>
    setAbertos((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });
  const moneyCols = section === 'rebanho' ? [] : cols.filter((c) => isMoney(c) || isSc(c) || ['kg', 'litros', 'horas', 'mm'].includes(c.name) || ((section === 'areas' || section === 'arrendamentos') && c.name === 'area'));
  // soma: dos registros marcados (respeitando busca e filtros) ou, sem seleção, de tudo o que aparece na tabela
  const linhasSel = filtered.filter((r) => marcados.has(r.id!));
  const somaTexto = (rs: Rec[]) =>
    moneyCols.flatMap((c) => {
      const nome = rotuloTotal(c, cols);
      if (section === 'financeiro' && c.name === 'valor') {
        const rec = sumCol(rs.filter((r) => r.tipo === 'Receita'), 'valor');
        const desp = sumCol(rs.filter((r) => r.tipo !== 'Receita'), 'valor');
        return [`Receitas ${money(rec)}`, `Despesas ${money(desp)}`, `Saldo ${money(rec - desp)}`];
      }
      return [`${nome}: ${somaFmt(c, agregar(c, rs))}`];
    });

  return (
    <>
      <div className="filtros no-print">
        <label className="filtro">
          <span className="sr-only">Buscar</span>
          <input type="search" placeholder={`Buscar em ${s.title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {statusField && (
          <label className="filtro">
            <span className="sr-only">{statusField.label}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todas as situações</option>
              {(statusField.options ?? [...new Set(rows.map((r) => r[statusField.name]).filter(Boolean))].sort()).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        )}
        <span className="muted small">
          {filtered.length} de {rows.length} registro(s)
        </span>
        <span className="acoes-tabela">
          {selecionados.length > 0 && (
            <button type="button" className="btn perigo" onClick={() => setConfirmar({ ids: selecionados, todos: false, etapa: 1 })}>
              Excluir selecionados ({selecionados.length})
            </button>
          )}
          {filtered.length > 0 && (
            <button type="button" className="btn perigo" onClick={() => setConfirmar({ ids: filtered.map((r) => r.id!), todos: true, etapa: 1 })}>
              Limpar tabela
            </button>
          )}
        </span>
      </div>
      {moneyCols.length > 0 && filtered.length > 0 && (
        <div className={'soma-tabela' + (linhasSel.length ? ' selecionada' : '')} aria-live="polite">
          <strong>{linhasSel.length ? `${linhasSel.length} selecionado(s)` : `Total geral · ${filtered.length} registro(s)`}</strong>
          <span>{somaTexto(linhasSel.length ? linhasSel : filtered).join(' · ')}</span>
          {linhasSel.length > 0 && (
            <>
              <span className="muted small">Total geral: {somaTexto(filtered).join(' · ')}</span>
              <button type="button" className="btn texto" onClick={() => setMarcados(new Set())}>
                Limpar seleção
              </button>
            </>
          )}
        </div>
      )}
      {confirmar && (
        <div className="dialogo-fundo" role="presentation" onClick={() => !excluindo && setConfirmar(null)}>
          <div className="dialogo" role="alertdialog" aria-modal="true" aria-labelledby="excluir-titulo" onClick={(e) => e.stopPropagation()}>
            <h2 id="excluir-titulo">
              {confirmar.todos
                ? confirmar.etapa === 1
                  ? `Limpar a tabela de ${s.title.toLowerCase()}?`
                  : 'Tem certeza? Confirme de novo'
                : confirmar.ids.length === 1
                  ? 'Excluir este registro?'
                  : `Excluir ${confirmar.ids.length} registros?`}
            </h2>
            <p>
              {confirmar.ids.length === 1 ? '1 registro será excluído' : `${confirmar.ids.length} registros serão excluídos`}
              {confirmar.todos ? ' (todos os que aparecem na tabela, com a safra e os filtros atuais; os demais históricos ficam)' : ''}. Estoque,
              financeiro, gráficos e indicadores são atualizados.
            </p>
            <p className="muted small">Os registros vão para a Lixeira e podem ser recuperados por 30 dias.</p>
            <div className="form-acoes">
              <button
                className="btn perigo-solido"
                disabled={excluindo}
                onClick={() => (confirmar.todos && confirmar.etapa === 1 ? setConfirmar({ ...confirmar, etapa: 2 }) : excluir(confirmar.ids))}
              >
                {excluindo ? 'Excluindo…' : confirmar.todos && confirmar.etapa === 1 ? 'Continuar' : confirmar.todos ? `Sim, excluir os ${confirmar.ids.length}` : 'Excluir'}
              </button>
              <button className="btn" disabled={excluindo} onClick={() => setConfirmar(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {filtered.length === 0 ? (
        <Empty title={rows.length ? 'Nenhum registro encontrado com esse filtro.' : 'Nenhum registro ainda.'}>
          {!rows.length && <span>Preencha o formulário acima para lançar o primeiro.</span>}
        </Empty>
      ) : tela.celular ? (
        <Cartoes
          section={section}
          rows={filtered}
          cols={cols}
          showInd={showInd || section === 'aplicacoes'}
          principios={principios}
          onEdit={props.onEdit}
          onOpen={props.onOpen}
          onRemove={remove}
          marcados={marcados}
          onMarcar={marcar}
          editingId={props.editingId}
          total={moneyCols.length > 0 && filtered.length > 1 ? moneyCols.map((c) => `${rotuloTotal(c, cols)}: ${somaFmt(c, agregar(c, filtered))}`) : []}
        />
      ) : (
        <div className={'tabela-wrap' + (section === 'financeiro' ? ' tabela-rolavel' : '')}>
          <table className={'tabela-' + section}>
            <thead>
              <tr>
                <th className="sel no-print">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos"
                    checked={filtered.length > 0 && selecionados.length === filtered.length}
                    onChange={(e) => setMarcados(e.target.checked ? new Set(filtered.map((r) => r.id!)) : new Set())}
                  />
                </th>
                {cols.map((c) => (
                  <th key={c.name} className={`col-${c.name}${c.type === 'date' ? ' col-data' : ''} ` + (isNum(c) ? 'n' : '') + ((section === 'aplicacoes' && c.name === 'produto') || c.type === 'cultivares' ? ' col-lista' : '')}>
                    {unidadeNoCabecalho ? c.label : cabecalho(c, cols)}
                  </th>
                ))}
                {showInd && <th>Indicadores</th>}
                <th className="acoes">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const ind = showInd || indDetalhe ? indicadores(section, r, db) : [];
                const aberto = abertos.has(r.id!);
                const detalhavel = section === 'precos' || ind.length > 2 || (indDetalhe && ind.length > 0);
                return (
                <Fragment key={r.id}>
                <tr className={(props.editingId === r.id ? 'editando ' : '') + (marcados.has(r.id!) ? 'marcada' : '')}>
                  <td className="sel no-print">
                    <input type="checkbox" aria-label="Selecionar registro" checked={marcados.has(r.id!)} onChange={(e) => marcar(r.id!, e.target.checked)} />
                  </td>
                  {cols.map((c, i) => (
                    <td key={c.name} className={`col-${c.name}${c.type === 'date' ? ' col-data' : ''} ` + (isNum(c) ? 'n' : '') + ((section === 'aplicacoes' && c.name === 'produto') || c.type === 'cultivares' ? ' col-lista' : '')}>
                      {i === 0 && props.onOpen ? (
                        <button className="btn texto" style={{ padding: 0 }} onClick={() => props.onOpen!(r)}>
                          {format(c, r) || '—'}
                        </button>
                      ) : c.showIf && !c.showIf(r) ? (
                        '—'
                      ) : c.name === 'status' || c.name === 'situacao' ? (
                        <span className={'etiqueta ' + tone(r[c.name])}>{r[c.name]}</span>
                      ) : section === 'aplicacoes' && c.name === 'talhao' && talhoesAplicacao(r).length > 1 ? (
                        <ul className="lista-celula">
                          {talhoesAplicacao(r).map((x, k) => (
                            <li key={k}>
                              {nameOf('areas', x.talhao)} <span className="muted">{fmt(x.area)} ha</span>
                            </li>
                          ))}
                        </ul>
                      ) : (section === 'aplicacoes' && c.name === 'produto') || c.type === 'cultivares' ? (
                        <ul className="lista-celula">
                          {(section === 'aplicacoes' ? produtosAplicacao(r).map((p) => p.produto) : listaJSON(r.cultivares).map((x) => x.cultivar)).filter(Boolean).map((x, k) => {
                            const pa = section === 'aplicacoes' ? principios.get(x.trim().toLowerCase()) : '';
                            return (
                              <li key={k}>
                                {x}
                                {pa && <span className="principio-ativo"> ({pa})</span>}
                              </li>
                            );
                          })}
                          {c.type === 'cultivares' && !listaJSON(r.cultivares).length && r.cultivar && <li>{r.cultivar}</li>}
                        </ul>
                      ) : c.type === 'photo' ? (
                        r[c.name] ? <img src={r[c.name]} alt="" className="miniatura" loading="lazy" /> : <span className="miniatura vazia" aria-hidden />
                      ) : unidadeNoCabecalho && isNum(c) ? (
                        num2(r[c.name])
                      ) : (
                        format(c, r)
                      )}
                    </td>
                  ))}
                  {showInd && (
                    <td className="col-ind">
                      {ind.slice(0, 2).map((x, k) => (
                        <span key={k} className="ind" title={x}>
                          {x}
                        </span>
                      ))}
                    </td>
                  )}
                  <td className="acoes">
                    {props.onEdit && (
                      <button className="btn texto" onClick={() => props.onEdit!(r)}>
                        Editar
                      </button>
                    )}
                    <button className="btn texto" style={{ color: 'var(--alerta)' }} onClick={() => remove(r)}>
                      Excluir
                    </button>
                    {detalhavel && (
                      <button className="btn texto" aria-expanded={aberto} onClick={() => alternar(r.id!)}>
                        {aberto ? 'Fechar' : section === 'precos' ? 'Ver detalhes' : 'Ver indicadores'}
                      </button>
                    )}
                  </td>
                </tr>
                {aberto && (
                  <tr className="linha-detalhe">
                    <td colSpan={cols.length + (showInd ? 3 : 2)}>
                      {section === 'precos' && <DetalheCompra r={r} />}
                      {ind.length > 0 && (
                        <ul className="lista-ind">
                          {ind.map((x, k) => (
                            <li key={k}>{x}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                )}
                </Fragment>
                );
              })}
            </tbody>
            {moneyCols.length > 0 && filtered.length > 1 && (
              <tfoot>
                <tr>
                  <td className="sel no-print" />
                  {cols.map((c, i) => (
                    <td key={c.name} className={isNum(c) ? 'n' : ''}>
                      {i === 0 ? 'Total' : moneyCols.includes(c) ? (unidadeNoCabecalho ? num2(agregar(c, filtered)) : somaFmt(c, agregar(c, filtered))) : ''}
                    </td>
                  ))}
                  {showInd && <td />}
                  <td className="acoes" />
                </tr>
                {linhasSel.length > 0 && (
                  <tr className="total-selecionado">
                    <td className="sel no-print" />
                    {cols.map((c, i) => (
                      <td key={c.name} className={isNum(c) ? 'n' : ''}>
                        {i === 0 ? `Selecionados (${linhasSel.length})` : moneyCols.includes(c) ? (unidadeNoCabecalho ? num2(agregar(c, linhasSel)) : somaFmt(c, agregar(c, linhasSel))) : ''}
                      </td>
                    ))}
                    {showInd && <td />}
                    <td className="acoes" />
                  </tr>
                )}
              </tfoot>
            )}
          </table>
        </div>
      )}
    </>
  );
}

const sumCol = (rows: Rec[], k: string) => rows.reduce((a, r) => a + n(r[k]), 0);
export function tone(v?: string) {
  if (['Realizado', 'Concluída', 'Ativo', 'Entregue', 'Viva', 'Pago', 'Paga', 'Pago antecipadamente', 'Quitado', 'Recebido'].includes(v ?? '')) return 'ok';
  if (['Pendente', 'Contratado', 'Armazenado', 'Parcialmente pago', 'A receber', 'A pagar'].includes(v ?? '')) return 'grao';
  if (['Óbito', 'Natimorta', 'Em atraso', 'Atrasada', 'Vencido', 'Vencida'].includes(v ?? '')) return 'alerta';
  if (['Aguardando colheita'].includes(v ?? '')) return 'info';
  return '';
}

/** Celular: cada registro vira um cartão com título, situação, campos principais e ações. */
function Cartoes(props: {
  section: string;
  rows: Rec[];
  cols: Field[];
  showInd: boolean;
  /** Aplicações: princípio ativo de cada produto, ao lado do nome comercial. */
  principios?: Map<string, string>;
  onEdit?: (r: Rec) => void;
  onOpen?: (r: Rec) => void;
  onRemove: (r: Rec) => void;
  marcados: Set<string>;
  onMarcar: (id: string, v: boolean) => void;
  editingId?: string;
  total: string[];
}) {
  const { db } = useApp();
  const format = useFormat();
  const fotoCol = props.cols.find((c) => c.type === 'photo');
  const [titulo, ...resto] = props.cols.filter((c) => c !== fotoCol);
  const statusCol = resto.find((c) => c.name === 'status' || c.name === 'situacao');
  const campos = resto.filter((c) => c !== statusCol);
  return (
    <>
      <ul className="cartoes">
        {props.rows.map((r) => {
          const ind = props.showInd ? indicadores(props.section, r, db) : [];
          return (
            <li key={r.id} className={'cartao' + (props.editingId === r.id ? ' editando' : '')}>
              {fotoCol && r[fotoCol.name] && <img src={r[fotoCol.name]} alt="" className="cartao-foto" loading="lazy" />}
              <div className="cartao-topo">
                <input type="checkbox" className="no-print" aria-label="Selecionar registro" checked={props.marcados.has(r.id!)} onChange={(e) => props.onMarcar(r.id!, e.target.checked)} />
                {props.onOpen ? (
                  <button className="btn texto cartao-titulo" onClick={() => props.onOpen!(r)}>
                    {format(titulo, r) || '—'}
                  </button>
                ) : (
                  <strong className="cartao-titulo">{format(titulo, r) || '—'}</strong>
                )}
                {statusCol && r[statusCol.name] && <span className={'etiqueta ' + tone(r[statusCol.name])}>{r[statusCol.name]}</span>}
              </div>
              <dl>
                {campos
                  .filter((c) => format(c, r))
                  .map((c) => (
                    <div key={c.name}>
                      <dt>{cabecalho(c, props.cols)}</dt>
                      <dd>
                        {props.section === 'aplicacoes' && c.name === 'produto'
                          ? produtosAplicacao(r).map((p, k) => {
                              const pa = props.principios?.get(p.produto.trim().toLowerCase());
                              return (
                                <span key={k} className="produto-cartao">
                                  {p.produto}
                                  {pa && <span className="principio-ativo"> ({pa})</span>}
                                </span>
                              );
                            })
                          : format(c, r)}
                      </dd>
                    </div>
                  ))}
              </dl>
              {ind.length > 0 && <CartaoIndicadores ind={ind} r={r} section={props.section} />}
              <div className="cartao-acoes">
                {props.onEdit && (
                  <button className="btn" onClick={() => props.onEdit!(r)}>
                    Editar
                  </button>
                )}
                <button className="btn perigo" onClick={() => props.onRemove(r)}>
                  Excluir
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {props.total.length > 0 && <p className="cartoes-total">Total · {props.total.join(' · ')}</p>}
    </>
  );
}

/** Detalhe de uma compra: cada produto com quantidade, embalagem, nota fiscal e valores. */
function DetalheCompra({ r }: { r: Rec }) {
  const itens = itensCompra(r);
  const cat = categoriaCompra(r);
  return (
    <div className="tabela-wrap">
      <table className="tabela-detalhe">
        <thead>
          <tr>
            <th>Produto</th>
            <th className="c">Quantidade</th>
            <th className="c">Embalagem</th>
            <th className="c">Nota fiscal</th>
            <th className="c">Lote / validade</th>
            <th className="c">Preço unitário</th>
            <th className="c">Bruto</th>
            <th className="c">Desconto</th>
            <th className="c">Líquido</th>
            <th className="c">Custo real</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i, k) => {
            const b = cat === 'Sementes' ? null : baseInsumo(i.unidade, i.kgEmb, i.tamEmb);
            const qtdBase = b ? n(i.quantidade) * b.fator : 0;
            const emb = n(i.tamEmb) > 0 ? `${fmt(n(i.tamEmb))} ${unidadeExtenso(i.unidade, n(i.tamEmb))} por ${i.unidade === 'L' || i.unidade === 'mL' ? 'galão' : 'embalagem'}` : n(i.kgEmb) > 0 ? `${fmt(n(i.kgEmb))} kg/${i.unidade}` : n(i.sementesEmb) > 0 ? `${fmt(n(i.sementesEmb), 0)} sementes por ${unidadeExtenso(i.unidade, 1)}` : '—';
            return (
              <tr key={k}>
                <td>
                  <strong>{i.produto}</strong>
                  {(i.principioAtivo || i.microrganismos || i.classificacao) && <small className="muted" style={{ display: 'block' }}>{[i.classificacao, i.principioAtivo, i.microrganismos].filter(Boolean).join(' · ')}</small>}
                </td>
                <td className="c">{qtdExtenso(n(i.quantidade), n(i.tamEmb) > 0 ? (i.unidade === 'L' || i.unidade === 'mL' ? 'galão' : 'embalagem') : i.unidade, 2)}</td>
                <td className="c">{emb}</td>
                <td className="c">{i.nota || '—'}</td>
                <td className="c">{[i.lote, i.validade ? fmtDate(i.validade) : ''].filter(Boolean).join(' · ') || '—'}</td>
                <td className="c">{money(n(i.preco))}</td>
                <td className="c">{money(n(i.quantidade) * n(i.preco))}</td>
                <td className="c">{n(i.desconto) ? money(n(i.desconto)) : '—'}</td>
                <td className="c"><strong>{money(n(i.total))}</strong></td>
                <td className="c">{b && qtdBase ? `${money(n(i.total) / qtdBase)}/${b.unidade}` : cat === 'Sementes' && n(i.sementesEmb) ? `${money(n(i.total) / ((n(i.quantidade) * n(i.sementesEmb)) / 1000))}/mil sementes` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Celular: indicadores resumidos com a opção de ver todos. */
function CartaoIndicadores({ ind, r, section }: { ind: string[]; r: Rec; section: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="cartao-ind">
      <p>{(aberto ? ind : ind.slice(0, 2)).join(' · ')}</p>
      {aberto && section === 'precos' && <DetalheCompra r={r} />}
      {(ind.length > 2 || section === 'precos') && (
        <button type="button" className="btn texto" onClick={() => setAberto(!aberto)}>
          {aberto ? 'Fechar' : section === 'precos' ? 'Ver detalhes' : 'Ver indicadores'}
        </button>
      )}
    </div>
  );
}
