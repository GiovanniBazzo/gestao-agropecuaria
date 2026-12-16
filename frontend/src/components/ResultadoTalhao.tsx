// Custos e resultado financeiro do talhão por safra e cultura: produção, vendas, receita e lucro.
import { useState } from 'react';
import { fmt, money, type ResultadoTalhao, type SituacaoResultado } from '@agro/shared';
import { Metrics, Panel, Tabs } from './ui.tsx';

const EXPLICA: Record<SituacaoResultado, string> = {
  Estimado: 'Sem colheita registrada: custos até agora e a produtividade necessária para cobri-los.',
  Parcial: 'Há sacas ainda não entregues (contratadas ou armazenadas). A receita delas é prevista e o lucro ainda pode mudar.',
  Definitivo: 'Toda a produção comercializável foi entregue: receita realizada.',
};
const TOM: Record<SituacaoResultado, string> = { Estimado: 'grao', Parcial: 'grao', Definitivo: 'ok' };
const sinal = (v: number) => (v >= 0 ? 'positivo' : 'negativo');

export function ResultadoFinanceiroTalhao({ resultados, safraInicial }: { resultados: ResultadoTalhao[]; safraInicial?: string }) {
  const safras = [...new Set(resultados.map((r) => r.safra))];
  const [safra, setSafra] = useState(safraInicial && safras.includes(safraInicial) ? safraInicial : safras[0]);
  if (!resultados.length)
    return (
      <Panel title="Resultado financeiro">
        <p className="muted small">Sem plantios, custos ou colheitas neste talhão ainda.</p>
      </Panel>
    );
  const daSafra = resultados.filter((r) => r.safra === safra);
  return (
    <>
      <h2 className="secao-titulo">Custos e resultado financeiro</h2>
      {safras.length > 1 && <Tabs label="Safra" value={safra} onChange={setSafra} options={safras.map((s) => [s, s])} />}
      {daSafra.map((r) => (
        <Panel
          key={r.cultura}
          title={`${r.cultura} · safra ${r.safra}`}
          aside={
            <span className={'etiqueta ' + TOM[r.situacao]} title={EXPLICA[r.situacao]}>
              Resultado {r.situacao.toLowerCase()}
            </span>
          }
        >
          <p className="muted small" style={{ marginTop: 0 }}>
            {EXPLICA[r.situacao]}
          </p>
          <h3 className="subtitulo">Produção e comercialização</h3>
          <Metrics
            colunas={3}
            items={[
              { label: 'Sacas colhidas', value: fmt(r.sacasColhidas, 1), unit: 'sc', sub: r.sacasSementes ? `${fmt(r.sacasSementes, 1)} sc salvas para semente` : undefined },
              { label: 'Produtividade média', value: r.colhido ? fmt(r.scHa, 1) : '—', unit: r.colhido ? 'sc/ha' : '', sub: `${fmt(r.area)} ha` },
              { label: 'Sacas entregues', value: fmt(r.sacasEntregues, 1), unit: 'sc', sub: 'receita realizada' },
              { label: 'Contratadas a entregar', value: fmt(r.sacasContratadas, 1), unit: 'sc' },
              { label: 'Armazenadas / sem venda', value: fmt(r.sacasArmazenadas, 1), unit: 'sc' },
              {
                label: 'Valor da saca',
                value: r.precoMedio || r.precoEstimado ? money(r.precoMedio || r.precoEstimado) : '—',
                sub: r.precoFonte === 'vendas' ? 'preço médio ponderado das vendas' : r.precoFonte === 'referência' ? 'preço de referência (Resultados)' : 'informe em Grãos ou Resultados',
              },
            ]}
          />
          <h3 className="subtitulo">Custos</h3>
          <Metrics
            colunas={3}
            items={[
              { label: 'Custo total na safra', value: money(r.custo) },
              { label: 'Custo por hectare', value: money(r.custoHa) },
              { label: 'Custos operacionais', value: money(r.custoOperacional) },
              { label: 'Arrendamento', value: r.custoArrendamento ? money(r.custoArrendamento) : '—', sub: r.custoArrendamento && r.area ? `${money(r.custoArrendamento / r.area)} por ha` : undefined },
              { label: 'Custo por saca', value: r.custoSaca ? money(r.custoSaca) : '—' },
              { label: 'Produtividade para cobrir os custos', value: r.scHaNecessaria ? fmt(r.scHaNecessaria, 1) : '—', unit: r.scHaNecessaria ? 'sc/ha' : '' },
            ]}
          />
          <h3 className="subtitulo">Resultado</h3>
          <Metrics
            colunas={3}
            items={[
              { label: 'Receita realizada', value: money(r.receitaRealizada) },
              { label: 'Receita prevista', value: money(r.receitaContratada + r.receitaEstimada), sub: r.receitaContratada ? `${money(r.receitaContratada)} contratada` : undefined },
              { label: 'Receita total', value: r.receita ? money(r.receita) : '—' },
              { label: r.lucro >= 0 ? 'Lucro total' : 'Prejuízo total', value: r.colhido ? money(r.lucro) : '—', tone: r.colhido ? sinal(r.lucro) : undefined },
              { label: r.lucroHa >= 0 ? 'Lucro por hectare' : 'Prejuízo por hectare', value: r.colhido ? money(r.lucroHa) : '—', tone: r.colhido ? sinal(r.lucroHa) : undefined },
              { label: 'Margem', value: r.margem === null ? '—' : `${fmt(r.margem, 1)}%`, tone: r.margem === null ? undefined : sinal(r.margem) },
            ]}
          />
          {r.porCategoria.length > 0 && (
            <details className="detalhe-custos">
              <summary>Detalhamento dos custos por categoria</summary>
              <div className="tabela-wrap">
                <table className="tabela-detalhe">
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th className="c">Valor</th>
                      <th className="c">Por hectare</th>
                      <th className="c">Por saca</th>
                      <th className="c">% do custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porCategoria.map((c) => (
                      <tr key={c.categoria}>
                        <td>{c.categoria}</td>
                        <td className="c">{money(c.valor)}</td>
                        <td className="c">{r.area ? money(c.valor / r.area) : '—'}</td>
                        <td className="c">{r.sacasColhidas ? money(c.valor / r.sacasColhidas) : '—'}</td>
                        <td className="c">{r.custo ? fmt((c.valor / r.custo) * 100, 1) + '%' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="c">{money(r.custo)}</th>
                      <th className="c">{money(r.custoHa)}</th>
                      <th className="c">{r.custoSaca ? money(r.custoSaca) : '—'}</th>
                      <th className="c">100%</th>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </details>
          )}
        </Panel>
      ))}
      {resultados.length > 1 && (
        <Panel title="Histórico por safra">
          <div className="tabela-wrap">
            <table className="tabela-detalhe">
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Cultura</th>
                  <th className="c">Situação</th>
                  <th className="c">sc/ha</th>
                  <th className="c">Custo/ha</th>
                  <th className="c">Custo/saca</th>
                  <th className="c">Receita</th>
                  <th className="c">Lucro/ha</th>
                  <th className="c">Lucro total</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((r) => (
                  <tr key={r.safra + r.cultura}>
                    <td>{r.safra}</td>
                    <td>{r.cultura}</td>
                    <td className="c">
                      <span className={'etiqueta ' + TOM[r.situacao]}>{r.situacao}</span>
                    </td>
                    <td className="c">{r.colhido ? fmt(r.scHa, 1) : '—'}</td>
                    <td className="c">{money(r.custoHa)}</td>
                    <td className="c">{r.custoSaca ? money(r.custoSaca) : '—'}</td>
                    <td className="c">{r.receita ? money(r.receita) : '—'}</td>
                    <td className={'c ' + (r.colhido ? sinal(r.lucroHa) + '-txt' : '')}>{r.colhido ? money(r.lucroHa) : '—'}</td>
                    <td className={'c ' + (r.colhido ? sinal(r.lucro) + '-txt' : '')}>
                      <strong>{r.colhido ? money(r.lucro) : '—'}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
