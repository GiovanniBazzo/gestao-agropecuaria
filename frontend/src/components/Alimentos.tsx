// Estoque de alimentos (silagem e forragens) e produção de silagem por talhão.
import { estoqueAlimentos, silagens, qtdExtenso, fmt, money } from '@agro/shared';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

export function EstoqueAlimentos() {
  const { db } = useApp();
  const lista = estoqueAlimentos(db);
  if (!lista.length) return null;
  return (
    <Panel title="Estoque de alimentos" aside={<span className="muted small">Produção e compras menos consumo e perdas</span>}>
      <div className="tabela-wrap">
        <table>
          <thead>
            <tr>
              <th>Alimento</th>
              <th className="n">Entradas</th>
              <th className="n">Consumo</th>
              <th className="n">Perdas</th>
              <th className="n">Disponível</th>
              <th className="n">Custo médio</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((e) => (
              <tr key={e.produto} className={e.saldo < 0 ? 'negativo' : ''}>
                <td>{e.produto}</td>
                <td className="n">{qtdExtenso(e.entrada, 'kg', 0)}</td>
                <td className="n">{e.consumo ? qtdExtenso(e.consumo, 'kg', 0) : '—'}</td>
                <td className="n">
                  {e.perdas ? (
                    <>
                      {qtdExtenso(e.perdas, 'kg', 0)}
                      <small className="muted" style={{ display: 'block' }}>
                        {fmt((e.perdas / e.entrada) * 100, 1)}% · {Object.entries(e.perdasPorEtapa).map(([k, v]) => `${k} ${fmt(v, 0)}`).join(', ')}
                      </small>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="n">
                  <strong>{qtdExtenso(e.saldo, 'kg', 0)}</strong>
                </td>
                <td className="n">{e.custoKg ? `${money(e.custoKg)} por quilograma` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function ProducaoSilagem() {
  const { db, nameOf, safraFiltro } = useApp();
  const lista = silagens(db).filter((s) => safraFiltro === '*' || s.safra === safraFiltro);
  if (!lista.length) return null;
  return (
    <Panel title="Milho para silagem" aside={<span className="muted small">Matéria verde (MV) e matéria seca (MS)</span>}>
      <div className="tabela-wrap">
        <table>
          <thead>
            <tr>
              <th>Safra</th>
              <th>Talhão</th>
              <th className="n">Área (ha)</th>
              <th className="n">Produção total</th>
              <th className="n">t MV/ha</th>
              <th className="n">MS (%)</th>
              <th className="n">t MS/ha</th>
              <th className="n">Custo por hectare</th>
              <th className="n">Custo por t MV</th>
              <th className="n">Custo por t MS</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((s) => (
              <tr key={s.safra + s.talhao}>
                <td>{s.safra}</td>
                <td>{nameOf('areas', s.talhao)}</td>
                <td className="n">{fmt(s.area)}</td>
                <td className="n">{qtdExtenso(s.kgMV / 1000, 't', 1)}</td>
                <td className="n">{fmt(s.tMVha, 1)}</td>
                <td className="n">{s.ms ? fmt(s.ms, 1) : '—'}</td>
                <td className="n">{s.ms ? fmt(s.tMSha, 1) : '—'}</td>
                <td className="n">{s.custo ? money(s.custoHa) : '—'}</td>
                <td className="n">{s.custo ? money(s.custoTMV) : '—'}</td>
                <td className="n">{s.custo && s.ms ? money(s.custoTMS) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">A silagem colhida entra no estoque de alimentos como “Silagem de milho”. O consumo dos lotes e as perdas são baixados dele.</p>
    </Panel>
  );
}
