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
  isValidSafra,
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
  /** Arrendamento: safra de uso da área, sacas da parcela, forma (Dinheiro ou Grãos) e pagamento avulso (antecipado). */
  safra?: string;
  sacas?: string;
  forma?: string;
  avulsa?: string;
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
// Um contrato pode ter vários talhões (área total ou parcial de cada um) e durar várias safras.
// O valor da modalidade vale por safra; o custo entra no talhão na safra de uso da área e as parcelas
// em dinheiro vão para o financeiro na data do pagamento, sem lançar o custo duas vezes.
export const emGraos = (forma?: string) => /gr[ãa]os/i.test(forma ?? '');
export const MODALIDADES_SACAS = ['Sacas por hectare', 'Sacas pela área total', '% da produção'];
export interface TalhaoArrendado {
  talhao: string;
  /** Área arrendada (ha): a informada ou, vazia, a do talhão. */
  area: number;
  /** Área do talhão no mapa. */
  areaTalhao: number;
  parcial: boolean;
}
export function talhoesArrendamento(r: Rec, db: Db): TalhaoArrendado[] {
  const areaDe = (id: string) => n((db.areas ?? []).find((a) => a.id === id)?.area);
  const lista = has(r.talhoes)
    ? listaJSON(r.talhoes).filter((t) => t.talhao).map((t) => ({ talhao: String(t.talhao), area: n(t.area) }))
    : r.talhao
      ? [{ talhao: r.talhao, area: n(r.area) }]
      : [];
  return lista.map((t) => {
    const tot = areaDe(t.talhao);
    const area = t.area > 0 ? t.area : tot;
    return { talhao: t.talhao, area, areaTalhao: tot, parcial: tot > 0 && area < tot - 1e-6 };
  });
}
/** Safra deslocada k anos (2025/26 + 1 → 2026/27). */
export function somarSafra(s: string, k: number) {
  if (!isValidSafra(s)) return s;
  const y = Number(s.slice(0, 4)) + k;
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}
export const numSafrasArrendamento = (r: Rec) => Math.max(1, Math.round(n(r.numSafras)) || 1);
/** Safras de uso da área: da safra inicial até o fim do contrato. */
export const safrasArrendamento = (r: Rec) => (r.safra ? Array.from({ length: numSafrasArrendamento(r) }, (_, k) => somarSafra(r.safra, k)) : []);
/** Começo da safra (julho): pago antes disso = pago antecipadamente. */
export const inicioDaSafra = (s: string) => (isValidSafra(s) ? `${s.slice(0, 4)}-07-01` : '');
export const fimDaSafra = (s: string) => (isValidSafra(s) ? `${Number(s.slice(0, 4)) + 1}-06-30` : '');
/** O mesmo talhão ao longo das safras (cópias ligadas pela origem). */
export function familiaDoTalhao(areas: Rec[], id: string) {
  const ids = new Set([id]);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const a of areas)
      if (a.id && !ids.has(a.id) && ((a.origem && ids.has(a.origem)) || [...ids].some((x) => areas.find((b) => b.id === x)?.origem === a.id))) {
        ids.add(a.id);
        mudou = true;
      }
  }
  return ids;
}
/** Talhão da família que pertence à safra (ou o próprio, se a safra ainda não tem a cópia). */
export function talhaoDaSafra(db: Db, id: string, safra: string) {
  const areas = db.areas ?? [];
  const t = areas.find((a) => a.id === id);
  if (!t || !t.safra || t.safra === safra) return id;
  const fam = familiaDoTalhao(areas, id);
  return areas.find((a) => fam.has(a.id!) && a.safra === safra)?.id ?? id;
}
/** O contrato inclui este talhão (ou uma cópia dele em outra safra)? */
export function arrendamentoNoTalhao(r: Rec, db: Db, ids: Set<string>) {
  return talhoesArrendamento(r, db).some((t) => ids.has(t.talhao) || safrasArrendamento(r).some((s) => ids.has(talhaoDaSafra(db, t.talhao, s))));
}

export interface CustoTalhaoArrendado {
  /** Talhão da safra (a cópia do talhão contratado na safra de uso). */
  talhao: string;
  area: number;
  sacas: number;
  total: number;
}
export interface CustoSafraArrendamento {
  safra: string;
  sacas: number;
  total: number;
  aguardandoColheita: boolean;
  talhoes: CustoTalhaoArrendado[];
}
export interface CustoArrendamento {
  area: number;
  /** Sacas devidas em todo o contrato (nas modalidades em R$, convertidas pelo valor da saca, se informado). */
  sacas: number;
  total: number;
  /** Custo por hectare em cada safra. */
  porHa: number;
  /** % da produção sem colheita registrada: o valor sai depois da colheita. */
  aguardandoColheita: boolean;
  precoSaca: number;
  porSafra: CustoSafraArrendamento[];
}
function custoSafraArrendamento(r: Rec, db: Db, safra: string, ts: TalhaoArrendado[]): CustoSafraArrendamento {
  const areaTot = ts.reduce((a, t) => a + t.area, 0);
  const preco = n(r.precoSaca);
  const cultura = (r.cultura ?? '').trim().toLowerCase();
  let aguardando = false;
  const talhoes = ts.map((t) => {
    const tid = talhaoDaSafra(db, t.talhao, safra);
    const parte = areaTot > 0 ? t.area / areaTot : 0;
    let sc = 0;
    let total = 0;
    switch (r.modalidade) {
      case 'Sacas por hectare':
        sc = n(r.scHa) * t.area;
        break;
      case 'Sacas pela área total':
        sc = n(r.scTotal) * parte;
        break;
      case 'R$ por hectare':
        total = n(r.reaisHa) * t.area;
        break;
      case 'Valor fixo (R$)':
        total = n(r.valorFixo) * parte;
        break;
      case '% da produção': {
        const kg = (db.colheitas ?? [])
          .filter((c) => c.talhao === tid && c.safra === safra && !isSilagem(c.cultura) && (!cultura || (c.cultura ?? '').trim().toLowerCase() === cultura))
          .reduce((a, c) => a + n(c.kg), 0);
        if (!(kg > 0)) aguardando = true;
        // área parcial: só a parte arrendada da produção do talhão
        const fracao = t.areaTalhao > 0 ? Math.min(1, t.area / t.areaTalhao) : 1;
        sc = (sacas(kg) * fracao * n(r.percentual)) / 100;
        break;
      }
    }
    if (MODALIDADES_SACAS.includes(r.modalidade ?? '')) total = sc * preco;
    else sc = preco > 0 ? total / preco : 0;
    return { talhao: tid, area: t.area, sacas: round(sc, 2), total: round(total, 2) };
  });
  return {
    safra,
    sacas: round(talhoes.reduce((a, t) => a + t.sacas, 0), 2),
    total: round(talhoes.reduce((a, t) => a + t.total, 0), 2),
    aguardandoColheita: aguardando,
    talhoes,
  };
}
export function custoArrendamento(r: Rec, db: Db): CustoArrendamento {
  const ts = talhoesArrendamento(r, db);
  const area = ts.reduce((a, t) => a + t.area, 0);
  const safras = safrasArrendamento(r);
  const porSafra = (safras.length ? safras : ['']).map((s) => custoSafraArrendamento(r, db, s, ts));
  const total = round(porSafra.reduce((a, s) => a + s.total, 0), 2);
  return {
    area: round(area, 4),
    sacas: round(porSafra.reduce((a, s) => a + s.sacas, 0), 2),
    total,
    porHa: area ? round(total / porSafra.length / area, 2) : 0,
    aguardandoColheita: porSafra.some((s) => s.aguardandoColheita),
    precoSaca: n(r.precoSaca),
    porSafra,
  };
}
/** Cultura que recebe o custo do arrendamento nos resultados: a de referência ou a do plantio no talhão na safra. */
/**
 * Cultura que recebe o custo do arrendamento: a efetivamente implantada no talhão e safra (pelos plantios), nunca a
 * cultura de referência do pagamento (ex.: sacas de soja num talhão de milho). Com mais de uma cultura na safra, fica
 * com a principal (maior área plantada; empate, a primeira semeada). Sem plantio, não há cultura (o custo não cria linha).
 */
export function culturaArrendamento(_r: Rec, db: Db, talhao = _r.talhao, safra = _r.safra) {
  const pl = (db.plantios ?? []).filter((p) => p.talhao === talhao && p.safra === safra && has(p.cultura));
  const porCultura = new Map<string, { cultura: string; area: number; data: string }>();
  for (const p of pl) {
    const k = p.cultura!.trim().toLowerCase();
    const x = porCultura.get(k) ?? { cultura: p.cultura!.trim(), area: 0, data: p.data ?? '9999' };
    x.area = Math.max(x.area, n(p.area));
    if ((p.data ?? '9999') < x.data) x.data = p.data!;
    porCultura.set(k, x);
  }
  return [...porCultura.values()].sort((a, b) => b.area - a.area || a.data.localeCompare(b.data))[0]?.cultura ?? '';
}
/** Parcela paga antes do começo da safra de uso. */
export const pagaAntecipada = (p: Parcela) => p.situacao === 'Paga' && !!p.safra && !!p.dataPagamento && p.dataPagamento < inicioDaSafra(p.safra);
export type SituacaoParcelaArrendamento = SituacaoParcela | 'Paga antecipadamente';
export const situacaoParcelaArrendamento = (p: Parcela, hoje = today()): SituacaoParcelaArrendamento => (pagaAntecipada(p) ? 'Paga antecipadamente' : situacaoParcela(p, hoje));
export const formaParcela = (r: Rec, p: Parcela) => p.forma || (emGraos(r.formaPagamento) ? 'Grãos' : 'Dinheiro');
/**
 * Parcelas do arrendamento: em cada safra de uso, as parcelas geradas pelo primeiro vencimento e pela periodicidade
 * (um ano depois a cada safra). As pagas ficam como estão; o restante da safra é dividido igualmente entre as pendentes.
 * Pagamentos antecipados (avulsos, numerados A1, A2…) entram na safra escolhida e abatem o valor dela.
 */
export function parcelasArrendamento(r: Rec, db: Db): Parcela[] {
  const q = Math.max(1, Math.round(n(r.numParcelas)) || 1);
  const passo = mesesDoPeriodo(r.periodicidade || 'Anual');
  const safras = safrasArrendamento(r);
  const atuais = parcelasDe(r);
  const geradasSalvas = atuais.filter((p) => !p.avulsa);
  const avulsas = atuais.filter((p) => p.avulsa);
  const custo = custoArrendamento(r, db);
  const preco = custo.precoSaca;
  const out: Parcela[] = [];
  const limpa = (p: Parcela): Parcela => {
    const x = { ...p };
    delete x.amortizacao;
    delete x.juros;
    delete x.encargos;
    return x;
  };
  safras.forEach((s, k) => {
    const cs = custo.porSafra[k];
    const geradas: Parcela[] = Array.from({ length: q }, (_, i) => {
      const a = geradasSalvas[k * q + i];
      const venc = a?.vencimento || (r.primeiroVencimento ? somarMeses(r.primeiroVencimento, k * 12 + i * passo) : '');
      const base: Parcela = { ...(a ?? { valor: '', situacao: 'Pendente' as const }), n: String(k * q + i + 1), safra: s, vencimento: venc };
      if (!a?.forma) delete base.forma;
      return base;
    });
    const extras = avulsas
      .filter((p) => (p.safra || safras[0]) === s)
      .map((p) => ({ ...p, safra: s, sacas: has(p.sacas) ? p.sacas : preco > 0 ? s2(valorPagoParcela(p) / preco) : '' }));
    const pagas = [...geradas.filter((p) => p.situacao === 'Paga'), ...extras.filter((p) => p.situacao === 'Paga')];
    const pagoRs = pagas.reduce((a, p) => a + valorPagoParcela(p), 0);
    const pagoSc = pagas.reduce((a, p) => a + n(p.sacas), 0);
    const pend = geradas.filter((p) => p.situacao !== 'Paga');
    const cada = pend.length ? Math.max(0, cs.total - pagoRs) / pend.length : 0;
    const cadaSc = pend.length ? Math.max(0, cs.sacas - pagoSc) / pend.length : 0;
    for (const p of geradas)
      out.push(limpa(p.situacao === 'Paga' ? { ...p, sacas: has(p.sacas) ? p.sacas : preco > 0 ? s2(valorPagoParcela(p) / preco) : '' } : { n: p.n, safra: s, vencimento: p.vencimento, ...(p.forma ? { forma: p.forma } : {}), valor: s2(cada), sacas: cadaSc ? s2(cadaSc) : '', situacao: 'Pendente' }));
    out.push(...extras.map(limpa));
  });
  // pagamentos avulsos de safras fora do contrato ficam guardados (o histórico não se perde)
  out.push(...avulsas.filter((p) => p.safra && !safras.includes(p.safra)).map(limpa));
  return out;
}
export interface ResumoArrendamento {
  custo: CustoArrendamento;
  parcelas: Parcela[];
  pago: number;
  pagoSc: number;
  pagoDinheiro: number;
  pagoGraos: number;
  pendente: number;
  pendenteSc: number;
  atrasadas: number;
  antecipadas: number;
  situacao: 'Aguardando colheita' | 'Pago' | 'Pago antecipadamente' | 'Em atraso' | 'Parcialmente pago' | 'Pendente';
}
/** Totais do contrato em reais e sacas: contratado, pago (em dinheiro e em grãos) e pendente. */
export function resumoArrendamento(r: Rec, db: Db, ps = parcelasDe(r)): ResumoArrendamento {
  const custo = custoArrendamento(r, db);
  const pagas = ps.filter((p) => p.situacao === 'Paga');
  const pago = pagas.reduce((a, p) => a + valorPagoParcela(p), 0);
  const pagoSc = pagas.reduce((a, p) => a + n(p.sacas), 0);
  const pagoGraos = pagas.filter((p) => formaParcela(r, p) === 'Grãos').reduce((a, p) => a + valorPagoParcela(p), 0);
  const atrasadas = ps.filter((p) => situacaoParcela(p) === 'Atrasada').length;
  const antecipadas = pagas.filter(pagaAntecipada).length;
  const pendente = Math.max(0, custo.total - pago);
  const quitado = ps.length > 0 && ps.every((p) => p.situacao === 'Paga') && pendente < 0.01;
  return {
    custo,
    parcelas: ps,
    pago: round(pago, 2),
    pagoSc: round(pagoSc, 2),
    pagoDinheiro: round(pago - pagoGraos, 2),
    pagoGraos: round(pagoGraos, 2),
    pendente: round(pendente, 2),
    pendenteSc: round(Math.max(0, custo.sacas - pagoSc), 2),
    atrasadas,
    antecipadas,
    situacao:
      custo.aguardandoColheita && !quitado
        ? 'Aguardando colheita'
        : quitado
          ? antecipadas === pagas.length
            ? 'Pago antecipadamente'
            : 'Pago'
          : atrasadas
            ? 'Em atraso'
            : pagas.length
              ? 'Parcialmente pago'
              : 'Pendente',
  };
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
export function resultadoTalhao(db: Db, ids: Set<string>, precoRef: (cultura: string, safra: string) => number = () => 0): ResultadoTalhao[] {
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
      const ref = precoRef(g.cultura, g.safra);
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
