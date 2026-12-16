// Financiamentos, arrendamentos e resultado financeiro do talhão.
import { type Rec } from './sections.ts';
import {
  type Db,
  n,
  has,
  round,
  today,
  addDays,
  listaJSON,
  mesesDoPeriodo,
  somarMeses,
  sacas,
  harvestGroups,
  allCosts,
  custoTotal,
  isSilagem,
  sementesSalvas,
  breakEven,
} from './calc.ts';

// ---------------- Parcelas ----------------
export interface Parcela {
  n: string;
  vencimento: string;
  amortizacao?: string;
  juros?: string;
  encargos?: string;
  valor: string;
  situacao: 'Pendente' | 'Paga';
  dataPagamento?: string;
  valorPago?: string;
}
export const parcelasDe = (r: Rec) => listaJSON(r.parcelas) as unknown as Parcela[];
export const antecipacoesDe = (r: Rec) => listaJSON(r.antecipacoes) as unknown as { data: string; valor: string; obs?: string }[];
/** Valor da parcela: amortização + juros + encargos (ou o valor informado). */
export const valorParcela = (p: Parcela) => (has(p.amortizacao) || has(p.juros) || has(p.encargos) ? n(p.amortizacao) + n(p.juros) + n(p.encargos) : n(p.valor));
export const valorPagoParcela = (p: Parcela) => (has(p.valorPago) ? n(p.valorPago) : valorParcela(p));
export type SituacaoParcela = 'Paga' | 'Pendente' | 'Atrasada';
export const situacaoParcela = (p: Parcela, hoje = today()): SituacaoParcela => (p.situacao === 'Paga' ? 'Paga' : p.vencimento && p.vencimento < hoje ? 'Atrasada' : 'Pendente');
const dias = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const s2 = (x: number) => String(round(x, 2));

// ---------------- Financiamentos ----------------
const unico = (r: Rec) => r.periodicidade === 'Pagamento único';
/** Quantidade total de parcelas do contrato. */
export function totalParcelas(r: Rec) {
  if (unico(r)) return 1;
  if (n(r.numParcelas) > 0) return Math.round(n(r.numParcelas));
  const m = mesesDoPeriodo(r.periodicidade);
  return Math.max(1, Math.floor((n(r.prazo) - n(r.carencia)) / m));
}
/** Primeiro vencimento: o informado ou, sem ele, um período após a carência (pagamento único: no fim do prazo). */
export function primeiroVencimento(r: Rec) {
  if (r.primeiroVencimento) return r.primeiroVencimento;
  if (!r.data) return '';
  return unico(r) ? somarMeses(r.data, Math.max(1, n(r.prazo))) : somarMeses(r.data, n(r.carencia) + mesesDoPeriodo(r.periodicidade));
}
/**
 * Gera as parcelas pelo sistema escolhido (Price ou SAC). As já pagas ficam como estão e as pendentes são
 * recalculadas sobre o saldo devedor (depois de amortizações antecipadas). Os juros entre a contratação
 * (ou a última parcela paga) e o início do primeiro período — a carência — vão na primeira parcela.
 */
export function gerarParcelasFinanciamento(r: Rec): Parcela[] {
  const pagas = parcelasDe(r).filter((p) => p.situacao === 'Paga').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const N = totalParcelas(r);
  const restantes = Math.max(1, N - pagas.length);
  const m = unico(r) ? 0 : mesesDoPeriodo(r.periodicidade);
  const taxa = n(r.taxa) / 100;
  const rPer = m ? (1 + taxa) ** (m / 12) - 1 : 0;
  const amortPaga = pagas.reduce((a, p) => a + n(p.amortizacao), 0);
  const antecip = antecipacoesDe(r).reduce((a, x) => a + n(x.valor), 0);
  let saldo = Math.max(0, n(r.valor) - amortPaga - antecip);
  const ultimaPaga = pagas.at(-1);
  const primeiro = ultimaPaga ? somarMeses(ultimaPaga.vencimento, m || 12) : primeiroVencimento(r);
  if (!primeiro || !(saldo > 0)) return pagas;
  const base = ultimaPaga?.vencimento ?? r.data ?? primeiro;
  // juros da carência: da base até o início do período da primeira parcela
  const inicioPeriodo = m ? somarMeses(primeiro, -m) : primeiro;
  const jurosCarencia = Math.max(0, dias(base, inicioPeriodo)) > 0 ? saldo * ((1 + taxa) ** (dias(base, inicioPeriodo) / 365) - 1) : 0;
  const encargos = n(r.encargos) / N;
  const pmt = rPer > 0 ? (saldo * rPer) / (1 - (1 + rPer) ** -restantes) : saldo / restantes;
  const sac = (r.sistema ?? '').startsWith('SAC');
  const out: Parcela[] = [...pagas];
  for (let i = 0; i < restantes; i++) {
    const juros = saldo * rPer + (i === 0 ? jurosCarencia : 0);
    let amort = sac || !m ? saldo / (restantes - i) : pmt - saldo * rPer;
    if (i === restantes - 1) amort = saldo;
    saldo = Math.max(0, saldo - amort);
    const p: Parcela = {
      n: String(pagas.length + i + 1),
      vencimento: m ? somarMeses(primeiro, i * m) : primeiro,
      amortizacao: s2(amort),
      juros: s2(juros),
      encargos: encargos ? s2(encargos) : '',
      valor: '',
      situacao: 'Pendente',
    };
    p.valor = s2(valorParcela(p));
    if (!p.encargos) delete p.encargos;
    out.push(p);
  }
  return out;
}

export interface ResumoFinanciamento {
  saldo: number;
  totalPago: number;
  totalAPagar: number;
  jurosAPagar: number;
  jurosPagos: number;
  atrasadas: number;
  valorAtrasado: number;
  proximo?: Parcela;
  quitado: boolean;
}
export function resumoFinanciamento(r: Rec, hoje = today()): ResumoFinanciamento {
  const ps = parcelasDe(r);
  const pagas = ps.filter((p) => p.situacao === 'Paga');
  const pend = ps.filter((p) => p.situacao !== 'Paga').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const antecip = antecipacoesDe(r).reduce((a, x) => a + n(x.valor), 0);
  const amortPaga = pagas.reduce((a, p) => a + (has(p.amortizacao) ? n(p.amortizacao) : valorParcela(p)), 0);
  const saldo = Math.max(0, n(r.valor) - amortPaga - antecip);
  const atrasadas = pend.filter((p) => p.vencimento < hoje);
  return {
    saldo: round(saldo, 2),
    totalPago: round(pagas.reduce((a, p) => a + valorPagoParcela(p), 0) + antecip, 2),
    totalAPagar: round(pend.reduce((a, p) => a + valorParcela(p), 0), 2),
    jurosAPagar: round(pend.reduce((a, p) => a + n(p.juros), 0), 2),
    jurosPagos: round(pagas.reduce((a, p) => a + n(p.juros), 0), 2),
    atrasadas: atrasadas.length,
    valorAtrasado: round(atrasadas.reduce((a, p) => a + valorParcela(p), 0), 2),
    proximo: pend[0],
    quitado: ps.length > 0 && !pend.length && saldo < 0.01,
  };
}
/** Saldo devedor (principal) ao longo do tempo: contratação, amortizações das parcelas (previstas) e antecipações. */
export function saldoFinanciamentoEm(r: Rec, data: string) {
  if (!r.data || data < r.data) return 0;
  const amort = parcelasDe(r)
    .filter((p) => (p.situacao === 'Paga' ? p.dataPagamento || p.vencimento : p.vencimento) <= data)
    .reduce((a, p) => a + (has(p.amortizacao) ? n(p.amortizacao) : valorParcela(p)), 0);
  const antecip = antecipacoesDe(r).filter((x) => x.data <= data).reduce((a, x) => a + n(x.valor), 0);
  return Math.max(0, n(r.valor) - amort - antecip);
}
/** Evolução mensal do endividamento (soma dos saldos devedores) entre a primeira contratação e a última parcela. */
export function evolucaoEndividamento(rows: Rec[], hoje = today()) {
  const datas = rows.flatMap((r) => [r.data, ...parcelasDe(r).map((p) => p.vencimento)]).filter(Boolean).sort();
  if (!datas.length) return [];
  const out: { mes: string; saldo: number; projetado: boolean }[] = [];
  const fimMes = (ym: string) => somarMeses(ym + '-01', 1).slice(0, 7) + '-01';
  for (let ym = datas[0].slice(0, 7), i = 0; ym <= datas.at(-1)!.slice(0, 7) && i < 600; ym = somarMeses(ym + '-01', 1).slice(0, 7), i++) {
    const ate = addDays(fimMes(ym), -1);
    out.push({ mes: ym, saldo: round(rows.reduce((a, r) => a + saldoFinanciamentoEm(r, ate), 0), 2), projetado: ym > hoje.slice(0, 7) });
  }
  return out;
}

// ---------------- Arrendamentos ----------------
export interface CustoArrendamento {
  area: number;
  /** Sacas devidas (modalidades em sacas ou % da produção). */
  sacas: number;
  total: number;
  porHa: number;
  /** % da produção sem colheita registrada: o valor sai depois da colheita. */
  aguardandoColheita: boolean;
}
export function custoArrendamento(r: Rec, db: Db): CustoArrendamento {
  const area = n(r.area) || n((db.areas ?? []).find((a) => a.id === r.talhao)?.area);
  const preco = n(r.precoSaca);
  let sc = 0;
  let total = 0;
  let aguardando = false;
  switch (r.modalidade) {
    case 'Sacas por hectare':
      sc = n(r.scHa) * area;
      total = sc * preco;
      break;
    case 'Sacas pela área total':
      sc = n(r.scTotal);
      total = sc * preco;
      break;
    case 'R$ por hectare':
      total = n(r.reaisHa) * area;
      break;
    case 'Valor fixo (R$)':
      total = n(r.valorFixo);
      break;
    case '% da produção': {
      const cultura = (r.cultura ?? '').trim().toLowerCase();
      const kg = (db.colheitas ?? [])
        .filter((c) => c.talhao === r.talhao && c.safra === r.safra && !isSilagem(c.cultura) && (!cultura || (c.cultura ?? '').trim().toLowerCase() === cultura))
        .reduce((a, c) => a + n(c.kg), 0);
      aguardando = !(kg > 0);
      sc = (sacas(kg) * n(r.percentual)) / 100;
      total = sc * preco;
      break;
    }
  }
  return { area, sacas: round(sc, 2), total: round(total, 2), porHa: area ? round(total / area, 2) : 0, aguardandoColheita: aguardando };
}
/** Cultura que recebe o custo do arrendamento nos resultados: a de referência ou a do plantio no talhão. */
export function culturaArrendamento(r: Rec, db: Db) {
  if (has(r.cultura)) return r.cultura!.trim();
  const pl = (db.plantios ?? []).filter((p) => p.talhao === r.talhao && p.safra === r.safra).sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''));
  return pl[0]?.cultura ?? '';
}
/**
 * Parcelas do arrendamento: as datas vêm do primeiro vencimento e da periodicidade; as pagas ficam como estão
 * e o restante do custo é dividido igualmente entre as pendentes.
 */
export function parcelasArrendamento(r: Rec, db: Db): Parcela[] {
  const qtd = Math.max(1, Math.round(n(r.numParcelas)) || 1);
  const atuais = parcelasDe(r);
  const passo = mesesDoPeriodo(r.periodicidade || 'Anual');
  const datas = Array.from({ length: qtd }, (_, i) => atuais[i]?.vencimento || (r.primeiroVencimento ? somarMeses(r.primeiroVencimento, i * passo) : ''));
  const lista: Parcela[] = datas.map((d, i) => ({ ...(atuais[i] ?? { situacao: 'Pendente' as const, valor: '' }), n: String(i + 1), vencimento: d }));
  const { total } = custoArrendamento(r, db);
  const pago = lista.filter((p) => p.situacao === 'Paga').reduce((a, p) => a + valorPagoParcela(p), 0);
  const pend = lista.filter((p) => p.situacao !== 'Paga');
  const cada = pend.length ? Math.max(0, total - pago) / pend.length : 0;
  return lista.map((p) => {
    const out: Parcela = p.situacao === 'Paga' ? { ...p } : { n: p.n, vencimento: p.vencimento, valor: s2(cada), situacao: 'Pendente' };
    delete out.amortizacao;
    delete out.juros;
    delete out.encargos;
    return out;
  });
}

// ---------------- Resultado do talhão ----------------
export type SituacaoResultado = 'Estimado' | 'Parcial' | 'Definitivo';
export interface ResultadoTalhao {
  safra: string;
  cultura: string;
  area: number;
  custoOperacional: number;
  custoArrendamento: number;
  custo: number;
  custoHa: number;
  porCategoria: { categoria: string; valor: number }[];
  sacasColhidas: number;
  sacasSementes: number;
  sacasEntregues: number;
  sacasContratadas: number;
  sacasArmazenadas: number;
  scHa: number;
  /** Preço médio ponderado das vendas (entregues e contratadas). */
  precoMedio: number;
  /** Preço usado para as sacas ainda não vendidas. */
  precoEstimado: number;
  precoFonte: 'vendas' | 'referência' | '';
  receitaRealizada: number;
  receitaContratada: number;
  receitaEstimada: number;
  receita: number;
  custoSaca: number;
  lucro: number;
  lucroHa: number;
  margem: number | null;
  scHaNecessaria: number;
  situacao: SituacaoResultado;
  colhido: boolean;
}
const chaveCult = (c?: string) => (c ?? '').trim().toLowerCase();
/**
 * Custos e resultado de um talhão (e das cópias dele em outras safras), por safra e cultura.
 * As vendas de grãos são da safra e cultura, não do talhão: cada talhão fica com a parte proporcional
 * à sua produção. Só as entregas contam como receita realizada; contratos e grãos armazenados aparecem à parte.
 */
export function resultadoTalhao(db: Db, ids: Set<string>, precoRef: (cultura: string) => number = () => 0): ResultadoTalhao[] {
  const grupos = new Map<string, { safra: string; cultura: string; custos: Rec[] }>();
  const grupo = (safra: string, cultura: string) => {
    const k = safra + '|' + chaveCult(cultura);
    if (!grupos.has(k)) grupos.set(k, { safra, cultura: cultura.trim(), custos: [] });
    return grupos.get(k)!;
  };
  for (const c of allCosts(db)) if (c.safra && ids.has(c.talhao) && has(c.cultura) && !isSilagem(c.cultura)) grupo(c.safra, c.cultura).custos.push(c);
  const colh = (db.colheitas ?? []).filter((c) => !isSilagem(c.cultura));
  const doTalhao = harvestGroups(colh.filter((c) => ids.has(c.talhao)));
  for (const h of doTalhao) grupo(h.safra, h.cultura);
  for (const p of db.plantios ?? []) if (ids.has(p.talhao) && p.safra && has(p.cultura) && !isSilagem(p.cultura)) grupo(p.safra, p.cultura);
  const todas = harvestGroups(colh);
  const areaTalhao = Math.max(0, ...(db.areas ?? []).filter((a) => ids.has(a.id!)).map((a) => n(a.area)));
  return [...grupos.values()]
    .map((g) => {
      const k = chaveCult(g.cultura);
      const hs = doTalhao.filter((h) => h.safra === g.safra && chaveCult(h.cultura) === k);
      const kg = hs.reduce((a, h) => a + h.kg, 0);
      const plantio = (db.plantios ?? []).filter((p) => ids.has(p.talhao) && p.safra === g.safra && chaveCult(p.cultura) === k);
      const area = Math.max(0, ...hs.map((h) => h.area)) || Math.max(0, ...plantio.map((p) => n(p.area))) || areaTalhao;
      const kgSementes = colh
        .filter((c) => ids.has(c.talhao) && c.safra === g.safra && chaveCult(c.cultura) === k)
        .reduce((a, c) => a + (sementesSalvas(c)?.kg ?? 0), 0);
      // participação do talhão na produção da safra e cultura
      const kgTodas = todas.filter((h) => h.safra === g.safra && chaveCult(h.cultura) === k).reduce((a, h) => a + h.kg, 0);
      const parte = kgTodas > 0 ? kg / kgTodas : 0;
      const vendas = (db.graos ?? []).filter((v) => v.safra === g.safra && chaveCult(v.cultura) === k);
      const kgDe = (st: string) => vendas.filter((v) => v.status === st).reduce((a, v) => a + n(v.kg), 0);
      const precoDe = (sts: string[]) => {
        const vs = vendas.filter((v) => sts.includes(v.status) && n(v.preco) > 0);
        const q = vs.reduce((a, v) => a + n(v.kg), 0);
        return q > 0 ? vs.reduce((a, v) => a + n(v.kg) * n(v.preco), 0) / q : 0;
      };
      const sacasColhidas = sacas(kg);
      const sacasSementes = sacas(kgSementes);
      const comerciais = Math.max(0, sacasColhidas - sacasSementes);
      const sacasEntregues = Math.min(comerciais, sacas(kgDe('Entregue')) * parte);
      const sacasContratadas = Math.min(comerciais - sacasEntregues, sacas(kgDe('Contratado')) * parte);
      const sacasArmazenadas = Math.max(0, comerciais - sacasEntregues - sacasContratadas);
      const precoMedio = precoDe(['Entregue', 'Contratado']);
      const ref = precoRef(g.cultura);
      const precoEstimado = ref || precoMedio;
      const receitaRealizada = sacasEntregues * (precoDe(['Entregue']) || precoMedio);
      const receitaContratada = sacasContratadas * (precoDe(['Contratado']) || precoMedio);
      const receitaEstimada = sacasArmazenadas * precoEstimado;
      const receita = receitaRealizada + receitaContratada + receitaEstimada;
      const cats = new Map<string, number>();
      for (const c of g.custos) cats.set(c.categoria || 'Outros', (cats.get(c.categoria || 'Outros') ?? 0) + custoTotal(c));
      const custoArr = cats.get('Arrendamento') ?? 0;
      const custo = [...cats.values()].reduce((a, v) => a + v, 0);
      const lucro = receita - custo;
      const custoHa = area ? custo / area : 0;
      const colhido = kg > 0;
      const situacao: SituacaoResultado = !colhido ? 'Estimado' : sacasContratadas + sacasArmazenadas > 0.05 ? 'Parcial' : 'Definitivo';
      return {
        safra: g.safra,
        cultura: g.cultura,
        area,
        custoOperacional: custo - custoArr,
        custoArrendamento: custoArr,
        custo,
        custoHa,
        porCategoria: [...cats].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor),
        sacasColhidas,
        sacasSementes,
        sacasEntregues,
        sacasContratadas,
        sacasArmazenadas,
        scHa: area ? sacasColhidas / area : 0,
        precoMedio,
        precoEstimado,
        precoFonte: (precoMedio ? 'vendas' : ref ? 'referência' : '') as ResultadoTalhao['precoFonte'],
        receitaRealizada,
        receitaContratada,
        receitaEstimada,
        receita,
        custoSaca: sacasColhidas ? custo / sacasColhidas : 0,
        lucro,
        lucroHa: area ? lucro / area : 0,
        margem: receita > 0 ? (lucro / receita) * 100 : null,
        scHaNecessaria: breakEven(custoHa, precoMedio || ref),
        situacao,
        colhido,
      };
    })
    .sort((a, b) => b.safra.localeCompare(a.safra) || a.cultura.localeCompare(b.cultura, 'pt-BR'));
}
