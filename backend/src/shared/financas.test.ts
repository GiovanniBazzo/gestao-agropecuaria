import { describe, it, expect } from 'vitest';
import { normalizeRecord, validateRecord, lancamentosDe, automaticCosts, results, type Rec } from './index.ts';
import { gerarParcelasFinanciamento, resumoFinanciamento, custoArrendamento, resultadoTalhao, parcelasDe, evolucaoEndividamento } from './financas.ts';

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
    expect(validateRecord('arrendamentos', normalizeRecord('arrendamentos', { ...arr, talhao: 'p', safra: '' }, db), db).talhao).toMatch(/não está marcado como arrendado/);
    const outro = { ...db, arrendamentos: [{ ...arr, id: 'x', area: '40' }] };
    expect(validateRecord('arrendamentos', normalizeRecord('arrendamentos', { ...arr, area: '20' }, outro), outro, ['2025/26']).area).toMatch(/somam/);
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
