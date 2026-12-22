import { describe, expect, it } from 'vitest';
import { alertasRotacao, estimativaPlano, familiaCultura, necessidadesPlano, rotacaoTalhoes } from './planejamento.ts';

const db: Record<string, Record<string, string>[]> = {
  areas: [{ id: 'a1', nome: 'Coxilha', area: '100', safra: '2024/25' }, { id: 'a2', nome: 'Coxilha', area: '100', safra: '2025/26' }],
  precos: [{ id: 'c', data: '2025-08-01', tipo: 'Compra', categoria: 'Defensivos agrícolas', itens: JSON.stringify([{ produto: 'Glifosato', quantidade: '10', unidade: 'L', tamEmb: '20', preco: '400', total: '4000' }]) }],
  plantios: [
    { id: 'p1', data: '2024-10-10', safra: '2024/25', talhao: 'a1', cultura: 'Soja', area: '100' },
    { id: 'p2', data: '2025-05-10', safra: '2024/25', talhao: 'a1', cultura: 'Aveia preta', area: '100' },
    { id: 'p3', data: '2025-10-10', safra: '2025/26', talhao: 'a2', cultura: 'Soja', area: '100' },
  ],
  planejamentos: [{ id: 'x', safra: '2026/27', tipoSafra: 'Verão', talhao: 'a2', cultura: 'Soja', area: '100', scHa: '60', outrosCustosHa: '1000', insumos: JSON.stringify([{ produto: 'Glifosato', dose: '3', unidade: 'L' }]) }],
};

describe('planejamento e rotação', () => {
  it('compara a necessidade com o estoque e estima custo e lucro', () => {
    const [g] = necessidadesPlano(db, db.planejamentos);
    expect(g.necessario).toBe(300);
    expect(g.estoque).toBe(200);
    expect(g.comprar).toBe(100);
    expect(g.custo).toBe(6000);
    const e = estimativaPlano(db, db.planejamentos[0], () => 120);
    expect(e.custo).toBe(106000);
    expect(e.receita).toBe(720000);
  });
  it('monta a sequência e alerta soja sobre soja', () => {
    expect(familiaCultura('Soja')).toBe('Leguminosa');
    expect(familiaCultura('Aveia preta')).toBe('Gramínea');
    const r = rotacaoTalhoes(db).get('Coxilha')!;
    expect(r.map((c) => `${c.safra} ${c.tipo} ${c.culturas[0].cultura}`)).toEqual(['2024/25 Verão Soja', '2024/25 Inverno Aveia preta', '2025/26 Verão Soja', '2026/27 Verão Soja']);
    expect(r[1].culturas[0].cobertura).toBe(true);
    const al = alertasRotacao(r);
    expect(al.length).toBe(3); // 2 repetições + 3 leguminosas seguidas
  });
});

describe('cultivares da cultura', () => {
  it('lista só cultivares da cultura, sem insumos', async () => {
    const { cultivaresDaCultura, itensMix } = await import('./planejamento.ts');
    const db: Record<string, Record<string, string>[]> = {
      precos: [
        { id: 'a', categoria: 'Sementes', cultura: 'Soja', tipo: 'Compra', itens: JSON.stringify([{ produto: 'BMX Zeus' }]) },
        { id: 'b', categoria: 'Defensivos agrícolas', cultura: 'Soja', itens: JSON.stringify([{ produto: 'Fox Xpro' }]) },
        { id: 'c', categoria: 'Sementes', cultura: 'Milho', itens: JSON.stringify([{ produto: 'P3016' }]) },
      ],
      plantios: [{ id: 'p', cultura: 'soja', cultivar: 'NS 5445' }],
      planejamentos: [{ id: 'x', cultura: 'Soja', cultivar: 'Nova Ainda Não Comprada' }],
    };
    const v = cultivaresDaCultura(db, 'Soja').map((x) => x.valor);
    expect(v).toEqual(['BMX Zeus', 'Nova Ainda Não Comprada', 'NS 5445']);
    expect(cultivaresDaCultura(db, '')).toEqual([]);
    expect(itensMix({ mix: JSON.stringify([{ cultura: 'aveia', cultivar: '', proporcao: '60' }, { cultura: '', cultivar: '' }]) })).toHaveLength(1);
  });
});
