import { useState, type CSSProperties } from 'react';
import { useTela } from '../tela.ts';
import { Link } from 'react-router';
import {
  SECTORS,
  alertas,
  animaisAtivos,
  financeTotals,
  harvestGroups,
  dieselSummary,
  sacas,
  scHa,
  fmt,
  money,
  n,
  sum,
  today,
  fmtDate,
  agendaLeite,
  type SectorKey,
} from '@agro/shared';
import { inventariosPendentes } from '@agro/shared';
import { PrevisaoResumo } from './Previsao.tsx';
import { CotacoesAgricolas } from '../components/Cotacoes.tsx';
import { BoiGordoBrasil, MercadoPecuarioRS } from '../components/MercadoPecuario.tsx';
import { useApp } from '../state.tsx';
import { Metrics, Panel, Empty } from '../components/ui.tsx';
import { ProximasAplicacoes } from '../components/ProximasAplicacoes.tsx';
import { BarChart, Donut, PALETA } from '../components/charts.tsx';

export function Overview() {
  const { db, rows, farm, nameOf, safraFiltro } = useApp();
  const areas = rows('areas');
  const areaCad = sum(areas, 'area');
  const areaTotal = n(farm.propriedade.area) || areaCad;
  const fin = financeTotals(rows('financeiro'));
  const colh = harvestGroups(rows('colheitas'));
  const alerts = [
    ...alertas(db, nameOf),
    // gado de leite: partos, secagens, diagnósticos e carências dos próximos 7 dias
    ...agendaLeite(db, today(), 7).map((a) => ({ tipo: (a.tipo === 'Carência' ? 'manejo' : 'agenda') as 'manejo' | 'agenda', texto: `Leite · ${nameOf('vacas', a.vaca)}: ${a.texto} (${fmtDate(a.data)})`, section: 'vacas', id: a.vaca })),
  ];
  const tela = useTela();
  const [todosAvisos, setTodosAvisos] = useState(false);
  // celular mostra menos avisos para os indicadores e setores não ficarem lá embaixo
  const limiteAvisos = todosAvisos ? alerts.length : tela.celular ? 5 : 12;
  const hoje = today();
  const diesel = dieselSummary(db).filter((d) => safraFiltro === '*' || d.safra === safraFiltro);
  const pendentes = (db.tarefas ?? []).filter((t) => t.status === 'Pendente').sort((a, b) => a.data.localeCompare(b.data));
  const chuvaAno = sum((db.clima ?? []).filter((c) => c.data?.startsWith(hoje.slice(0, 4))), 'mm');
  const estoqueBaixo = (db.estoque ?? []).filter((e) => e.minimo && n(e.quantidade) <= n(e.minimo)).length;
  const usos = new Map<string, number>();
  for (const a of areas) usos.set(a.uso || 'Sem uso definido', (usos.get(a.uso || 'Sem uso definido') ?? 0) + n(a.area));

  const setores: { key: SectorKey; to: string; kpis: [string, string][]; links: [string, string][] }[] = [
    {
      key: 'agricultura',
      to: '/talhoes',
      kpis: [
        ['Talhões', `${areas.length} · ${fmt(areaCad)} ha`],
        ['Plantios na safra', String(rows('plantios').length)],
        ['Produção colhida', `${fmt(sacas(colh.reduce((a, g) => a + g.kg, 0)), 0)} sc`],
      ],
      links: [
        ['Plantios', '/m/plantios'],
        ['Aplicações', '/m/aplicacoes'],
        ['Colheitas', '/m/colheitas'],
      ],
    },
    {
      key: 'pecuaria',
      to: '/rebanho',
      kpis: [
        ['Animais ativos', fmt(animaisAtivos(db), 0)],
        ['Pesagens registradas', String((db.pesagens ?? []).length)],
        ['Manejos próximos (7 dias)', String(alerts.filter((a) => a.tipo === 'manejo').length)],
      ],
      links: [
        ['Pesagens', '/m/pesagens'],
        ['Manejos', '/m/manejos'],
        ['Crias', '/m/crias'],
      ],
    },
    {
      key: 'forragens',
      to: '/m/forragens',
      kpis: [
        ['Forragens', `${fmt(sum(rows('forragens'), 'kg'), 0)} kg`],
        ['Consumo registrado', `${fmt(sum(db.alimentacao ?? [], 'kg'), 0)} kg`],
        ['Custo do consumo', money((db.alimentacao ?? []).reduce((a, r) => a + n(r.kg) * n(r.preco), 0))],
      ],
      links: [
        ['Forragens', '/m/forragens'],
        ['Consumo', '/m/alimentacao'],
      ],
    },
    {
      key: 'maquinas',
      to: '/m/maquinas',
      kpis: [
        ['Máquinas', String((db.maquinas ?? []).length)],
        ['Saldo de diesel', `${fmt(diesel.reduce((a, d) => a + d.saldo, 0), 0)} L`],
        ['Horas trabalhadas', `${fmt(sum(rows('operacoes'), 'horas'), 1)} h`],
      ],
      links: [
        ['Diesel', '/m/diesel'],
        ['Abastecimentos', '/m/abastecimentos'],
        ['Manutenções', '/m/manutencoes'],
      ],
    },
    {
      key: 'financeiro',
      to: '/m/financeiro',
      kpis: [
        ['Saldo de caixa', money(fin.saldo)],
        ['A receber', money(fin.aReceber)],
        ['A pagar', money(fin.aPagar)],
      ],
      links: [
        ['Resultados', '/resultados'],
        ['Contratos', '/m/contratos'],
        ['Patrimônio', '/m/patrimonio'],
      ],
    },
    {
      key: 'estoque',
      to: '/m/estoque',
      kpis: [
        ['Itens em estoque', String((db.estoque ?? []).length)],
        ['Abaixo do mínimo', String(estoqueBaixo)],
        ['Compras cadastradas', String((db.precos ?? []).length)],
      ],
      links: [
        ['Compra X Preço', '/compras'],
        ['Comparação', '/comparacao'],
      ],
    },
    {
      key: 'clima',
      to: '/m/clima',
      kpis: [
        [`Chuva em ${hoje.slice(0, 4)}`, `${fmt(chuvaAno, 0)} mm`],
        ['Tarefas pendentes', String(pendentes.length)],
        ['Próxima tarefa', pendentes[0] ? pendentes[0].descricao : '—'],
      ],
      links: [
        ['Chuvas', '/m/clima'],
        ['Agenda', '/m/tarefas'],
      ],
    },
  ];

  const prodPorCultura = new Map<string, number>();
  for (const g of colh) prodPorCultura.set(g.cultura, (prodPorCultura.get(g.cultura) ?? 0) + sacas(g.kg));

  return (
    <>
      <AvisoInventario />
      <Metrics
        items={[
          { label: 'Área total', value: fmt(areaTotal), unit: 'ha' },
          { label: 'Área em talhões', value: fmt(areaCad), unit: 'ha' },
          { label: 'Animais ativos', value: fmt(animaisAtivos(db), 0) },
          { label: 'Receitas realizadas', value: money(fin.receitas) },
          { label: 'Despesas realizadas', value: money(fin.despesas) },
          { label: 'Saldo de caixa', value: money(fin.saldo), tone: fin.saldo >= 0 ? 'positivo' : 'negativo' },
        ]}
      />

      <div style={{ marginTop: 16 }}>
        <PrevisaoResumo />
      </div>
      <section className="cotacoes-mercado-secao" aria-labelledby="titulo-cotacoes">
        <h2 id="titulo-cotacoes" className="secao-titulo">Cotações de mercado</h2>
        <CotacoesAgricolas />
        <MercadoPecuarioRS />
        <BoiGordoBrasil />
      </section>
      <div className="grade" style={{ '--min': '340px', marginTop: 16 } as CSSProperties}>
        <ProximasAplicacoes />
        <Panel title="Precisa de atenção" aside={<span className="muted small">{alerts.length} aviso(s)</span>}>
          {alerts.length ? (
            <>
              <ul className="alertas">
                {alerts.slice(0, limiteAvisos).map((a, i) => (
                  <li key={i}>
                    <span className={'etiqueta ' + (a.tipo === 'conta' || a.tipo === 'validade' ? 'alerta' : 'grao')}>{rotulo[a.tipo]}</span>
                    <Link to={`/m/${a.section}`}>{a.texto}</Link>
                  </li>
                ))}
              </ul>
              {alerts.length > limiteAvisos && (
                <button className="btn texto" style={{ marginTop: 6 }} onClick={() => setTodosAvisos(true)}>
                  Ver todos os {alerts.length} avisos
                </button>
              )}
            </>
          ) : (
            <Empty title="Nada pendente.">Estoque, contas, manejos, revisões e agenda estão em dia.</Empty>
          )}
        </Panel>
        <Panel title="Produtividade da safra">
          {colh.length ? (
            <BarChart
              title="sc/ha por talhão"
              data={colh.map((g) => ({ label: `${nameOf('areas', g.talhao)} · ${g.cultura}`, value: scHa(g) }))}
              format={(v) => fmt(v, 1) + ' sc/ha'}
              color={PALETA[1]}
            />
          ) : (
            <Empty title="Nenhuma colheita nesta safra.">
              <Link to="/m/colheitas">Lançar colheita</Link>
            </Empty>
          )}
        </Panel>
      </div>

      <h2 style={{ margin: '28px 0 12px' }}>Setores</h2>
      <div className="setores">
        {setores.map((s) => (
          <article key={s.key} className="setor" style={{ '--setor': SECTORS[s.key].color } as CSSProperties}>
            <h3>
              <Link to={s.to} style={{ color: 'inherit', textDecoration: 'none' }}>
                {SECTORS[s.key].title}
              </Link>
            </h3>
            <dl>
              {s.kpis.map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="links">
              {s.links.map(([l, to]) => (
                <Link key={to} to={to}>
                  {l}
                </Link>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="grade" style={{ '--min': '340px', marginTop: 16 } as CSSProperties}>
        <Panel title="Uso das áreas">
          <Donut title="Área por uso" data={[...usos].map(([label, value]) => ({ label, value }))} format={(v) => fmt(v) + ' ha'} />
        </Panel>
        <Panel title="Produção por cultura">
          <BarChart title="Produção por cultura" data={[...prodPorCultura].map(([label, value]) => ({ label, value }))} format={(v) => fmt(v, 0) + ' sc'} />
        </Panel>
      </div>
    </>
  );
}

const rotulo: Record<string, string> = {
  estoque: 'Estoque',
  validade: 'Vencido',
  manejo: 'Manejo',
  conta: 'Conta',
  maquina: 'Revisão',
  agenda: 'Agenda',
};

/** Ciclos finalizados sem conferência de estoque: lembrete até o inventário ser confirmado. */
function AvisoInventario() {
  const { ciclos } = useApp();
  const pendentes = inventariosPendentes(ciclos);
  if (!pendentes.length) return null;
  const p = pendentes[0];
  return (
    <div className="aviso-inventario" role="status">
      <span>
        <strong>Inventário pendente:</strong> {pendentes.map((x) => `${x.tipo} ${x.safra}`).join(', ')} {pendentes.length > 1 ? 'foram finalizados' : 'foi finalizado'} sem conferir o estoque. O saldo do sistema continua valendo até a contagem.
      </span>
      <Link className="btn" to={`/inventario?safra=${encodeURIComponent(p.safra)}&ciclo=${encodeURIComponent(p.tipo)}`}>
        Conferir estoque
      </Link>
    </div>
  );
}
