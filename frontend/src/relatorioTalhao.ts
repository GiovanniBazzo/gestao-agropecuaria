// Relatório completo de um talhão (todas as safras em que ele foi usado): plantio, fertilização,
// tratamento, aplicações, colheita, produtividade, custos e resultado financeiro.
import {
  allCosts,
  custoTotal,
  harvestGroups,
  listaJSON,
  planejarPlantio,
  plantioNovo,
  resultadoTalhao,
  resumoArrendamento,
  arrendamentoNoTalhao,
  sacas,
  scHa,
  geoStats,
  parseGeoField,
  culturaPadrao,
  produtosAplicacao,
  talhoesAplicacao,
  unidadeExtenso,
  n,
  type Rec,
  precoSacaSalvo,
} from '@agro/shared';
import type { Secao } from './exportar.ts';

/** O mesmo talhão em todas as safras: ele, as cópias feitas dele e de onde ele foi copiado. */
export function familiaDoTalhao(areas: Rec[], id: string) {
  const ids = new Set([id]);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const a of areas)
      if (a.id && !ids.has(a.id) && ((a.origem && ids.has(a.origem)) || [...ids].some((x) => areas.find((b) => b.id === x)?.origem === a.id))) {
        ids.add(a.id);
        mudou = true;
      }
  }
  return ids;
}

/** Talhões agrupados com suas cópias em outras safras (o mesmo talhão ao longo dos anos). */
export function familiasDeTalhoes(areas: Rec[]): { ids: Set<string>; atual: Rec; chave: string }[] {
  const vistos = new Set<string>();
  const out: { ids: Set<string>; atual: Rec; chave: string }[] = [];
  for (const a of areas) {
    if (!a.id || vistos.has(a.id)) continue;
    const ids = familiaDoTalhao(areas, a.id);
    ids.forEach((x) => vistos.add(x));
    const versoes = areas.filter((x) => ids.has(x.id!)).sort((x, y) => (y.safra ?? '').localeCompare(x.safra ?? ''));
    out.push({ ids, atual: versoes[0], chave: [...ids].sort()[0] });
  }
  return out.sort((x, y) => x.atual.nome.localeCompare(y.atual.nome, 'pt-BR', { numeric: true }));
}

export function relatorioTalhao(db: Record<string, Rec[]>, talhao: Rec, precoSaca: Record<string, string>): Secao[] {
  const ids = familiaDoTalhao(db.areas ?? [], talhao.id!);
  const doTalhao = (r: Rec) => ids.has(r.talhao);
  const porData = (a: Rec, b: Rec) => (a.data ?? '').localeCompare(b.data ?? '');
  const plantios = (db.plantios ?? []).filter(doTalhao).sort(porData);
  const aplic = (db.aplicacoes ?? []).filter((a) => talhoesAplicacao(a).some((x) => ids.has(x.talhao))).sort(porData);
  // área e custo da aplicação neste talhão (aplicações de vários talhões dividem pela área)
  const areaAqui = (a: Rec) => talhoesAplicacao(a).filter((x) => ids.has(x.talhao)).reduce((s, x) => s + x.area, 0) || n(a.area);
  const colh = (db.colheitas ?? []).filter(doTalhao).sort(porData);
  const versoes = (db.areas ?? []).filter((a) => ids.has(a.id!)).sort((a, b) => (a.safra ?? '').localeCompare(b.safra ?? ''));
  const geo = geoStats(parseGeoField(talhao.geo));

  const fert: Secao['linhas'] = [];
  const ts: Secao['linhas'] = [];
  for (const p of plantios) {
    if (!plantioNovo(p)) {
      if (n(p.sacas)) fert.push([p.data, p.safra, p.cultura, 'Adubo de base (registro antigo)', n(p.sacas), 'sc/ha', n(p.adubo), n(p.adubo) * n(p.area), null, null, null, null, null, n(p.precoAdubo) * n(p.sacas) * n(p.area) || null]);
      continue;
    }
    const pl = planejarPlantio(p, db);
    const gravados = listaJSON(p.fertilizantes);
    pl.fertilizantes.forEach((f, i) => {
      const nu = (nome: string) => f.nutrientes.find((x) => x.nome === nome)?.kgHa ?? null;
      const micros = f.nutrientes.filter((x) => !['N', 'P₂O₅', 'K₂O', 'S'].includes(x.nome)).map((x) => `${x.nome} ${x.kgHa.toFixed(2)} kg/ha`).join(', ');
      fert.push([p.data, p.safra, p.cultura, f.produto, f.dose, f.unidade, f.kgHa, f.kg, nu('N'), nu('P₂O₅'), nu('K₂O'), nu('S'), micros, n(gravados[i]?.custo) || null]);
    });
    for (const t of listaJSON(p.tratamentos))
      ts.push([p.data, p.safra, p.cultura, t.produto, n(t.kg) || n(t.quantidade) || null, n(t.precoKg) || null, n(t.custo) || null, n(p.area) ? n(t.custo) / n(p.area) : null]);
  }
  const grupos = harvestGroups(colh);
  const custos = allCosts(db).filter(doTalhao).sort(porData);
  const res = resultadoTalhao(db, ids, (c, s) => precoSacaSalvo(precoSaca, c, s));
  const arrend = (db.arrendamentos ?? []).filter((r) => arrendamentoNoTalhao(r, db, ids)).sort((a, b) => (a.safra ?? '').localeCompare(b.safra ?? ''));

  return [
    {
      titulo: 'Talhão',
      colunas: [{ titulo: 'Nome' }, { titulo: 'Safra' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Perímetro (km)', tipo: 'numero' }, { titulo: 'Posse' }, { titulo: 'Uso' }, { titulo: 'Observações' }],
      linhas: versoes.map((v) => [v.nome, v.safra || 'Todas (cadastro antigo)', n(v.area), geo.perimetro ? geo.perimetro / 1000 : null, v.posse, v.uso, v.obs]),
    },
    {
      titulo: 'Plantios',
      colunas: [
        { titulo: 'Início', tipo: 'data' }, { titulo: 'Término', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Cultivar' }, { titulo: 'Área (ha)', tipo: 'numero' },
        { titulo: 'Espaçamento (cm)', tipo: 'numero' }, { titulo: 'Sementes/m', tipo: 'numero' }, { titulo: 'Sementes', tipo: 'numero', casas: 0 }, { titulo: 'Custo sementes', tipo: 'dinheiro' },
        { titulo: 'Custo tratamento', tipo: 'dinheiro' }, { titulo: 'Custo fertilizantes', tipo: 'dinheiro' }, { titulo: 'Custo do plantio', tipo: 'dinheiro' }, { titulo: 'R$/ha', tipo: 'dinheiro' },
      ],
      linhas: plantios.flatMap((p) => {
        const cvs = listaJSON(p.cultivares);
        if (!cvs.length) return [[p.data, p.dataFim, p.safra, p.cultura, p.cultivar, n(p.area), n(p.espacamento) || null, n(p.sementesMetro) || null, null, null, null, null, null, null]];
        return cvs.map((c, i) => [
          p.data, p.dataFim, p.safra, p.cultura, c.cultivar, n(c.area) || n(p.area), n(p.espacamento), n(c.sementesMetro), n(c.sementes), n(c.custo),
          i === 0 ? n(p.custoTratamento) : null, i === 0 ? n(p.custoFertilizantes) : null, i === 0 ? n(p.custo) : null, i === 0 ? n(p.custoHa) : null,
        ]);
      }),
      vazio: 'Nenhum plantio.',
    },
    {
      titulo: 'Fertilização',
      colunas: [
        { titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Fertilizante' }, { titulo: 'Dose', tipo: 'numero' }, { titulo: 'Unidade' },
        { titulo: 'kg/ha', tipo: 'numero' }, { titulo: 'kg no talhão', tipo: 'numero' }, { titulo: 'N kg/ha', tipo: 'numero' }, { titulo: 'P₂O₅ kg/ha', tipo: 'numero' },
        { titulo: 'K₂O kg/ha', tipo: 'numero' }, { titulo: 'S kg/ha', tipo: 'numero' }, { titulo: 'Micronutrientes' }, { titulo: 'Custo', tipo: 'dinheiro' },
      ],
      linhas: fert,
      vazio: 'Nenhum fertilizante registrado nos plantios.',
    },
    {
      titulo: 'Tratamento de sementes',
      colunas: [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Produto' }, { titulo: 'kg tratados', tipo: 'numero' }, { titulo: 'R$/kg', tipo: 'dinheiro' }, { titulo: 'Custo', tipo: 'dinheiro' }, { titulo: 'R$/ha', tipo: 'dinheiro' }],
      linhas: ts,
      vazio: 'Sem tratamento de sementes.',
    },
    {
      titulo: 'Aplicações',
      colunas: [
        { titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Entrada' }, { titulo: 'Produto' }, { titulo: 'Dose por hectare', tipo: 'numero', casas: 3 },
        { titulo: 'Unidade' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Quantidade total', tipo: 'numero', casas: 3 }, { titulo: 'Custo/ha', tipo: 'dinheiro' }, { titulo: 'Custo total', tipo: 'dinheiro' },
      ],
      linhas: aplic.flatMap((a) => produtosAplicacao(a).map((p) => [a.data, a.safra, a.cultura, a.tipo, p.produto, n(p.dose) || null, unidadeExtenso(p.unidade), areaAqui(a), n(p.dose) * areaAqui(a) || null, n(p.dose) * n(p.preco) || null, n(p.dose) * areaAqui(a) * n(p.preco) || null])),
      vazio: 'Nenhuma aplicação.',
    },
    {
      titulo: 'Colheita',
      colunas: [
        { titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Nota/romaneio' }, { titulo: 'Bruto (kg)', tipo: 'numero', casas: 0 },
        { titulo: 'Umidade (%)', tipo: 'numero' }, { titulo: 'Impureza (%)', tipo: 'numero' }, { titulo: 'PH', tipo: 'numero' }, { titulo: 'Líquido (kg)', tipo: 'numero', casas: 0 }, { titulo: 'Sacas', tipo: 'numero' }, { titulo: 'Destino' },
      ],
      linhas: colh.map((c) => [c.data, c.safra, c.cultura, c.nota, n(c.bruto) || null, n(c.umidade) || null, n(c.impureza) || null, n(c.ph) || null, n(c.kg), sacas(n(c.kg)), c.destino]),
      vazio: 'Nenhuma colheita.',
    },
    {
      titulo: 'Produtividade',
      colunas: [{ titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Cargas', tipo: 'numero', casas: 0 }, { titulo: 'Produção (sc)', tipo: 'numero' }, { titulo: 'sc/ha', tipo: 'numero' }, { titulo: 'Umidade média (%)', tipo: 'numero' }],
      linhas: grupos.map((g) => [g.safra, g.cultura, g.area, g.cargas, sacas(g.kg), scHa(g), g.umidade || null]),
      vazio: 'Sem colheita registrada.',
    },
    {
      titulo: 'Custos',
      colunas: [
        { titulo: 'Data', tipo: 'data' }, { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Etapa' }, { titulo: 'Categoria' }, { titulo: 'Produto / serviço' },
        { titulo: 'Qtd/ha', tipo: 'numero', casas: 3 }, { titulo: 'Unidade' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Preço', tipo: 'dinheiro' }, { titulo: 'Total', tipo: 'dinheiro' }, { titulo: 'Origem' },
      ],
      linhas: custos.map((c) => [c.data, c.safra, c.cultura, c.fase, c.categoria, c.produto, n(c.dose), c.unidade, n(c.area), n(c.preco), custoTotal(c), c.auto ? 'Automático (plantio/aplicação)' : 'Lançado em Custos']),
      vazio: 'Sem custos.',
    },
    {
      titulo: 'Resultado financeiro',
      colunas: [
        { titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Situação' }, { titulo: 'Área (ha)', tipo: 'numero' }, { titulo: 'Colhidas (sc)', tipo: 'numero' }, { titulo: 'sc/ha', tipo: 'numero' },
        { titulo: 'Entregues (sc)', tipo: 'numero' }, { titulo: 'Contratadas (sc)', tipo: 'numero' }, { titulo: 'Armazenadas (sc)', tipo: 'numero' }, { titulo: 'Preço médio da saca', tipo: 'dinheiro' },
        { titulo: 'Custo operacional', tipo: 'dinheiro' }, { titulo: 'Arrendamento', tipo: 'dinheiro' }, { titulo: 'Custo total', tipo: 'dinheiro' }, { titulo: 'Custo/ha', tipo: 'dinheiro' }, { titulo: 'Custo/saca', tipo: 'dinheiro' },
        { titulo: 'Receita realizada', tipo: 'dinheiro' }, { titulo: 'Receita contratada', tipo: 'dinheiro' }, { titulo: 'Receita estimada', tipo: 'dinheiro' }, { titulo: 'Receita total', tipo: 'dinheiro' },
        { titulo: 'Lucro/prejuízo', tipo: 'dinheiro' }, { titulo: 'Lucro/ha', tipo: 'dinheiro' }, { titulo: 'Margem (%)', tipo: 'numero', casas: 1 }, { titulo: 'sc/ha para cobrir custos', tipo: 'numero' },
      ],
      linhas: res.map((r) => [
        r.safra, r.cultura, r.situacao, r.area, r.sacasColhidas, r.scHa, r.sacasEntregues, r.sacasContratadas, r.sacasArmazenadas, r.precoMedio || r.precoEstimado || null,
        r.custoOperacional, r.custoArrendamento || null, r.custo, r.custoHa, r.custoSaca || null, r.receitaRealizada || null, r.receitaContratada || null, r.receitaEstimada || null, r.receita || null,
        r.colhido ? r.lucro : null, r.colhido ? r.lucroHa : null, r.margem, r.scHaNecessaria || null,
      ]),
      cores: res.map((r) => r.colhido ? Array.from({ length: 23 }, (_, i) => (i === 19 || i === 20 ? (r.lucro >= 0 ? 5 : 1) : null)) : []),
      vazio: 'Sem resultados (lance plantios, custos ou colheitas).',
    },
    {
      titulo: 'Custos por categoria',
      colunas: [{ titulo: 'Safra' }, { titulo: 'Cultura' }, { titulo: 'Categoria' }, { titulo: 'Valor', tipo: 'dinheiro' }, { titulo: 'R$/ha', tipo: 'dinheiro' }, { titulo: '% do custo', tipo: 'numero', casas: 1 }],
      linhas: res.flatMap((r) => r.porCategoria.map((c) => [r.safra, r.cultura, c.categoria, c.valor, r.area ? c.valor / r.area : null, r.custo ? (c.valor / r.custo) * 100 : null])),
      vazio: 'Sem custos.',
    },
    {
      titulo: 'Arrendamentos',
      colunas: [
        { titulo: 'Safras' }, { titulo: 'Talhões' }, { titulo: 'Proprietário' }, { titulo: 'Modalidade' }, { titulo: 'Área (ha)', tipo: 'numero' },
        { titulo: 'Custo/ha por safra', tipo: 'dinheiro' }, { titulo: 'Total (R$)', tipo: 'dinheiro' }, { titulo: 'Total (sc)', tipo: 'numero' }, { titulo: 'Pago (R$)', tipo: 'dinheiro' }, { titulo: 'Pendente (R$)', tipo: 'dinheiro' }, { titulo: 'Pendente (sc)', tipo: 'numero' }, { titulo: 'Situação' },
      ],
      linhas: arrend.map((a) => {
        const x = resumoArrendamento(a, db);
        return [a.periodo || a.safra, a.talhoesNomes, a.proprietario, a.modalidade, x.custo.area, x.custo.porHa, x.custo.total, x.custo.sacas || null, x.pago, x.pendente, x.pendenteSc || null, x.situacao];
      }),
      vazio: 'Sem arrendamentos.',
    },
  ];
}
