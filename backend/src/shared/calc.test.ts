import { describe, it, expect } from 'vitest';
import {
  areaDoMapa,
  geoStats,
  parseGeoField,
  plantasHa,
  doseSemente,
  doseAdubo,
  parseNPK,
  custoAplicacao,
  cargasTanque,
  harvestGroups,
  scHa,
  animalMetrics,
  financeTotals,
  dieselSummary,
  custoForragem,
  automaticCosts,
  results,
  isValidSafra,
  nextSafra,
  breakEven,
} from './calc.ts';
import { normalizeRecord, validateRecord, referencesTo } from './validate.ts';

describe('safras', () => {
  it('aceita anos consecutivos', () => {
    expect(isValidSafra('2025/26')).toBe(true);
    expect(isValidSafra('2099/00')).toBe(true);
    expect(isValidSafra('2025/27')).toBe(false);
    expect(isValidSafra('25/26')).toBe(false);
    expect(nextSafra('2025/26')).toBe('2026/27');
  });
});

describe('plantio', () => {
  it('calcula soja em kg/ha', () => {
    const r = { cultura: 'Soja', sementesMetro: '14', espacamento: '50', pms: '180' };
    expect(plantasHa(r)).toBe(280000);
    expect(doseSemente(r)).toBeCloseTo(50.4);
  });
  it('calcula milho em sc/ha', () => {
    const r = { cultura: 'Milho', sementesMetro: '3', espacamento: '50' };
    expect(doseSemente(r)).toBeCloseTo(1); // 60.000 plantas / 60.000 por saca
  });
  it('adubo e NPK', () => {
    expect(doseAdubo({ sacas: '6' })).toBe(300);
    expect(parseNPK('02-20-20')).toEqual({ n: '02', p: '20', k: '20' });
    const r = normalizeRecord('plantios', { fertilizante: '10-20-20', sacas: '6', cultura: 'Soja' }, {});
    expect(r.n).toBe('10');
    expect(r.adubo).toBe('300');
    expect(r.pesoSaca).toBe('50');
  });
});

describe('aplicações', () => {
  it('custo e cargas', () => {
    const r = { preco: '40', doseNum: '2', area: '10', calda: '100', tanque: '600' };
    expect(custoAplicacao(r)).toBe(800);
    expect(cargasTanque(r)).toBe(2);
  });
  it('cobertura usa sacas × peso', () => {
    expect(custoAplicacao({ tipo: 'Adubação de cobertura', sacasCob: '2', pesoCob: '50', preco: '3', area: '10' })).toBe(3000);
  });
  it('abrangência total copia a área do talhão', () => {
    const db = { areas: [{ id: 't1', nome: 'A', area: '42' }] };
    const r = normalizeRecord('aplicacoes', { talhao: 't1', abrangencia: 'Total', area: '5' }, db);
    expect(r.area).toBe('42');
  });
});

describe('colheita', () => {
  it('usa a maior área do grupo e pondera umidade pelo bruto', () => {
    const g = harvestGroups([
      { id: '1', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '10', kg: '30000', bruto: '32000', umidade: '14' },
      { id: '2', safra: '2025/26', talhao: 't', cultura: 'soja', area: '8', kg: '30000', bruto: '32000', umidade: '18' },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].area).toBe(10);
    expect(g[0].umidade).toBe(16);
    expect(scHa(g[0])).toBe(100);
  });
  it('valida bruto, descontos e nota duplicada', () => {
    const db = {
      areas: [{ id: 't', nome: 'T', area: '50' }],
      colheitas: [{ id: 'x', safra: '2025/26', nota: '123', destino: 'Coop' }],
    };
    const e = validateRecord(
      'colheitas',
      { data: '2026-03-01', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '60', kg: '1000', bruto: '900', nota: '123', destino: 'coop' },
      db,
    );
    expect(e.area).toBeTruthy();
    expect(e.bruto).toBeTruthy();
    expect(e.nota).toBeTruthy();
  });
});

describe('pecuária', () => {
  it('GMD, custo e lucro', () => {
    const a = { id: 'a', idAnimal: '001', situacao: 'Vendido', compra: '3000', venda: '5000', outros: '100' };
    const db = {
      rebanho: [a],
      pesagens: [
        { id: 'p1', animal: 'a', data: '2026-01-01', peso: '300' },
        { id: 'p2', animal: 'a', data: '2026-03-02', peso: '360' },
      ],
      manejos: [{ id: 'm', animal: 'a', custo: '50' }],
      alimentacao: [{ id: 'f', animal: 'a', kg: '100', preco: '1.5' }],
    };
    const m = animalMetrics(db, a);
    expect(m.gmd).toBeCloseTo(1);
    expect(m.custoTotal).toBe(3300);
    expect(m.lucro).toBe(1700);
    expect(referencesTo('rebanho', 'a', db)).toEqual([
      { section: 'pesagens', count: 2 },
      { section: 'manejos', count: 1 },
      { section: 'alimentacao', count: 1 },
    ]);
  });
  it('matriz deve ser fêmea', () => {
    const e = validateRecord('rebanho', { idAnimal: '1', especie: 'Bovinos', quantidade: '1', situacao: 'Ativo', finalidade: 'Matriz', sexo: 'Macho' }, {});
    expect(e.sexo).toBeTruthy();
  });
});

describe('financeiro, diesel, forragens, resultados', () => {
  it('saldo só com realizados', () => {
    const t = financeTotals([
      { tipo: 'Receita', status: 'Realizado', valor: '1000' },
      { tipo: 'Despesa', status: 'Realizado', valor: '300' },
      { tipo: 'Despesa', status: 'Pendente', valor: '50' },
    ]);
    expect(t.saldo).toBe(700);
    expect(t.aPagar).toBe(50);
  });
  it('pendente exige vencimento', () => {
    const e = validateRecord('financeiro', { tipo: 'Despesa', status: 'Pendente', atividade: 'Geral', categoria: 'Outros', descricao: 'x', valor: '1' }, {});
    expect(e.vencimento).toBeTruthy();
  });
  it('diesel: saldo e custo médio', () => {
    const [d] = dieselSummary({
      diesel: [
        { safra: '2025/26', tipo: 'S10', litros: '1000', preco: '6' },
        { safra: '2025/26', tipo: 'S10', litros: '1000', preco: '7' },
      ],
      abastecimentos: [{ safra: '2025/26', tipo: 'S10', litros: '500' }],
    });
    expect(d.saldo).toBe(1500);
    expect(d.precoMedio).toBe(6.5);
    expect(d.custoConsumo).toBe(3250);
  });
  it('forragem soma custos', () => {
    expect(custoForragem({ sementes: '100', adubo: '200', compra: '50' })).toBe(350);
  });
  it('resultados cruzam colheita e financeiro', () => {
    const { rows } = results({
      colheitas: [{ id: 'c', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '10', kg: '36000' }],
      financeiro: [
        { id: 'f1', status: 'Realizado', atividade: 'Agricultura', tipo: 'Receita', valor: '70000', safra: '2025/26', talhao: 't', cultura: 'soja' },
        { id: 'f2', status: 'Realizado', atividade: 'Agricultura', tipo: 'Despesa', valor: '30000', safra: '2025/26', talhao: 't', cultura: 'Soja' },
      ],
    });
    expect(rows[0].scHa).toBe(60);
    expect(rows[0].saldo).toBe(40000);
    expect(rows[0].porSaca).toBe(50);
    expect(breakEven(3000, 120)).toBe(25);
  });
  it('custo manual suprime o automático equivalente', () => {
    const p = { id: 'p', data: '2025-10-01', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '10', sacas: '5', pesoSaca: '50', precoAdubo: '150', fertilizante: '02-20-20' };
    expect(automaticCosts({ plantios: [p] })).toHaveLength(1);
    const manual = { id: 'm', data: p.data, safra: p.safra, talhao: 't', cultura: 'Soja', categoria: 'Fertilizantes', produto: '02-20-20' };
    expect(automaticCosts({ plantios: [p], custos: [manual] })).toHaveLength(0);
  });
});

describe('talhão pelo mapa (KML)', () => {
  // 1 km x 1 km no equador ≈ 100 ha
  const lado = 1000 / 111320;
  const geo = JSON.stringify([[[0, 0], [0, lado], [lado, lado], [lado, 0]]]);

  it('mede a área do contorno', () => {
    expect(areaDoMapa(geo)).toBeGreaterThan(99.5);
    expect(areaDoMapa(geo)).toBeLessThan(100.5);
    expect(geoStats(parseGeoField(geo)).perimetro).toBeCloseTo(4000, -1);
  });

  it('ignora contorno vazio ou inválido', () => {
    expect(areaDoMapa('')).toBe(0);
    expect(areaDoMapa('lixo')).toBe(0);
    expect(parseGeoField(JSON.stringify([[[0, 0], [1, 1]]]))).toEqual([]);
  });

  it('a área gravada é sempre a do mapa, mesmo se outra for enviada', () => {
    const r = normalizeRecord('areas', { nome: 'A', area: '5', geo }, {});
    expect(Number(r.area)).toBe(areaDoMapa(geo));
  });

  it('talhão novo sem KML é recusado; talhão antigo pode ser editado', () => {
    expect(validateRecord('areas', normalizeRecord('areas', { nome: 'A', area: '5' }, {}), {}).geo).toBeTruthy();
    expect(validateRecord('areas', normalizeRecord('areas', { nome: 'A', geo }, {}), {})).toEqual({});
    expect(validateRecord('areas', normalizeRecord('areas', { id: 'x', nome: 'A', area: '5' }, {}), {})).toEqual({});
  });
});
