// Gráficos e indicadores de chuva: semanal, mensal e anual, por ponto pluviométrico e safra.
import { useState } from 'react';
import { addDays, chuvaDiaria, fmt, fmtDate, n, periodoDaSafra, resumoDiasChuva, safraDaData, today, type DiaChuva, type Rec } from '@agro/shared';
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

/**
 * Série contínua de períodos entre o primeiro e o último dia considerados, somando a chuva de cada dia
 * (no ponto escolhido ou a média diária dos pontos). Períodos sem nenhum registro ficam como "sem registro" (null),
 * diferentes dos que registraram 0 mm.
 */
function serie(dias: DiaChuva[], visao: Visao, de: string, ate: string, limite?: number): PontoColuna[] {
  if (!de || !ate || ate < de) return [];
  const grupos = new Map<string, { mm: number; qtd: number; media: boolean; incompletos: number }>();
  for (const d of dias) {
    const k = chaveDe(visao, d.data);
    const g = grupos.get(k) ?? { mm: 0, qtd: 0, media: false, incompletos: 0 };
    g.mm += d.mm;
    g.qtd++;
    g.media ||= d.media;
    if (d.pontos < d.esperados) g.incompletos++;
    grupos.set(k, g);
  }
  const out: PontoColuna[] = [];
  const fim = chaveDe(visao, ate);
  for (let k = chaveDe(visao, de), i = 0; k <= fim && i < 600; k = proxima(visao, k), i++) {
    const g = grupos.get(k);
    const partes = g ? [`${g.qtd} dia${g.qtd > 1 ? 's' : ''} com registro`, g.media ? 'média dos pontos' : '', g.incompletos ? `${g.incompletos} dia${g.incompletos > 1 ? 's' : ''} com pontos sem leitura` : ''] : [];
    if (visao === 'semanal') partes.push(`semana de ${fmtDate(k)}`);
    out.push({ label: rotuloDe(visao, k), value: g ? g.mm : null, detalhe: partes.filter(Boolean).join(' · ') || undefined });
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
const somaDias = (ds: DiaChuva[]) => ds.reduce((a, d) => a + d.mm, 0);

type Rapido = '7d' | '30d' | 'mes' | 'ano' | 'safra';
const RAPIDOS: [Rapido, string][] = [
  ['7d', 'Últimos 7 dias'],
  ['30d', 'Últimos 30 dias'],
  ['mes', 'Mês atual'],
  ['ano', 'Ano atual'],
  ['safra', 'Safra'],
];

export function ChuvasPainel() {
  const { db, safraFiltro } = useApp();
  const todos = (db.clima ?? []).filter((r) => r.data);
  const pontos = [...new Set(todos.map((r) => r.local?.trim() ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [ponto, setPonto] = useState('');
  const [visao, setVisao] = useState<Visao>('mensal');
  const [visaoAcum, setVisaoAcum] = useState<Visao>('mensal');
  const safraPadrao = safraFiltro !== '*' && safraFiltro !== '-' ? safraFiltro : '';
  const [safra, setSafraSel] = useState(safraPadrao);
  const [ini, setIni] = useState(() => periodoDaSafra(safraPadrao)?.de ?? '');
  const [fim, setFim] = useState(() => periodoDaSafra(safraPadrao)?.ate ?? '');
  const [rapido, setRapido] = useState<Rapido | ''>(safraPadrao ? 'safra' : '');
  if (!todos.length) return null;

  const hoje = today();
  const safraDe = (r: Rec) => r.safra || safraDaData(r.data);
  const safras = [...new Set([...todos.map(safraDe), safraPadrao].filter(Boolean))].sort();
  /** Ao escolher a safra, as datas vêm do período dela (1º/07 a 30/06) e podem ser alteradas. */
  function escolherSafra(s: string) {
    setSafraSel(s);
    const p = periodoDaSafra(s);
    setIni(p?.de ?? '');
    setFim(p?.ate ?? '');
    setRapido(s ? 'safra' : '');
  }
  function aplicarRapido(r: Rapido) {
    if (r === 'safra') return escolherSafra(safra || safraDaData(hoje));
    setRapido(r);
    setSafraSel('');
    setFim(hoje);
    setIni(r === '7d' ? addDays(hoje, -6) : r === '30d' ? addDays(hoje, -29) : r === 'mes' ? hoje.slice(0, 8) + '01' : hoje.slice(0, 5) + '01-01');
  }
  function limpar() {
    setPonto('');
    setSafraSel('');
    setIni('');
    setFim('');
    setRapido('');
  }

  const media = !ponto && pontos.length > 1;
  const diaria = chuvaDiaria(todos, ponto || undefined);
  const todosDias = [...diaria.values()];
  const dias = todosDias.filter((d) => (!ini || d.data >= ini) && (!fim || d.data <= fim));
  const sel = todos.filter((r) => (!ponto || r.local?.trim() === ponto) && (!ini || r.data >= ini) && (!fim || r.data <= fim));
  const periodoIni = ini || todosDias[0]?.data || '';
  const ultimoDia = todosDias.at(-1)?.data ?? hoje;
  // o gráfico não avança por datas futuras sem leitura
  const limiteFuturo = ultimoDia > hoje ? ultimoDia : hoje;
  const periodoFim = fim && fim < limiteFuturo ? fim : limiteFuturo;
  const filtrado = !!(ini || fim);
  const limite = (v: Visao) => (filtrado ? undefined : v === 'semanal' ? 26 : v === 'mensal' ? 24 : undefined);
  const s1 = serie(dias, visao, periodoIni, periodoFim, limite(visao));
  const s2 = acumulada(serie(dias, visaoAcum, periodoIni, periodoFim, limite(visaoAcum)));

  // indicadores: os dias são contados só até hoje; dias sem leitura não entram como secos
  const { diasComChuva, diasZero, diasSemRegistro, diasPeriodo, pctRegistro, diasIncompletos } = resumoDiasChuva(diaria, periodoIni, fim, hoje);
  const semana = somaDias(todosDias.filter((d) => d.data >= inicioSemana(hoje) && d.data <= hoje));
  const mes = somaDias(todosDias.filter((d) => d.data.slice(0, 7) === hoje.slice(0, 7)));
  const ano = somaDias(todosDias.filter((d) => d.data.slice(0, 4) === hoje.slice(0, 4)));
  const totalPeriodo = somaDias(dias);
  const rotuloPeriodo = safra && rapido === 'safra' ? `Na safra ${safra}` : 'No período';
  const unMm = media ? 'mm (média)' : 'mm';

  // comparação: mesmo mês em anos diferentes e totais por safra
  const anos = [...new Set(todosDias.map((d) => d.data.slice(0, 4)))].sort();
  const porMesAno = MESES.map((m, i) => ({
    mes: m,
    valores: anos.map((a) => {
      const ds = todosDias.filter((d) => d.data.slice(0, 7) === `${a}-${String(i + 1).padStart(2, '0')}`);
      return ds.length ? somaDias(ds) : null;
    }),
  }));
  const porSafra: PontoColuna[] = safras.map((s) => {
    const ds = todosDias.filter((d) => safraDaData(d.data) === s);
    return { label: s, value: ds.length ? somaDias(ds) : null };
  });
  const textoMedia = media ? `Todos os pontos: média diária dos pontos que registraram (não é a soma)${diasIncompletos ? `; ${diasIncompletos} dia${diasIncompletos > 1 ? 's' : ''} com registros incompletos (nem todos os pontos leram)` : ''}.` : '';
  const filtrosTexto = [ponto ? `Ponto: ${ponto}` : media ? 'Todos os pontos (média diária)' : 'Todos os pontos', safra ? `Safra ${safra}` : '', periodoIni ? `Período: ${fmtDate(periodoIni)} a ${fmtDate(fim || periodoFim)}` : ''].filter(Boolean).join(' · ');

  const secoes = (): Secao[] => [
    {
      titulo: 'Resumo',
      colunas: [{ titulo: 'Indicador' }, { titulo: 'Valor', tipo: 'numero' }, { titulo: 'Unidade', centro: true }],
      linhas: [
        [rotuloPeriodo, totalPeriodo, unMm],
        ['Semana atual', semana, unMm],
        ['Mês atual', mes, unMm],
        [`Ano de ${hoje.slice(0, 4)}`, ano, unMm],
        ['Dias com chuva', diasComChuva, 'dias'],
        ['Dias com 0 mm registrado', diasZero, 'dias'],
        ['Dias sem registro', diasPeriodo ? diasSemRegistro : null, 'dias'],
        ['Dias com registro', pctRegistro, '%'],
      ],
    },
    { titulo: `Precipitação ${visao}`, colunas: [{ titulo: 'Período' }, { titulo: `Precipitação (${unMm})`, tipo: 'numero' }], linhas: s1.map((p) => [p.label, p.value ?? 'sem registro']) },
    { titulo: 'Por safra', colunas: [{ titulo: 'Safra' }, { titulo: `Precipitação (${unMm})`, tipo: 'numero' }], linhas: porSafra.map((p) => [p.label, p.value ?? 'sem registro']) },
    { titulo: 'Mês a mês por ano', colunas: [{ titulo: 'Mês' }, ...anos.map((a) => ({ titulo: `${a} (mm)`, tipo: 'numero' as const }))], linhas: porMesAno.map((m) => [m.mes, ...m.valores.map((v) => v ?? 'sem registro')]) },
    { titulo: 'Registros', colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Ponto' }, { titulo: 'Safra', centro: true }, { titulo: 'Precipitação (mm)', tipo: 'numero' }, { titulo: 'Observações' }], linhas: [...sel].sort((a, b) => a.data.localeCompare(b.data)).map((r) => [r.data, r.local, safraDe(r), n(r.mm), r.obs]) },
  ];

  async function exportarPdf() {
    const ctx = contextoPdf();
    const sec = secoes();
    const [resumo, , porSafraSec, mesAno, registros] = blocosDeSecoes(sec);
    const mensal = serie(dias, 'mensal', periodoIni, periodoFim);
    const anual = serie(dias, 'anual', periodoIni, periodoFim);
    const blocos: BlocoPdf[] = [
      {
        tipo: 'metricas',
        itens: [
          { rotulo: rotuloPeriodo, valor: `${fmt(totalPeriodo, 1)} ${unMm}` },
          { rotulo: 'Dias com chuva', valor: `${diasComChuva} dias` },
          { rotulo: 'Dias com 0 mm', valor: `${diasZero} dias` },
          ...(diasPeriodo ? [{ rotulo: 'Dias sem registro', valor: `${diasSemRegistro} dias` }, { rotulo: 'Dias com registro', valor: pctRegistro === null ? '—' : `${fmt(pctRegistro, 0)}%` }] : []),
        ],
      },
      { tipo: 'colunas', titulo: 'Precipitação mensal', itens: mensal.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', linha: true, cor: AZUL_CHUVA },
      { tipo: 'colunas', titulo: 'Precipitação mensal acumulada', itens: acumulada(mensal).map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', cor: AZUL_CHUVA, legenda: 'Precipitação acumulada (mm)' },
      ...(anual.length > 1 ? [{ tipo: 'colunas' as const, titulo: 'Precipitação anual', itens: anual.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', linha: true, cor: AZUL_CHUVA }] : []),
      ...(porSafra.length > 1 ? [{ tipo: 'colunas' as const, titulo: 'Precipitação por safra', itens: porSafra.map((p) => ({ rotulo: p.label, valor: p.value })), unidade: 'mm', cor: AZUL_CHUVA }] : []),
      resumo,
      ...(porSafra.length ? [porSafraSec] : []),
      ...(anos.length > 1 ? [mesAno] : []),
      registros,
    ];
    await gerarPdf({
      titulo: ponto ? `Relatório de chuvas — ${ponto}` : 'Relatório de chuvas',
      propriedade: ctx.propriedade,
      logo: ctx.logo,
      safra: safra || undefined,
      info: [filtrosTexto, 'Sem registro: período sem nenhuma leitura lançada (diferente de 0 mm registrado).', textoMedia].filter(Boolean),
      blocos,
    });
  }

  const abas = (v: Visao, set: (x: Visao) => void) => <Tabs label="Visualização" value={v} onChange={set} options={VISOES} />;
  const legendaMedia = media ? 'Precipitação — média dos pontos (mm)' : undefined;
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
              <option value="">{pontos.length > 1 ? 'Todos os pontos (média)' : 'Todos os pontos'}</option>
              {pontos.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>Safra</span>
            <select value={safra} onChange={(e) => escolherSafra(e.target.value)}>
              <option value="">Todas</option>
              {safras.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            <span>De</span>
            <input type="date" value={ini} onChange={(e) => (setIni(e.target.value), setRapido(''))} />
          </label>
          <label className="campo">
            <span>Até</span>
            <input type="date" value={fim} onChange={(e) => (setFim(e.target.value), setRapido(''))} />
          </label>
        </div>
        <div className="periodos-rapidos no-print" role="group" aria-label="Períodos rápidos">
          {RAPIDOS.map(([k, t]) => (
            <button key={k} type="button" className={'chip' + (rapido === k ? ' ativo' : '')} aria-pressed={rapido === k} onClick={() => aplicarRapido(k)}>
              {t}
            </button>
          ))}
          <button type="button" className="chip limpar" onClick={limpar} disabled={!ponto && !safra && !ini && !fim}>
            Limpar filtros
          </button>
        </div>
        <div className="chuva-indicadores">
          <Metrics
            colunas={4}
            items={[
              { label: rotuloPeriodo, value: fmt(totalPeriodo, 1), unit: unMm },
              { label: 'Nesta semana', value: fmt(semana, 1), unit: unMm },
              { label: 'Neste mês', value: fmt(mes, 1), unit: unMm },
              { label: `Em ${hoje.slice(0, 4)}`, value: fmt(ano, 1), unit: unMm },
              { label: 'Dias com chuva', value: String(diasComChuva), unit: 'dias' },
              { label: 'Dias com 0 mm', value: String(diasZero), unit: 'dias' },
              { label: 'Dias sem registro', value: diasPeriodo ? String(diasSemRegistro) : '—', unit: diasPeriodo ? 'dias' : undefined },
              { label: 'Dias com registro', value: pctRegistro === null ? '—' : fmt(pctRegistro, 0), unit: pctRegistro === null ? undefined : `% de ${diasPeriodo} dias` },
            ]}
          />
        </div>
        <p className="muted small">
          {periodoIni ? `Período de ${fmtDate(periodoIni)} a ${fmtDate(fim || periodoFim)}` : 'Todo o histórico'}
          {diasPeriodo ? ` (${diasPeriodo} dias decorridos; datas futuras não entram na contagem)` : ''}. Dias com 0 mm são leituras lançadas sem chuva; dias sem registro não têm leitura e não contam como secos.
          {textoMedia && ` ${textoMedia}`}
        </p>
      </Panel>
      <Panel title="Precipitação" aside={abas(visao, setVisao)}>
        <ColunasChart title={`Precipitação ${visao}`} data={s1} linha legenda={legendaMedia} />
      </Panel>
      <Panel title="Precipitação acumulada" aside={abas(visaoAcum, setVisaoAcum)}>
        <ColunasChart title={`Precipitação acumulada ${visaoAcum}`} data={s2} legenda={media ? 'Precipitação acumulada — média dos pontos (mm)' : 'Precipitação acumulada (mm)'} />
      </Panel>
      <div className="grade">
        {porSafra.length > 1 && (
          <Panel title="Comparação entre safras">
            <ColunasChart title="Precipitação por safra" data={porSafra} altura={220} legenda={legendaMedia} />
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
          <BarChart
            title="Chuva por ponto"
            data={pontos.map((p) => ({ label: p, value: somaDias([...chuvaDiaria(sel, p).values()]) }))}
            format={(v) => `${fmt(v, 1)} mm`}
            color={AZUL_CHUVA}
          />
          <p className="muted small">Total de cada ponto no período, separado; o total geral acima é a média diária dos pontos.</p>
        </Panel>
      )}
      <p className="muted small">Últimos 7 dias: {fmt(somaDias(todosDias.filter((d) => d.data > addDays(hoje, -7) && d.data <= hoje)), 1)} {unMm}.</p>
    </>
  );
}
