// Parcelas de financiamentos e arrendamentos (vencimento, valor e pagamento) e amortizações antecipadas.
import {
  gerarParcelasFinanciamento,
  parcelasArrendamento,
  valorParcela,
  situacaoParcela,
  listaJSON,
  money,
  fmtDate,
  today,
  n,
  type Field,
  type Parcela,
  type Rec,
} from '@agro/shared';
import { useApp } from '../state.tsx';

const ROTULO_SITUACAO = { Paga: 'ok', Pendente: 'grao', Atrasada: 'alerta' } as const;

export function ParcelasEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec; section: string }) {
  const { db } = useApp();
  const { rec, section } = props;
  const fin = section === 'financiamentos';
  const salvas = listaJSON(props.value) as unknown as Parcela[];
  // arrendamento: datas e valores seguem o contrato; financiamento: geradas pelo sistema de amortização
  const ps: Parcela[] = fin ? salvas : parcelasArrendamento({ ...rec, parcelas: props.value }, db);
  const salvar = (xs: Parcela[]) => props.onChange(xs.length ? JSON.stringify(xs) : '');
  const alterar = (i: number, d: Partial<Parcela>) => salvar(ps.map((p, j) => (j === i ? { ...p, ...d } : p)));
  const podeGerar = fin && n(rec.valor) > 0 && !!rec.data && n(rec.prazo) > 0 && !!rec.periodicidade;
  const pagas = ps.filter((p) => p.situacao === 'Paga').length;
  const total = ps.reduce((a, p) => a + valorParcela(p), 0);
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
        {ps.length > 0 && (
          <strong className="num">
            {ps.length} parcela(s) · {money(total)} · {pagas} paga(s)
          </strong>
        )}
      </div>
      {fin && (
        <div className="form-acoes" style={{ marginTop: 0 }}>
          <button type="button" className="btn" disabled={!podeGerar} onClick={() => salvar(gerarParcelasFinanciamento({ ...rec, parcelas: props.value }))}>
            {ps.length ? (pagas ? 'Recalcular parcelas pendentes' : 'Gerar parcelas de novo') : 'Gerar parcelas'}
          </button>
          {!podeGerar && <small className="dica">Preencha valor, data, prazo e periodicidade.</small>}
        </div>
      )}
      {ps.length > 0 ? (
        <div className="tabela-wrap">
          <table className="tabela-detalhe tabela-parcelas">
            <thead>
              <tr>
                <th className="c">Nº</th>
                <th className="c">Vencimento</th>
                {fin && <th className="c">Amortização</th>}
                {fin && <th className="c">Juros</th>}
                {fin && <th className="c">Encargos</th>}
                <th className="c">Valor</th>
                <th className="c">Situação</th>
                <th className="c">Pago em</th>
                {fin && <th className="c">Valor pago</th>}
              </tr>
            </thead>
            <tbody>
              {ps.map((p, i) => {
                const sit = situacaoParcela(p);
                const num = (k: 'amortizacao' | 'juros' | 'encargos' | 'valorPago') => (
                  <td className="c">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min={0}
                      aria-label={`${k} da parcela ${p.n}`}
                      value={p[k] ?? ''}
                      placeholder={k === 'valorPago' ? String(valorParcela(p) || '') : ''}
                      disabled={k === 'valorPago' && p.situacao !== 'Paga'}
                      onChange={(e) => {
                        const x = { ...p, [k]: e.target.value };
                        alterar(i, k === 'valorPago' ? { valorPago: e.target.value } : { [k]: e.target.value, valor: String(Math.round(valorParcela(x) * 100) / 100) });
                      }}
                    />
                  </td>
                );
                return (
                  <tr key={i} className={sit === 'Atrasada' ? 'atrasada' : ''}>
                    <td className="c">{p.n}</td>
                    <td className="c">
                      <input type="date" aria-label={`Vencimento da parcela ${p.n}`} value={p.vencimento} onChange={(e) => alterar(i, { vencimento: e.target.value })} />
                    </td>
                    {fin && num('amortizacao')}
                    {fin && num('juros')}
                    {fin && num('encargos')}
                    <td className="c">
                      <strong>{money(valorParcela(p))}</strong>
                    </td>
                    <td className="c">
                      <select
                        aria-label={`Situação da parcela ${p.n}`}
                        className={'etiqueta-select ' + ROTULO_SITUACAO[sit]}
                        value={p.situacao}
                        onChange={(e) => alterar(i, e.target.value === 'Paga' ? { situacao: 'Paga', dataPagamento: p.dataPagamento || (p.vencimento < today() ? p.vencimento : today()) } : { situacao: 'Pendente', dataPagamento: undefined, valorPago: undefined })}
                      >
                        <option value="Pendente">{sit === 'Atrasada' ? 'Atrasada' : 'Pendente'}</option>
                        <option value="Paga">Paga</option>
                      </select>
                    </td>
                    <td className="c">
                      {p.situacao === 'Paga' ? (
                        <input type="date" aria-label={`Data de pagamento da parcela ${p.n}`} value={p.dataPagamento ?? ''} onChange={(e) => alterar(i, { dataPagamento: e.target.value })} />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    {fin && num('valorPago')}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        !fin && <p className="muted small">Informe o primeiro vencimento para ver as parcelas.</p>
      )}
      <small className="dica">
        {fin
          ? 'Mudar valor, taxa, prazo ou periodicidade gera as parcelas de novo enquanto nenhuma foi paga. Depois de pagar alguma, use “Recalcular parcelas pendentes” (por exemplo, após uma amortização antecipada).'
          : 'O valor do arrendamento é dividido igualmente entre as parcelas pendentes. Pagas em dinheiro, elas entram nas contas a pagar.'}{' '}
        Marcar a parcela como paga aqui ou no Financeiro dá no mesmo.
      </small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

export function AntecipacoesEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void }) {
  const xs = listaJSON(props.value);
  const salvar = (l: Record<string, string>[]) => props.onChange(l.length ? JSON.stringify(l) : '');
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
        {xs.length > 0 && <strong className="num">{money(xs.reduce((a, x) => a + n(x.valor), 0))}</strong>}
      </div>
      {xs.map((x, i) => (
        <div key={i} className="linha-antecipacao">
          <input type="date" aria-label="Data da amortização" value={x.data ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, data: e.target.value } : y)))} />
          <input type="number" inputMode="decimal" min={0} step="any" placeholder="Valor (R$)" aria-label="Valor da amortização" value={x.valor ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, valor: e.target.value } : y)))} />
          <input type="text" placeholder="Observação" aria-label="Observação" value={x.obs ?? ''} onChange={(e) => salvar(xs.map((y, j) => (j === i ? { ...y, obs: e.target.value } : y)))} />
          <button type="button" className="btn texto" onClick={() => salvar(xs.filter((_, j) => j !== i))}>
            Remover
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn" onClick={() => salvar([...xs, { data: today(), valor: '' }])}>
          Adicionar amortização antecipada
        </button>
      </div>
      <small className="dica">Reduz o saldo devedor e entra no financeiro como pagamento. Depois, recalcule as parcelas pendentes.</small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

export const textoParcela = (p: Parcela) => `${fmtDate(p.vencimento)} · ${money(valorParcela(p))}`;
