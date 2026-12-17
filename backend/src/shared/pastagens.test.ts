import { describe, it, expect } from 'vitest';
import { normalizeRecord, validateRecord, results, resultadoPastagem, type Rec } from './index.ts';

describe('pastagens', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 'p', nome: 'Potreiro', area: '20', uso: 'Pastagem', safra: '2025/26' }, { id: 'l', nome: 'Lavoura', area: '10', uso: 'Lavoura', safra: '2025/26' }],
    custos: [
      { id: 'c1', data: '2025-04-01', safra: '2025/26', talhao: 'p', cultura: 'Aveia', categoria: 'Sementes', fase: 'Plantio', produto: 'Aveia preta', dose: '80', area: '20', preco: '2' },
      { id: 'c2', data: '2025-06-01', safra: '2025/26', talhao: 'p', cultura: 'Aveia', categoria: 'Fertilizantes', fase: 'Vegetativo', produto: 'Ureia', dose: '100', area: '20', preco: '3' },
      { id: 'c3', data: '2025-10-01', safra: '2025/26', talhao: 'l', cultura: 'Soja', categoria: 'Sementes', fase: 'Plantio', produto: 'Soja', dose: '60', area: '10', preco: '5' },
    ],
    rebanho: [{ id: 'a', idAnimal: 'L1', lote: 'Recria', especie: 'Bovinos', quantidade: '10', peso: '360', situacao: 'Ativo' }],
  };
  it('pastagem fica fora dos grãos: sem saca, com implantação e manutenção', () => {
    const rs = results(db, () => 120);
    const p = rs.find((r) => r.talhao === 'p')!;
    expect(p).toMatchObject({ pastagem: true, preco: 0, sacas: 0, custo: 9200, implantacao: 3200, manutencao: 6000, custoHa: 460 });
    expect(rs.find((r) => r.talhao === 'l')).toMatchObject({ pastagem: false, preco: 120 });
  });
  it('ocupação: lote preenche cabeças e peso; lotação e dias de uso', () => {
    const o = normalizeRecord('ocupacoes', { talhao: 'p', tipoAnimal: 'Bovinos de corte', lote: 'Recria', entrada: '2025-07-01', saida: '2025-07-30' }, db);
    expect(o).toMatchObject({ quantidade: '10', pesoMedio: '360', safra: '2025/26', dias: '30', cabHa: '0.5', uaHa: '0.4', situacao: 'Encerrada' });
    expect(validateRecord('ocupacoes', o, db, ['2025/26'])).toEqual({});
    const r = resultadoPastagem({ ...db, ocupacoes: [o] }, new Set(['p']), '2025/26', '2025-08-15');
    expect(r).toMatchObject({ custo: 9200, implantacao: 3200, animais: 0, diasUso: 30 });
    expect(r.uaHaMedia).toBeCloseTo(0.4, 5);
    expect(validateRecord('ocupacoes', normalizeRecord('ocupacoes', { talhao: 'p', tipoAnimal: 'Ovinos', entrada: '2025-07-01' }, db), db, ['2025/26']).quantidade).toMatch(/quantidade/);
  });
});
