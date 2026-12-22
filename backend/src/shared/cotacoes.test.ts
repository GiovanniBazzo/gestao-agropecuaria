import { describe, expect, it } from 'vitest';
import { mercadoCbotAberto, vencimentoContrato } from './cotacoes.ts';

describe('cotações CBOT', () => {
  it('vencimento do contrato', () => {
    expect(vencimentoContrato('ZSF27')).toBe('jan/2027');
    expect(vencimentoContrato('ZCH7')).toBe('mar/2007');
    expect(vencimentoContrato('ZWN26', '2026-07')).toBe('jul/2026');
  });
  it('horário do pregão (Chicago = UTC−6 no inverno)', () => {
    expect(mercadoCbotAberto(new Date('2026-12-22T15:00:00Z'))).toBe(true); // ter 9h00
    expect(mercadoCbotAberto(new Date('2026-12-22T19:30:00Z'))).toBe(false); // ter 13h30
    expect(mercadoCbotAberto(new Date('2026-12-23T02:00:00Z'))).toBe(true); // ter 20h00
    expect(mercadoCbotAberto(new Date('2026-12-26T15:00:00Z'))).toBe(false); // sáb
    expect(mercadoCbotAberto(new Date('2026-12-27T23:30:00Z'))).toBe(false); // dom 17h30
    expect(mercadoCbotAberto(new Date('2026-12-28T01:30:00Z'))).toBe(true); // dom 19h30
  });
});
