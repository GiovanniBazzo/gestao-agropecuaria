// Evolução das ocorrências do monitoramento: por talhão e ocorrência, ao longo das vistorias.
import { useState } from 'react';
import { fmt, fmtDate, n, today, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { Metrics, Panel, Select } from './ui.tsx';
import { ColunasChart } from './charts.tsx';

/** Valor que mede a ocorrência: contagem de insetos, severidade, incidência ou intensidade (1 a 3). */
export function medidaMonitoramento(r: Rec): { valor: number | null; unidade: string } {
  if (r.categoria === 'Pragas' && r.contagem !== undefined && r.contagem !== '') return { valor: n(r.contagem), unidade: `insetos/${r.unidadeContagem || 'amostra'}` };
  if (r.severidade) return { valor: n(r.severidade), unidade: '% severidade' };
  if (r.incidencia) return { valor: n(r.incidencia), unidade: '% incidência' };
  if (r.intensidade) return { valor: { Baixa: 1, Média: 2, Alta: 3 }[r.intensidade] ?? null, unidade: 'intensidade (1 baixa · 3 alta)' };
  return { valor: null, unidade: '' };
}

export function MonitoramentoPainel({ rows }: { rows: Rec[] }) {
  const { nameOf } = useApp();
  const chaves = [...new Set(rows.map((r) => `${r.talhao}|${r.ocorrencia}`))];
  const [sel, setSel] = useState('');
  const atual = chaves.includes(sel) ? sel : (chaves[0] ?? '');
  if (!rows.length) return null;
  const hoje = today();
  const proximos = rows.filter((r) => r.proximo && r.proximo >= hoje).sort((a, b) => a.proximo.localeCompare(b.proximo));
  const atrasados = rows.filter((r) => r.proximo && r.proximo < hoje && !rows.some((x) => x.talhao === r.talhao && x.ocorrencia === r.ocorrencia && x.data > r.data));
  const acima = rows.filter((r) => r.nivel === 'Acima do nível de dano');
  const [talhao, ocorrencia] = atual.split('|');
  const serie = rows.filter((r) => r.talhao === talhao && r.ocorrencia === ocorrencia).sort((a, b) => a.data.localeCompare(b.data));
  const un = serie.map((r) => medidaMonitoramento(r).unidade).find(Boolean) ?? '';
  // última vistoria de cada talhão e ocorrência
  const ultimas = chaves
    .map((k) => rows.filter((r) => `${r.talhao}|${r.ocorrencia}` === k).sort((a, b) => b.data.localeCompare(a.data))[0])
    .sort((a, b) => b.data.localeCompare(a.data));
  return (
    <>
      <Metrics
        items={[
          { label: 'Vistorias', value: String(rows.length) },
          { label: 'Acima do nível de dano', value: String(acima.length), tone: acima.length ? 'negativo' : undefined },
          { label: 'Próximas vistorias', value: String(proximos.length), sub: proximos[0] ? `${fmtDate(proximos[0].proximo)} · ${nameOf('areas', proximos[0].talhao)}` : undefined },
          { label: 'Vistorias atrasadas', value: String(atrasados.length), tone: atrasados.length ? 'negativo' : undefined },
        ]}
      />
      <Panel title="Evolução da ocorrência" aside={<Select label="Talhão e ocorrência" value={atual} onChange={setSel} options={chaves.map((k) => [k, `${nameOf('areas', k.split('|')[0])} · ${k.split('|')[1]}`] as [string, string])} />}>
        {un ? (
          <ColunasChart title={`${ocorrencia} em ${nameOf('areas', talhao)}`} unidade={un} linha cor="#8A4B2A" legenda={`${ocorrencia} (${un})`} data={serie.map((r) => ({ label: fmtDate(r.data), value: medidaMonitoramento(r).valor, detalhe: [r.estadio, r.nivel].filter(Boolean).join(' · ') }))} />
        ) : (
          <p className="muted small">Informe contagem, incidência, severidade ou intensidade para acompanhar a evolução.</p>
        )}
      </Panel>
      <Panel title="Situação atual por talhão">
        <div className="tabela-wrap">
          <table className="tabela-centro">
            <thead>
              <tr>
                <th>Talhão</th>
                <th>Ocorrência</th>
                <th>Última vistoria</th>
                <th>Estádio</th>
                <th>Medida</th>
                <th>Situação</th>
                <th>Recomendação</th>
                <th>Próxima</th>
              </tr>
            </thead>
            <tbody>
              {ultimas.map((r) => {
                const m = medidaMonitoramento(r);
                return (
                  <tr key={r.id} className={r.nivel === 'Acima do nível de dano' ? 'negativo' : ''}>
                    <td>{nameOf('areas', r.talhao)}</td>
                    <td>
                      {r.ocorrencia}
                      <div className="muted small">{r.categoria}</div>
                    </td>
                    <td>{fmtDate(r.data)}</td>
                    <td>{r.estadio || '—'}</td>
                    <td>{m.valor === null ? '—' : `${fmt(m.valor, 1)} ${m.unidade}`}</td>
                    <td>{r.nivel || '—'}</td>
                    <td className="small">{r.recomendacao || '—'}</td>
                    <td>{r.proximo ? fmtDate(r.proximo) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
