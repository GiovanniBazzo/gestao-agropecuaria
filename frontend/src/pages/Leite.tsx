// Gado de leite: painel de indicadores e guias de animais, produção, reprodução, sanidade, qualidade,
// alimentação e vendas. Separado do gado de corte; o histórico dos animais independe da safra.
import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  situacaoVaca,
  producaoPorDia,
  producaoAgrupada,
  curvaLactacao,
  quedasProducao,
  carenciasAtivas,
  resultadoLeite,
  agendaLeite,
  litrosOrdenha,
  eventosDa,
  addDays,
  today,
  fmt,
  fmtDate,
  money,
  n,
} from '@agro/shared';
import { useApp } from '../state.tsx';
import { ProducaoRapida } from '../components/ProducaoRapida.tsx';
import { ModulePage } from './ModulePage.tsx';
import { Empty, Metrics, PageHeader, Panel, Tabs } from '../components/ui.tsx';
import { BarChart, Donut, LineChart, PALETA } from '../components/charts.tsx';
import { baixar, gerarXlsx, imprimirRelatorio, type Secao } from '../exportar.ts';

const GUIAS: [string, string][] = [
  ['painel', 'Painel'],
  ['vacas', 'Animais'],
  ['ordenhas', 'Produção'],
  ['eventosLeite', 'Reprodução'],
  ['sanidadeLeite', 'Sanidade'],
  ['qualidadeLeite', 'Qualidade'],
  ['tratoLeite', 'Alimentação'],
  ['vendasLeite', 'Vendas'],
];
const L = (v: number, d = 0) => `${fmt(v, d)} L`;
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesTxt = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

export function Leite() {
  const { guia = 'painel' } = useParams();
  const nav = useNavigate();
  const atual = GUIAS.some(([k]) => k === guia) ? guia : 'painel';
  return (
    <>
      <PageHeader title="Gado de leite" desc="Animais, produção, reprodução, sanidade, qualidade, alimentação e resultado da atividade leiteira." sector="pecuaria" />
      <Tabs label="Gado de leite" value={atual} onChange={(v) => nav(v === 'painel' ? '/leite' : `/leite/${v}`)} options={GUIAS} />
      {atual === 'painel' ? (
        <PainelLeite />
      ) : (
        <ModulePage key={atual} section={atual} semTitulo semCadastro={atual === 'ordenhas'} onOpen={atual === 'vacas' ? (r) => nav(`/leite/vaca/${r.id}`) : undefined} antesDaTabela={atual === 'ordenhas' ? <><ProducaoRapida /><ResumoProducao /></> : atual === 'qualidadeLeite' ? <GraficosQualidade /> : null} />
      )}
    </>
  );
}

// ---------------- Painel ----------------
function PainelLeite() {
  const { db, nameOf, farm, toast } = useApp();
  const hoje = today();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const vacas = (db.vacas ?? []).filter((v) => v.situacao === 'Ativa');
  const sit = vacas.map((v) => ({ v, s: situacaoVaca(db, v) }));
  const lact = sit.filter((x) => x.s.emLactacao);
  const ini = `${mes}-01`;
  const [ano, mm] = mes.split('-').map(Number);
  const fim = new Date(Date.UTC(ano, mm, 0)).toISOString().slice(0, 10);
  const res = resultadoLeite(db, ini, fim);
  const resAno = resultadoLeite(db, `${hoje.slice(0, 4)}-01-01`, `${hoje.slice(0, 4)}-12-31`);
  const dias = producaoPorDia(db);
  const ultimoDia = dias.at(-1);
  const media7 = dias.filter((d) => d.data > addDays(hoje, -7)).reduce((s, d, _, a) => s + d.litros / a.length, 0);
  const porMes = producaoAgrupada(db, 'mes').slice(-12);
  const agenda = agendaLeite(db);
  const quedas = quedasProducao(db);
  const carencias = carenciasAtivas(db);
  const delMedio = lact.filter((x) => x.s.del !== null).reduce((s, x, _, a) => s + x.s.del! / a.length, 0);
  const ipp = sit.map((x) => x.s.intervaloPartos).filter((x): x is number => x !== null);
  const porCategoria = new Map<string, number>();
  for (const x of sit) porCategoria.set(x.s.categoria, (porCategoria.get(x.s.categoria) ?? 0) + 1);
  const meses12 = porMes.map((p) => p.periodo);
  const financeiro = meses12.map((m) => {
    const r = resultadoLeite(db, `${m}-01`, `${m}-31`);
    return { m, receita: r.receita, custo: r.custo };
  });
  const exportar = (): Secao[] => [
    { titulo: 'Indicadores', colunas: [{ titulo: 'Indicador' }, { titulo: 'Valor' }], linhas: [['Animais ativos', String(vacas.length)], ['Vacas em lactação', String(lact.length)], ['Produção no mês (L)', fmt(res.litros, 0)], ['Média por vaca/dia (L)', fmt(ultimoDia?.media ?? 0, 1)], ['Receita no mês', money(res.receita)], ['Custo no mês', money(res.custo)], ['Custo por litro', money(res.custoLitro)], ['Lucro no mês', money(res.lucro)], ['Margem', res.margem !== null ? `${fmt(res.margem, 1)}%` : '—']] },
    { titulo: 'Produção mensal', colunas: [{ titulo: 'Mês' }, { titulo: 'Litros', tipo: 'numero', casas: 0 }], linhas: porMes.map((p) => [mesTxt(p.periodo), p.litros]) },
    { titulo: 'Resultado mensal', colunas: [{ titulo: 'Mês' }, { titulo: 'Receita', tipo: 'dinheiro' }, { titulo: 'Custo', tipo: 'dinheiro' }, { titulo: 'Resultado', tipo: 'dinheiro' }], linhas: financeiro.map((f) => [mesTxt(f.m), f.receita, f.custo, f.receita - f.custo]) },
    { titulo: 'Animais', colunas: [{ titulo: 'Brinco' }, { titulo: 'Nome' }, { titulo: 'Categoria' }, { titulo: 'DEL', tipo: 'numero', casas: 0 }, { titulo: 'Parto previsto', tipo: 'data' }, { titulo: 'Secagem prevista', tipo: 'data' }], linhas: sit.map(({ v, s }) => [v.brinco, v.nome, s.categoria, s.del, s.partoPrevisto, s.secagemPrevista]) },
    { titulo: 'Agenda', colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Evento' }, { titulo: 'Animal' }, { titulo: 'Descrição' }], linhas: agenda.map((a) => [a.data, a.tipo, nameOf('vacas', a.vaca), a.texto]) },
  ];

  if (!(db.vacas ?? []).length)
    return (
      <Empty title="Nenhum animal de leite cadastrado.">
        <Link to="/leite/vacas">Cadastre os animais</Link> para começar a controlar a produção.
      </Empty>
    );
  return (
    <>
      <Panel
        title="Indicadores"
        aside={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="month" aria-label="Mês" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
            <button className="btn" onClick={() => imprimirRelatorio(`Gado de leite — ${farm.nome}`, `Mês ${mesTxt(mes)} · emitido em ${new Date().toLocaleDateString('pt-BR')}`, exportar()) || toast('Libere as janelas pop-up para gerar o PDF.', 'erro')}>
              Exportar PDF
            </button>
            <button className="btn" onClick={() => baixar(gerarXlsx(exportar()), `leite-${mes}.xlsx`)}>
              Exportar Excel
            </button>
          </div>
        }
      >
        <Metrics
          items={[
            { label: 'Animais ativos', value: String(vacas.length) },
            { label: 'Vacas em lactação', value: String(lact.length) },
            { label: 'Produção do último dia', value: ultimoDia ? fmt(ultimoDia.litros, 0) : '—', unit: ultimoDia ? `L (${fmtDate(ultimoDia.data).slice(0, 5)})` : '' },
            { label: 'Média por vaca', value: ultimoDia ? fmt(ultimoDia.media, 1) : '—', unit: 'L/dia' },
            { label: 'Média dos últimos 7 dias', value: fmt(media7, 0), unit: 'L/dia' },
            { label: `Produção em ${mesTxt(mes)}`, value: fmt(res.litros, 0), unit: 'L' },
            { label: 'Produção no ano', value: fmt(resAno.litros, 0), unit: 'L' },
            { label: 'DEL médio', value: lact.length ? fmt(delMedio, 0) : '—', unit: 'dias' },
            { label: 'Intervalo entre partos', value: ipp.length ? fmt(ipp.reduce((a, b) => a + b, 0) / ipp.length, 0) : '—', unit: ipp.length ? 'dias' : '' },
          ]}
        />
      </Panel>
      <Panel title={`Resultado de ${mesTxt(mes)}`}>
        <Metrics
          items={[
            { label: 'Receita', value: money(res.receita) },
            { label: 'Custo total', value: money(res.custo) },
            { label: 'Custo por litro', value: money(res.custoLitro) },
            { label: 'Custo alimentar por litro', value: money(res.custoAlimentarLitro) },
            { label: 'Preço médio recebido', value: res.precoMedio ? money(res.precoMedio) : '—', unit: '/L' },
            { label: 'Lucro', value: money(res.lucro), tone: res.lucro >= 0 ? 'positivo' : 'negativo' },
            { label: 'Margem', value: res.margem !== null ? `${fmt(res.margem, 1)}%` : '—' },
            { label: 'Leite descartado', value: fmt(res.descarte, 0), unit: 'L' },
          ]}
        />
        <p className="muted small">
          Custos: alimentação {money(res.alimentacao)}, sanidade {money(res.sanidade)}, reprodução {money(res.reproducao)} e {money(res.outras)} de despesas do financeiro com atividade “Leite” (energia, mão de
          obra, manutenção…). Receita no ano: {money(resAno.receita)} · resultado no ano: {money(resAno.lucro)}.
        </p>
      </Panel>
      {(carencias.length > 0 || quedas.length > 0) && (
        <Panel title="Atenção">
          <ul className="alertas-estoque">
            {carencias.map((c) => (
              <li key={c.id} className="vencido">
                {nameOf('vacas', c.vaca)}: leite impróprio para venda até {fmtDate(c.leiteLiberado)} ({c.produto || c.tipo}).
              </li>
            ))}
            {quedas.map((q) => (
              <li key={q.vaca}>
                {nameOf('vacas', q.vaca)}: produção caiu {fmt(q.queda, 0)}% ({fmt(q.antes, 1)} → {fmt(q.agora, 1)} L/dia).
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grade" style={{ '--min': '360px' } as CSSProperties}>
        <Panel title="Produção mensal">
          <BarChart title="Produção mensal" data={porMes.map((p) => ({ label: mesTxt(p.periodo), value: p.litros }))} format={(v) => L(v)} color={PALETA[2]} />
        </Panel>
        <Panel title="Receita e custo por mês">
          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="n">Receita</th>
                  <th className="n">Custo</th>
                  <th className="n">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {financeiro.map((f) => (
                  <tr key={f.m}>
                    <td>{mesTxt(f.m)}</td>
                    <td className="n">{money(f.receita)}</td>
                    <td className="n">{money(f.custo)}</td>
                    <td className={'n ' + (f.receita - f.custo < 0 ? 'negativo' : '')}>{money(f.receita - f.custo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Rebanho leiteiro">
          <Donut title="Animais por categoria" data={[...porCategoria].map(([label, value]) => ({ label, value }))} format={(v) => fmt(v, 0)} />
        </Panel>
        <Panel title="Próximos eventos (30 dias)">
          {agenda.length ? (
            <ul className="lista-simples">
              {agenda.map((a, i) => (
                <li key={i} className={a.data < hoje ? 'negativo' : ''}>
                  <strong>{fmtDate(a.data)}</strong> · {a.tipo} · <Link to={`/leite/vaca/${a.vaca}`}>{nameOf('vacas', a.vaca)}</Link>: {a.texto}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nada programado.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

function ResumoProducao() {
  const { db } = useApp();
  const [por, setPor] = useState<'dia' | 'semana' | 'mes' | 'ano'>('dia');
  const serie = producaoAgrupada(db, por);
  if (!serie.length) return null;
  const rot = (p: string) => (por === 'mes' ? mesTxt(p) : por === 'ano' ? p : fmtDate(p).slice(0, 5));
  return (
    <Panel title="Produção" aside={<Tabs label="Período" value={por} onChange={setPor} options={[['dia', 'Diária'], ['semana', 'Semanal'], ['mes', 'Mensal'], ['ano', 'Anual']]} />}>
      <BarChart title="Produção" data={serie.slice(por === 'dia' ? -21 : por === 'semana' ? -16 : -12).map((p) => ({ label: rot(p.periodo), value: p.litros }))} format={(v) => L(v)} color={PALETA[2]} />
    </Panel>
  );
}

function GraficosQualidade() {
  const { db } = useApp();
  const q = [...(db.qualidadeLeite ?? [])].sort((a, b) => a.data.localeCompare(b.data));
  if (q.length < 2) return null;
  const s = (k: string) => q.filter((x) => x[k]).map((x) => ({ label: fmtDate(x.data).slice(3), value: n(x[k]) }));
  return (
    <div className="grade" style={{ '--min': '320px' } as CSSProperties}>
      <Panel title="CCS (mil células/mL)">
        <LineChart title="CCS" data={s('ccs')} format={(v) => fmt(v, 0)} />
      </Panel>
      <Panel title="CPP (mil UFC/mL)">
        <LineChart title="CPP" data={s('cpp')} format={(v) => fmt(v, 0)} />
      </Panel>
      <Panel title="Gordura e proteína (%)">
        <LineChart title="Gordura" data={s('gordura')} format={(v) => fmt(v, 2) + '%'} />
        <LineChart title="Proteína" data={s('proteina')} format={(v) => fmt(v, 2) + '%'} color={PALETA[1]} />
      </Panel>
    </div>
  );
}

// ---------------- Ficha do animal ----------------
export function FichaVaca() {
  const { id } = useParams();
  const { db, nameOf } = useApp();
  const v = (db.vacas ?? []).find((x) => x.id === id);
  if (!v) return <Empty title="Animal não encontrado." />;
  const s = situacaoVaca(db, v);
  const curva = curvaLactacao(db, v);
  const ev = eventosDa(db, v.id!).reverse();
  const san = (db.sanidadeLeite ?? []).filter((x) => x.vaca === id).sort((a, b) => b.data.localeCompare(a.data));
  const ord = (db.ordenhas ?? []).filter((o) => o.vaca === id);
  const total = ord.reduce((t, o) => t + litrosOrdenha(o), 0);
  const crias = (db.vacas ?? []).filter((x) => x.mae === id);
  return (
    <>
      <PageHeader
        title={`${v.brinco}${v.nome ? ' · ' + v.nome : ''}`}
        desc={[v.raca, s.categoria, v.lote && `lote ${v.lote}`, v.nascimento && `nascida em ${fmtDate(v.nascimento)}`].filter(Boolean).join(' · ')}
        sector="pecuaria"
        actions={
          <Link className="btn" to="/leite/vacas">
            Voltar aos animais
          </Link>
        }
      />
      <Metrics
        items={[
          { label: 'Categoria', value: s.categoria },
          { label: 'Dias em lactação (DEL)', value: s.del !== null ? String(s.del) : '—' },
          { label: 'Último parto', value: s.ultimoParto ? fmtDate(s.ultimoParto) : '—' },
          { label: 'Parto previsto', value: s.partoPrevisto ? fmtDate(s.partoPrevisto) : '—' },
          { label: 'Secagem prevista', value: s.secagemPrevista ? fmtDate(s.secagemPrevista) : '—' },
          { label: 'Intervalo entre partos', value: s.intervaloPartos !== null ? fmt(s.intervaloPartos, 0) : '—', unit: s.intervaloPartos !== null ? 'dias' : '' },
          { label: 'Produção registrada', value: fmt(total, 0), unit: 'L' },
        ]}
      />
      <Panel title="Curva de lactação">
        <LineChart title="Curva de lactação" data={curva.map((c) => ({ label: c.del !== null ? `DEL ${c.del}` : fmtDate(c.data).slice(0, 5), value: c.litros }))} format={(x) => L(x, 1)} color={PALETA[2]} />
      </Panel>
      <div className="grade" style={{ '--min': '360px' } as CSSProperties}>
        <Panel title="Reprodução">
          {ev.length ? (
            <ul className="lista-simples">
              {ev.map((e) => (
                <li key={e.id}>
                  {fmtDate(e.data)} · {e.tipo}
                  {e.semen ? ` (${e.semen})` : ''}
                  {e.resultado ? `: ${e.resultado}` : ''}
                  {e.cria ? ` · cria ${e.cria}` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Sem eventos.</p>
          )}
          {crias.length > 0 && <p className="small">Crias: {crias.map((c) => c.brinco).join(', ')}</p>}
          {v.mae && <p className="small">Mãe: <Link to={`/leite/vaca/${v.mae}`}>{nameOf('vacas', v.mae)}</Link></p>}
        </Panel>
        <Panel title="Histórico sanitário">
          {san.length ? (
            <ul className="lista-simples">
              {san.map((x) => (
                <li key={x.id}>
                  {fmtDate(x.data)} · {x.tipo}
                  {x.produto ? `: ${x.produto}` : ''}
                  {x.leiteLiberado ? ` · leite liberado em ${fmtDate(x.leiteLiberado)}` : ''}
                  {x.custo ? ` · ${money(n(x.custo))}` : ''}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Sem registros.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
