// Gráficos e indicadores de chuva: semanal, mensal e anual, por ponto pluviométrico e safra.
import { useState } from 'react';
import { addDays, fmt, fmtDate, n, safraDaData, today, type Rec } from '@agro/shared';
import { useApp } from '../state.tsx';
import { AZUL_CHUVA, BarChart, ColunasChart, type PontoColuna } from './charts.tsx';
import { Metrics, Panel, Tabs } from './ui.tsx';
import { baixarXlsx, blocosDeSecoes, type Secao } from '../exportar.ts';
import { contextoPdf, gerarPdf, type BlocoPdf } from '../pdf.ts';

type Visao = 'semanal' | 'mensal' | 'anual';
const VISOES: [Visao, string][] = [
  ['semanal', 'Semanal'],
  ['mensal', 'Mensal'],
  ['anual', 'Anual'],
];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const soma = (rs: Rec[]) => rs.reduce((a, r) => a + n(r.mm), 0);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Segunda-feira da semana da data. */
function inicioSemana(data: string) {
  const d = new Date(data + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}
const chaveDe = (v: Visao, d: string) => (v === 'semanal' ? inicioSemana(d) : v === 'mensal' ? d.slice(0, 7) : d.slice(0, 4));
const proxima = (v: Visao, k: string) => {
  if (v === 'semanal') return addDays(k, 7);
  if (v === 'anual') return String(Number(k) + 1);
  const [a, m] = k.split('-').map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
};
const rotuloDe = (v: Visao, k: string) => (v === 'semanal' ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : v === 'mensal' ? `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}` : k);
const diasEntre = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 864e5) + 1;

/**
 * Série contínua de períodos entre o primeiro e o último dia considerados: períodos sem nenhum registro
 * ficam como "sem registro" (null), diferentes dos que registraram 0 mm.
 */
function serie(registros: Rec[], visao: Visao, de: string, ate: string, limite?: number): PontoColuna[] {
  if (!de || !ate || ate < de) return [];
  const grupos = new Map<string, { mm: number; qtd: number }>();
  for (const r of registros) {
    const k = chaveDe(visao, r.data);
    const g = grupos.get(k) ?? { mm: 0, qtd: 0 };
    g.mm += n(r.mm);
    g.qtd++;
    grupos.set(k, g);
  }
  const out: PontoColuna[] = [];
  const fim = chaveDe(visao, ate);
  for (let k = chaveDe(visao, de), i = 0; k <= fim && i < 600; k = proxima(visao, k), i++) {
    const g = grupos.get(k);
    out.push({ label: rotuloDe(visao, k), value: g ? g.mm : null, detalhe: g ? `${g.qtd} registro${g.qtd > 1 ? 's' : ''}${visao === 'semanal' ? ` · semana de ${fmtDate(k)}` : ''}` : visao === 'semanal' ? `semana de ${fmtDate(k)}` : undefined });
  }
  return limite ? out.slice(-limite) : out;
}
/** Soma progressiva dentro do período: períodos sem registro mantêm o total anterior. */
function acumulada(s: PontoColuna[]): PontoColuna[] {
  let total = 0;
  return s.map((p) => {
    total += p.value ?? 0;
    return { label: p.label, value: total, detalhe: p.value === null ? 'sem registro no período' : `+${fmt(p.value, 1)} mm no período` };
  });
}

export function ChuvasPainel() {
  const { db, safraFiltro } = useApp();
  const todos = (db.clima ?? []).filter((r) => r.data);
  const pontos = [...new Set(todos.map((r) => r.local?.trim() ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [ponto, setPonto] = useState('');
  const [visao, setVisao] = useState<Visao>('mensal');
  const [visaoAcum, setVisaoAcum] = useState<Visao>('mensal');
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
  const datas = sel.map((r) => r.data).sort();
  const periodoIni = ini || datas[0] || '';
  const periodoFim = fim || datas.at(-1) || hoje;
  const filtrado = !!(safra || ini || fim);
  const limite = (v: Visao) => (filtrado ? undefined : v === 'semanal' ? 26 : v === 'mensal' ? 24 : undefined);
  const s1 = serie(sel, visao, periodoIni, periodoFim, limite(visao));
  const s2 = acumulada(serie(sel, visaoAcum, periodoIni, periodoFim, limite(visaoAcum)));

  // indicadores
  const semana = soma(doPonto.filter((r) => r.data >= inicioSemana(hoje) && r.data <= hoje));
  const mes = soma(doPonto.filter((r) => r.data.slice(0, 7) === hoje.slice(0, 7)));
  const ano = soma(doPonto.filter((r) => r.data.slice(0, 4) === hoje.slice(0, 4)));
  const naSafra = safra ? soma(doPonto.filter((r) => safraDe(r) === safra)) : null;
  const porDia = new Map<string, number>();
  for (const r of sel) porDia.set(r.data, (porDia.get(r.data) ?? 0) + n(r.mm));
  const diasComChuva = [...porDia.values()].filter((v) => v > 0).length;
  const diasZero = [...porDia.values()].filter((v) => v <= 0).length;
  const diasPeriodo = periodoIni && periodoFim >= periodoIni ? diasEntre(periodoIni, periodoFim) : 0;
  const diasSemRegistro = Math.max(0, diasPeriodo - porDia.size);

  // comparação: mesmo mês em anos diferentes e totais por safra
  const anos = [...new Set(doPonto.map((r) => r.data.slice(0, 4)))].sort();
  const porMesAno = MESES.map((m, i) => ({
    mes: m,
    valores: anos.map((a) => {
      const rs = doPonto.filter((r) => r.data.slice(0, 7) === `${a}-${String(i + 1).padStart(2, '0')}`);
      return rs.length ? soma(rs) : null;
    }),
  }));
  const porSafra: PontoColuna[] = safras.map((s) => ({ label: s, value: soma(doPonto.filter((r) => safraDe(r) === s)) }));
  const filtrosTexto = [ponto ? `Ponto: ${ponto}` : 'Todos os pontos', safra ? `Safra ${safra}` : 'Todas as safras', periodoIni ? `Período: ${fmtDate(periodoIni)} a ${fmtDate(periodoFim)}` : ''].filter(Boolean).join(' · ');

  const secoes = (): Secao[] => [
    {
      titulo: 'Resumo',
      colunas: [{ titulo: 'Indicador' }, { titulo: 'Valor', tipo: 'numero' }, { titulo: 'Unidade', centro: true }],
      linhas: [
        ['Semana atual', semana, 'mm'],
        ['Mês atual', mes, 'mm'],
        [`Ano de ${hoje.slice(0, 4)}`, ano, 'mm'],
        ...(naSafra !== null ? [[`Safra ${safra}`, naSafra, 'mm'] as [string, number, string]] : []),
        ['No período selecionado', soma(sel), 'mm'],
        ['Dias com chuva', diasComChuva, 'dias'],
        ['Dias com 0 mm registrado', diasZero, 'dias'],
        ['Dias sem registro', diasPeriodo ? diasSemRegistro : null, 'dias'],
      ],
    },
    { titulo: `Precipitação ${visao}`, colunas: [{ titulo: 'Período' }, { titulo: 'Precipitação (mm)', tipo: 'numero' }], linhas: s1.map((p) => [p.label, p.value ?? 'sem registro']) },
    { titulo: 'Por safra', colunas: [{ titulo: 'Safra' }, { titulo: 'Precipitação (mm)', tipo: 'numero' }], linhas: porSafra.map((p) => [p.label, p.value]) },
    { titulo: 'Mês a mês por ano', colunas: [{ titulo: 'Mês' }, ...anos.map((a) => ({ titulo: `${a} (mm)`, tipo: 'numero' as const }))], linhas: porMesAno.map((m) => [m.mes, ...m.valores.map((v) => v ?? 'sem registro')]) },
    { titulo: 'Registros', colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Ponto' }, { titulo: 'Safra', centro: true }, { titulo: 'Precipitação (mm)', tipo: 'numero' }, { titulo: 'Observações' }], linhas: [...sel].sort((a, b) => a.data.localeCompare(b.data)).map((r) => [r.data, r.local, safraDe(r), n(r.mm), r.obs]) },
  ];

  async function exportarPdf() {
    const ctx = contextoPdf();
    const sec = secoes();
    const [resumo, , porSafraSec, mesAno, registros] = blocosDeSecoes(sec);
    const mensal = serie(sel, 'mensal', periodoIni, periodoFim);
    const anual = serie(sel, 'anual', periodoIni, periodoFim);
    const blocos: BlocoPdf[] = [
      { tipo: 'metricas', itens: [
        { rotulo: 'No período', valor: `${fmt(soma(sel), 1)} mm` },
        ...(naSafra !== null ? [{ rotulo: `Safra ${safra}`, valor: `${fmt(naSafra, 1)} mm` }] : []),
        { rotulo: 'Dias com chuva', valor: `${diasComChuva} dias` },
        { rotulo: 'Dias com 0 mm', valor: `${diasZero} dias` },
        ...(diasPeriodo ? [{ rotulo: 'Dias sem registro', valor: `${diasSemRegistro} dias` }] : []),
      ] },
      { tipo: 'colunas', titulo: 'Precipitação mensal', itens: mensal.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', linha: true, cor: AZUL_CHUVA },
      { tipo: 'colunas', titulo: 'Precipitação mensal acumulada', itens: acumulada(mensal).map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', cor: AZUL_CHUVA, legenda: 'Precipitação acumulada (mm)' },
      ...(anual.length > 1 ? [{ tipo: 'colunas' as const, titulo: 'Precipitação anual', itens: anual.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', linha: true, cor: AZUL_CHUVA }] : []),
      ...(porSafra.length > 1 ? [{ tipo: 'colunas' as const, titulo: 'Precipitação por safra', itens: porSafra.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', cor: AZUL_CHUVA }] : []),
      resumo,
      ...(porSafra.length ? [porSafraSec] : []),
      ...(anos.length > 1 ? [mesAno] : []),
      registros,
    ];
    await gerarPdf({ titulo: ponto ? `Relatório de chuvas — ${ponto}` : 'Relatório de chuvas', propriedade: ctx.propriedade, logo: ctx.logo, safra: safra || undefined, info: [filtrosTexto, 'Sem registro: período sem nenhuma leitura lançada (diferente de 0 mm registrado).'], blocos });
  }

  const abas = (v: Visao, set: (x: Visao) => void) => <Tabs label="Visualização" value={v} onChange={set} options={VISOES} />;
  return (
    <>
      <Panel
        title="Chuva acumulada"
        aside={
          <div style={{ display: 'flex', gap: 8 }} className="no-print">
            <button className="btn" onClick={() => void exportarPdf()}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixarXlsx(ponto ? `Chuvas — ${ponto}` : 'Chuvas', secoes())}>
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
            { label: 'Dias com chuva', value: String(diasComChuva), unit: 'dias' },
            { label: 'Dias com 0 mm', value: String(diasZero), unit: 'dias' },
            ...(diasPeriodo ? [{ label: 'Dias sem registro', value: String(diasSemRegistro), unit: 'dias' }] : []),
          ]}
        />
        <p className="muted small">
          Período: {fmt(soma(sel), 1)} mm{periodoIni ? ` de ${fmtDate(periodoIni)} a ${fmtDate(periodoFim)}` : ''}. Dias com 0 mm são leituras lançadas sem chuva; dias sem registro não têm leitura e não entram como secos.
        </p>
      </Panel>
      <Panel title="Precipitação" aside={abas(visao, setVisao)}>
        <ColunasChart title={`Precipitação ${visao}`} data={s1} linha />
      </Panel>
      <Panel title="Precipitação acumulada" aside={abas(visaoAcum, setVisaoAcum)}>
        <ColunasChart title={`Precipitação acumulada ${visaoAcum}`} data={s2} legenda="Precipitação acumulada (mm)" />
      </Panel>
      <div className="grade">
        {porSafra.length > 1 && (
          <Panel title="Comparação entre safras">
            <ColunasChart title="Precipitação por safra" data={porSafra} altura={220} />
          </Panel>
        )}
        {anos.length > 1 && (
          <Panel title="Mesmo mês em anos diferentes">
            <div className="tabela-wrap">
              <table className="tabela-chuva">
                <thead>
                  <tr>
                    <th>Mês</th>
                    {anos.map((a) => (
                      <th key={a} className="n">
                        {a} (mm)
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {porMesAno.map((m) => (
                    <tr key={m.mes}>
                      <td>{m.mes}</td>
                      {m.valores.map((v, i) => (
                        <td key={i} className={'n' + (v === null ? ' muted' : '')}>
                          {v === null ? 's/ registro' : fmt(v, 1)}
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
          <BarChart title="Chuva por ponto" data={pontos.map((p) => ({ label: p, value: soma(sel.filter((r) => r.local?.trim() === p)) }))} format={(v) => `${fmt(v, 1)} mm`} color={AZUL_CHUVA} />
        </Panel>
      )}
      <p className="muted small">Últimos 7 dias: {fmt(soma(doPonto.filter((r) => r.data > addDays(hoje, -7) && r.data <= hoje)), 1)} mm.</p>
    </>
  );
}
