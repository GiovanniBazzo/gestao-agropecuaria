import { describe, expect, it } from 'vitest';
import { comparativoSafras, desempenhoCultivares, historicoPrecos, rankingTalhoes, resumoPrecos, simular } from './analises.ts';

const db: Record<string, Record<string, string>[]> = {
  areas: [{ id: 't1', nome: 'A', area: '100' }, { id: 't2', nome: 'B', area: '50' }],
  plantios: [
    { id: 'p1', data: '2025-10-01', safra: '2025/26', talhao: 't1', cultura: 'Soja', area: '100', cultivares: JSON.stringify([{ cultivar: 'X', area: '60', custo: '6000' }, { cultivar: 'Y', area: '40', custo: '4000' }]) },
    { id: 'p2', data: '2025-10-01', safra: '2025/26', talhao: 't2', cultura: 'Soja', area: '50', cultivares: JSON.stringify([{ cultivar: 'X', area: '50', custo: '5000' }]) },
  ],
  colheitas: [
    { id: 'c1', data: '2026-03-01', safra: '2025/26', talhao: 't1', cultura: 'Soja', kg: '216000', cultivar: 'X' },
    { id: 'c2', data: '2026-03-02', safra: '2025/26', talhao: 't1', cultura: 'Soja', kg: '120000' },
    { id: 'c3', data: '2026-03-03', safra: '2025/26', talhao: 't2', cultura: 'Soja', kg: '210000' },
  ],
  clima: [{ data: '2025-10-05', safra: '2025/26', mm: '20', local: 'Sede' }, { data: '2025-10-05', safra: '2025/26', mm: '30', local: 'Fundo' }, { data: '2025-11-05', safra: '2025/26', mm: '0', local: 'Sede' }],
};
const preco = () => 120;

describe('análises', () => {
  it('cultivares: não divide a colheita sem cultivar num talhão com várias', () => {
    const { rows, pendentes } = desempenhoCultivares(db, preco, {});
    const x = rows.find((r) => r.cultivar === 'X')!;
    expect(x.area).toBe(110); // 60 (t1, colheita separada) + 50 (t2, cultivar única)
    expect(x.producao).toBeCloseTo((216000 + 210000) / 60);
    expect(x.talhoes).toBe(2);
    expect(rows.some((r) => r.cultivar === 'Y')).toBe(false);
    expect(pendentes).toHaveLength(1);
  });
  it('ranking e comparativo', () => {
    const r = rankingTalhoes(db, preco, {});
    expect(r.rows[0].talhao).toBe('t2'); // 70 sc/ha
    expect(r.media).toBeCloseTo(546000 / 60 / 150);
    const c = comparativoSafras(db, preco, { safras: ['2025/26'] })[0];
    expect(c.area).toBe(150);
    expect(c.chuvaMm).toBe(25); // média dos dois pluviômetros no dia
  });
  it('simulação e preços', () => {
    const s = simular({ area: 100, scHa: 60, preco: 120, custoHa: 4800 });
    expect(s.lucro).toBe(240000);
    expect(s.equilibrioScHa).toBe(40);
    expect(s.precoMinimo).toBe(80);
    const h = historicoPrecos({ precos: [
      { id: 'a', data: '2025-08-01', categoria: 'Defensivos agrícolas', fornecedor: 'F1', itens: JSON.stringify([{ produto: 'G', quantidade: '10', unidade: 'L', tamEmb: '20', preco: '400', total: '4000' }]) },
      { id: 'b', data: '2026-08-01', categoria: 'Defensivos agrícolas', fornecedor: 'F2', itens: JSON.stringify([{ produto: 'G', quantidade: '5', unidade: 'L', tamEmb: '20', preco: '500', total: '2400', desconto: '100' }]) },
    ] });
    expect(h.map((x) => x.precoUnit)).toEqual([20, 24]);
    expect(resumoPrecos(h)!.variacao).toBeCloseTo(20);
    expect(resumoPrecos(h)!.media).toBeCloseTo(6400 / 300);
  });
});

describe('comparativo em séries', () => {
  it('consolida igual ao comparativo e separa por talhão, sem confundir zero com sem registro', async () => {
    const { comparativoSeries } = await import('./analises.ts');
    const preco = () => 100;
    const fontes = [{ id: 'f', nome: 'Fazenda', db, preco }];
    const antigo = comparativoSafras(db, preco, { safras: ['2025/26'] })[0];
    const c = comparativoSeries(fontes, { safras: ['2025/26', '2024/25'] }, 'consolidado');
    expect(c.series).toHaveLength(1);
    const v = c.series[0].valores['2025/26'];
    expect(v.area).toBe(antigo.area);
    expect(v.scHa).toBeCloseTo(antigo.scHa);
    expect(v.chuva).toBe(25);
    expect(c.series[0].valores['2024/25'].area).toBeNull(); // sem registro, não zero
    const t = comparativoSeries(fontes, { safras: ['2025/26'] }, 'talhao');
    expect(t.series.map((s) => s.rotulo)).toEqual(['A', 'B', 'Total / média ponderada']);
    expect(t.series[1].valores['2025/26'].scHa).toBeCloseTo(70);
    expect(t.series[2].valores['2025/26'].scHa).toBeCloseTo(antigo.scHa);
  });
});
