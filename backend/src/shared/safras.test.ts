import { describe, expect, it } from 'vitest';
import { estoqueInsumos } from './calc.ts';
import { normalizeRecord, validateRecord } from './validate.ts';
import { ciclosDaSafra, embalagensDosInsumos, inferirTipoSafra, inventariosPendentes, saldoNaData, tipoDoRegistro, totaisItem } from './safras.ts';

const compra = {
  id: 'c1', data: '2025-08-01', safra: '2025/26', tipo: 'Compra', categoria: 'Defensivos agrícolas',
  itens: JSON.stringify([{ produto: 'Glifosato', quantidade: '10', unidade: 'L', tamEmb: '20', preco: '400', total: '4000' }]),
};

describe('tipos de safra', () => {
  it('sugere o tipo pela cultura e pela data', () => {
    expect(inferirTipoSafra('Trigo', '2026-06-01')).toBe('Inverno');
    expect(inferirTipoSafra('Milho', '2026-02-10')).toBe('Safrinha');
    expect(inferirTipoSafra('Milho', '2025-09-20')).toBe('Verão');
    expect(inferirTipoSafra('Soja', '2025-10-20')).toBe('Verão');
  });
  it('registros herdam o tipo do plantio do mesmo talhão e cultura', () => {
    const db = { plantios: [{ id: 'p1', data: '2026-02-01', safra: '2025/26', talhao: 't1', cultura: 'Milho', tipoSafra: 'Safrinha' }] };
    expect(tipoDoRegistro('colheitas', { data: '2026-06-01', safra: '2025/26', talhao: 't1', cultura: 'Milho' }, db)).toBe('Safrinha');
    expect(ciclosDaSafra(undefined, '2025/26', db).tipos).toEqual(['Verão', 'Safrinha']);
    expect(ciclosDaSafra({ '2025/26': { tipos: ['Verão'], estado: {} } }, '2025/26', db).tipos).toEqual(['Verão', 'Safrinha']);
  });
  it('lista ciclos finalizados sem conferência', () => {
    const p = inventariosPendentes({ '2025/26': { tipos: ['Verão', 'Inverno'], estado: { Verão: { status: 'finalizada', estoque: 'nao_conferido' }, Inverno: { status: 'finalizada', estoque: 'conferido' } } } });
    expect(p.map((x) => x.tipo)).toEqual(['Verão']);
  });
});

describe('inventário de estoque', () => {
  it('oferece as embalagens compradas e soma fechadas, abertas e a retirar', () => {
    const emb = embalagensDosInsumos({ precos: [compra] });
    const [e] = [...emb.values()];
    expect(e[0].fator).toBe(20);
    expect(totaisItem({ fator: '20', fechadas: '3', aberta: '5', retirar: '2', unidade: 'L' })).toEqual({ fisico: 65, retirar: 40, real: 105 });
  });
  it('calcula a diferença no servidor e aplica sobra e falta no estoque, sem duplicar', () => {
    const db: Record<string, Record<string, string>[]> = { precos: [compra], aplicacoes: [] };
    const chave = estoqueInsumos(db)[0].chave; // 200 L
    const base = { data: '2026-06-30', safra: '2025/26', ciclo: 'Verão', responsavel: 'João', situacao: 'Rascunho' };
    const falta = normalizeRecord('inventarios', { ...base, itens: JSON.stringify([{ chave, fator: '20', fechadas: '9', aberta: '5' }]) }, db);
    const it = JSON.parse(falta.itens)[0];
    expect(it.sistema).toBe('200');
    expect(it.real).toBe('185');
    expect(it.diferenca).toBe('-15');
    // confirmar exige justificativa
    expect(validateRecord('inventarios', { ...falta, situacao: 'Confirmado' }, db).itens).toMatch(/Justifique/);
    const conf = normalizeRecord('inventarios', { ...base, situacao: 'Confirmado', itens: JSON.stringify([{ ...it, justificativa: 'vazamento' }]) }, db);
    expect(validateRecord('inventarios', conf, db)).toEqual({});
    db.inventarios = [{ ...conf, id: 'i1' }];
    const e = estoqueInsumos(db)[0];
    expect(e.saldo).toBe(185);
    expect(saldoNaData(e, '2026-06-30')).toBe(185);
    // editar o mesmo inventário recalcula sem contar a si mesmo
    const de_novo = normalizeRecord('inventarios', { ...conf, id: 'i1' }, db);
    expect(JSON.parse(de_novo.itens)[0].diferenca).toBe('-15');
    // sobra entra pelo custo médio (R$ 20/L)
    db.inventarios = [{ ...conf, id: 'i1', itens: JSON.stringify([{ ...it, diferenca: '10', contado: 'Sim' }]) }];
    const s = estoqueInsumos(db)[0];
    expect(s.saldo).toBe(210);
    expect(s.preco).toBeCloseTo(20);
    // rascunho não altera o estoque
    db.inventarios = [{ ...falta, id: 'i2' }];
    expect(estoqueInsumos(db)[0].saldo).toBe(200);
  });
});
