// Gráficos e indicadores de chuva: semanal, mensal e anual, por ponto pluviométrico e safra.
import { useState } from 'react';
import { addDays, fmt, fmtDate, n, safraDaData, today, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { BarChart, PALETA } from './charts.tsx';
import { Metrics, Panel, Tabs } from './ui.tsx';
import { baixar, gerarXlsx, imprimirRelatorio, type Secao } from '../exportar.ts';

type Visao = 'semanal' | 'mensal' | 'anual';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mm = (v: number) => `${fmt(v, 1)} mm`;
/** Segunda-feira da semana da data. */
function inicioSemana(iso: string) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const soma = (rs: Rec[]) => rs.reduce((a, r) => a + n(r.mm), 0);

export function ChuvasPainel() {
  const { db, farm, safraFiltro } = useApp();
  const todos = (db.clima ?? []).filter((r) => r.data);
  const pontos = [...new Set(todos.map((r) => r.local?.trim() ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [ponto, setPonto] = useState('');
  const [visao, setVisao] = useState<Visao>('mensal');
  const safraPadrao = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : '';
  const [safra, setSafra] = useState(safraPadrao);
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState('');
  if (!todos.length) return null;

  const doPonto = todos.filter((r) => !ponto || r.local?.trim() === ponto);
  const safraDe = (r: Rec) => r.safra || safraDaData(r.data);
  const sel = doPonto.filter((r) => (!safra || safraDe(r) === safra) && (!ini || r.data >= ini) && (!fim || r.data <= fim));
  const hoje = today();
  const safras = [...new Set(todos.map(safraDe).filter(Boolean))].sort();

  // série do gráfico
  const grupos = new Map<string, number>();
  const chave = (d: string) => (visao === 'semanal' ? inicioSemana(d) : visao === 'mensal' ? d.slice(0, 7) : d.slice(0, 4));
  for (const r of sel) grupos.set(chave(r.data), (grupos.get(chave(r.data)) ?? 0) + n(r.mm));
  const rotulo = (k: string) => (visao === 'semanal' ? `semana de ${fmtDate(k).slice(0, 5)}/${k.slice(2, 4)}` : visao === 'mensal' ? `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}` : k);
  const serie = [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ label: rotulo(k), value: v }));
  const ultimos = visao === 'semanal' ? serie.slice(-16) : visao === 'mensal' ? serie.slice(-24) : serie;

  // indicadores
  const semana = soma(doPonto.filter((r) => r.data >= inicioSemana(hoje) && r.data <= hoje));
  const mes = soma(doPonto.filter((r) => r.data.slice(0, 7) === hoje.slice(0, 7)));
  const ano = soma(doPonto.filter((r) => r.data.slice(0, 4) === hoje.slice(0, 4)));
  const naSafra = safra ? soma(doPonto.filter((r) => safraDe(r) === safra)) : null;
  const diasComChuva = new Set(sel.filter((r) => n(r.mm) > 0).map((r) => r.data)).size;
  const datas = sel.map((r) => r.data).sort();
  const periodoIni = ini || datas[0];
  const periodoFim = fim || (safra ? (datas.at(-1) ?? hoje) : hoje);
  const diasPeriodo = periodoIni && periodoFim >= periodoIni ? Math.round((new Date(periodoFim + 'T12:00:00').getTime() - new Date(periodoIni + 'T12:00:00').getTime()) / 864e5) + 1 : 0;

  // comparação: mesmo mês em anos diferentes e totais por safra
  const anos = [...new Set(doPonto.map((r) => r.data.slice(0, 4)))].sort();
  const porMesAno = MESES.map((m, i) => ({ mes: m, valores: anos.map((a) => soma(doPonto.filter((r) => r.data.slice(0, 7) === `${a}-${String(i + 1).padStart(2, '0')}`))) }));
  const porSafra = safras.map((s) => ({ label: s, value: soma(doPonto.filter((r) => safraDe(r) === s)) }));

  const secoes = (): Secao[] => [
    { titulo: 'Resumo', colunas: [{ titulo: 'Indicador' }, { titulo: 'mm', tipo: 'numero' }], linhas: [['Semana atual', semana], ['Mês atual', mes], ['Ano atual', ano], ...(naSafra !== null ? [[`Safra ${safra}`, naSafra] as [string, number]] : []), ['No período selecionado', soma(sel)], ['Dias com chuva', diasComChuva], ['Dias sem chuva registrada', diasPeriodo ? Math.max(0, diasPeriodo - diasComChuva) : null]] },
    { titulo: `Chuva ${visao}`, colunas: [{ titulo: 'Período' }, { titulo: 'mm', tipo: 'numero' }], linhas: serie.map((p) => [p.label, p.value]) },
    { titulo: 'Por safra', colunas: [{ titulo: 'Safra' }, { titulo: 'mm', tipo: 'numero' }], linhas: porSafra.map((p) => [p.label, p.value]) },
    { titulo: 'Mês a mês por ano', colunas: [{ titulo: 'Mês' }, ...anos.map((a) => ({ titulo: a, tipo: 'numero' as const }))], linhas: porMesAno.map((m) => [m.mes, ...m.valores]) },
    { titulo: 'Registros', colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Ponto' }, { titulo: 'Safra' }, { titulo: 'mm', tipo: 'numero' }, { titulo: 'Observações' }], linhas: [...sel].sort((a, b) => a.data.localeCompare(b.data)).map((r) => [r.data, r.local, safraDe(r), n(r.mm), r.obs]) },
  ];
  const titulo = `Chuvas — ${farm.nome}${ponto ? ' — ' + ponto : ''}`;

  return (
    <>
      <Panel
        title="Chuva acumulada"
        aside={
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => imprimirRelatorio(titulo, `Emitido em ${new Date().toLocaleDateString('pt-BR')}`, secoes())}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixar(gerarXlsx(secoes()), 'chuvas.xlsx')}>
              Exportar Excel
            </button>
          </div>
        }
      >
        <div className="campos">
          <label className="campo">
            <span>Ponto pluviométrico</span>
            <select value={ponto} onChange={(e) => setPonto(e.target.value)}>
              <option value="">Todos os pontos</option>
              {pontos.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Safra</span>
            <select value={safra} onChange={(e) => setSafra(e.target.value)}>
              <option value="">Todas</option>
              {safras.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>De</span>
            <input type="date" value={ini} onChange={(e) => setIni(e.target.value)} />
          </label>
          <label className="campo">
            <span>Até</span>
            <input type="date" value={fim} max={hoje} onChange={(e) => setFim(e.target.value)} />
          </label>
        </div>
        <Metrics
          items={[
            { label: 'Nesta semana', value: fmt(semana, 1), unit: 'mm' },
            { label: 'Neste mês', value: fmt(mes, 1), unit: 'mm' },
            { label: `Em ${hoje.slice(0, 4)}`, value: fmt(ano, 1), unit: 'mm' },
            ...(naSafra !== null ? [{ label: `Na safra ${safra}`, value: fmt(naSafra, 1), unit: 'mm' }] : []),
            { label: 'Dias com chuva', value: String(diasComChuva) },
            ...(diasPeriodo ? [{ label: 'Dias sem chuva registrada', value: String(Math.max(0, diasPeriodo - diasComChuva)) }] : []),
          ]}
        />
        <p className="muted small">
          Período selecionado: {fmt(soma(sel), 1)} mm{periodoIni ? ` de ${fmtDate(periodoIni)} a ${fmtDate(periodoFim)}` : ''}. Os dias sem chuva consideram os dias sem registro como secos.
        </p>
      </Panel>
      <Panel title="Precipitação" aside={<Tabs label="Visualização" value={visao} onChange={setVisao} options={[['semanal', 'Semanal'], ['mensal', 'Mensal'], ['anual', 'Anual']]} />}>
        {ultimos.length ? <BarChart title={`Chuva ${visao}`} data={ultimos} format={mm} color={PALETA[2]} /> : <p className="muted small">Sem registros no período.</p>}
      </Panel>
      <div className="grade">
        {porSafra.length > 1 && (
          <Panel title="Comparação entre safras">
            <BarChart title="Chuva por safra" data={porSafra} format={mm} color={PALETA[2]} />
          </Panel>
        )}
        {anos.length > 1 && (
          <Panel title="Mesmo mês em anos diferentes">
            <div className="tabela-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mês</th>
                    {anos.map((a) => (
                      <th key={a} className="n">
                        {a}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {porMesAno.map((m) => (
                    <tr key={m.mes}>
                      <td>{m.mes}</td>
                      {m.valores.map((v, i) => (
                        <td key={i} className="n">
                          {v ? fmt(v, 1) : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
      </div>
      {pontos.length > 1 && !ponto && (
        <Panel title="Total por ponto">
          <BarChart
            title="Chuva por ponto"
            data={pontos.map((p) => ({ label: p, value: soma(sel.filter((r) => r.local?.trim() === p)) }))}
            format={mm}
            color={PALETA[2]}
          />
        </Panel>
      )}
      <p className="muted small">Últimos 7 dias: {fmt(soma(doPonto.filter((r) => r.data > addDays(hoje, -7) && r.data <= hoje)), 1)} mm.</p>
    </>
  );
}
