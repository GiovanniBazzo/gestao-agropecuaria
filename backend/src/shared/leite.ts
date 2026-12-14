// Gado de leite: produção, lactação, reprodução, sanidade, custos e indicadores.
import type { Rec } from './sections.ts';
import { type Db, n, has, addDays, daysBetween, today, sum, estoqueAlimentos, fmtDate } from './calc.ts';

/** Gestação média de bovinos de leite (dias) e período seco antes do parto. Ajuste aqui se necessário. */
export const GESTACAO_DIAS = 283;
export const PERIODO_SECO_DIAS = 60;

export const litrosOrdenha = (o: Rec) => n(o.manha) + n(o.tarde) + n(o.noite);
const porData = (a: Rec, b: Rec) => (a.data ?? '').localeCompare(b.data ?? '');
export const eventosDa = (db: Db, vaca: string) => (db.eventosLeite ?? []).filter((e) => e.vaca === vaca).sort(porData);

/** Último parto e situação reprodutiva/produtiva da vaca, derivados dos eventos. */
export function situacaoVaca(db: Db, v: Rec, hoje = today()) {
  const ev = eventosDa(db, v.id ?? '');
  const ultimoParto = [...ev].reverse().find((e) => e.tipo === 'Parto');
  const ultimaSecagem = [...ev].reverse().find((e) => e.tipo === 'Secagem');
  const emLactacao = ultimoParto ? !ultimaSecagem || ultimaSecagem.data < ultimoParto.data : v.categoria === 'Vaca em lactação';
  const seca = !emLactacao && (ultimoParto ? true : v.categoria === 'Vaca seca');
  const del = emLactacao && ultimoParto ? daysBetween(ultimoParto.data, hoje) : null;
  // gestação: última cobertura depois do último parto/aborto, sem diagnóstico "Vazia" depois dela
  const desde = [...ev].reverse().find((e) => e.tipo === 'Parto' || e.tipo === 'Aborto')?.data ?? '';
  const coberturas = ev.filter((e) => (e.tipo === 'Inseminação artificial' || e.tipo === 'Monta natural') && e.data > desde);
  const cobertura = coberturas.at(-1);
  const diag = cobertura ? ev.filter((e) => e.tipo === 'Diagnóstico de gestação' && e.data >= cobertura.data).at(-1) : undefined;
  const prenhe = !!cobertura && diag?.resultado === 'Prenhe';
  const vazia = diag?.resultado === 'Vazia';
  const partoPrevisto = cobertura && !vazia ? addDays(cobertura.data, GESTACAO_DIAS) : '';
  const partos = ev.filter((e) => e.tipo === 'Parto').map((e) => e.data);
  const intervalos = partos.slice(1).map((d, i) => daysBetween(partos[i], d));
  return {
    categoria: v.situacao !== 'Ativa' ? v.categoria : emLactacao ? 'Vaca em lactação' : seca && (ultimoParto || v.categoria === 'Vaca seca') ? 'Vaca seca' : v.categoria,
    emLactacao,
    del,
    ultimoParto: ultimoParto?.data ?? '',
    cobertura: cobertura?.data ?? '',
    diagnosticoPendente: !!cobertura && !diag && daysBetween(cobertura.data, hoje) >= 30,
    prenhe,
    partoPrevisto,
    secagemPrevista: partoPrevisto && emLactacao ? addDays(partoPrevisto, -PERIODO_SECO_DIAS) : '',
    intervaloPartos: intervalos.length ? intervalos.reduce((a, b) => a + b, 0) / intervalos.length : null,
  };
}

/** Leite impróprio para venda: carência ativa de medicamento. */
export function carenciasAtivas(db: Db, hoje = today()) {
  return (db.sanidadeLeite ?? []).filter((s) => s.leiteLiberado && s.leiteLiberado > hoje);
}

/** Litros por dia (produção total e descartada) num intervalo. */
export function producaoPorDia(db: Db, ini?: string, fim?: string) {
  const m = new Map<string, { data: string; litros: number; descarte: number; vacas: Set<string> }>();
  for (const o of db.ordenhas ?? []) {
    if ((ini && o.data < ini) || (fim && o.data > fim)) continue;
    const d = m.get(o.data) ?? { data: o.data, litros: 0, descarte: 0, vacas: new Set<string>() };
    d.litros += litrosOrdenha(o);
    d.descarte += n(o.descarte);
    if (litrosOrdenha(o) > 0) d.vacas.add(o.vaca);
    m.set(o.data, d);
  }
  return [...m.values()].sort((a, b) => a.data.localeCompare(b.data)).map((d) => ({ data: d.data, litros: d.litros, descarte: d.descarte, vacas: d.vacas.size, media: d.vacas.size ? d.litros / d.vacas.size : 0 }));
}
/** Soma de litros por período (dia, semana, mês, ano). */
export function producaoAgrupada(db: Db, por: 'dia' | 'semana' | 'mes' | 'ano') {
  const chave = (d: string) => {
    if (por === 'dia') return d;
    if (por === 'mes') return d.slice(0, 7);
    if (por === 'ano') return d.slice(0, 4);
    const x = new Date(d + 'T12:00:00');
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x.toISOString().slice(0, 10);
  };
  const m = new Map<string, number>();
  for (const d of producaoPorDia(db)) m.set(chave(d.data), (m.get(chave(d.data)) ?? 0) + d.litros);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([periodo, litros]) => ({ periodo, litros }));
}

/** Curva de lactação: litros/dia por dia em lactação (DEL) desde o último parto. */
export function curvaLactacao(db: Db, v: Rec) {
  const ev = eventosDa(db, v.id ?? '');
  const parto = [...ev].reverse().find((e) => e.tipo === 'Parto');
  return (db.ordenhas ?? [])
    .filter((o) => o.vaca === v.id && (!parto || o.data >= parto.data))
    .sort(porData)
    .map((o) => ({ data: o.data, del: parto ? daysBetween(parto.data, o.data) : null, litros: litrosOrdenha(o) }));
}

/** Vacas com queda de produção: média dos últimos 7 dias 15% ou mais abaixo da média dos 21 dias anteriores. */
export function quedasProducao(db: Db, hoje = today(), limite = 15) {
  const out: { vaca: string; antes: number; agora: number; queda: number }[] = [];
  const ini7 = addDays(hoje, -7);
  const ini28 = addDays(hoje, -28);
  for (const v of (db.vacas ?? []).filter((x) => x.situacao === 'Ativa')) {
    const os = (db.ordenhas ?? []).filter((o) => o.vaca === v.id);
    const rec = os.filter((o) => o.data > ini7 && o.data <= hoje);
    const ant = os.filter((o) => o.data > ini28 && o.data <= ini7);
    if (!rec.length || !ant.length) continue;
    const agora = rec.reduce((s, o) => s + litrosOrdenha(o), 0) / rec.length;
    const antes = ant.reduce((s, o) => s + litrosOrdenha(o), 0) / ant.length;
    const queda = antes > 0 ? ((antes - agora) / antes) * 100 : 0;
    if (queda >= limite) out.push({ vaca: v.id!, antes, agora, queda });
  }
  return out.sort((a, b) => b.queda - a.queda);
}

/** Custos e resultado da atividade leiteira num período (datas ISO). */
export function resultadoLeite(db: Db, ini: string, fim: string) {
  const dentro = (r: Rec) => r.data >= ini && r.data <= fim;
  const precoAlim = new Map(estoqueAlimentos(db).map((e) => [e.produto.toLowerCase(), e.custoKg]));
  const alimentacao = (db.tratoLeite ?? []).filter(dentro).reduce((s, t) => s + n(t.kg) * (n(t.preco) || precoAlim.get((t.produto ?? '').toLowerCase()) || 0), 0);
  const sanidade = sum((db.sanidadeLeite ?? []).filter(dentro), 'custo');
  const reproducao = sum((db.eventosLeite ?? []).filter(dentro), 'custo');
  // demais despesas lançadas no financeiro com atividade "Leite" (energia, mão de obra, manutenção…)
  const despFin = (db.financeiro ?? []).filter((f) => f.atividade === 'Leite' && f.tipo === 'Despesa' && f.status === 'Realizado' && (f.data ?? '') >= ini && (f.data ?? '') <= fim);
  const outras = sum(despFin, 'valor');
  const porCategoria = new Map<string, number>();
  for (const f of despFin) porCategoria.set(f.categoria || 'Outras', (porCategoria.get(f.categoria || 'Outras') ?? 0) + n(f.valor));
  const prod = producaoPorDia(db, ini, fim);
  const litros = prod.reduce((s, d) => s + d.litros, 0);
  const descarte = prod.reduce((s, d) => s + d.descarte, 0);
  const vendas = (db.vendasLeite ?? []).filter(dentro);
  const receita = sum(vendas, 'valor');
  const litrosVendidos = sum(vendas, 'litros');
  const custo = alimentacao + sanidade + reproducao + outras;
  return {
    litros,
    descarte,
    litrosVendidos,
    receita,
    precoMedio: litrosVendidos ? receita / litrosVendidos : 0,
    alimentacao,
    sanidade,
    reproducao,
    outras,
    outrasPorCategoria: [...porCategoria].map(([categoria, valor]) => ({ categoria, valor })),
    custo,
    custoLitro: litros ? custo / litros : 0,
    custoAlimentarLitro: litros ? alimentacao / litros : 0,
    lucro: receita - custo,
    margem: receita ? ((receita - custo) / receita) * 100 : null,
  };
}

export interface AgendaLeite {
  data: string;
  tipo: 'Parto' | 'Secagem' | 'Diagnóstico' | 'Sanidade' | 'Carência';
  vaca: string;
  texto: string;
}
/** Próximos eventos: partos, secagens, diagnósticos pendentes, doses/retornos e fim de carência. */
export function agendaLeite(db: Db, hoje = today(), dias = 30): AgendaLeite[] {
  const ate = addDays(hoje, dias);
  const out: AgendaLeite[] = [];
  for (const v of (db.vacas ?? []).filter((x) => x.situacao === 'Ativa')) {
    const s = situacaoVaca(db, v, hoje);
    if (s.partoPrevisto && s.partoPrevisto <= ate && s.partoPrevisto >= addDays(hoje, -15)) out.push({ data: s.partoPrevisto, tipo: 'Parto', vaca: v.id!, texto: `Parto previsto${s.prenhe ? '' : ' (gestação não confirmada)'}` });
    if (s.secagemPrevista && s.secagemPrevista <= ate) out.push({ data: s.secagemPrevista, tipo: 'Secagem', vaca: v.id!, texto: 'Secagem prevista' });
    if (s.diagnosticoPendente) out.push({ data: addDays(s.cobertura, 30), tipo: 'Diagnóstico', vaca: v.id!, texto: `Diagnóstico de gestação pendente (cobertura em ${fmtDate(s.cobertura)})` });
  }
  for (const x of db.sanidadeLeite ?? []) {
    if (x.proximo && x.proximo >= addDays(hoje, -7) && x.proximo <= ate) out.push({ data: x.proximo, tipo: 'Sanidade', vaca: x.vaca, texto: `${x.tipo}${x.produto ? ': ' + x.produto : ''}` });
    if (x.leiteLiberado && x.leiteLiberado > hoje) out.push({ data: x.leiteLiberado, tipo: 'Carência', vaca: x.vaca, texto: `Leite impróprio para venda até ${fmtDate(x.leiteLiberado)} (${x.produto || x.tipo})` });
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

/** Cria do parto vira um animal novo, ligado à mãe. */
export function criaDoParto(e: Rec, mae: Rec | undefined): Rec | null {
  if (e.tipo !== 'Parto' || !has(e.cria)) return null;
  return {
    brinco: e.cria.trim(),
    raca: mae?.raca ?? '',
    nascimento: e.data,
    origem: 'Nascida na propriedade',
    categoria: e.sexoCria === 'Macho' ? 'Terneiro' : 'Terneira',
    lote: mae?.lote ?? '',
    situacao: 'Ativa',
    mae: e.vaca,
  };
}
