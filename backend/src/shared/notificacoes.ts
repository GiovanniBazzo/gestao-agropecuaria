// Central de notificações: tudo é calculado a partir dos registros, então o que foi feito, pago ou conferido some sozinho.
import { addDays, alertasEstoque, daysBetween, estoqueInsumos, fmtDate, has, intervalosAplicacao, money, n, proximasAplicacoes, talhoesAplicacao, today } from './calc.ts';
import { parcelasDe, valorParcela } from './financas.ts';
import { necessidadesPlano } from './planejamento.ts';
import { inventariosPendentes, type CiclosPropriedade } from './safras.ts';
import type { Rec } from './sections.ts';

type Db = Record<string, Rec[]>;

export type GrupoNotificacao = 'Aplicações' | 'Carência' | 'Contas' | 'Financiamentos e contratos' | 'Máquinas' | 'Rebanho' | 'Estoque' | 'Lavoura' | 'Agenda';
export interface Notificacao {
  /** Chave estável: a mesma situação gera sempre a mesma chave (para marcar como lida sem repetir). */
  id: string;
  grupo: GrupoNotificacao;
  texto: string;
  data: string; // data de referência (vencimento, prevista…)
  nivel: 'atrasado' | 'hoje' | 'proximo' | 'info';
  link: string;
}
export interface OpcoesNotificacao {
  hoje?: string;
  /** Dias de antecedência para avisar o que vence ou está previsto. */
  antecedencia?: number;
  ciclos?: CiclosPropriedade;
  minimos?: Record<string, number>;
  safraAtiva?: string;
}

const nivelDe = (data: string, hoje: string): Notificacao['nivel'] => (data < hoje ? 'atrasado' : data === hoje ? 'hoje' : 'proximo');

export function notificacoes(db: Db, nomes: (section: string, id?: string) => string, o: OpcoesNotificacao = {}): Notificacao[] {
  const hoje = o.hoje ?? today();
  const ant = o.antecedencia ?? 7;
  const ate = addDays(hoje, ant);
  const out: Notificacao[] = [];
  const add = (x: Notificacao) => !out.some((y) => y.id === x.id) && out.push(x);
  const quando = (d: string) => (d < hoje ? `atrasado desde ${fmtDate(d)}` : d === hoje ? 'hoje' : `em ${fmtDate(d)} (${daysBetween(hoje, d)} dia${daysBetween(hoje, d) > 1 ? 's' : ''})`);

  // aplicações previstas
  for (const p of proximasAplicacoes(db, undefined, hoje))
    if (p.data <= ate && p.data >= addDays(hoje, -30))
      add({ id: `apl:${p.id}:${p.data}`, grupo: 'Aplicações', texto: `Aplicação ${p.ultima.proximaEntrada ? `(${p.ultima.proximaEntrada}) ` : ''}em ${nomes('areas', p.talhao)} · ${p.cultura}: ${quando(p.data)}`, data: p.data, nivel: nivelDe(p.data, hoje), link: '/m/aplicacoes' });
  // carência: talhões que ainda não podem ser colhidos
  for (const a of db.aplicacoes ?? []) {
    const i = intervalosAplicacao(a);
    if (!i.carencia || !i.colheitaLiberada || i.colheitaLiberada < hoje || (a.data ?? '') > hoje) continue;
    const talhoes = talhoesAplicacao(a).map((t) => nomes('areas', t.talhao)).join(', ') || nomes('areas', a.talhao);
    add({ id: `car:${a.id}`, grupo: 'Carência', texto: `${talhoes} (${a.cultura}) em carência: colheita liberada a partir de ${fmtDate(i.colheitaLiberada)}`, data: i.colheitaLiberada, nivel: 'info', link: '/m/aplicacoes' });
  }
  // contas a pagar e a receber
  for (const f of db.financeiro ?? [])
    if (f.status === 'Pendente' && f.vencimento && f.vencimento <= ate && f.vencimento >= addDays(hoje, -90))
      add({ id: `fin:${f.id}:${f.vencimento}`, grupo: 'Contas', texto: `${f.tipo === 'Receita' ? 'A receber' : 'A pagar'}: ${f.descricao || f.categoria} · ${money(n(f.valor))} · ${quando(f.vencimento)}`, data: f.vencimento, nivel: nivelDe(f.vencimento, hoje), link: '/m/financeiro' });
  // parcelas de financiamentos e arrendamentos; fim de contratos
  for (const sec of ['financiamentos', 'arrendamentos'])
    for (const r of db[sec] ?? [])
      for (const p of parcelasDe(r))
        if (p.situacao !== 'Paga' && p.vencimento && p.vencimento <= ate && p.vencimento >= addDays(hoje, -90))
          add({
            id: `par:${sec}:${r.id}:${p.n}:${p.vencimento}`,
            grupo: 'Financiamentos e contratos',
            texto: `Parcela ${p.n} ${sec === 'financiamentos' ? `do financiamento ${r.instituicao ?? ''}` : `do arrendamento de ${r.talhoesNomes || nomes('areas', r.talhao)}`} · ${money(valorParcela(p))} · ${quando(p.vencimento)}`,
            data: p.vencimento,
            nivel: nivelDe(p.vencimento, hoje),
            link: sec === 'financiamentos' ? '/m/financiamentos' : '/contratos/arrendamentos',
          });
  for (const [sec, r] of [...(db.arrendamentos ?? []).map((r) => ['arrendamentos', r] as const), ...(db.contratos ?? []).map((r) => ['contratos', r] as const)]) {
    const fim = sec === 'arrendamentos' ? r.fim : r.vencimento;
    if (fim && fim >= hoje && fim <= addDays(hoje, Math.max(ant, 60)))
      add({ id: `ctr:${r.id}:${fim}`, grupo: 'Financiamentos e contratos', texto: `${sec === 'arrendamentos' ? `Arrendamento de ${r.talhoesNomes || nomes('areas', r.talhao)}${r.proprietario ? ` (${r.proprietario})` : ''}` : `Contrato ${r.nome ?? ''}`} termina ${quando(fim)}`, data: fim, nivel: 'proximo', link: sec === 'arrendamentos' ? '/contratos/arrendamentos' : '/contratos' });
  }
  // máquinas
  for (const m of db.manutencoes ?? [])
    if (m.proximo && m.proximo <= ate && !(db.manutencoes ?? []).some((x) => x.maquina === m.maquina && (x.data ?? '') > (m.data ?? '')))
      add({ id: `man:${m.id}:${m.proximo}`, grupo: 'Máquinas', texto: `Manutenção de ${nomes('maquinas', m.maquina)}${m.tipo ? ` (${m.tipo})` : ''}: ${quando(m.proximo)}`, data: m.proximo, nivel: nivelDe(m.proximo, hoje), link: '/m/manutencoes' });
  // rebanho: vacinas, tratamentos e pesagens
  for (const m of db.manejos ?? [])
    if (m.proximo && m.proximo <= ate && m.proximo >= addDays(hoje, -30))
      add({ id: `mnj:${m.id}:${m.proximo}`, grupo: 'Rebanho', texto: `${m.tipo || 'Manejo'} de ${nomes('rebanho', m.animal) || m.lote || 'rebanho'}: ${quando(m.proximo)}`, data: m.proximo, nivel: nivelDe(m.proximo, hoje), link: '/m/manejos' });
  for (const p of db.pesagens ?? [])
    if (p.proximo && p.proximo <= ate && p.proximo >= addDays(hoje, -30) && !(db.pesagens ?? []).some((x) => x.animal === p.animal && (x.data ?? '') > (p.data ?? '')))
      add({ id: `pes:${p.id}:${p.proximo}`, grupo: 'Rebanho', texto: `Pesagem de ${nomes('rebanho', p.animal) || 'lote'}: ${quando(p.proximo)}`, data: p.proximo, nivel: nivelDe(p.proximo, hoje), link: '/m/pesagens' });
  // lavoura: próximas vistorias de pragas e doenças
  for (const m of db.monitoramentos ?? [])
    if (m.proximo && m.proximo <= ate && m.proximo >= addDays(hoje, -30) && !(db.monitoramentos ?? []).some((x) => x.talhao === m.talhao && x.ocorrencia === m.ocorrencia && (x.data ?? '') > (m.data ?? '')))
      add({ id: `mon:${m.id}:${m.proximo}`, grupo: 'Lavoura', texto: `Vistoria de ${m.ocorrencia} em ${nomes('areas', m.talhao)}: ${quando(m.proximo)}`, data: m.proximo, nivel: nivelDe(m.proximo, hoje), link: '/m/monitoramentos' });
  // estoque: inventário pendente, validade, mínimo e falta para o planejado
  for (const p of inventariosPendentes(o.ciclos))
    add({ id: `inv:${p.safra}:${p.tipo}`, grupo: 'Estoque', texto: `Inventário pendente: ciclo ${p.tipo} ${p.safra} finalizado sem conferir o estoque`, data: p.finalizadaEm ?? hoje, nivel: 'info', link: `/inventario?safra=${encodeURIComponent(p.safra)}&ciclo=${encodeURIComponent(p.tipo)}` });
  for (const a of alertasEstoque(estoqueInsumos(db), o.minimos ?? {}, hoje))
    add({ id: `est:${a.texto}`, grupo: 'Estoque', texto: a.texto, data: hoje, nivel: a.nivel === 'vencido' ? 'atrasado' : 'info', link: '/m/estoque' });
  if (o.safraAtiva) {
    const planos = (db.planejamentos ?? []).filter((p) => p.safra === o.safraAtiva && !(db.plantios ?? []).some((x) => x.safra === p.safra && x.talhao === p.talhao));
    const faltam = necessidadesPlano(db, planos).filter((x) => x.comprar > 1e-9);
    if (faltam.length)
      add({ id: `plan:${o.safraAtiva}:${faltam.map((x) => x.chave + Math.round(x.comprar)).join(',')}`, grupo: 'Estoque', texto: `Insumos insuficientes para o planejamento ${o.safraAtiva}: ${faltam.map((x) => x.produto).join(', ')}`, data: hoje, nivel: 'info', link: '/m/planejamentos' });
  }
  // agenda
  for (const t of db.tarefas ?? [])
    if (t.status === 'Pendente' && has(t.data) && t.data <= ate)
      add({ id: `tar:${t.id}:${t.data}`, grupo: 'Agenda', texto: `${t.descricao}: ${quando(t.data)}`, data: t.data, nivel: nivelDe(t.data, hoje), link: '/m/tarefas' });
  const peso = { atrasado: 0, hoje: 1, proximo: 2, info: 3 };
  return out.sort((a, b) => peso[a.nivel] - peso[b.nivel] || a.data.localeCompare(b.data));
}
