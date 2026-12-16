// Máquinas e diesel das operações (plantio, aplicação, colheita), plano de tanques e histórico de uso das máquinas.
import { Link } from 'react-router';
import {
  MAQUINAS_MOTORIZADAS,
  listaJSON,
  dieselOperacao,
  precoDiesel,
  planoTanques,
  produtosAplicacao,
  pulverizacao,
  usosDeMaquinas,
  unidadeExtenso,
  qtdExtenso,
  fmt,
  fmtDate,
  money,
  n,
  type Field,
  type Rec,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

export function MaquinasEditor(props: { field: Field; value: string; error?: string; onChange: (v: string) => void; rec: Rec }) {
  const { db } = useApp();
  const linhas = listaJSON(props.value);
  const lista = linhas.length ? linhas : [];
  const salvar = (xs: Record<string, string>[]) => props.onChange(xs.length ? JSON.stringify(xs) : '');
  const maquinas = [...(db.maquinas ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const motor = maquinas.filter((m) => MAQUINAS_MOTORIZADAS.includes(m.tipo));
  const implementos = maquinas.filter((m) => !MAQUINAS_MOTORIZADAS.includes(m.tipo));
  const d = dieselOperacao(db, { ...props.rec, maquinasOp: props.value });
  const mudar = (i: number, patch: Record<string, string>) => salvar(lista.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className={'campo largo linhas' + (props.error ? ' erro' : '')}>
      <div className="linhas-topo">
        <span className="linhas-titulo">{props.field.label}</span>
      </div>
      {!maquinas.length && (
        <p className="muted small" style={{ margin: 0 }}>
          Nenhuma máquina cadastrada. <Link to="/m/maquinas">Cadastre tratores, pulverizadores, colheitadeiras e implementos</Link>.
        </p>
      )}
      {lista.map((l, i) => {
        const preco = precoDiesel(db, props.rec.safra, l.tipoDiesel || 'S10');
        return (
          <div className="linha-insumo" key={i}>
            <div className="linha-campos">
              <label className="mini largo">
                <span>Máquina (trator, colheitadeira, autopropelido…)</span>
                <select aria-label={`Máquina ${i + 1}`} value={l.maquina ?? ''} onChange={(e) => mudar(i, { maquina: e.target.value })}>
                  <option value="">Selecione</option>
                  {motor.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} · {m.tipo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini largo">
                <span>Implemento (pulverizador, plantadeira…)</span>
                <select aria-label={`Implemento ${i + 1}`} value={l.implemento ?? ''} onChange={(e) => mudar(i, { implemento: e.target.value })}>
                  <option value="">Nenhum</option>
                  {implementos.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} · {m.tipo}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mini">
                <span>Diesel consumido (L)</span>
                <input aria-label={`Diesel da máquina ${i + 1}`} type="number" inputMode="decimal" min={0} step="any" value={l.litros ?? ''} onChange={(e) => mudar(i, { litros: e.target.value })} />
              </label>
              <label className="mini">
                <span>Tipo de diesel</span>
                <select aria-label={`Tipo de diesel ${i + 1}`} value={l.tipoDiesel || 'S10'} onChange={(e) => mudar(i, { tipoDiesel: e.target.value })}>
                  <option>S10</option>
                  <option>S500</option>
                  <option>Outro</option>
                </select>
              </label>
              <button type="button" className="btn texto" onClick={() => salvar(lista.filter((_, j) => j !== i))}>
                Remover
              </button>
            </div>
            {n(l.litros) > 0 && (
              <p className="item-resumo">
                {preco ? `${money(preco)} por litro (média das compras de diesel) · ${money(n(l.litros) * preco)}` : 'Sem compra de diesel registrada: cadastre em Diesel para calcular o custo.'}
              </p>
            )}
          </div>
        );
      })}
      <div className="linhas-rodape">
        <button type="button" className="btn" onClick={() => salvar([...lista, { maquina: '', implemento: '', litros: '', tipoDiesel: 'S10' }])}>
          {lista.length ? 'Adicionar outra máquina' : 'Adicionar máquina'}
        </button>
        {d.litros > 0 && (
          <strong className="num">
            {qtdExtenso(d.litros, 'L', 1)} · {d.area ? `${fmt(d.litrosHa, 2)} L/ha · ` : ''}combustível {money(d.custo)}
            {d.area ? ` · ${money(d.custoHa)} por hectare` : ''}
          </strong>
        )}
      </div>
      <small className="dica">O diesel é lançado só na máquina com motor (trator ou autopropelido); o implemento puxado não conta de novo. O consumo sai do estoque de diesel e o custo vai para o talhão.</small>
      {props.error && <small className="msg">{props.error}</small>}
    </div>
  );
}

/** Aplicação: tanques necessários, último tanque parcial e quantidade de cada produto. */
export function PlanoTanquesPainel({ r }: { r: Rec }) {
  if (!pulverizacao(r)) return null;
  const pl = planoTanques(r);
  if (!pl || !n(r.area)) return null;
  const ps = produtosAplicacao(r).filter((p) => n(p.dose) > 0);
  return (
    <div className="form-calculos plano-tanques">
      <strong>Plano de tanques</strong>
      <span>
        {fmt(pl.haPorTanque, 2)} ha por tanque · {pl.tanques} {pl.tanques === 1 ? 'tanque' : 'tanques'} para {fmt(n(r.area), 2)} ha ({pl.cheios} cheio{pl.cheios === 1 ? '' : 's'}
        {pl.ultimoHa ? ` + 1 parcial de ${fmt(pl.ultimoCalda, 0)} L para ${fmt(pl.ultimoHa, 2)} ha` : ''}) · calda total {fmt(pl.caldaTotal, 0)} L
      </span>
      {ps.length > 0 && (
        <div className="tabela-wrap">
        <table className="tabela-detalhe">
          <thead>
            <tr>
              <th>Produto</th>
              <th className="c">Dose por hectare</th>
              <th className="c">Por tanque cheio</th>
              {pl.ultimoHa > 0 && <th className="c">Último tanque</th>}
              <th className="c">Total</th>
            </tr>
          </thead>
          <tbody>
            {ps.map((p, i) => (
              <tr key={i}>
                <td>{p.produto}</td>
                <td className="c">{qtdExtenso(n(p.dose), p.unidade, 3)}</td>
                <td className="c">{qtdExtenso(n(p.dose) * pl.haPorTanque, p.unidade, 2)}</td>
                {pl.ultimoHa > 0 && <td className="c">{qtdExtenso(n(p.dose) * pl.ultimoHa, p.unidade, 2)}</td>}
                <td className="c">{qtdExtenso(n(p.dose) * n(r.area), p.unidade, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      <small className="muted">Unidades: {[...new Set(ps.map((p) => unidadeExtenso(p.unidade)))].join(', ') || '—'}.</small>
    </div>
  );
}

/** Histórico de uso das máquinas nas operações (com o diesel). */
export function UsoMaquinas() {
  const { db, nameOf } = useApp();
  const usos = usosDeMaquinas(db);
  if (!usos.length) return null;
  const porMaq = new Map<string, number>();
  for (const u of usos) porMaq.set(u.maquina, (porMaq.get(u.maquina) ?? 0) + u.litros);
  return (
    <Panel title="Uso nas operações e consumo de diesel">
      <ul className="lista-simples small">
        {[...porMaq].map(([m, l]) => (
          <li key={m}>
            <strong>{nameOf('maquinas', m)}</strong>: {fmt(l, 1)} L em {usos.filter((u) => u.maquina === m).length} operação(ões)
          </li>
        ))}
      </ul>
      <div className="tabela-wrap">
        <table className="tabela-detalhe">
          <thead>
            <tr>
              <th className="c">Data</th>
              <th>Máquina</th>
              <th>Implemento</th>
              <th>Operação</th>
              <th>Talhão</th>
              <th className="c">Diesel</th>
            </tr>
          </thead>
          <tbody>
            {usos.slice(0, 100).map((u, i) => (
              <tr key={i}>
                <td className="c">{fmtDate(u.data)}</td>
                <td>{nameOf('maquinas', u.maquina)}</td>
                <td>{u.implemento ? nameOf('maquinas', u.implemento) : '—'}</td>
                <td>
                  <Link to={`/m/${u.secao}`}>{u.operacao}</Link>
                </td>
                <td>{nameOf('areas', u.talhao)}</td>
                <td className="c">{u.litros ? `${fmt(u.litros, 1)} L` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
