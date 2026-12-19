import { describe, it, expect } from 'vitest';
import { normalizeRecord, validateRecord, lancamentosDe, automaticCosts, results, custoTotal, type Rec } from './index.ts';
import { gerarParcelasFinanciamento, resumoFinanciamento, custoArrendamento, resultadoTalhao, parcelasDe, evolucaoEndividamento, situacaoParcelaArrendamento } from './financas.ts';

const soma = (xs: object[], k: string) => xs.reduce((a: number, x) => a + Number((x as Record<string, string>)[k] ?? 0), 0);

describe('financiamentos', () => {
  const base: Rec = { instituicao: 'Banco X', tipo: 'Financiamento', categoria: 'Máquinas', finalidade: 'Trator', data: '2026-01-10', valor: '120000', taxa: '12', periodicidade: 'Anual', prazo: '36', sistema: 'Price (parcelas iguais)' };
  it('Price: parcelas iguais e amortização soma o valor financiado', () => {
    const ps = gerarParcelasFinanciamento(base);
    expect(ps).toHaveLength(3);
    expect(ps.map((p) => p.vencimento)).toEqual(['2027-01-10', '2028-01-10', '2029-01-10']);
    expect(soma(ps, 'amortizacao')).toBeCloseTo(120000, 1);
    expect(Number(ps[0].valor)).toBeCloseTo(Number(ps[2].valor), 0);
    expect(Number(ps[0].juros)).toBeCloseTo(14400, 0); // 12% de 120 mil
  });
  it('SAC com carência: amortização constante e juros da carência na primeira parcela', () => {
    const ps = gerarParcelasFinanciamento({ ...base, sistema: 'SAC (amortização constante)', periodicidade: 'Semestral', prazo: '36', carencia: '12' });
    expect(ps).toHaveLength(4);
    expect(ps[0].vencimento).toBe('2027-07-10');
    expect(new Set(ps.map((p) => p.amortizacao))).toEqual(new Set(['30000']));
    expect(Number(ps[0].juros)).toBeGreaterThan(Number(ps[1].juros) * 2); // 6 meses + 12 de carência
  });
  it('pagamento único no fim do prazo', () => {
    const ps = gerarParcelasFinanciamento({ ...base, periodicidade: 'Pagamento único', prazo: '12' });
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ vencimento: '2027-01-10', amortizacao: '120000' });
    expect(Number(ps[0].juros)).toBeCloseTo(14400, -1);
  });
  it('resumo, antecipação e recálculo das pendentes mantendo as pagas', () => {
    const r = normalizeRecord('financiamentos', base, {});
    expect(validateRecord('financiamentos', r, {})).toEqual({});
    expect(r.situacao).toBe('Ativo');
    const ps = parcelasDe(r);
    ps[0] = { ...ps[0], situacao: 'Paga', dataPagamento: '2027-01-08' };
    const pago = normalizeRecord('financiamentos', { ...r, parcelas: JSON.stringify(ps), antecipacoes: JSON.stringify([{ data: '2027-02-01', valor: '20000' }]) }, { financiamentos: [{ ...r, id: 'f' }] });
    const x = resumoFinanciamento(pago, '2027-03-01');
    expect(x.saldo).toBeCloseTo(120000 - Number(ps[0].amortizacao) - 20000, 1);
    // com uma parcela paga, mudar as condições não apaga o histórico
    expect(parcelasDe(pago)[0].situacao).toBe('Paga');
    const novas = gerarParcelasFinanciamento(pago);
    expect(novas).toHaveLength(3);
    expect(novas[0].situacao).toBe('Paga');
    expect(soma(novas.slice(1), 'amortizacao')).toBeCloseTo(x.saldo, 1);
  });
  it('parcelas vão para as contas a pagar, com a situação da parcela', () => {
    const r = { ...normalizeRecord('financiamentos', base, {}), id: 'f' };
    const ls = lancamentosDe('financiamentos', r, {});
    expect(ls).toHaveLength(3);
    expect(ls[0]).toMatchObject({ origem: 'financiamentos:f:1', tipo: 'Despesa', status: 'Pendente', categoria: 'Financiamentos e empréstimos', safra: '', travarSituacao: true });
    expect(evolucaoEndividamento([r]).at(-1)!.saldo).toBe(0);
  });
});

describe('arrendamentos', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 't', nome: 'Várzea', area: '50', posse: 'Arrendada', safra: '2025/26' }, { id: 'p', nome: 'Própria', area: '10', posse: 'Própria' }],
    plantios: [{ id: 'pl', data: '2025-10-10', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '50' }],
  };
  const arr: Rec = { talhao: 't', safra: '2025/26', proprietario: 'João', inicio: '2025-07-01', modalidade: 'Sacas por hectare', scHa: '12', precoSaca: '120', formaPagamento: 'Em dinheiro', primeiroVencimento: '2026-05-10', numParcelas: '2', periodicidade: 'Semestral' };
  it('custo por modalidade e parcelas iguais', () => {
    expect(custoArrendamento(arr, db)).toMatchObject({ area: 50, sacas: 600, total: 72000, porHa: 1440 });
    expect(custoArrendamento({ ...arr, modalidade: 'R$ por hectare', reaisHa: '900' }, db).total).toBe(45000);
    expect(custoArrendamento({ ...arr, modalidade: 'Valor fixo (R$)', valorFixo: '30000' }, db).porHa).toBe(600);
    const r = normalizeRecord('arrendamentos', arr, db);
    expect(validateRecord('arrendamentos', r, db, ['2025/26'])).toEqual({});
    expect(parcelasDe(r).map((p) => [p.vencimento, p.valor])).toEqual([['2026-05-10', '36000'], ['2026-11-10', '36000']]);
    expect(r).toMatchObject({ custo: '72000', custoHa: '1440', situacao: expect.any(String) });
  });
  it('% da produção usa a colheita do talhão', () => {
    const pct = { ...arr, modalidade: '% da produção', percentual: '20' };
    expect(custoArrendamento(pct, db).aguardandoColheita).toBe(true);
    const comColheita = { ...db, colheitas: [{ id: 'c', safra: '2025/26', talhao: 't', cultura: 'Soja', kg: '180000', area: '50' }] };
    expect(custoArrendamento(pct, comColheita)).toMatchObject({ sacas: 600, total: 72000 });
  });
  it('entra no custo do talhão e só em dinheiro vai para o financeiro', () => {
    const r = { ...normalizeRecord('arrendamentos', arr, db), id: 'a' };
    const custos = automaticCosts({ ...db, arrendamentos: [r] }).filter((c) => c.categoria === 'Arrendamento');
    expect(custos).toHaveLength(1);
    expect(custos[0]).toMatchObject({ talhao: 't', cultura: 'Soja', safra: '2025/26' });
    expect(results({ ...db, arrendamentos: [r] })[0].custo).toBeCloseTo(72000, 2);
    expect(lancamentosDe('arrendamentos', r, db)).toHaveLength(2);
    expect(lancamentosDe('arrendamentos', { ...r, formaPagamento: 'Em grãos (entrega direta)' }, db)).toHaveLength(0);
  });
  it('só em talhão arrendado e sem passar da área', () => {
    expect(validateRecord('arrendamentos', normalizeRecord('arrendamentos', { ...arr, talhao: 'p', safra: '' }, db), db).talhoes).toMatch(/não está marcado como arrendado/);
    // área parcial de um talhão próprio é aceita
    expect(validateRecord('arrendamentos', normalizeRecord('arrendamentos', { ...arr, talhoes: JSON.stringify([{ talhao: 'p', area: '4' }]) }, db), db, ['2025/26']).talhoes).toBeUndefined();
    const outro = { ...db, arrendamentos: [normalizeRecord('arrendamentos', { ...arr, id: 'x', area: '40' }, db)] };
    expect(validateRecord('arrendamentos', normalizeRecord('arrendamentos', { ...arr, area: '20' }, outro), outro, ['2025/26']).talhoes).toMatch(/somam/);
  });
  it('vários talhões, várias safras, reais e sacas', () => {
    const db2: Record<string, Rec[]> = {
      ...db,
      areas: [...db.areas, { id: 't2', nome: 'Coxilha', area: '30', posse: 'Própria', safra: '2025/26' }, { id: 't-26', nome: 'Várzea', area: '50', posse: 'Arrendada', safra: '2026/27', origem: 't' }],
      // pago em sacas de soja, mas o custo vai para a cultura plantada (milho no t2 e no t-26)
      plantios: [...(db.plantios ?? []), { id: 'p2', talhao: 't2', safra: '2025/26', cultura: 'Milho', area: '10', data: '2025-09-20' }, { id: 'p3', talhao: 't-26', safra: '2026/27', cultura: 'Milho', area: '50', data: '2026-09-20' }, { id: 'p4', talhao: 't-26', safra: '2026/27', cultura: 'Trigo', area: '20', data: '2027-05-20' }],
    };
    const multi = { ...arr, talhao: '', talhoes: JSON.stringify([{ talhao: 't', area: '' }, { talhao: 't2', area: '10' }]), numSafras: '2', numParcelas: '1', cultura: 'Soja' };
    const r: Rec = { ...normalizeRecord('arrendamentos', multi, db2), id: 'm' };
    expect(r.area).toBe('60');
    expect(r.talhoesNomes).toBe('Várzea, Coxilha (10 ha)');
    expect(r.periodo).toBe('2025/26 a 2026/27');
    // 12 sc/ha × 60 ha × 2 safras = 1440 sc = R$ 172.800; custo por ha em cada safra = R$ 1.440
    expect(r).toMatchObject({ sacasTotal: '1440', custo: '172800', custoHa: '1440', pendente: '172800', pendenteSc: '1440' });
    const ps = parcelasDe(r);
    expect(ps.map((p) => [p.safra, p.vencimento, p.valor, p.sacas])).toEqual([['2025/26', '2026-05-10', '86400', '720'], ['2026/27', '2027-05-10', '86400', '720']]);
    // custo na safra de uso, no talhão daquela safra
    const custos = automaticCosts({ ...db2, arrendamentos: [r] }).filter((c) => c.categoria === 'Arrendamento');
    // sem plantio do t2 em 2026/27: não cria cultura nos resultados; com milho e trigo no t-26, fica com o milho (maior área)
    expect(custos.map((c) => [c.safra, c.talhao, c.area, c.cultura])).toEqual([['2025/26', 't', '50', db.plantios[0].cultura], ['2025/26', 't2', '10', 'Milho'], ['2026/27', 't-26', '50', 'Milho']]);
    expect(custos.some((c) => c.cultura === 'Soja' && c.talhao !== 't')).toBe(false);
  });
  it('pagamento antecipado: caixa na data do pagamento, custo na safra de uso', () => {
    const ant = JSON.stringify([
      { n: '1', vencimento: '2099-05-10', situacao: 'Pendente', valor: '' },
      { n: 'A1', avulsa: '1', safra: '2025/26', vencimento: '2025-03-01', situacao: 'Paga', dataPagamento: '2025-03-01', valor: '30000' },
    ]);
    const r: Rec = { ...normalizeRecord('arrendamentos', { ...arr, numParcelas: '1', parcelas: ant }, db), id: 'p' };
    const ps = parcelasDe(r);
    expect(ps.map((p) => [p.n, p.valor, p.situacao])).toEqual([['1', '42000', 'Pendente'], ['A1', '30000', 'Paga']]);
    expect(situacaoParcelaArrendamento(ps[1])).toBe('Paga antecipadamente');
    expect(r).toMatchObject({ pago: '30000', pagoSc: '250', pendente: '42000', situacao: 'Parcialmente pago' });
    const l = lancamentosDe('arrendamentos', r, db);
    expect(l.find((x) => x.origem === 'arrendamentos:p:A1')).toMatchObject({ data: '2025-03-01', safra: '2025/26', status: 'Realizado' });
    // custo continua um só, na safra de uso
    expect(automaticCosts({ ...db, arrendamentos: [r] }).filter((c) => c.categoria === 'Arrendamento').map((c) => [c.safra, custoTotal(c)])).toEqual([['2025/26', 72000]]);
    // entrega em grãos: não vai para o caixa
    const graos = { ...r, parcelas: JSON.stringify(parcelasDe(r).map((p) => ({ ...p, forma: 'Grãos' }))) };
    expect(lancamentosDe('arrendamentos', graos, db)).toHaveLength(0);
  });
});

describe('resultado financeiro do talhão', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 'a', nome: 'A', area: '10' }, { id: 'b', nome: 'B', area: '10' }],
    custos: [{ id: 'k', data: '2025-10-01', safra: '2025/26', talhao: 'a', cultura: 'Soja', categoria: 'Fertilizantes', fase: 'Plantio', produto: 'X', dose: '1', area: '10', preco: '3000' }],
    colheitas: [
      { id: 'c1', safra: '2025/26', talhao: 'a', cultura: 'Soja', kg: '36000', area: '10' }, // 600 sc
      { id: 'c2', safra: '2025/26', talhao: 'b', cultura: 'Soja', kg: '36000', area: '10' },
    ],
    graos: [
      { id: 'g1', safra: '2025/26', cultura: 'Soja', kg: '48000', preco: '120', status: 'Entregue' }, // 800 sc
      { id: 'g2', safra: '2025/26', cultura: 'Soja', kg: '12000', preco: '140', status: 'Contratado' }, // 200 sc
    ],
  };
  it('vendas divididas pela produção, receita realizada separada e situação parcial', () => {
    const [r] = resultadoTalhao(db, new Set(['a']), () => 110);
    expect(r).toMatchObject({ safra: '2025/26', cultura: 'Soja', sacasColhidas: 600, situacao: 'Parcial' });
    expect(r.sacasEntregues).toBeCloseTo(400);
    expect(r.sacasContratadas).toBeCloseTo(100);
    expect(r.sacasArmazenadas).toBeCloseTo(100);
    expect(r.precoMedio).toBeCloseTo(124); // (800×120 + 200×140) / 1000
    expect(r.receitaRealizada).toBeCloseTo(48000);
    expect(r.receitaContratada).toBeCloseTo(14000);
    expect(r.receitaEstimada).toBeCloseTo(11000);
    expect(r.custo).toBe(30000);
    expect(r.lucro).toBeCloseTo(73000 - 30000);
    expect(r.custoSaca).toBeCloseTo(50);
    expect(r.scHaNecessaria).toBeCloseTo(3000 / 124);
  });
  it('sem colheita é estimado; tudo entregue é definitivo', () => {
    expect(resultadoTalhao({ ...db, colheitas: [] }, new Set(['a']))[0].situacao).toBe('Estimado');
    const tudo = { ...db, graos: [{ id: 'g', safra: '2025/26', cultura: 'Soja', kg: '72000', preco: '120', status: 'Entregue' }] };
    expect(resultadoTalhao(tudo, new Set(['a']))[0]).toMatchObject({ situacao: 'Definitivo', receitaRealizada: 72000 });
  });
});

describe('receitas passivas com prazo', () => {
  it('prazo determinado: término, recebimentos, recebido e a receber; prorrogação sem alterar o passado', async () => {
    const { normalizeRecord, validateRecord } = await import('./validate.ts');
    const { ocorrenciasReceita, resumoReceita } = await import('./calc.ts');
    const base: Rec = { id: 'r1', fonte: 'Aluguel', descricao: 'Casa', valor: '1000', periodicidade: 'Trimestral', inicio: '2025-01-10', situacao: 'Ativa', prazo: 'Determinado', duracaoAnos: '2' };
    const db: Record<string, Rec[]> = { financeiro: [{ id: 'f1', tipo: 'Receita', status: 'Realizado', valor: '1000', data: '2025-01-10', origem: 'receitas:r1:2025-01-10' }] };
    const r = { ...normalizeRecord('receitas', base, db), id: 'r1' } as Rec;
    expect(r.termino).toBe('2027-01-09');
    expect(ocorrenciasReceita(r, '2099-01-01')).toHaveLength(8);
    expect(r.previsto).toBe('8000');
    expect(r.recebido).toBe('1000');
    expect(r.pendente).toBe('7000');
    // reajuste a partir de 2026-01-10 não muda os recebimentos anteriores
    const rj = { ...normalizeRecord('receitas', { ...r, valor: '1200', reajusteDesde: '2026-01-10' }, { ...db, receitas: [r] }), id: 'r1' } as Rec;
    const ocs = ocorrenciasReceita(rj, '2099-01-01');
    expect(ocs.slice(0, 4).every((o) => o.valor === 1000)).toBe(true);
    expect(ocs.slice(4).every((o) => o.valor === 1200)).toBe(true);
    // prorrogação para 3 anos
    const pr = { ...normalizeRecord('receitas', { ...rj, duracaoAnos: '3' }, { ...db, receitas: [rj] }), id: 'r1' } as Rec;
    expect(pr.termino).toBe('2028-01-09');
    expect(ocorrenciasReceita(pr, '2099-01-01')).toHaveLength(12);
    expect(resumoReceita(pr, db, '2030-01-01').encerradoPeloPrazo).toBe(true);
    expect(validateRecord('receitas', { ...base, duracaoAnos: '' }, db).duracaoAnos).toBeTruthy();
    // indeterminado: segue gerando
    const ind = { ...normalizeRecord('receitas', { ...base, prazo: 'Indeterminado' }, db), id: 'r1' } as Rec;
    expect(ind.termino).toBeUndefined();
    expect(ocorrenciasReceita(ind, '2035-01-01').length).toBeGreaterThan(30);
  });
});
