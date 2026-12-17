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
  culturaPadrao,
  culturasUnicas,
  talhaoNaSafra,
  estoqueNaSafra,
  alertasEstoque,
  lancamentosPendentes,
  lancamentosDe,
  registroFinanceiro,
  naturezaFinanceira,
  fluxoDeCaixa,
  valorEstimado,
  ocorrenciasReceita,
  receitaPassivaMensal,
  chaveRecebimento,
  proximasAplicacoes,
  gmdPeriodos,
  gmdNoPeriodo,
  resumoLote,
  nomesLotes,
  silagens,
  estoqueAlimentos,
  situacaoProxima,
} from './calc.ts';
import { normalizeRecord, validateRecord, referencesTo, conferirEstoqueCompra } from './validate.ts';
import type { Rec } from './sections.ts';
import * as solo from './solo/fertilidade.ts';
import { planoTanques, dieselOperacao, dieselSummary as resumoDiesel } from './calc.ts';
import { pulverizacao, tipoPelaClassificacao } from './sections.ts';
import { categoriaCustoAplicacao } from './calc.ts';
import { situacaoVaca, producaoPorDia, quedasProducao, carenciasAtivas, resultadoLeite, criaDoParto } from './leite.ts';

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
        { produto: 'Fox Xpro', quantidade: '20', unidade: 'L', preco: '200', principioAtivo: 'Bixafem + protioconazol' },
        { produto: 'Glifosato', quantidade: '100', unidade: 'L', preco: '25,5', principioAtivo: 'Glifosato' },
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
    const p = JSON.parse(r.produtos)[0];
    expect(p.preco).toBe('200');
    expect(p.precoFonte).toBe('compra');
    expect(p.quantidade).toBe('25');
    expect(r.produto).toBe('Fox Xpro');
    expect(r.custoHa).toBe('100');
    expect(r.custo).toBe('5000');
  });
  it('área parcial exige os hectares', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V0', produto: 'Fox Xpro', abrangencia: 'Área parcial', doseNum: '0.5', unidade: 'L' }, db);
    expect(validateRecord('aplicacoes', r, db).talhoes).toMatch(/hectares/);
    const ok = normalizeRecord('aplicacoes', { ...r, talhoes: JSON.stringify([{ talhao: 't', abrangencia: 'Área parcial', area: '20' }]) }, db);
    expect(ok.custo).toBe('2000');
    expect(validateRecord('aplicacoes', ok, db)).toEqual({});
  });
  it('sem compra, pede o preço', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V0', produto: 'Sem compra', abrangencia: 'Área total', doseNum: '1', unidade: 'L' }, db);
    expect(JSON.parse(r.produtos)[0].precoFonte).toBeUndefined();
    expect(validateRecord('aplicacoes', r, db).produtos).toMatch(/informe o preço/);
  });
});

describe('plantio e colheita usam a área do talhão', () => {
  const db = { areas: [{ id: 't', nome: 'T', area: '50' }] };
  it('plantio preenche a área, mas aceita outra', () => {
    expect(normalizeRecord('plantios', { talhao: 't', cultura: 'Soja' }, db).area).toBe('50');
    expect(normalizeRecord('plantios', { talhao: 't', cultura: 'Soja', area: '30' }, db).area).toBe('30');
  });
  it('micronutrientes e outros nutrientes com % no fertilizante comprado', () => {
    const itens = JSON.stringify([{ produto: '02-20-20', quantidade: '10', unidade: 'sc', preco: '150', p: '20', micros: [{ nome: 'B', pct: '0,5' }, { nome: 'Si', pct: '1' }, { nome: '  ', pct: '2' }], materiaPrima: ' MAP ' }]);
    const r = normalizeRecord('precos', { data: '2025-08-01', tipo: 'Compra', categoria: 'Fertilizantes', itens }, db);
    expect(JSON.parse(r.itens)[0]).toMatchObject({ kgEmb: '50', p: '20', micros: [{ nome: 'B', pct: '0.5' }, { nome: 'Si', pct: '1' }], materiaPrima: 'MAP' });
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
    expect(validateRecord('plantios', muito, db, ['2025/26']).fertilizantes).toMatch(/Faltam 1\.480 quilogramas \(29,6 sacas\)\. Necessário adquirir mais 30 sacas inteiras/);
  });

  it('tratamento de sementes em R$/kg de semente tratada e custos vão para os resultados', () => {
    const db = base('80');
    const r = normalizeRecord('plantios', plantio({ tratamentos: JSON.stringify([{ produto: 'Standak', precoKg: '1.2' }]) }), db);
    const t = planejarPlantio(r, db).tratamentos[0];
    expect(t.kg).toBeCloseTo(844.6);
    expect(t.custo).toBeCloseTo(844.6 * 1.2);
    expect(t.custoHa).toBeCloseTo((844.6 * 1.2) / 16.4);
    expect(validateRecord('plantios', r, db, ['2025/26']).tratamentos).toBeUndefined();
    db.plantios = [{ ...r, id: 'p1' }];
    const autos = automaticCosts(db);
    expect(autos.map((c) => c.categoria).sort()).toEqual(['Defensivos agrícolas', 'Sementes']);
    expect(autos.reduce((a, c) => a + custoTotal(c), 0)).toBeCloseTo(n(r.custo), 1);
    // o tratamento não baixa o estoque do produto
    expect(estoqueInsumos(db).find((e) => e.produto === 'Standak')!.usado).toBe(0);
  });

  it('compra não pode ficar menor que o já usado', () => {
    const db = base('80');
    db.plantios = [{ ...normalizeRecord('plantios', plantio(), db), id: 'p1' }];
    expect(conferirEstoqueCompra(db, 'c1', null)).toMatch(/BMX Zeus: já foram usados/);
    expect(conferirEstoqueCompra(db, 'c1', compraSemente('71'))).toBeNull();
    expect(conferirEstoqueCompra(db, 'c1', compraSemente('70'))).toMatch(/negativo/);
  });
});

describe('V3', () => {
  it('culturas sem duplicidade por maiúsculas/minúsculas', () => {
    expect(culturaPadrao('SOJA')).toBe('Soja');
    expect(culturaPadrao(' milho ')).toBe('Milho');
    expect(culturaPadrao('feijao')).toBe('Feijão');
    expect(culturaPadrao('MILHO SAFRINHA')).toBe('Milho safrinha');
    expect(culturasUnicas(['Soja', 'SOJA', 'soja', 'Milho', 'MILHO'])).toEqual(['Soja', 'Milho']);
    expect(normalizeRecord('colheitas', { cultura: 'SOJA', kg: '1' }, {}).cultura).toBe('Soja');
  });

  it('talhão por safra: antigos aparecem em todas até serem copiados', () => {
    const areas: Rec[] = [{ id: 'a', nome: 'T1' }, { id: 'b', nome: 'T1', safra: '2026/27', origem: 'a' }, { id: 'c', nome: 'T2', safra: '2025/26' }];
    expect(areas.filter((t) => talhaoNaSafra(t, '2025/26', areas)).map((t) => t.id)).toEqual(['a', 'c']);
    expect(areas.filter((t) => talhaoNaSafra(t, '2026/27', areas)).map((t) => t.id)).toEqual(['b']);
    // a cópia pode ter o mesmo nome; outro talhão com o mesmo nome na mesma safra não
    expect(validateRecord('areas', { nome: 'T1', safra: '2026/27', origem: 'a', area: '10' }, { areas: areas.filter((x) => x.id !== 'b') }).nome).toBeUndefined();
    expect(validateRecord('areas', { nome: 't1', safra: '2026/27', origem: 'a', area: '10' }, { areas }).nome).toBeTruthy();
    // registro de uma safra não usa talhão de outra
    expect(validateRecord('colheitas', { data: '2025-03-01', safra: '2025/26', talhao: 'b', cultura: 'Soja', kg: '1' }, { areas }).talhao).toMatch(/safra 2026\/27/);
  });

  const compraDef = (extra: Record<string, string> = {}) => ({
    id: 'd1', data: '2025-08-01', safra: '2025/26', tipo: 'Compra', categoria: 'Defensivos agrícolas', fornecedor: 'Agro',
    itens: JSON.stringify([
      { produto: 'Glifo', quantidade: '100', unidade: 'L', preco: '20', total: '2000', classificacao: 'Herbicidas', principioAtivo: 'Glifosato', lote: 'A', validade: '2026-12-31' },
      { produto: 'Glifo', quantidade: '50', unidade: 'L', preco: '22', total: '1100', classificacao: 'Herbicidas', lote: 'B', validade: '2026-03-31' },
    ]),
    ...extra,
  });
  it('estoque: lotes que vencem antes saem primeiro, histórico, ajustes e alertas', () => {
    const db: Record<string, Rec[]> = {
      areas: [{ id: 't', nome: 'T1', area: '100' }],
      precos: [compraDef()],
      aplicacoes: [{ id: 'a1', data: '2025-10-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'Dessecação', produto: 'glifo', doseNum: '3', unidade: 'L', area: '20' }],
      ajustes: [{ id: 'j1', data: '2025-11-01', insumo: 'I|glifo|L', tipo: 'Avaria', quantidade: '5', justificativa: 'galão furado' }],
    };
    const e = estoqueInsumos(db)[0];
    expect(e.comprado).toBe(150);
    expect(e.usado).toBe(65);
    expect(e.saldo).toBe(85);
    expect(e.lotes.find((l) => l.lote === 'B')!.saldo).toBe(0); // vence antes: consumido primeiro
    expect(e.lotes.find((l) => l.lote === 'A')!.saldo).toBe(85);
    expect(e.movimentos.map((m) => m.tipo)).toEqual(['Entrada', 'Entrada', 'Saída', 'Ajuste']);
    expect(e.movimentos[2]).toMatchObject({ talhao: 'T1', cultura: 'Soja', descricao: 'Aplicação · Dessecação' });
    expect(e.classificacoes).toEqual(['Herbicidas']);
    expect(estoqueNaSafra(e, '2026/27')).toMatchObject({ anterior: 85, entradas: 0, saidas: 0, final: 85 });
    const al = alertasEstoque([e], { [e.chave]: 100 }, '2026-12-15');
    expect(al.map((a) => a.nivel)).toEqual(['baixo', 'vencendo']);
    // ajuste maior que o saldo é recusado; justificativa obrigatória
    const aj = validateRecord('ajustes', { data: '2025-12-01', insumo: 'I|glifo|L', tipo: 'Perda', quantidade: '90' }, db);
    expect(aj.quantidade).toMatch(/Maior que o estoque/);
    expect(aj.justificativa).toBeTruthy();
  });

  it('aplicação baixa o estoque e não pode deixá-lo negativo', () => {
    const db: Record<string, Rec[]> = { areas: [{ id: 't', nome: 'T1', area: '100' }], precos: [compraDef()] };
    const r = normalizeRecord('aplicacoes', { data: '2025-10-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'Dessecação', produto: 'Glifo', abrangencia: 'Área total', doseNum: '2', unidade: 'L' }, db);
    expect(validateRecord('aplicacoes', r, db, ['2025/26']).produtos).toMatch(/Glifo: estoque insuficiente. Disponível 150 litros, a entrada usa 200 litros/);
    const prod = (o: Record<string, string>) => JSON.stringify([{ ...JSON.parse(r.produtos)[0], ...o }]);
    const ok = normalizeRecord('aplicacoes', { ...r, produtos: prod({ dose: '1' }) }, db);
    expect(validateRecord('aplicacoes', ok, db, ['2025/26'])).toEqual({});
    expect(validateRecord('aplicacoes', { ...ok, produtos: prod({ dose: '1', unidade: 'kg' }) }, db, ['2025/26']).produtos).toMatch(/comprado em litros/);
    // dois produtos na mesma entrada: custos separados por categoria
    const duas = normalizeRecord('aplicacoes', { ...r, produtos: JSON.stringify([{ tipoAplicacao: 'Defensivos agrícolas', classe: 'Herbicida', produto: 'Glifo', dose: '1', unidade: 'L' }, { tipoAplicacao: 'Fertilizantes líquidos', produto: 'Foliar X', dose: '2', unidade: 'L', preco: '10' }]) }, db);
    expect(duas.produto).toBe('Glifo + Foliar X');
    expect(automaticCosts({ ...db, aplicacoes: [{ ...duas, id: 'a' }] }).map((c) => c.categoria)).toEqual(['Herbicidas', 'Fertilizantes']);
    expect(estoqueInsumos({ ...db, aplicacoes: [{ ...duas, id: 'a' }] })[0].usado).toBe(100);
  });

  it('financeiro: compras e vendas geram lançamentos classificados, sem duplicar', () => {
    const db: Record<string, Rec[]> = { precos: [compraDef()], graos: [{ id: 'g1', data: '2026-04-01', safra: '2025/26', cultura: 'SOJA', comprador: 'Coop', kg: '60000', preco: '120', status: 'Contratado' }], financeiro: [] };
    const l = lancamentosPendentes(db);
    expect(l.map((x) => [x.origem, x.tipo, x.categoria, x.valor, x.status])).toEqual([
      ['precos:d1', 'Despesa', 'Compra de sementes, fertilizantes e defensivos', 3100, 'Realizado'],
      ['graos:g1', 'Receita', 'Venda de soja, milho, trigo e outras culturas', 120000, 'Pendente'],
    ]);
    db.financeiro = [registroFinanceiro(l[0])];
    expect(lancamentosPendentes(db).map((x) => x.origem)).toEqual(['graos:g1']);
    expect(lancamentosDe('precos', { ...compraDef(), tipo: 'Cotação' }, db)).toEqual([]);
    // categoria define o tipo; investimentos separados
    const f = normalizeRecord('financeiro', { categoria: 'venda de soja, milho, trigo e outras culturas', tipo: 'Despesa', valor: '10', descricao: 'x', status: 'Realizado', data: '2026-01-01', atividade: 'Geral' }, {});
    expect([f.categoria, f.tipo, f.natureza]).toEqual(['Venda de soja, milho, trigo e outras culturas', 'Receita', 'Operacional']);
    expect(naturezaFinanceira({ categoria: 'Compra e venda de maquinários e implementos' })).toBe('Investimento');
    const fluxo = fluxoDeCaixa([{ tipo: 'Receita', status: 'Realizado', data: '2026-01-05', valor: '100' }, { tipo: 'Despesa', status: 'Realizado', data: '2026-02-01', valor: '30' }, { tipo: 'Despesa', status: 'Pendente', vencimento: '2026-03-01', valor: '50' }]);
    expect(fluxo.map((m) => [m.mes, m.acumulado, m.aPagar])).toEqual([['2026-01', 100, 0], ['2026-02', 70, 0], ['2026-03', 70, 50]]);
  });

  it('patrimônio: depreciação, valorização e histórico de avaliações', () => {
    expect(valorEstimado({ categoria: 'Tratores, colheitadeiras e pulverizadores', valorAquisicao: '500000', dataCompra: '2021-01-01' }, '2026-01-01')).toBeCloseTo(500000 * (1 - 0.1 * (1826 / 365.25)), 0);
    expect(valorEstimado({ categoria: 'Carros, caminhonetes e caminhões', valorAquisicao: '100000', dataCompra: '2010-01-01' }, '2026-01-01')).toBe(10000);
    expect(valorEstimado({ categoria: 'Terras e propriedades rurais', valorAquisicao: '1000000', valorizacao: '10', dataCompra: '2024-01-01' }, '2026-01-01')).toBeCloseTo(1000000 * 1.1 ** (731 / 365.25), 0);
    const p1 = normalizeRecord('patrimonio', { id: 'p', nome: 'Trator', tipo: 'Bem', categoria: 'Implementos agrícolas', valor: '100', data: '2026-01-01' }, {});
    const p2 = normalizeRecord('patrimonio', { ...p1, valor: '90', data: '2026-06-01' }, { patrimonio: [p1] });
    expect(JSON.parse(p2.avaliacoes)).toEqual([{ data: '2026-01-01', valor: '100' }, { data: '2026-06-01', valor: '90' }]);
    const venda = lancamentosDe('patrimonio', { ...p2, situacao: 'Vendido', valorVenda: '95', dataVenda: '2026-07-01', lancarCompra: 'Sim', valorAquisicao: '120', dataCompra: '2020-01-01' }, {});
    expect(venda.map((v) => [v.tipo, v.categoria, v.valor])).toEqual([['Despesa', 'Compra e venda de maquinários e implementos', 120], ['Receita', 'Compra e venda de maquinários e implementos', 95]]);
  });

  it('receitas passivas: parcelas, reajuste, suspensão e encerramento', () => {
    let r = normalizeRecord('receitas', { id: 'r', fonte: 'Aluguel de imóveis', descricao: 'Casa', valor: '1000', periodicidade: 'Trimestral', inicio: '2026-01-10', situacao: 'Ativa' }, {});
    expect(ocorrenciasReceita(r, '2026-12-31').map((o) => o.data)).toEqual(['2026-01-10', '2026-04-10', '2026-07-10', '2026-10-10']);
    r = normalizeRecord('receitas', { ...r, valor: '1200', reajusteDesde: '2026-07-01' }, { receitas: [r] });
    expect(ocorrenciasReceita(r, '2026-12-31').map((o) => o.valor)).toEqual([1000, 1000, 1200, 1200]);
    expect(receitaPassivaMensal([r])).toBe(400);
    const enc = { ...r, situacao: 'Encerrada', fim: '2026-05-01' };
    expect(ocorrenciasReceita(enc, '2026-12-31').length).toBe(2);
    expect(validateRecord('receitas', { ...r, situacao: 'Encerrada' }, {}).fim).toBeTruthy();
    expect(chaveRecebimento(r, '2026-01-10')).toBe('receitas:r:2026-01-10');
  });
});

describe('próximas aplicações', () => {
  it('última entrada por talhão, cores por prazo e histórico de reagendamento', () => {
    const base = { safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V3', abrangencia: 'Área total', area: '10', produtos: JSON.stringify([{ produto: 'X', dose: '1', unidade: 'L', preco: '1' }]) };
    const a1 = { ...base, id: 'a1', data: '2025-12-01', proximaData: '2025-12-15' };
    const a2 = { ...base, id: 'a2', data: '2025-12-14', proximaData: '2025-12-20' };
    expect(proximasAplicacoes({ aplicacoes: [a1] }, '2025/26', '2025-12-13')[0]).toMatchObject({ situacao: 'proxima', dias: 2 });
    expect(proximasAplicacoes({ aplicacoes: [a1, a2] }, '2025/26', '2025-12-20')).toMatchObject([{ id: 'a2', situacao: 'hoje' }]);
    expect(situacaoProxima('2025-12-10', '2025-12-13').situacao).toBe('atrasada');
    expect(situacaoProxima('2025-12-30', '2025-12-13').situacao).toBe('programada');
    const r1 = normalizeRecord('aplicacoes', a1, {});
    const r2 = normalizeRecord('aplicacoes', { ...r1, proximaData: '2025-12-18' }, { aplicacoes: [r1] });
    const r3 = normalizeRecord('aplicacoes', { ...r2, semProxima: 'Sem próxima aplicação prevista' }, { aplicacoes: [r2] });
    expect(JSON.parse(r3.agenda).map((x: { evento: string }) => x.evento)).toEqual(['Programada', 'Reagendada', 'Cancelada']);
    expect(proximasAplicacoes({ aplicacoes: [{ ...r3, id: 'a1' }] })).toEqual([]);
  });
});

describe('pecuária: lotes e GMD', () => {
  const db: Record<string, Rec[]> = {
    rebanho: [
      { id: 'a', idAnimal: 'A1', lote: 'Recria', quantidade: '1', situacao: 'Ativo', finalidade: 'Recria', pesoInicial: '200', chegada: '2026-01-01' },
      { id: 'b', idAnimal: 'B1', lote: 'Recria', quantidade: '1', situacao: 'Ativo', finalidade: 'Recria' },
      { id: 'c', idAnimal: 'C1', lote: 'Engorda', quantidade: '1', situacao: 'Ativo', finalidade: 'Engorda' },
    ],
    pesagens: [
      { id: 'p1', animal: 'a', data: '2026-01-31', peso: '230' },
      { id: 'p2', animal: 'a', data: '2026-03-02', peso: '260' },
      { id: 'p3', animal: 'b', data: '2026-01-31', peso: '250' },
      { id: 'p4', animal: 'b', data: '2026-03-02', peso: '245' },
    ],
  };
  it('GMD entre pesagens consecutivas e no período', () => {
    const per = gmdPeriodos(db, db.rebanho[0]);
    expect(per.map((p) => [p.dias, p.ganho, p.gmd])).toEqual([[30, 30, 1], [30, 30, 1]]);
    expect(gmdNoPeriodo(db, db.rebanho[0], '2026-01-15')!.gmd).toBe(1);
    expect(gmdNoPeriodo(db, db.rebanho[1])!.gmd).toBeCloseTo(-5 / 30);
    expect(gmdNoPeriodo(db, db.rebanho[2])).toBeNull();
  });
  it('resumo do lote usa só animais com pesagens válidas no GMD médio', () => {
    const r = resumoLote(db, 'Recria', 10);
    expect(r.cabecas).toBe(2);
    expect(r.pesoTotal).toBe(505);
    expect(r.valorEstimado).toBe(5050);
    expect(r.gmdMedio).toBeCloseTo((1 - 5 / 30) / 2);
    expect(resumoLote(db, 'Engorda').gmdMedio).toBeNull();
    expect(nomesLotes(db)).toEqual(['Engorda', 'Recria']);
  });
  it('transferência guarda o histórico de lotes', () => {
    const r = normalizeRecord('rebanho', { ...db.rebanho[0], lote: 'Engorda' }, db);
    expect(JSON.parse(r.historicoLotes)).toMatchObject([{ de: 'Recria', para: 'Engorda' }]);
  });
});

describe('milho para silagem e estoque de alimentos', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 't', nome: 'T', area: '10' }],
    colheitas: [
      { id: 'c1', safra: '2025/26', talhao: 't', cultura: 'Milho para silagem', area: '10', kg: '300000', ms: '33' },
      { id: 'c2', safra: '2025/26', talhao: 't', cultura: 'Milho para silagem', area: '10', kg: '200000', ms: '36' },
    ],
    custos: [{ id: 'k', data: '2025-10-01', safra: '2025/26', talhao: 't', cultura: 'Milho para silagem', fase: 'Plantio', categoria: 'Sementes', produto: 'x', unidade: 'kg', dose: '1', area: '10', preco: '5000' }],
    alimentacao: [{ id: 'a1', data: '2026-03-01', lote: 'Recria', produto: 'silagem de milho', kg: '100000', preco: '0.1' }],
    perdasAlimento: [{ id: 'l1', data: '2026-03-02', produto: 'Silagem de milho', etapa: 'Armazenamento', kg: '25000' }],
  };
  it('produtividade em matéria verde e seca e custos', () => {
    const s = silagens(db)[0];
    expect(s.tMVha).toBe(50);
    expect(s.ms).toBeCloseTo(34.2);
    expect(s.tMSha).toBeCloseTo(17.1);
    expect(s.custoHa).toBe(5000);
    expect(s.custoTMV).toBe(100);
    expect(results(db).length).toBe(0); // silagem fica fora das sacas
    expect(culturaPadrao('milho silagem')).toBe('Milho para silagem');
  });
  it('estoque de alimentos baixa consumo e perdas e não fica negativo', () => {
    const e = estoqueAlimentos(db)[0];
    expect([e.produto, e.entrada, e.consumo, e.perdas, e.saldo]).toEqual(['Silagem de milho', 500000, 100000, 25000, 375000]);
    expect(e.custoKg).toBe(0.1);
    expect(validateRecord('alimentacao', { data: '2026-03-05', lote: 'Recria', produto: 'Silagem de milho', kg: '400000' }, db).kg).toMatch(/Maior que o estoque/);
    expect(validateRecord('alimentacao', { data: '2026-03-05', produto: 'Silagem de milho', kg: '1' }, db).lote).toBeTruthy();
    expect(normalizeRecord('alimentacao', { lote: 'Recria', produto: 'SILAGEM DE MILHO', kg: '1' }, db)).toMatchObject({ produto: 'Silagem de milho', preco: '0.1' });
  });
});

describe('fertilidade do solo (Manual RS/SC 2016)', () => {
  const a: Rec = { argila: '45', mo: '3.2', phAgua: '5.1', smp: '5.6', al: '0.6', p: '7.5', k: '85', ca: '4.2', mg: '1.6', s: '8', cu: '0.6', zn: '0.4', b: '0.15', mn: '6' };
  it('classes do manual e cálculos', () => {
    const c = solo.calcular(a);
    expect(c.classeArgila).toBe(2);
    expect(c.hal).toBeCloseTo(Math.exp(10.665 - 1.1483 * 5.6) / 10, 6);
    expect(c.sb).toBeCloseTo(4.2 + 1.6 + 85 / 391);
    expect(c.ctcEfetiva).toBeCloseTo(c.sb! + 0.6);
    expect(c.m).toBeCloseTo((0.6 / c.ctcEfetiva!) * 100);
    const it = solo.interpretar(a);
    expect(it.argila.rotulo).toBe('Classe 2');
    expect(it.p.classe).toBe('Baixo'); // classe 2: 4,1–8,0
    expect(it.p.ref).toEqual({ tabela: '6.4', pagina: 94 });
    expect(it.mo.classe).toBe('Médio');
    expect(it.ca.classe).toBe('Alto');
    expect(it.mg.classe).toBe('Alto');
    expect(it.s.classe).toBe('Alto');
    expect(it.zn.classe).toBe('Médio');
    expect(it.b.classe).toBeNull(); // 0,15: intervalo não classificado na Tabela 6.12
    expect(it.fe.classe).toBeNull();
    expect(it.phAgua.classe).toBeNull(); // 2016 não classifica pH
    expect(solo.interpretar({ p: '10' }).p.classe).toBeNull(); // sem argila, sem cor
    expect(solo.interpretar({ ...a, argila: '65', p: '18.1' }).p.classe).toBe('Muito alto');
  });
  it('K pela CTC pH 7', () => {
    const it = solo.interpretar({ ...a, hal: '6' }); // CTC ≈ 12,0 → média → K 85 = Médio (61–90)
    expect(it.ctcPh7.rotulo).toBe('Média');
    expect(it.k.classe).toBe('Médio');
  });
  it('calagem: convencional, PRNT e plantio direto consolidado', () => {
    const conv = solo.calagem({ ...a, sistema: 'Convencional', prnt: '80' });
    expect(conv.doseT100).toBe(5.4); // SMP 5,6 → pH 6,0
    expect(conv.doseT).toBeCloseTo(6.75);
    const pd = solo.calagem({ ...a, sistema: 'Plantio direto consolidado', profundidade: '0–10 cm' }, null);
    expect(pd.doseT100).toBeCloseTo(5.4 / 4);
    expect(pd.modo).toMatch(/Superficial/);
    const restr = solo.calagem({ ...a, sistema: 'Plantio direto consolidado' }, { phAgua: '5.0', smp: '5.2', al: '2', ca: '1', mg: '0.4', k: '40' });
    expect(restr.doseT100).toBe(6.8); // média SMP 5,4 → 6,8
    const ok = solo.calagem({ ...a, phAgua: '5.8' });
    expect(ok.indicada).toBe(false);
    expect(solo.doseSmp(4.2).t).toBe(21);
  });
  it('adubação por cultura e expectativa', () => {
    const r = solo.adubacao({ ...a, hal: '6', culturaRec: 'Soja', expectativa: '4', cultivo: '1º cultivo' })!;
    expect(r.classeP).toBe('Baixo');
    expect(r.p).toBe(95 + 15);
    expect(r.k).toBe(105 + 25); // K médio
    expect(r.n).toBeNull();
    const m = solo.adubacao({ ...a, hal: '6', culturaRec: 'Milho', expectativa: '8', anterior: 'Leguminosa' })!;
    expect(m.n).toBe(50 + 2 * 15);
    expect(m.p).toBe(140 + 30);
    const sil = solo.adubacao({ ...a, hal: '6', culturaRec: 'Milho para silagem', expectativa: '14', anterior: 'Gramínea' })!;
    expect(sil.n).toBe(150 + 30); // MO 3,2 → 140–150, máx.; +15/t acima de 12
  });
  it('formulações: dose pelo P e complemento com KCl e ureia', () => {
    const pl = solo.planejarFormulacao({ n: 80, p: 100, k: 80 }, { nome: '05-20-20', n: 5, p: 20, k: 20, precoKg: 3 }, 4, 3.5);
    expect(pl.doseHa).toBe(500);
    expect(pl.forneceK).toBe(100);
    expect(pl.complementoK).toBe(0);
    expect(pl.complementoN).toBeCloseTo((80 - 25) / 0.45);
    expect(pl.custoHa).toBeCloseTo(500 * 3 + ((80 - 25) / 0.45) * 3.5);
    expect(solo.lerFormula('02-20-20')).toEqual({ n: 2, p: 20, k: 20 });
  });
});

describe('gado de leite', () => {
  const db: Record<string, Rec[]> = {
    vacas: [{ id: 'v1', brinco: '10', categoria: 'Vaca em lactação', situacao: 'Ativa' }, { id: 'v2', brinco: '11', categoria: 'Novilha', situacao: 'Ativa' }],
    eventosLeite: [
      { id: 'e1', vaca: 'v1', data: '2025-01-10', tipo: 'Parto' },
      { id: 'e2', vaca: 'v1', data: '2026-01-15', tipo: 'Parto' },
      { id: 'e3', vaca: 'v1', data: '2026-04-01', tipo: 'Inseminação artificial' },
      { id: 'e4', vaca: 'v1', data: '2026-05-10', tipo: 'Diagnóstico de gestação', resultado: 'Prenhe' },
      { id: 'e5', vaca: 'v2', data: '2026-10-01', tipo: 'Inseminação artificial' },
    ],
    ordenhas: [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((d) => ({ id: 'o' + d, vaca: 'v1', data: `2026-11-${String(d).padStart(2, '0')}`, manha: '12', tarde: '10', noite: '0' })),
      ...[21, 22, 23, 24, 25, 26, 27].map((d) => ({ id: 'q' + d, vaca: 'v1', data: `2026-11-${d}`, manha: '8', tarde: '8' })),
    ],
    sanidadeLeite: [{ id: 's1', vaca: 'v1', data: '2026-11-25', tipo: 'Mastite clínica', custo: '120', leiteLiberado: '2026-11-30' }],
    vendasLeite: [{ id: 'l1', data: '2026-11-28', referencia: '2026-11', laticinio: 'X', litros: '500', preco: '2.5', valor: '1250', status: 'Recebido' }],
  };
  it('situação, DEL, previsão de parto e secagem e intervalo entre partos', () => {
    const s = solo2(db);
    expect(s.emLactacao).toBe(true);
    expect(s.del).toBe(daysBetweenT('2026-01-15', '2026-11-27'));
    expect(s.partoPrevisto).toBe('2027-01-09');
    expect(s.secagemPrevista).toBe('2026-11-10');
    expect(s.intervaloPartos).toBe(370);
    expect(situacaoVaca(db, db.vacas[1], '2026-11-27').diagnosticoPendente).toBe(true);
  });
  it('produção, queda, carência e resultado', () => {
    expect(producaoPorDia(db, '2026-11-01', '2026-11-01')[0]).toMatchObject({ litros: 22, vacas: 1, media: 22 });
    expect(quedasProducao(db, '2026-11-27')[0].vaca).toBe('v1');
    expect(carenciasAtivas(db, '2026-11-27').length).toBe(1);
    const r = resultadoLeite(db, '2026-11-01', '2026-11-30');
    expect(r.litros).toBe(20 * 22 + 7 * 16);
    expect(r.receita).toBe(1250);
    expect(r.sanidade).toBe(120);
    expect(lancamentosDe('vendasLeite', db.vendasLeite[0], db)[0]).toMatchObject({ tipo: 'Receita', categoria: 'Venda de leite', valor: 1250 });
    expect(normalizeRecord('ordenhas', { data: '2026-11-28', vaca: 'v1', manha: '10', tarde: '9,5' }, db).litros).toBe('19.5');
    expect(normalizeRecord('eventosLeite', { data: '2026-04-01', vaca: 'v1', tipo: 'Inseminação artificial' }, db).partoPrevisto).toBe('2027-01-09');
    expect(criaDoParto({ tipo: 'Parto', cria: '12', sexoCria: 'Fêmea', vaca: 'v1', data: '2027-01-09' }, db.vacas[0])).toMatchObject({ categoria: 'Terneira', mae: 'v1' });
  });
  function solo2(d: Record<string, Rec[]>) { return situacaoVaca(d, d.vacas[0], '2026-11-27'); }
  function daysBetweenT(a: string, b: string) { return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 864e5); }
});

describe('Compra X Preço: nota, desconto, embalagens e inoculantes', () => {
  it('saca de soja com 125 mil sementes e de milho com 60 mil; desconto entra no custo', () => {
    const r = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Sementes', tipo: 'Compra', cultura: 'Soja', nota: '777', itens: JSON.stringify([{ produto: 'BMX', quantidade: '10', unidade: 'sc', preco: '500', desconto: '200' }]) }, {});
    const it = JSON.parse(r.itens)[0];
    expect(it).toMatchObject({ sementesEmb: '125000', total: '4800', nota: '777' });
    expect(r.nota).toBeUndefined();
    expect(r.valor).toBe('4800');
    const e = estoqueInsumos({ precos: [{ ...r, id: 'c' }] })[0];
    expect(e.comprado).toBe(1_250_000);
    expect(e.preco * 1000).toBeCloseTo(4800 / 1250);
    const m = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Sementes', tipo: 'Compra', cultura: 'Milho', itens: JSON.stringify([{ produto: 'P1', quantidade: '1', unidade: 'sc', preco: '900' }]) }, {});
    expect(JSON.parse(m.itens)[0].sementesEmb).toBe('60000');
  });
  it('defensivo em galões: estoque em litros e custo por litro nas aplicações', () => {
    const r = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Defensivos agrícolas', tipo: 'Compra', itens: JSON.stringify([{ produto: 'Glifo', quantidade: '10', unidade: 'L', tamEmb: '20', preco: '400', principioAtivo: 'Glifosato', desconto: '50' }]) }, {});
    const it = JSON.parse(r.itens)[0];
    expect(it.desconto).toBeUndefined(); // desconto só em sementes e fertilizantes
    const db = { precos: [{ ...r, id: 'c' }] };
    expect(estoqueInsumos(db)[0].comprado).toBe(200);
    expect(precoInsumo(db, 'glifo', 'L')).toBe(20);
    expect(precoInsumo(db, 'glifo', 'mL')).toBeCloseTo(0.02);
  });
  it('inoculante exige microrganismos; fertilizante sem classificação', () => {
    const ino = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Inoculantes', tipo: 'Compra', itens: JSON.stringify([{ produto: 'Masterfix', quantidade: '2', unidade: 'L', tamEmb: '1', preco: '90' }]) }, {});
    expect(validateRecord('precos', ino, {}).itens).toMatch(/microrganismos/);
    const fert = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Fertilizantes', tipo: 'Compra', itens: JSON.stringify([{ produto: 'KCl', quantidade: '10', unidade: 'sc', preco: '150', classificacao: 'Outros', desconto: '100' }]) }, {});
    const f = JSON.parse(fert.itens)[0];
    expect(f.classificacao).toBeUndefined();
    expect(f.total).toBe('1400');
  });
});

describe('aplicações por tanque, sólidos e diesel das operações', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 't', nome: 'T', area: '25' }],
    maquinas: [{ id: 'tr', nome: 'Trator', tipo: 'Trator' }, { id: 'pv', nome: 'Pulv. arrasto', tipo: 'Pulverizador de arrasto' }],
    diesel: [{ id: 'd', data: '2025-09-01', safra: '2025/26', tipo: 'S10', litros: '1000', preco: '6' }],
  };
  it('quantidade por tanque vira dose por hectare e plano de tanques', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V4', abrangencia: 'Área total', modoDose: 'Quantidade por tanque', calda: '100', tanque: '2000',
      produtos: JSON.stringify([{ tipoAplicacao: 'Defensivos agrícolas', produto: 'X', qtdTanque: '10', unidade: 'L', preco: '50' }]) }, db);
    const p = JSON.parse(r.produtos)[0];
    expect(p.dose).toBe('0.5'); // 2000 L ÷ 100 L/ha = 20 ha por tanque; 10 L ÷ 20 ha
    expect(p.quantidade).toBe('12.5');
    expect(planoTanques(r)).toMatchObject({ haPorTanque: 20, tanques: 2, cheios: 1, ultimoHa: 5, ultimoCalda: 500 });
  });
  it('só sólidos: sem calda, tanque, clima e carência', () => {
    const r = normalizeRecord('aplicacoes', { data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Milho', tipo: 'Adubação de cobertura', abrangencia: 'Área total', calda: '100', vento: '5',
      produtos: JSON.stringify([{ tipoAplicacao: 'Fertilizantes sólidos', produto: 'Ureia', dose: '200', unidade: 'kg', preco: '3', carencia: '10' }]) }, db);
    expect(r.calda).toBeUndefined();
    expect(r.vento).toBeUndefined();
    expect(JSON.parse(r.produtos)[0].carencia).toBeUndefined();
    expect(pulverizacao(r)).toBe(false);
  });
  it('diesel da operação: custo por hectare, estoque e custo de produção sem duplicar', () => {
    const op = { id: 'a1', data: '2025-11-01', safra: '2025/26', talhao: 't', cultura: 'Soja', tipo: 'V4', area: '25', maquinasOp: JSON.stringify([{ maquina: 'tr', implemento: 'pv', litros: '50' }]) };
    const d = dieselOperacao(db, op);
    expect(d).toMatchObject({ litros: 50, custo: 300, litrosHa: 2, custoHa: 12 });
    const base = { ...db, aplicacoes: [op] };
    expect(resumoDiesel(base)[0]).toMatchObject({ comprado: 1000, consumido: 50, saldo: 950 });
    expect(automaticCosts(base).filter((c) => c.categoria === 'Combustível').map((c) => custoTotal(c))).toEqual([300]);
    expect(validateRecord('aplicacoes', { ...op, maquinasOp: JSON.stringify([{ maquina: 'pv', litros: '5' }]) }, db).maquinasOp).toMatch(/implemento/);
    expect(validateRecord('aplicacoes', { ...op, maquinasOp: JSON.stringify([{ maquina: 'tr' }, { maquina: 'tr' }]) }, db).maquinasOp).toMatch(/duas vezes/);
  });
});

describe('plantio: período e inoculação', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 't', nome: 'T', area: '20' }],
    precos: [
      { id: 's', data: '2026-08-01', safra: '2026/27', tipo: 'Compra', categoria: 'Sementes', cultura: 'Soja', itens: JSON.stringify([{ produto: 'BMX', quantidade: '100', unidade: 'sc', preco: '300', total: '30000', sementesEmb: '60000', pms: '200' }]) },
      { id: 'i', data: '2026-08-01', safra: '2026/27', tipo: 'Compra', categoria: 'Inoculantes', itens: JSON.stringify([{ produto: 'Co-Inoc', quantidade: '10', unidade: 'L', tamEmb: '1', preco: '80', total: '800', microrganismos: 'Bradyrhizobium japonicum + Azospirillum brasilense' }]) },
    ],
  };
  const base = { data: '2026-10-10', safra: '2026/27', talhao: 't', cultura: 'Soja', area: '16.4', espacamento: '50', cultivares: JSON.stringify([{ cultivar: 'BMX', sementesMetro: '12.5', pms: '200' }]) };
  it('término não pode ser antes do início', () => {
    const r = normalizeRecord('plantios', { ...base, dataFim: '2026-10-01' }, db);
    expect(validateRecord('plantios', r, db, ['2026/27']).dataFim).toBeTruthy();
    expect(validateRecord('plantios', normalizeRecord('plantios', { ...base, dataFim: '2026-10-12' }, db), db, ['2026/27']).dataFim).toBeUndefined();
  });
  it('coinoculação com produto único: dose por 50 kg, estoque e custo', () => {
    const r = normalizeRecord('plantios', { ...base, inoculacao: 'Coinoculação com produto único', inoculantes: JSON.stringify([{ produto: 'Co-Inoc', dose: '100', unidade: 'mL/50 kg' }]) }, db);
    expect(validateRecord('plantios', r, db, ['2026/27'])).toEqual({});
    const i = JSON.parse(r.inoculantes)[0];
    expect(n(i.quantidade)).toBeCloseTo((820 / 50) * 0.1); // 820 kg de sementes
    expect(n(r.custoInoculantes)).toBeCloseTo(n(i.quantidade) * 80, 1);
    const est = estoqueInsumos({ ...db, plantios: [{ ...r, id: 'p' }] }).find((e) => e.produto === 'Co-Inoc')!;
    expect(est.usado).toBeCloseTo(n(i.quantidade));
    const sep = normalizeRecord('plantios', { ...base, inoculacao: 'Coinoculação com produtos separados', inoculantes: JSON.stringify([{ produto: 'Co-Inoc', dose: '100', unidade: 'mL/50 kg' }]) }, db);
    expect(validateRecord('plantios', sep, db, ['2026/27']).inoculantes).toMatch(/dois/);
  });
});

describe('adubação: correção, manutenção, reposição e cultura anterior', () => {
  const a: Rec = { argila: '45', mo: '3.2', phAgua: '5.1', smp: '5.6', al: '0.6', hal: '6', p: '3', k: '85', ca: '4.2', mg: '1.6', culturaRec: 'Soja', expectativa: '4' };
  it('cada nutriente pela sua classe: P muito baixo corrige, K médio corrige e mantém', () => {
    const g = solo.adubacao(a)!; // gradual
    expect(g.detalheP).toMatchObject({ classe: 'Muito baixo', tipo: 'Correção gradual + manutenção', total: 155 + 15 });
    expect(g.detalheK).toMatchObject({ classe: 'Médio', total: 105 + 25, manutencao: 75 + 25 });
    const t2 = solo.adubacao({ ...a, estrategia: 'Correção total' })!;
    expect(t2.detalheP).toMatchObject({ tipo: 'Correção total + manutenção', correcao: 160, manutencao: 45 + 15, total: 220 });
    expect(t2.detalheK).toMatchObject({ correcao: 30, total: 30 + 100 });
    const seg = solo.adubacao({ ...a, estrategia: 'Correção total', cultivo: '2º cultivo' })!;
    expect(seg.detalheP).toMatchObject({ tipo: 'Manutenção', total: 60 });
  });
  it('muito alto: reposição automática pela Tabela 6.1.3, ou não aplicar', () => {
    const ma = { ...a, p: '40', k: '300' };
    const r = solo.adubacao({ ...ma, muitoAlto: 'Não aplicar' })!;
    expect([r.p, r.k]).toEqual([0, 0]); // a expectativa não soma em teor muito alto
    const rep = solo.adubacao(ma)!;
    expect(rep.detalheP).toMatchObject({ tipo: 'Reposição', total: 14 * 4 });
    expect(rep.detalheK).toMatchObject({ total: 20 * 4 });
    expect(rep.refs.some((x) => x.tabela === '6.1.3')).toBe(true);
    expect(rep.detalheP.ref?.tabela).toBe('6.1.3');
    const alto = solo.adubacao({ ...a, p: '15', k: '200' })!;
    expect(alto.detalheP).toMatchObject({ tipo: 'Manutenção', total: 60 });
    expect(alto.detalheP.ref?.tabela).toBe('6.1.2');
  });
  it('correção total evitada em solo arenoso ou de CTC baixa', () => {
    const r = solo.adubacao({ ...a, argila: '15', estrategia: 'Correção total' })!;
    expect(r.estrategia).toBe('Correção gradual');
  });
  it('matéria seca da cultura anterior ajusta o N do milho', () => {
    const m = { ...a, culturaRec: 'Milho', expectativa: '6' };
    expect(solo.adubacao({ ...m, anterior: 'Leguminosa', msAnterior: '4' })!.n).toBe(50 - 20);
    expect(solo.adubacao({ ...m, anterior: 'Gramínea', msAnterior: '7' })!.n).toBe(70 + 40);
    expect(solo.adubacao({ ...m, anterior: 'Brassicácea', msAnterior: '3' })!.n).toBe(50 + 20);
    expect(solo.adubacao({ ...m, anterior: 'Pousio' })!.n).toBe(60);
  });
});

describe('coleta com várias profundidades', () => {
  const c010 = { id: 'a', talhao: 't', data: '2026-07-01', amostra: 'P1', profundidade: '0–10 cm', smp: '5.8', phAgua: '5.3', p: '10', culturaRec: 'Soja' };
  const c1020 = { id: 'b', talhao: 't', data: '2026-07-01', amostra: 'P1', profundidade: '10–20 cm', smp: '5.4', phAgua: '5.0', p: '4', culturaRec: 'Soja' };
  it('mesma coleta e camada de referência por sistema', () => {
    expect(solo.chaveColeta(c010)).toBe(solo.chaveColeta(c1020));
    const conv = solo.amostraReferencia([c010, c1020])!;
    expect(conv.rec).toMatchObject({ profundidade: '0–20 cm', smp: '5.6', p: '7' });
    const pd = solo.amostraReferencia([{ ...c010, sistema: 'Plantio direto consolidado' }, c1020])!;
    expect(pd.rec.profundidade).toBe('0–10 cm');
    expect(pd.camada1020?.id).toBe('b');
  });
});

describe('adjuvantes, foliares e classificação automática', () => {
  it('adjuvante não exige princípio ativo', () => {
    const r = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Defensivos agrícolas', tipo: 'Compra', itens: JSON.stringify([{ produto: 'Óleo mineral', quantidade: '4', unidade: 'L', tamEmb: '5', preco: '120', classificacao: 'Adjuvantes' }]) }, {});
    expect(validateRecord('precos', r, {}).itens).toBeUndefined();
    const sem = normalizeRecord('precos', { data: '2026-08-01', categoria: 'Defensivos agrícolas', tipo: 'Compra', itens: JSON.stringify([{ produto: 'Herbix', quantidade: '4', unidade: 'L', preco: '120', classificacao: 'Herbicidas' }]) }, {});
    expect(validateRecord('precos', sem, {}).itens).toMatch(/princípio ativo/);
  });
  it('tipo e classe pela classificação da compra; foliar com custo próprio', () => {
    expect(tipoPelaClassificacao('Fertilizantes foliares', 'Defensivos agrícolas', 'L')).toEqual({ tipo: 'Fertilizantes foliares', classe: '' });
    expect(tipoPelaClassificacao('Adjuvantes', 'Defensivos agrícolas')).toEqual({ tipo: 'Adjuvantes', classe: 'Adjuvante' });
    expect(tipoPelaClassificacao('Fungicidas', 'Defensivos agrícolas')).toEqual({ tipo: 'Defensivos agrícolas', classe: 'Fungicida' });
    expect(tipoPelaClassificacao(undefined, 'Fertilizantes', 'L')?.tipo).toBe('Fertilizantes líquidos');
    expect(categoriaCustoAplicacao({ tipoAplicacao: 'Fertilizantes foliares', classe: '' })).toBe('Fertilizantes foliares');
    expect(categoriaCustoAplicacao({ tipoAplicacao: 'Adjuvantes', classe: 'Adjuvante' })).toBe('Adjuvantes');
  });
});

describe('aplicação em vários talhões', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 'a', nome: 'A', area: '30', safra: '2026/27' }, { id: 'b', nome: 'B', area: '50', safra: '2026/27' }],
    precos: [{ id: 'c', data: '2026-08-01', tipo: 'Compra', categoria: 'Defensivos agrícolas', itens: JSON.stringify([{ produto: 'X', quantidade: '100', unidade: 'L', preco: '10', total: '1000', principioAtivo: 'x' }]) }],
  };
  const r = normalizeRecord('aplicacoes', { data: '2026-11-01', safra: '2026/27', cultura: 'Soja', tipo: 'V4',
    talhoes: JSON.stringify([{ talhao: 'a', abrangencia: 'Área total' }, { talhao: 'b', abrangencia: 'Área parcial', area: '20' }]),
    produtos: JSON.stringify([{ tipoAplicacao: 'Defensivos agrícolas', produto: 'X', dose: '1', unidade: 'L' }]) }, db);
  it('soma as áreas, baixa o estoque uma vez e divide o custo por área', () => {
    expect(r.area).toBe('50');
    expect(r.talhao).toBe('a');
    expect(validateRecord('aplicacoes', r, db, ['2026/27'])).toEqual({});
    const d = { ...db, aplicacoes: [{ ...r, id: 'x' }] };
    expect(estoqueInsumos(d)[0].usado).toBe(50);
    const custos = automaticCosts(d).filter((c) => c.produto === 'X');
    expect(custos.map((c) => [c.talhao, custoTotal(c)])).toEqual([['a', 300], ['b', 200]]);
    expect(proximasAplicacoes({ aplicacoes: [{ ...r, id: 'x', proximaData: '2026-11-20' }] }).map((p) => p.talhao).sort()).toEqual(['a', 'b']);
  });
  it('recusa talhão repetido ou área parcial maior que o talhão', () => {
    const rep = normalizeRecord('aplicacoes', { ...r, talhoes: JSON.stringify([{ talhao: 'a' }, { talhao: 'a' }]) }, db);
    expect(validateRecord('aplicacoes', rep, db, ['2026/27']).talhoes).toMatch(/duas vezes/);
    const grande = normalizeRecord('aplicacoes', { ...r, talhoes: JSON.stringify([{ talhao: 'b', abrangencia: 'Área parcial', area: '60' }]) }, db);
    expect(validateRecord('aplicacoes', grande, db, ['2026/27']).talhoes).toMatch(/maior/);
  });
});

describe('sementes salvas da colheita', () => {
  const db: Record<string, Rec[]> = {
    areas: [{ id: 't', nome: 'T', area: '20' }],
    plantios: [{ id: 'p', data: '2025-10-10', safra: '2025/26', talhao: 't', cultura: 'Soja', area: '20', cultivares: JSON.stringify([{ cultivar: 'BMX Zeus', sementes: '1', area: '20' }]) }],
  };
  const c = normalizeRecord('colheitas', { data: '2026-03-10', safra: '2025/26', talhao: 't', cultura: 'Soja', kg: '60000', salvarSementes: 'Sim', kgSementes: '2000', pmsSemente: '200', custoBeneficiamento: '800', custoArmazenamento: '200' }, db);
  it('cultivar do plantio, próxima safra e estoque em número de sementes', () => {
    expect(c).toMatchObject({ cultivarSalva: 'BMX Zeus', safraDestino: '2026/27' });
    expect(validateRecord('colheitas', c, db)).toEqual({});
    const e = estoqueInsumos({ ...db, colheitas: [{ ...c, id: 'c' }] }).find((x) => x.produto === 'BMX Zeus')!;
    expect(e.comprado).toBe(10_000_000);
    expect(e.preco * 1000).toBeCloseTo(0.1); // R$ 1.000 / 10 milhões × 1000
    expect(e.movimentos.find((m) => m.tipo === 'Entrada')).toMatchObject({ safra: '2026/27', descricao: expect.stringContaining('produção própria') });
  });
  it('não passa da produção e não deixa o estoque já usado negativo', () => {
    expect(validateRecord('colheitas', { ...c, kgSementes: '70000' }, db).kgSementes).toMatch(/Maior/);
    const usado = { ...db, colheitas: [{ ...c, id: 'c' }], plantios: [...db.plantios, { id: 'p2', data: '2026-10-10', safra: '2026/27', talhao: 't', cultura: 'Soja', area: '10', cultivares: JSON.stringify([{ cultivar: 'BMX Zeus', sementes: '8000000', area: '10' }]) }] };
    expect(validateRecord('colheitas', { ...c, id: 'c', kgSementes: '1000' }, usado).kgSementes).toMatch(/já foram usadas/);
  });
});
