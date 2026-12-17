// Arrendamentos: talhões do contrato (com área total ou parcial) e parcelas por safra, em reais e sacas,
// com pagamentos em dinheiro ou em grãos e pagamentos antecipados.
import {
  listaJSON,
  talhaoNaSafra,
  parcelasArrendamento,
  resumoArrendamento,
  safrasArrendamento,
  situacaoParcelaArrendamento,
  formaParcela,
  inicioDaSafra,
  valorParcela,
  money,
  fmt,
  n,
  today,
  type Field,
  type Parcela,
  type Rec,
} from '@agro/shared';
import { useApp } from '../state.tsx';

export function TalhoesArrendamentoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const { rec } = props;
  const escolhidos = listaJSON(props.value);
  const todos = (db.areas ?? [])
    .filter((a) => !rec.safra || talhaoNaSafra(a, rec.safra, db.areas ?? []) || escolhidos.some((x) => x.talhao === a.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const salvar = (xs: Record<string, string>[]) => props.onChange(xs.length ? JSON.stringify(xs) : '');
  const areaDe = (id: string) => n(todos.find((a) => a.id === id)?.area);
  const total = escolhidos.reduce((a, x) => a + (n(x.area) || areaDe(x.talhao)), 0);
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">
          {props.field.label}
          <span className="obrig" aria-hidden>
            *
          </span>
        </span>
        <strong className="num">
          {escolhidos.length} talhão(ões) · {fmt(total, 2)} ha arrendados
        </strong>
      </div>
      <div className="talhoes-aplicacao">
        {todos.map((t) => {
          const x = escolhidos.find((y) => y.talhao === t.id);
          const parcial = x && n(x.area) > 0 && n(x.area) < n(t.area) - 1e-6;
          return (
            <div key={t.id} className={'talhao-op' + (x ? ' marcado' : '')}>
              <label className="talhao-op-nome">
                <input
                  type="checkbox"
                  checked={!!x}
                  onChange={(e) => salvar(e.target.checked ? [...escolhidos, { talhao: t.id!, area: String(n(t.area) || '') }] : escolhidos.filter((y) => y.talhao !== t.id))}
                />
                <span className="nome" title={t.nome}>
                  {t.nome}
                </span>
                <span className="ha">
                  {fmt(n(t.area))} ha{t.posse ? ` · ${t.posse}` : ''}
                </span>
              </label>
              {x && (
                <div className="talhao-op-area">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`Hectares arrendados em ${t.nome}`}
                    value={x.area ?? ''}
                    placeholder={fmt(n(t.area))}
                    onChange={(e) => salvar(escolhidos.map((y) => (y.talhao === t.id ? { ...y, area: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') } : y)))}
                  />
                  <span className="muted small">{parcial ? `parcial (${fmt((n(x.area) / n(t.area)) * 100, 0)}%)` : 'ha · área total'}</span>
                </div>
              )}
            </div>
          );
        })}
        {!todos.length && <p className="muted small">Nenhum talhão na safra. Cadastre os talhões primeiro.</p>}
      </div>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

const ETIQUETA: Record<string, string> = { Paga: 'ok', 'Paga antecipadamente': 'ok', Pendente: 'grao', Atrasada: 'alerta' };
const sc = (v: number) => `${fmt(v, 2)} sc`;

export function ParcelasArrendamentoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const { rec } = props;
  const ps = parcelasArrendamento({ ...rec, parcelas: props.value }, db);
  const x = resumoArrendamento(rec, db, ps);
  const safras = safrasArrendamento(rec);
  const temSacas = x.custo.sacas > 0 || x.custo.precoSaca > 0;
  const salvar = (xs: Parcela[]) => props.onChange(xs.length ? JSON.stringify(xs) : '');
  const alterar = (i: number, d: Partial<Parcela>) => salvar(ps.map((p, j) => (j === i ? { ...p, ...d } : p)));
  const antecipar = () => {
    // a próxima safra ainda com valor pendente
    const s = safras.find((s) => ps.some((p) => p.safra === s && p.situacao !== 'Paga')) ?? safras[0] ?? rec.safra;
    salvar([...ps, { n: '', avulsa: '1', safra: s, vencimento: today(), dataPagamento: today(), situacao: 'Paga', valor: '' }]);
  };
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
        {ps.length > 0 && <strong className="num">{ps.length} parcela(s)</strong>}
      </div>
      {x.custo.total > 0 && (
        <dl className="resumo-arrendamento">
          <div>
            <dt>Contratado</dt>
            <dd>{money(x.custo.total)}</dd>
            {temSacas && <dd className="sc">{sc(x.custo.sacas)}</dd>}
          </div>
          <div>
            <dt>Pago</dt>
            <dd className="positivo">{money(x.pago)}</dd>
            {temSacas && <dd className="sc">{sc(x.pagoSc)}</dd>}
            {x.pagoGraos > 0 && <dd className="sub">{money(x.pagoGraos)} em grãos</dd>}
          </div>
          <div>
            <dt>Pendente</dt>
            <dd className={x.pendente > 0 ? 'negativo' : ''}>{money(x.pendente)}</dd>
            {temSacas && <dd className="sc">{sc(x.pendenteSc)}</dd>}
          </div>
        </dl>
      )}
      {x.custo.aguardandoColheita && <p className="aviso-rascunho">% da produção: o valor fica definido depois que a colheita for registrada.</p>}
      {ps.length > 0 ? (
        <div className="tabela-wrap">
          <table className="tabela-detalhe tabela-parcelas tabela-arrendamento">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Safra de uso</th>
                <th>Vencimento</th>
                <th>Forma</th>
                <th>Valor (R$)</th>
                {temSacas && <th>Sacas</th>}
                <th>Situação</th>
                <th>Pago em</th>
                <th aria-label="Ações" />
              </tr>
            </thead>
            <tbody>
              {ps.map((p, i) => {
                const sit = situacaoParcelaArrendamento(p);
                return (
                  <tr key={p.n + i} className={sit === 'Atrasada' ? 'atrasada' : ''}>
                    <td>{p.avulsa ? <span title="Pagamento antecipado">{p.n || 'novo'}</span> : p.n}</td>
                    <td>
                      {p.avulsa ? (
                        <select aria-label={`Safra do pagamento ${p.n}`} value={p.safra} onChange={(e) => alterar(i, { safra: e.target.value })}>
                          {safras.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      ) : (
                        p.safra
                      )}
                    </td>
                    <td>
                      <input type="date" aria-label={`Vencimento da parcela ${p.n}`} value={p.vencimento} onChange={(e) => alterar(i, { vencimento: e.target.value })} />
                    </td>
                    <td>
                      <select aria-label={`Forma de pagamento da parcela ${p.n}`} value={formaParcela(rec, p)} onChange={(e) => alterar(i, { forma: e.target.value })}>
                        <option>Dinheiro</option>
                        <option>Grãos</option>
                      </select>
                    </td>
                    <td>
                      {p.avulsa ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Valor do pagamento ${p.n}`}
                          value={p.valor}
                          placeholder="R$"
                          onChange={(e) => alterar(i, { valor: e.target.value.replace(',', '.').replace(/[^\d.]/g, ''), sacas: x.custo.precoSaca > 0 ? String(Math.round((n(e.target.value.replace(',', '.')) / x.custo.precoSaca) * 100) / 100) : '' })}
                        />
                      ) : (
                        <strong>{money(valorParcela(p))}</strong>
                      )}
                    </td>
                    {temSacas && <td>{n(p.sacas) ? fmt(n(p.sacas), 2) : '—'}</td>}
                    <td>
                      <select
                        aria-label={`Situação da parcela ${p.n}`}
                        className={'etiqueta-select ' + ETIQUETA[sit]}
                        value={p.situacao}
                        onChange={(e) => alterar(i, e.target.value === 'Paga' ? { situacao: 'Paga', dataPagamento: p.dataPagamento || (p.vencimento < today() ? p.vencimento : today()) } : { situacao: 'Pendente', dataPagamento: undefined, valorPago: undefined })}
                      >
                        <option value="Pendente">{sit === 'Atrasada' ? 'Atrasada' : 'Pendente'}</option>
                        <option value="Paga">{sit === 'Paga antecipadamente' ? 'Paga antecipadamente' : 'Paga'}</option>
                      </select>
                    </td>
                    <td>
                      {p.situacao === 'Paga' ? (
                        <input type="date" aria-label={`Data de pagamento da parcela ${p.n}`} value={p.dataPagamento ?? ''} onChange={(e) => alterar(i, { dataPagamento: e.target.value })} />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {p.avulsa && (
                        <button type="button" className="btn texto perigo" onClick={() => salvar(ps.filter((_, j) => j !== i))}>
                          Remover
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">Escolha os talhões, a safra inicial, a modalidade e o primeiro vencimento para ver as parcelas.</p>
      )}
      {safras.length > 0 && (
        <div>
          <button type="button" className="btn" onClick={antecipar}>
            Registrar pagamento antecipado
          </button>
        </div>
      )}
      <small className="dica">
        Cada safra tem o seu valor, dividido entre as parcelas pendentes dela. Pago antes de 1º de julho do ano da safra de uso{safras[0] ? ` (${inicioDaSafra(safras[0]).split('-').reverse().join('/')} para ${safras[0]})` : ''} aparece como pago antecipadamente: sai do caixa na data do pagamento, mas o custo fica na safra de uso. Em grãos (entrega direta): entra no custo, mas não sai do caixa. Marcar como paga aqui ou no Financeiro dá no mesmo.
      </small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}
