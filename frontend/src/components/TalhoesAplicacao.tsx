// Talhões de uma aplicação: vários talhões no mesmo registro, cada um com área total ou parcial.
// Os mesmos produtos e doses valem para todos; mostra a quantidade de cada produto por talhão.
import { listaJSON, produtosAplicacao, talhaoNaSafra, qtdExtenso, money, fmt, n, type Field, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';

export function TalhoesAplicacaoEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const { rec } = props;
  const escolhidos = listaJSON(props.value);
  const todos = (db.areas ?? []).filter((a) => !rec.safra || talhaoNaSafra(a, rec.safra, db.areas ?? []) || escolhidos.some((x) => x.talhao === a.id)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const salvar = (xs: Record<string, string>[]) => props.onChange(xs.length ? JSON.stringify(xs) : '');
  const marcado = (id: string) => escolhidos.find((x) => x.talhao === id);
  const areaDe = (id: string) => n(todos.find((a) => a.id === id)?.area);
  const areaEf = (x: Record<string, string>) => (x.abrangencia === 'Área parcial' ? n(x.area) : areaDe(x.talhao));
  const total = escolhidos.reduce((a, x) => a + areaEf(x), 0);
  const produtos = produtosAplicacao(rec).filter((p) => p.produto && n(p.dose) > 0);
  const custoTotal = produtos.reduce((a, p) => a + n(p.dose) * total * n(p.preco), 0);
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
          {escolhidos.length} talhão(ões) · {fmt(total, 2)} ha
        </strong>
      </div>
      <div className="talhoes-aplicacao">
        {todos.map((t) => {
          const x = marcado(t.id!);
          return (
            <div key={t.id} className={'talhao-op' + (x ? ' marcado' : '')}>
              <label className="talhao-op-nome">
                <input
                  type="checkbox"
                  checked={!!x}
                  onChange={(e) => salvar(e.target.checked ? [...escolhidos, { talhao: t.id!, abrangencia: 'Área total', area: '' }] : escolhidos.filter((y) => y.talhao !== t.id))}
                />
                <span className="nome" title={t.nome}>
                  {t.nome}
                </span>
                <span className="ha">{fmt(n(t.area))} ha</span>
              </label>
              {x && (
                <div className="talhao-op-area">
                  <select aria-label={`Abrangência em ${t.nome}`} value={x.abrangencia || 'Área total'} onChange={(e) => salvar(escolhidos.map((y) => (y.talhao === t.id ? { ...y, abrangencia: e.target.value } : y)))}>
                    <option>Área total</option>
                    <option>Área parcial</option>
                  </select>
                  {x.abrangencia === 'Área parcial' && (
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      aria-label={`Hectares aplicados em ${t.nome}`}
                      placeholder="ha aplicados"
                      value={x.area ?? ''}
                      onChange={(e) => salvar(escolhidos.map((y) => (y.talhao === t.id ? { ...y, area: e.target.value } : y)))}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!todos.length && <p className="muted small">Nenhum talhão na safra. Importe os talhões em Talhões ou em Safras.</p>}
      </div>
      {escolhidos.length > 0 && produtos.length > 0 && (
        <div className="tabela-wrap">
          <table className="tabela-detalhe">
            <thead>
              <tr>
                <th>Talhão</th>
                <th className="c">Área aplicada</th>
                {produtos.map((p, i) => (
                  <th key={i} className="c">
                    {p.produto}
                  </th>
                ))}
                <th className="c">Custo</th>
              </tr>
            </thead>
            <tbody>
              {escolhidos.map((x) => (
                <tr key={x.talhao}>
                  <td>{todos.find((t) => t.id === x.talhao)?.nome}</td>
                  <td className="c">{fmt(areaEf(x), 2)} ha</td>
                  {produtos.map((p, i) => (
                    <td key={i} className="c">
                      {qtdExtenso(n(p.dose) * areaEf(x), p.unidade, 2)}
                    </td>
                  ))}
                  <td className="c">{custoTotal ? money((custoTotal * areaEf(x)) / (total || 1)) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <th className="c">{fmt(total, 2)} ha</th>
                {produtos.map((p, i) => (
                  <th key={i} className="c">
                    {qtdExtenso(n(p.dose) * total, p.unidade, 2)}
                  </th>
                ))}
                <th className="c">{custoTotal ? money(custoTotal) : '—'}</th>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <small className="dica">Os mesmos produtos e doses valem para todos os talhões marcados. O estoque é baixado uma vez, pelo total, e o custo é dividido pela área aplicada em cada talhão.</small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}
