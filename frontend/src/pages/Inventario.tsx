// Inventário de estoque no fim do ciclo: contagem por embalagem, comparação com o sistema e ajuste ao confirmar.
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  CATEGORIAS_COMPRA,
  TIPOS_SAFRA,
  embalagensDosInsumos,
  estoqueInsumos,
  fmtDate,
  itensInventario,
  n,
  saldoNaData,
  textoSaldo,
  today,
  totaisItem,
  type ItemInventario,
  type Rec,
  type SaldoInsumo,
  type TipoSafra,
} from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { useCiclos } from '../ciclos.ts';
import { Metrics, PageHeader, Panel } from '../components/ui.tsx';
import { baixarXlsx, imprimirRelatorio, type Secao } from '../exportar.ts';

type Contagem = Partial<Pick<ItemInventario, 'fator' | 'fechadas' | 'aberta' | 'retirar' | 'retirarAvulso' | 'justificativa'>>;
const TOL = 1e-6;
const sinal = (v: number) => (v > TOL ? '+' : '');

export function Inventario() {
  const { db, farm, user, reload, toast, safraFiltro } = useApp();
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const ciclos = useCiclos();
  const inventarios = db.inventarios ?? [];
  const safraInicial = qs.get('safra') || (safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : farm.safra_ativa);
  const cicloInicial = qs.get('ciclo') || '';
  // um rascunho do mesmo ciclo continua de onde parou
  const rascunho = qs.get('id')
    ? inventarios.find((i) => i.id === qs.get('id'))
    : inventarios.find((i) => i.situacao === 'Rascunho' && i.safra === safraInicial && (i.ciclo ?? '') === cicloInicial);
  const [id, setId] = useState(rascunho?.id ?? '');
  const [cab, setCab] = useState<Rec>(() => ({
    data: rascunho?.data ?? today(),
    safra: rascunho?.safra ?? safraInicial,
    ciclo: rascunho?.ciclo ?? cicloInicial,
    responsavel: rascunho?.responsavel ?? (user.nome || ''),
    obs: rascunho?.obs ?? '',
  }));
  const [itens, setItens] = useState<Record<string, Contagem>>(() => Object.fromEntries(rascunho ? itensInventario(rascunho).map((i) => [i.chave, i]) : []));
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [soContados, setSoContados] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const confirmado = inventarios.find((i) => i.id === id)?.situacao === 'Confirmado';

  const estoque = useMemo(() => estoqueInsumos(db, id || undefined).filter((e) => e.comprado > 0), [db, id]);
  const embalagens = useMemo(() => embalagensDosInsumos(db), [db]);
  const termo = busca.trim().toLowerCase();
  const contado = (c?: Contagem) => !!c && [c.fechadas, c.aberta, c.retirar, c.retirarAvulso].some((v) => (v ?? '').trim() !== '');

  const linhas = estoque.map((e) => {
    const c = itens[e.chave] ?? {};
    const embs = embalagens.get(e.chave) ?? [];
    const fator = c.fator || String(embs.at(-1)?.fator ?? e.emb.quantidade ?? 1);
    const t = totaisItem({ ...c, fator, unidade: e.unidade, pms: String(e.pms || '') });
    const sistema = saldoNaData(e, cab.data);
    const ok = contado(c);
    return { e, c, embs, fator, t, sistema, ok, dif: ok ? t.real - sistema : 0 };
  });
  const visiveis = linhas.filter(
    (l) =>
      (!categoria || l.e.categoria === categoria) &&
      (!soContados || l.ok) &&
      (!termo || l.e.produto.toLowerCase().includes(termo) || l.e.categoria.toLowerCase().includes(termo)),
  );
  const contados = linhas.filter((l) => l.ok);
  const divergentes = contados.filter((l) => Math.abs(l.dif) > TOL);
  const semJust = divergentes.filter((l) => !(l.c.justificativa ?? '').trim());
  const categorias = CATEGORIAS_COMPRA.filter((c) => estoque.some((e) => e.categoria === c));
  const q = (e: SaldoInsumo, v: number) => textoSaldo(e, v);
  const alterar = (chave: string, k: keyof Contagem, v: string) => setItens((x) => ({ ...x, [chave]: { ...x[chave], [k]: v } }));

  function corpo(situacao: 'Rascunho' | 'Confirmado'): Rec {
    const lista = linhas
      .filter((l) => l.ok || (l.c.justificativa ?? '').trim())
      .map((l) => ({ chave: l.e.chave, fator: l.fator, fechadas: l.c.fechadas ?? '', aberta: l.c.aberta ?? '', retirar: l.c.retirar ?? '', retirarAvulso: l.c.retirarAvulso ?? '', justificativa: l.c.justificativa ?? '' }));
    return { ...cab, situacao, itens: JSON.stringify(lista) };
  }
  async function salvar(situacao: 'Rascunho' | 'Confirmado') {
    setErro('');
    if (!cab.responsavel.trim()) return setErro('Informe o responsável pela contagem.');
    if (situacao === 'Confirmado') {
      if (!contados.length) return setErro('Conte pelo menos um produto.');
      if (semJust.length) return setErro(`Justifique a diferença de ${semJust.map((l) => l.e.produto).join(', ')}.`);
      const msg =
        `Confirmar o inventário de ${fmtDate(cab.data)}?\n\n` +
        `${contados.length} produto(s) conferido(s), ${divergentes.length} com diferença.\n` +
        'Sobras entram no estoque pelo custo médio de compra e faltas saem como ajuste. Produtos não contados mantêm o saldo do sistema.';
      if (!confirm(msg)) return;
    }
    setBusy(true);
    try {
      const r = id ? await api.update(farm.id, 'inventarios', id, corpo(situacao)) : await api.create(farm.id, 'inventarios', corpo(situacao));
      setId(r.id!);
      if (situacao === 'Confirmado' && cab.ciclo) await ciclos.conferido(cab.safra, cab.ciclo as TipoSafra, cab.data, r.id!);
      await reload();
      toast(situacao === 'Confirmado' ? 'Inventário confirmado: estoque ajustado.' : 'Rascunho do inventário salvo.');
    } catch (e) {
      setErro(e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  const titulo = `Inventário de estoque${cab.ciclo ? ` · ${cab.ciclo}` : ''} ${cab.safra}`;
  const secoes = (): Secao[] => [
    {
      titulo: 'Contagem',
      colunas: [
        { titulo: 'Produto' },
        { titulo: 'Categoria' },
        { titulo: 'Na propriedade', centro: true },
        { titulo: 'A retirar', centro: true },
        { titulo: 'Real', centro: true },
        { titulo: 'Sistema', centro: true },
        { titulo: 'Diferença', centro: true },
        { titulo: 'Justificativa' },
      ],
      linhas: contados.map((l) => [l.e.produto, l.e.categoria, q(l.e, l.t.fisico), q(l.e, l.t.retirar), q(l.e, l.t.real), q(l.e, l.sistema), sinal(l.dif) + q(l.e, l.dif), l.c.justificativa ?? '']),
      vazio: 'Nenhum produto contado.',
    },
  ];
  const info = `Data da contagem ${fmtDate(cab.data)} · Responsável ${cab.responsavel || '—'}${confirmado ? ' · Confirmado' : ' · Rascunho'}`;

  return (
    <>
      <PageHeader
        title="Inventário de estoque"
        desc="Conte as embalagens fechadas, o restante das abertas e o que ainda está para retirar na cooperativa ou revenda. O sistema calcula o estoque real e compara com o saldo registrado."
        sector="estoque"
        actions={
          <>
            <button className="btn" onClick={() => imprimirRelatorio(titulo, info, secoes())}>
              PDF
            </button>
            <button className="btn" onClick={() => baixarXlsx(titulo, secoes())}>
              Excel
            </button>
          </>
        }
      />
      <Panel title="Identificação">
        <div className="campos">
          <label className="campo">
            <span>Data da contagem</span>
            <input type="date" value={cab.data} onChange={(e) => setCab({ ...cab, data: e.target.value })} />
          </label>
          <label className="campo">
            <span>Safra</span>
            <select value={cab.safra} onChange={(e) => setCab({ ...cab, safra: e.target.value })}>
              {[...farm.safras].reverse().map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Ciclo</span>
            <select value={cab.ciclo} onChange={(e) => setCab({ ...cab, ciclo: e.target.value })}>
              <option value="">Todos os ciclos</option>
              {TIPOS_SAFRA.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Responsável</span>
            <input value={cab.responsavel} onChange={(e) => setCab({ ...cab, responsavel: e.target.value })} />
          </label>
          <label className="campo">
            <span>Observações</span>
            <input value={cab.obs} onChange={(e) => setCab({ ...cab, obs: e.target.value })} />
          </label>
        </div>
        <Metrics
          items={[
            { label: 'Produtos em estoque', value: String(estoque.length) },
            { label: 'Conferidos', value: String(contados.length) },
            { label: 'Com diferença', value: String(divergentes.length), tone: divergentes.length ? 'negativo' : undefined },
            { label: 'Situação', value: confirmado ? 'Confirmado' : id ? 'Rascunho salvo' : 'Novo' },
          ]}
        />
      </Panel>

      <Panel
        title="Contagem"
        aside={
          <span className="muted small">
            Real = fechadas × embalagem + restante aberto + a retirar. Produtos não contados mantêm o saldo do sistema.
          </span>
        }
      >
        <div className="campos no-print">
          <label className="campo">
            <span>Buscar produto</span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou categoria" />
          </label>
          <label className="campo">
            <span>Categoria</span>
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="campo-check no-print">
          <input type="checkbox" checked={soContados} onChange={(e) => setSoContados(e.target.checked)} />
          Mostrar só os conferidos
        </label>
        <div className="tabela-wrap">
          <table className="tabela-inventario">
            <thead>
              <tr>
                <th>Produto</th>
                <th>Embalagem</th>
                <th>Fechadas (propriedade)</th>
                <th>Restante aberto</th>
                <th>A retirar (cooperativa)</th>
                <th>Real</th>
                <th>Sistema</th>
                <th>Diferença</th>
                <th>Justificativa</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => {
                const unAberta = l.e.unidade === 'sementes' ? 'kg' : l.e.unidade;
                return (
                  <tr key={l.e.chave} className={Math.abs(l.dif) > TOL ? 'divergente' : ''}>
                    <td>
                      <strong>{l.e.produto}</strong>
                      <div className="muted small">{l.e.categoria}</div>
                    </td>
                    <td>
                      {l.embs.length > 1 ? (
                        <select aria-label={`Embalagem de ${l.e.produto}`} value={l.fator} onChange={(ev) => alterar(l.e.chave, 'fator', ev.target.value)}>
                          {l.embs.map((em) => (
                            <option key={em.fator} value={em.fator}>
                              {em.rotulo}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="small">{l.embs[0]?.rotulo ?? l.e.unidade}</span>
                      )}
                    </td>
                    <td>
                      <input type="number" min="0" step="1" inputMode="numeric" aria-label={`Embalagens fechadas de ${l.e.produto}`} value={l.c.fechadas ?? ''} onChange={(ev) => alterar(l.e.chave, 'fechadas', ev.target.value)} />
                    </td>
                    <td>
                      <input type="number" min="0" step="any" inputMode="decimal" placeholder={unAberta} aria-label={`Restante aberto de ${l.e.produto} (${unAberta})`} value={l.c.aberta ?? ''} onChange={(ev) => alterar(l.e.chave, 'aberta', ev.target.value)} />
                    </td>
                    <td>
                      <input type="number" min="0" step="1" inputMode="numeric" aria-label={`Embalagens a retirar de ${l.e.produto}`} value={l.c.retirar ?? ''} onChange={(ev) => alterar(l.e.chave, 'retirar', ev.target.value)} />
                    </td>
                    <td>{l.ok ? <strong>{q(l.e, l.t.real)}</strong> : <span className="muted">—</span>}</td>
                    <td>{q(l.e, l.sistema)}</td>
                    <td className={l.dif > TOL ? 'dif-pos' : l.dif < -TOL ? 'dif-neg' : ''}>{l.ok ? (Math.abs(l.dif) > TOL ? sinal(l.dif) + q(l.e, l.dif) : 'Confere') : '—'}</td>
                    <td className="justificativa">
                      {Math.abs(l.dif) > TOL && (
                        <input
                          aria-label={`Justificativa de ${l.e.produto}`}
                          placeholder="Obrigatória"
                          value={l.c.justificativa ?? ''}
                          onChange={(ev) => alterar(l.e.chave, 'justificativa', ev.target.value)}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
              {!visiveis.length && (
                <tr>
                  <td colSpan={9} className="muted">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="form-acoes">
          <button className="btn" disabled={busy} onClick={() => salvar('Rascunho')}>
            {busy ? 'Salvando…' : 'Salvar rascunho'}
          </button>
          <button className="btn primario" disabled={busy} onClick={() => salvar('Confirmado')}>
            {confirmado ? 'Salvar e manter confirmado' : 'Confirmar inventário'}
          </button>
          {erro && (
            <span className="form-erro" role="alert">
              {erro}
            </span>
          )}
        </div>
        <p className="muted small">
          Sementes: o restante aberto é informado em kg e convertido pelo PMS. A contagem considera compras, plantios e aplicações registrados até a data, inclusive os da safra nova.
        </p>
      </Panel>

      <Panel title="Histórico de inventários">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Safra</th>
                <th>Ciclo</th>
                <th>Responsável</th>
                <th className="n">Produtos</th>
                <th className="n">Com diferença</th>
                <th>Situação</th>
                <th className="acoes" />
              </tr>
            </thead>
            <tbody>
              {[...inventarios]
                .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))
                .map((i) => {
                  const it = itensInventario(i);
                  return (
                    <tr key={i.id}>
                      <td>{fmtDate(i.data)}</td>
                      <td>{i.safra}</td>
                      <td>{i.ciclo || 'Todos'}</td>
                      <td>{i.responsavel}</td>
                      <td className="n">{it.filter((x) => x.contado === 'Sim').length}</td>
                      <td className="n">{it.filter((x) => x.contado === 'Sim' && Math.abs(n(x.diferenca)) > TOL).length}</td>
                      <td>
                        <span className={'etiqueta ' + (i.situacao === 'Confirmado' ? 'ok' : 'alerta')}>{i.situacao}</span>
                      </td>
                      <td className="acoes">
                        <button
                          className="btn texto"
                          onClick={() => {
                            nav(`/inventario?id=${i.id}`);
                            setId(i.id!);
                            setCab({ data: i.data ?? today(), safra: i.safra ?? '', ciclo: i.ciclo ?? '', responsavel: i.responsavel ?? '', obs: i.obs ?? '' });
                            setItens(Object.fromEntries(it.map((x) => [x.chave, x])));
                          }}
                        >
                          Abrir
                        </button>
                      </td>
                    </tr>
                  );
                })}
              {!inventarios.length && (
                <tr>
                  <td colSpan={8} className="muted">
                    Nenhum inventário registrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
