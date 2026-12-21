import { describe, it, expect } from 'vitest';
import { chavePrecoSaca, precoSacaSalvo } from './calc.ts';

describe('preço da saca salvo por safra e cultura', () => {
  it('usa o preço da própria safra e mantém o histórico das outras', () => {
    const s = { [chavePrecoSaca('Soja', '2024/25')]: '120', [chavePrecoSaca('soja', '2025/26')]: '135' };
    expect(precoSacaSalvo(s, 'Soja', '2024/25')).toBe(120);
    expect(precoSacaSalvo(s, 'SOJA', '2025/26')).toBe(135);
    expect(precoSacaSalvo(s, 'Milho', '2025/26')).toBe(0);
  });
  it('valores antigos, salvos só pela cultura, valem enquanto a safra não tem preço próprio', () => {
    const s = { soja: '110', [chavePrecoSaca('Soja', '2025/26')]: '140' };
    expect(precoSacaSalvo(s, 'Soja', '2024/25')).toBe(110);
    expect(precoSacaSalvo(s, 'Soja', '2025/26')).toBe(140);
  });
});
