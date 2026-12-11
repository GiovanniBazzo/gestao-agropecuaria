import { describe, it, expect } from 'vitest';
import {
  linhasCompra,
  precoInsumo,
  converterUnidade,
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
  sementesPorEmbalagemPadrao,
  custoMilSementes,
  planejarPlantio,
  estoqueInsumos,
  custoTotal,
  n,
} from './calc.ts';
import { normalizeRecord, validateRecord, referencesTo, conferirEstoqueCompra } from './validate.ts';
import type { Rec } from './sections.ts';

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
  it('ponto de equilíbrio', () => {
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

describe('Compra X Preço', () => {
  const compra = normalizeRecord(
    'precos',
    {
      data: '2025-08-01', safra: '2025/26', categoria: 'Defensivos agrícolas', tipo: 'Compra',
      itens: JSON.stringify([
        { produto: 'Fox Xpro', quantidade: '20', unidade: 'L', preco: '200' },
        { produto: 'Glifosato', quantidade: '100', unidade: 'L', preco: '25,5' },
      ]),
    },
    {},
  );
  it('calcula o total de cada produto e da compra', () => {
    const itens = JSON.parse(compra.itens);
    expect(itens[0].total).toBe('4000');
    expect(itens[1].total).toBe('2550');
    expect(compra.valor).toBe('6550');
  });
  it('exige produto, quantidade, unidade e preço', () => {
    const e = validateRecord('precos', normalizeRecord('precos', { data: '2025-08-01', categoria: 'Sementes', tipo: 'Compra', itens: JSON.stringify([{ produto: 'NS 5445', quantidade: '10', unidade: '', preco: '5' }]) }, {}), {});
    expect(e.itens).toMatch(/unidade/);
    expect(validateRecord('precos', { ...compra, id: undefined } as never, {})).toEqual({});
  });
  it('compras antigas de um produto viram uma linha', () => {
    const l = linhasCompra({ precos: [{ id: 'x', produto: '02-20-20', quantidade: '1000', unidade: 'kg', valor: '3000', categoria: 'Fertilizantes' }] });
    expect(l).toHaveLength(1);
    expect(l[0].preco).toBe('3');
  });
  it('busca o preço do insumo convertendo a unidade', () => {
    const db = { precos: [{ ...compra, id: 'c1' }] };
    expect(precoInsumo(db, 'fox xpro', 'L', '2025/26')).toBe(200);
    expect(precoInsumo(db, 'Fox Xpro', 'mL', '2025/26')).toBeCloseTo(0.2);
    expect(precoInsumo(db, 'Fox Xpro', 'kg')).toBeNull();
    expect(precoInsumo(db, 'Outro', 'L')).toBeNull();
    expect(converterUnidade(2, 't', 'kg')).toBe(2000);
  });
});

describe('aplicações com preço da compra', () => {
  const db = {
    areas: [{ id: 't', nome: 'T', area: '50' }],
    precos: [{ id: 'c', safra: '2025/26', tipo: 'Compra', categoria: 'Defensivos agrícolas', itens: JSON.stringify([{ produto: 'Fox Xpro', quantidade: '10', unidade: 'L', preco: '200', total: '2000' }]) }],
  };
  it('área total usa o talhão e calcula custo/ha, quantidade e custo total', () => {
    const r = normalizeRecord('aplicacoes', { safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'Primeiro tratamento', produto: 'Fox Xpro', abrangencia: 'Área total', doseNum: '0.5', unidade: 'L' }, db);
    expect(r.area).toBe('50');
    expect(r.preco).toBe('200');
    expect(r.precoFonte).toBe('compra');
    expect(r.quantidadeTotal).toBe('25');
    expect(r.custoHa).toBe('100');
    expect(r.custo).toBe('5000');
  });
  it('área parcial exige os hectares', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V0', produto: 'Fox Xpro', abrangencia: 'Área parcial', doseNum: '0.5', unidade: 'L' }, db);
    expect(validateRecord('aplicacoes', r, db).area).toBeTruthy();
    const ok = normalizeRecord('aplicacoes', { ...r, area: '20' }, db);
    expect(ok.custo).toBe('2000');
    expect(validateRecord('aplicacoes', ok, db)).toEqual({});
  });
  it('sem compra, pede o preço', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V0', produto: 'Sem compra', abrangencia: 'Área total', doseNum: '1', unidade: 'L' }, db);
    expect(r.precoFonte).toBeUndefined();
    expect(validateRecord('aplicacoes', r, db).preco).toBeTruthy();
  });
});

describe('plantio e colheita usam a área do talhão', () => {
  const db = { areas: [{ id: 't', nome: 'T', area: '50' }] };
  it('plantio preenche a área, mas aceita outra', () => {
    expect(normalizeRecord('plantios', { talhao: 't', cultura: 'Soja' }, db).area).toBe('50');
    expect(normalizeRecord('plantios', { talhao: 't', cultura: 'Soja', area: '30' }, db).area).toBe('30');
  });
  it('micronutrientes com % no fertilizante comprado', () => {
    const itens = JSON.stringify([{ produto: '02-20-20', quantidade: '10', unidade: 'sc', preco: '150', p: '20', micros: [{ nome: 'B', pct: '0,5' }, { nome: 'X', pct: '1' }] }]);
    const r = normalizeRecord('precos', { data: '2025-08-01', tipo: 'Compra', categoria: 'Fertilizantes', itens }, db);
    expect(JSON.parse(r.itens)[0]).toMatchObject({ kgEmb: '50', p: '20', micros: [{ nome: 'B', pct: '0.5' }] });
    const ruim = JSON.stringify([{ produto: 'X', quantidade: '1', unidade: 'kg', preco: '1', micros: [{ nome: 'Zn', pct: '' }] }]);
    expect(validateRecord('precos', { data: '2025-08-01', tipo: 'Compra', categoria: 'Fertilizantes', itens: ruim }, db).itens).toMatch(/micronutriente/);
  });
  it('colheita ignora a área enviada e só guarda PH no trigo', () => {
    expect(normalizeRecord('colheitas', { talhao: 't', cultura: 'Soja', area: '10', ph: '78' }, db)).toMatchObject({ area: '50' });
    expect(normalizeRecord('colheitas', { talhao: 't', cultura: 'Soja', ph: '78' }, db).ph).toBeUndefined();
    expect(normalizeRecord('colheitas', { talhao: 't', cultura: 'Trigo', ph: '78' }, db).ph).toBe('78');
  });
});

describe('resultados', () => {
  const db = {
    areas: [{ id: 't', nome: 'T', area: '10' }],
    plantios: [{ id: 'p', data: '2025-10-01', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '10', sacas: '5', pesoSaca: '50', precoAdubo: '150', n: '2', p: '20', k: '20' }],
    aplicacoes: [{ id: 'a', data: '2025-12-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'Primeiro tratamento', produto: 'Fox', doseNum: '0.5', unidade: 'L', preco: '200', area: '10' }],
    custos: [{ id: 'c', data: '2025-08-01', safra: '2025/26', talhao: 't', cultura: 'soja', categoria: 'Corretivos', produto: 'Calcário', dose: '1', area: '10', preco: '250' }],
    colheitas: [{ id: 'h', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '10', kg: '36000' }],
    financeiro: [{ id: 'f', status: 'Realizado', atividade: 'Agricultura', tipo: 'Despesa', valor: '99999', safra: '2025/26', talhao: 't', cultura: 'Soja' }],
  };
  it('soma plantio, aplicações e custos, sem contar o financeiro', () => {
    const [r] = results(db, () => 120);
    // adubo 5 sc × 150 × 10 ha = 7.500; aplicação 0,5 × 200 × 10 = 1.000; calcário 2.500
    expect(r.custo).toBe(11000);
    expect(r.custoHa).toBe(1100);
    expect(r.scHa).toBe(60);
    expect(r.custoSaca).toBeCloseTo(18.33, 2);
    expect(r.receita).toBe(72000);
    expect(r.lucro).toBe(61000);
    expect(r.margem).toBeCloseTo(84.72, 2);
    expect(r.scHaNecessaria).toBeCloseTo(9.17, 2);
  });
  it('sem preço da saca, não há receita', () => {
    const [r] = results(db);
    expect(r.receita).toBe(0);
    expect(r.margem).toBeNull();
  });
  it('custos sem colheita aparecem como não colhido', () => {
    const [r] = results({ ...db, colheitas: [] }, () => 120);
    expect(r.colhido).toBe(false);
    expect(r.area).toBe(10);
    expect(r.custo).toBe(11000);
  });
});

describe('plantio V2: sementes, estoque, fertilizantes e tratamento', () => {
  // exemplo da lista de melhorias: 16,4 ha, 12,5 sementes/m, 50 cm, PMS 200 g, 70 sacas de 60 mil, incremento 3%
  const compraSemente = (sacas: string) => ({
    id: 'c1', data: '2025-08-01', safra: '2025/26', tipo: 'Compra', categoria: 'Sementes', cultura: 'Soja',
    itens: JSON.stringify([{ produto: 'BMX Zeus', quantidade: sacas, unidade: 'sc', preco: '300', total: String(n(sacas) * 300), sementesEmb: '60000', pms: '200' }]),
  });
  const compraAdubo = { id: 'c2', data: '2025-08-01', safra: '2025/26', tipo: 'Compra', categoria: 'Fertilizantes',
    itens: JSON.stringify([{ produto: '02-20-20', quantidade: '200', unidade: 'sc', preco: '150', total: '30000', kgEmb: '50', n: '2', p: '20', k: '20', micros: [{ nome: 'Zn', pct: '0.5' }] }]) };
  const compraTs = { id: 'c3', data: '2025-08-01', safra: '2025/26', tipo: 'Compra', categoria: 'Defensivos agrícolas',
    itens: JSON.stringify([{ produto: 'Standak', quantidade: '10', unidade: 'L', preco: '400', total: '4000' }]) };
  const base = (sacas = '70') => ({ areas: [{ id: 't', nome: 'T1', area: '20' }], precos: [compraSemente(sacas), compraAdubo, compraTs], plantios: [] as Rec[], aplicacoes: [] as Rec[] });
  const plantio = (extra: Rec = {}): Rec => ({
    data: '2025-10-10', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '16.4', espacamento: '50', incremento: '3',
    cultivares: JSON.stringify([{ cultivar: 'BMX Zeus', sementesMetro: '12.5', pms: '200' }]), ...extra,
  });

  it('embalagens padrão de soja: saca 60 mil, big bag pelo PMS (5 milhões a 200 g)', () => {
    expect(sementesPorEmbalagemPadrao('sc')).toBe(60000);
    expect(sementesPorEmbalagemPadrao('big bag', '200')).toBe(5_000_000);
    expect(sementesPorEmbalagemPadrao('big bag')).toBe(5_000_000);
    expect(sementesPorEmbalagemPadrao('t', '160')).toBe(6_250_000);
    const r = normalizeRecord('precos', { ...compraSemente('70'), id: undefined, itens: JSON.stringify([{ produto: 'A', quantidade: '2', unidade: 'big bag', preco: '10000', pms: '200' }]) } as unknown as Rec, {});
    const it = JSON.parse(r.itens)[0];
    expect(it.sementesEmb).toBe('5000000');
    expect(custoMilSementes(it)).toBe(2); // 20.000 / 10 milhões de sementes × 1000
  });

  it('calcula o planejamento do exemplo', () => {
    const pl = planejarPlantio(plantio(), base());
    const c = pl.cultivares[0];
    expect(c.metros).toBeCloseTo(328000);
    expect(c.sementesHa).toBeCloseTo(250000);
    expect(c.adicionais).toBe(123000);
    expect(c.sementes).toBe(4223000);
    expect(c.kgHa).toBeCloseTo(51.5);
    expect(c.kg).toBeCloseTo(844.6);
    expect(c.sacas).toBeCloseTo(70.38, 2);
    expect(c.bigBags).toBeCloseTo(0.845, 3);
    expect(c.disponivel).toBe(4200000);
    expect(c.falta).toBe(23000);
    expect(c.comprar).toBe('Necessário adquirir mais 1 saca inteira.');
    expect(c.custo).toBeCloseTo((4223000 / 60000) * 300);
  });

  it('incremento muda quantidades e custos', () => {
    const sem = planejarPlantio(plantio({ incremento: '0' }), base()).cultivares[0];
    expect(sem.sementes).toBe(4100000);
    expect(sem.falta).toBe(0);
    expect(sem.custo).toBeCloseTo((4100000 / 60000) * 300);
  });

  it('estoque insuficiente impede salvar e informa a compra adicional', () => {
    const db = base();
    const r = normalizeRecord('plantios', plantio(), db);
    expect(validateRecord('plantios', r, db, ['2025/26']).cultivares).toBe('BMX Zeus: estoque insuficiente. Faltam 23.000 sementes. Necessário adquirir mais 1 saca inteira.');
  });

  it('baixa o estoque pelo número exato de sementes e corrige ao editar/excluir', () => {
    const db = base('80');
    const r = normalizeRecord('plantios', plantio(), db);
    expect(validateRecord('plantios', r, db, ['2025/26'])).toEqual({});
    db.plantios = [{ ...r, id: 'p1' }];
    const saldo = () => estoqueInsumos(db).find((e) => e.produto === 'BMX Zeus')!;
    expect(saldo().saldo).toBe(4800000 - 4223000); // 9,617 sacas: frações não são arredondadas
    // editar o mesmo plantio não conta a baixa duas vezes
    const ed = normalizeRecord('plantios', { ...plantio({ incremento: '0' }), id: 'p1' }, db);
    expect(validateRecord('plantios', ed, db, ['2025/26'])).toEqual({});
    db.plantios = [ed];
    expect(saldo().saldo).toBe(4800000 - 4100000);
    db.plantios = [];
    expect(saldo().saldo).toBe(4800000);
  });

  it('só oferece cultivares da cultura comprada', () => {
    const db = base('80');
    const r = normalizeRecord('plantios', plantio({ cultura: 'Milho' }), db);
    expect(validateRecord('plantios', r, db, ['2025/26']).cultivares).toMatch(/comprada para Soja/);
  });

  it('fertilizante: dose em sc/ha, composição, nutrientes, estoque e custo', () => {
    const db = base('80');
    const r = normalizeRecord('plantios', plantio({ fertilizantes: JSON.stringify([{ produto: '02-20-20', dose: '6', unidade: 'sc/ha' }]) }), db);
    const pl = planejarPlantio(r, db);
    const f = pl.fertilizantes[0];
    expect(f.kgHa).toBe(300);
    expect(f.kg).toBeCloseTo(4920);
    expect(f.preco).toBe(3); // R$ 150 / 50 kg
    expect(f.custo).toBeCloseTo(14760);
    expect(f.nutrientes.find((x) => x.nome === 'P₂O₅')).toMatchObject({ kgHa: 60 });
    expect(f.nutrientes.find((x) => x.nome === 'Zn')!.kg).toBeCloseTo(24.6);
    expect(f.falta).toBe(0); // 10.000 kg comprados
    const muito = normalizeRecord('plantios', plantio({ fertilizantes: JSON.stringify([{ produto: '02-20-20', dose: '700', unidade: 'kg/ha' }]) }), db);
    expect(validateRecord('plantios', muito, db, ['2025/26']).fertilizantes).toMatch(/Faltam 1\.480 kg \(29,6 sc\)\. Necessário adquirir mais 30 sacas inteiras/);
  });

  it('tratamento de sementes por 100 kg e custos vão para os resultados', () => {
    const db = base('80');
    const r = normalizeRecord('plantios', plantio({ tratamentos: JSON.stringify([{ produto: 'Standak', dose: '200', unidade: 'mL/100 kg' }]) }), db);
    const t = planejarPlantio(r, db).tratamentos[0];
    expect(t.quantidade).toBeCloseTo((844.6 / 100) * 0.2); // L
    expect(t.custo).toBeCloseTo(t.quantidade * 400);
    db.plantios = [{ ...r, id: 'p1' }];
    const autos = automaticCosts(db);
    expect(autos.map((c) => c.categoria).sort()).toEqual(['Defensivos agrícolas', 'Sementes']);
    expect(autos.reduce((a, c) => a + custoTotal(c), 0)).toBeCloseTo(n(r.custo), 1);
  });

  it('compra não pode ficar menor que o já usado', () => {
    const db = base('80');
    db.plantios = [{ ...normalizeRecord('plantios', plantio(), db), id: 'p1' }];
    expect(conferirEstoqueCompra(db, 'c1', null)).toMatch(/BMX Zeus: já foram usados/);
    expect(conferirEstoqueCompra(db, 'c1', compraSemente('71'))).toBeNull();
    expect(conferirEstoqueCompra(db, 'c1', compraSemente('70'))).toMatch(/negativo/);
  });
});
