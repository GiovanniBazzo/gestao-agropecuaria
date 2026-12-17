import { describe, it, expect } from 'vitest';
import { planejarAdubacao, composicaoDoProduto, type FonteNutriente } from './adubos.ts';

const fonte = (nome: string, comp: Record<string, string> | null = null, saldo = 0, precoKg = 0): FonteNutriente => {
  const c = composicaoDoProduto(nome, comp ? { n: '', p: '', k: '', s: '', micros: [], ...comp } : null)!;
  return { nome, ...c, precoKg, saldo, doEstoque: true };
};

describe('adubos', () => {
  it('identifica o fertilizante pelos percentuais cadastrados, não pelo nome comercial', () => {
    expect(composicaoDoProduto('CLORETO', null)).toBeNull();
    expect(composicaoDoProduto('CLORETO', { n: '', p: '', k: '60', s: '', micros: [] })?.teores).toEqual({ k: 60 });
    expect(composicaoDoProduto('Adubo 06-36-10', null)?.teores).toEqual({ n: 6, p: 36, k: 10 });
    expect(composicaoDoProduto('Marca Y', { n: '', p: '', k: '', s: '', micros: [{ nome: 'Ca', pct: '16' }] })?.teores).toEqual({ Ca: 16 });
    expect(composicaoDoProduto('Produto sem nada', null)).toBeNull();
  });
  it('pontos fornecidos: 06-36-10 + cloreto atendem P₂O₅ 76 e K₂O 108', () => {
    const principal = fonte('06-36-10', undefined, 5000, 4);
    const cloreto = fonte('CLORETO', { k: '60' }, 1000, 3.5);
    const p = planejarAdubacao({ n: 0, p: 76, k: 108 }, principal, [principal, cloreto], 10);
    expect(p.itens.map((i) => [i.fonte.nome, i.kgHa])).toEqual([['06-36-10', 211], ['CLORETO', 145]]);
    expect(p.itens[0].pontos).toEqual({ n: 12.66, p: 75.96, k: 21.1 });
    expect(p.itens[1].pontos).toEqual({ k: 87 });
    const b = Object.fromEntries(p.balanco.map((x) => [x.nutriente.chave, x]));
    expect(b.p.fornecido).toBeCloseTo(75.96);
    expect(b.k.fornecido).toBeCloseTo(108.1);
    expect(b.p.situacao).toBe('atendido');
    expect(b.k.situacao).toBe('atendido');
    expect(b.n.situacao).toBe('excedente');
    expect(p.totalKgHa).toBe(356);
    // estoque: 145 kg/ha × 10 ha = 1450 kg de cloreto, há 1000
    expect(p.itens[1].deficit).toBe(450);
    expect(p.custoHa).toBeCloseTo(211 * 4 + 145 * 3.5);
  });
  it('nutriente sem dose recomendada nunca aparece como déficit', () => {
    const ssp = fonte('Superfosfato simples', { p: '18', s: '10', micros: [{ nome: 'Ca', pct: '16' }] } as unknown as Record<string, string>);
    const p = planejarAdubacao({ n: null, p: 36, k: 0 }, ssp, [ssp], 1);
    const b = Object.fromEntries(p.balanco.map((x) => [x.nutriente.chave, x.situacao]));
    expect(b.Ca).toBe('nao-necessario');
    expect(b.s).toBe('nao-necessario');
    expect(b.n).toBe('sem-dados');
    expect(b.k).toBe('nao-necessario');
    expect(Object.values(b)).not.toContain('deficit');
  });
});
