// Resumos e gráficos específicos de cada módulo, exibidos abaixo da tabela.
import { useState } from 'react';
import {
  harvestGroups,
  sementesSalvas,
  isSilagem,
  produtosAplicacao,
  talhoesAplicacao,
  categoriaCustoAplicacao,
  scHa,
  sacas,
  financeTotals,
  dieselSummary,
  automaticCosts,
  custoTotal,
  custoForragem,
  custoKgForragem,
  fmt,
  fmtDate,
  money,
  n,
  sum,
  type Rec,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { BarChart, Donut, LineChart, PALETA } from './charts.tsx';
import { Metrics, Panel, Select } from './ui.tsx';
import { SaldoInsumos } from './SaldoInsumos.tsx';
import { ChuvasPainel } from './Chuvas.tsx';
import { MonitoramentoPainel } from './Monitoramento.tsx';
import { PlanejamentoPainel } from './Planejamento.tsx';
import { UsoMaquinas } from './Operacoes.tsx';
import { EstoqueAlimentos, ProducaoSilagem } from './Alimentos.tsx';
import { FinanceiroPainel, PatrimonioResumo, ReceitasPainel, FinanciamentosPainel } from './Administracao.tsx';

const groupSum = (rows: Rec[], key: string, value: (r: Rec) => number) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r[key] || '—', (m.get(r[key] || '—') ?? 0) + value(r));
  return [...m.entries()].map(([label, v]) => ({ label, value: v })).sort((a, b) => b.value - a.value);
};

export function SectionExtras({ section, rows }: { section: string; rows: Rec[] }) {
  const { nameOf, db, safraFiltro } = useApp();
  switch (section) {
    case 'colheitas': {
      const g = harvestGroups(rows.filter((r) => !isSilagem(r.cultura)));
      if (!g.length) return <ProducaoSilagem />;
      const comPh = g.some((x) => x.ph > 0);
      // sementes salvas: entram na produtividade, mas não na produção para vender
      const semente = (x: { safra: string; talhao: string; cultura: string }) =>
        rows.filter((r) => r.safra === x.safra && r.talhao === x.talhao && (r.cultura ?? '').trim().toLowerCase() === x.cultura.trim().toLowerCase()).reduce((a, r) => a + (sementesSalvas(r)?.kg ?? 0), 0);
      const comSemente = g.some((x) => semente(x) > 0);
      return (
        <>
        <ProducaoSilagem />
        <Panel title="Produtividade por talhão e cultura">
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Talhão</th>
                  <th>Cultura</th>
                  <th className="n">Cargas</th>
                  <th className="n">Área (ha)</th>
                  <th className="n">Produção (sc)</th>
                  <th className="n">sc/ha</th>
                  <th className="n">Umidade média</th>
                  <th className="n">Impureza média</th>
                  {comPh && <th className="n">PH médio</th>}
                  {comSemente && <th className="n">Salvo para semente</th>}
                  {comSemente && <th className="n">Comercializável</th>}
                </tr>
              </thead>
              <tbody>
                {g.map((x) => (
                  <tr key={x.safra + x.talhao + x.cultura}>
                    <td>{x.safra}</td>
                    <td>{nameOf('areas', x.talhao)}</td>
                    <td>{x.cultura}</td>
                    <td className="n">{x.cargas}</td>
                    <td className="n">{fmt(x.area)}</td>
                    <td className="n">{fmt(sacas(x.kg), 1)}</td>
                    <td className="n">
                      <strong>{fmt(scHa(x), 1)}</strong>
                    </td>
                    <td className="n">{x.umidade ? fmt(x.umidade, 1) + '%' : '—'}</td>
                    <td className="n">{x.impureza ? fmt(x.impureza, 1) + '%' : '—'}</td>
                    {comPh && <td className="n">{x.ph ? fmt(x.ph, 1) : '—'}</td>}
                    {comSemente && <td className="n">{semente(x) ? `${fmt(semente(x), 0)} kg` : '—'}</td>}
                    {comSemente && <td className="n">{fmt(sacas(x.kg - semente(x)), 1)} sc</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>
            A produtividade usa a área do talhão, não a soma das cargas. Umidade e impureza são ponderadas pelo peso bruto.
          </p>
          <div style={{ marginTop: 14 }}>
            <BarChart
              title="sc/ha por talhão"
              data={g.map((x) => ({ label: `${nameOf('areas', x.talhao)} · ${x.cultura}`, value: scHa(x) }))}
              format={(v) => fmt(v, 1) + ' sc/ha'}
              color={PALETA[1]}
            />
          </div>
        </Panel>
        </>
      );
    }
    case 'financeiro':
      return <FinanceiroPainel rows={rows} />;
    case 'patrimonio':
      return <PatrimonioResumo rows={rows} />;
    case 'receitas':
      return <ReceitasPainel rows={rows} />;
    case 'financiamentos':
      return <FinanciamentosPainel rows={rows} />;
    case 'diesel':
    case 'abastecimentos': {
      const d = dieselSummary(db);
      if (!d.length) return null;
      return (
        <Panel title="Saldo de diesel por safra e tipo">
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Safra</th>
                  <th>Tipo</th>
                  <th className="n">Comprado (L)</th>
                  <th className="n">Consumido (L)</th>
                  <th className="n">Saldo (L)</th>
                  <th className="n">Preço médio</th>
                  <th className="n">Custo do consumo</th>
                </tr>
              </thead>
              <tbody>
                {d.map((x) => (
                  <tr key={x.safra + x.tipo}>
                    <td>{x.safra}</td>
                    <td>{x.tipo}</td>
                    <td className="n">{fmt(x.comprado)}</td>
                    <td className="n">{fmt(x.consumido)}</td>
                    <td className="n" style={{ color: x.saldo < 0 ? 'var(--alerta)' : undefined }}>
                      <strong>{fmt(x.saldo)}</strong>
                    </td>
                    <td className="n">{money(x.precoMedio)}/L</td>
                    <td className="n">{money(x.custoConsumo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {section === 'abastecimentos' && rows.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <BarChart title="Consumo por máquina" data={groupSum(rows, 'maquina', (r) => n(r.litros)).map((x) => ({ ...x, label: nameOf('maquinas', x.label) }))} format={(v) => fmt(v, 0) + ' L'} color={PALETA[1]} />
            </div>
          )}
        </Panel>
      );
    }
    case 'clima':
      return <ChuvasPainel />;
    case 'monitoramentos':
      return <MonitoramentoPainel rows={rows} />;
    case 'planejamentos':
      return <PlanejamentoPainel rows={rows} />;
    case 'alimentacao':
    case 'perdasAlimento':
      return <EstoqueAlimentos />;
    case 'custos': {
      const auto = automaticCosts(db).filter((r) => safraFiltro === '*' || r.safra === safraFiltro);
      const all = [...rows, ...auto];
      if (!all.length) return null;
      return (
        <>
          <div className="grade">
            <Panel title="Custo por categoria">
              <BarChart title="Custo por categoria" data={groupSum(all, 'categoria', custoTotal)} format={money} />
            </Panel>
            <Panel title="Custo por etapa">
              <BarChart title="Custo por etapa" data={groupSum(all, 'fase', custoTotal)} format={money} color={PALETA[1]} />
            </Panel>
          </div>
          {auto.length > 0 && (
            <Panel title="Custos automáticos (plantios e aplicações)">
              <p className="muted small" style={{ marginBottom: 10 }}>
                Gerados a partir de plantios e aplicações com preço. Se você lançar o mesmo custo manualmente, o automático deixa de contar.
              </p>
              <div className="tabela-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Talhão</th>
                      <th>Cultura</th>
                      <th>Produto</th>
                      <th className="n">Dose/ha</th>
                      <th className="n">Área</th>
                      <th className="n">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auto.map((r) => (
                      <tr key={r.id}>
                        <td>{fmtDate(r.data)}</td>
                        <td>{nameOf('areas', r.talhao)}</td>
                        <td>{r.cultura}</td>
                        <td>{r.produto}</td>
                        <td className="n">
                          {fmt(n(r.dose), 2)} {r.unidade}
                        </td>
                        <td className="n">{fmt(n(r.area))}</td>
                        <td className="n">{money(custoTotal(r))}</td>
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
    case 'aplicacoes':
      return rows.length ? <AplicacoesPorCultura rows={rows} /> : null;
    case 'estoque':
      return (
        <>
          <SaldoInsumos titulo="Insumos comprados (baixa automática)" />
          {rows.length > 0 && (
            <Panel title="Itens por categoria">
              <BarChart title="Itens por categoria" data={groupSum(rows, 'categoria', () => 1)} format={(v) => fmt(v, 0)} />
            </Panel>
          )}
        </>
      );
    case 'graos':
      return rows.length ? (
        <div className="grade">
          <Panel title="Sacas por situação">
            <Donut title="Sacas por situação" data={groupSum(rows, 'status', (r) => sacas(n(r.kg)))} format={(v) => fmt(v, 0) + ' sc'} />
          </Panel>
          <Panel title="Sacas por cultura">
            <BarChart title="Sacas por cultura" data={groupSum(rows, 'cultura', (r) => sacas(n(r.kg)))} format={(v) => fmt(v, 0) + ' sc'} color={PALETA[1]} />
          </Panel>
        </div>
      ) : null;
    case 'forragens':
      return rows.length ? (
        <>
        <EstoqueAlimentos />
        <Panel title="Custo das forragens">
          <Metrics
            items={[
              { label: 'Custo total', value: money(rows.reduce((a, r) => a + custoForragem(r), 0)) },
              { label: 'Quantidade', value: fmt(sum(rows, 'kg'), 0), unit: 'kg' },
              { label: 'Custo médio', value: money(rows.reduce((a, r) => a + custoForragem(r), 0) / (sum(rows, 'kg') || 1)), unit: '/kg' },
            ]}
          />
          <div style={{ marginTop: 14 }}>
            <BarChart title="R$/kg por alimento" data={rows.map((r) => ({ label: r.produto, value: custoKgForragem(r) }))} format={(v) => money(v) + '/kg'} color={PALETA[4]} />
          </div>
        </Panel>
      </>
      ) : null;
    case 'pesagens':
      return <PesagensChart rows={rows} />;
    case 'maquinas':
      if (section === 'maquinas') return <UsoMaquinas />;
    case 'operacoes':
      return section === 'operacoes' && rows.length ? (
        <Panel title="Horas por máquina">
          <BarChart title="Horas por máquina" data={groupSum(rows, 'maquina', (r) => n(r.horas)).map((x) => ({ ...x, label: nameOf('maquinas', x.label) }))} format={(v) => fmt(v, 1) + ' h'} color={PALETA[1]} />
        </Panel>
      ) : null;
    default:
      return null;
  }
}

function PesagensChart({ rows }: { rows: Rec[] }) {
  const { nameOf } = useApp();
  const animais = [...new Set(rows.map((r) => r.animal))];
  const [a, setA] = useState('');
  const sel = a || animais[0];
  if (!sel) return null;
  const pts = rows
    .filter((r) => r.animal === sel)
    .sort((x, y) => x.data.localeCompare(y.data))
    .map((r) => ({ label: fmtDate(r.data).slice(0, 5), value: n(r.peso) }));
  return (
    <Panel
      title="Evolução de peso"
      aside={
        <div style={{ minWidth: 200 }}>
          <Select label="Animal / lote" value={sel} onChange={setA} options={animais.map((x) => [x, nameOf('rebanho', x)] as [string, string])} />
        </div>
      }
    >
      <LineChart title="Evolução de peso" data={pts} format={(v) => fmt(v, 0) + ' kg'} />
    </Panel>
  );
}

/** Aplicações por safra e cultura: quantas, área, custo total e custo por hectare de cada cultura. */
function AplicacoesPorCultura({ rows }: { rows: Rec[] }) {
  const { db } = useApp();
  const areaTalhao = new Map((db.areas ?? []).map((a) => [a.id, n(a.area)]));
  const grupos = new Map<string, { safra: string; cultura: string; qtd: number; custo: number; talhoes: Set<string> }>();
  for (const r of rows) {
    const k = `${r.safra}|${(r.cultura ?? '').trim().toLowerCase()}`;
    const g = grupos.get(k) ?? { safra: r.safra ?? '', cultura: (r.cultura ?? '').trim() || 'Sem cultura', qtd: 0, custo: 0, talhoes: new Set<string>() };
    g.qtd++;
    g.custo += n(r.custo);
    for (const x of talhoesAplicacao(r)) g.talhoes.add(x.talhao);
    grupos.set(k, g);
  }
  const lista = [...grupos.values()].sort((a, b) => b.safra.localeCompare(a.safra) || a.cultura.localeCompare(b.cultura, 'pt-BR'));
  const cat = new Map<string, number>();
  for (const r of rows) for (const p of produtosAplicacao(r)) { const c = categoriaCustoAplicacao(p); cat.set(c, (cat.get(c) ?? 0) + (n(p.custo) || n(p.dose) * n(r.area) * n(p.preco))); }
  const porCategoria = [...cat].map(([label, value]) => ({ label, value })).sort((x, y) => y.value - x.value);
  return (
    <>
      <Panel title="Custos por safra e cultura">
        <div className="tabela-wrap">
          <table>
            <thead>
              <tr>
                <th>Safra</th>
                <th>Cultura</th>
                <th className="n">Aplicações</th>
                <th className="n">Área dos talhões</th>
                <th className="n">Custo total</th>
                <th className="n">Custo/ha</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((g) => {
                const area = [...g.talhoes].reduce((a, t) => a + (areaTalhao.get(t) ?? 0), 0);
                return (
                  <tr key={g.safra + g.cultura}>
                    <td>{g.safra || '—'}</td>
                    <td>{g.cultura}</td>
                    <td className="n">{g.qtd}</td>
                    <td className="n">{fmt(area)} ha</td>
                    <td className="n">{money(g.custo)}</td>
                    <td className="n">{area ? money(g.custo / area) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="grade" style={{ ['--min' as string]: '340px' }}>
        <Panel title="Custo por entrada">
          <BarChart title="Custo por entrada" data={groupSum(rows, 'tipo', (r) => n(r.custo))} format={money} />
        </Panel>
        <Panel title="Custo por categoria de produto">
          <BarChart title="Custo por categoria de produto" data={porCategoria} format={money} color={PALETA[1]} />
        </Panel>
      </div>
    </>
  );
}
