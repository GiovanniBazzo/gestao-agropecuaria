import { describe, expect, it } from 'vitest';
import { chuvaDiaria, periodoDaSafra, resumoDiasChuva } from './chuvas.ts';

const r = (data: string, local: string, mm: string) => ({ data, local, mm });
describe('chuva diária', () => {
  const regs = [r('2026-01-01', 'A', '10'), r('2026-01-01', 'B', '20'), r('2026-01-02', 'A', '0'), r('2026-01-03', 'A', '5'), r('2026-01-03', 'B', '7'), r('2026-01-03', 'A', '3')];
  it('média dos pontos, sem somar pontos e sem tratar ausência como 0', () => {
    const d = chuvaDiaria(regs);
    expect(d.get('2026-01-01')!.mm).toBe(15);
    expect(d.get('2026-01-02')).toMatchObject({ mm: 0, pontos: 1, esperados: 2 });
    expect(d.get('2026-01-03')!.mm).toBe(7.5); // A soma 8 no dia, B 7
    expect(chuvaDiaria(regs, 'A').get('2026-01-03')!.mm).toBe(8);
  });
  it('conta dias até hoje, separando 0 mm de sem registro', () => {
    const d = chuvaDiaria(regs);
    const s = resumoDiasChuva(d, '2025-12-30', '2026-01-10', '2026-01-05');
    expect(s).toMatchObject({ diasPeriodo: 7, diasComChuva: 2, diasZero: 1, diasSemRegistro: 4, diasIncompletos: 1 });
    expect(s.mm).toBe(22.5);
    expect(Math.round(s.pctRegistro!)).toBe(43);
    expect(periodoDaSafra('2025/26')).toEqual({ de: '2025-07-01', ate: '2026-06-30' });
  });
});
