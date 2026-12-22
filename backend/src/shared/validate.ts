// Validação e normalização de registros — roda no navegador (feedback imediato)
// e na API (fonte de verdade).
import { totaisItem, saldoNaData, inferirTipoSafra } from './safras.ts';
import { itensMix } from './planejamento.ts';
import { coordValida } from './previsao.ts';
import { SECTIONS, TIPOS_FERTILIZANTE, ehBiologico, funcoesAdjuvante, REF_TARGET, UNIDADES_INOCULACAO, pulverizacao, MAQUINAS_MOTORIZADAS, MICRONUTRIENTES, LEGADO_PLANTIO, UNIDADES_DOSE_FERTILIZANTE, TIPO_DA_CATEGORIA, unidadesDaCategoria, origemTravada, type Rec } from './sections.ts';
import {
  type Db,
  n,
  has,
  isValidSafra,
  doseSemente,
  doseAdubo,
  parseNPK,
  custoAplicacao,
  addDays,
  terminoReceita,
  fmtDate,
  resumoReceita,
  areaDoMapa,
  parseGeoField,
  itensCompra,
  microsDe,
  precoInsumo,
  doseAplicacao,
  produtosAplicacao,
  talhoesAplicacao,
  round,
  categoriaCompra,
  sementesPorEmbalagemPadrao,
  kgPorEmbalagemPadrao,
  planejarPlantio,
  plantioNovo,
  listaJSON,
  estoqueInsumos,
  chaveSemente,
  chaveInsumo,
  textoSaldo,
  fmt,
  culturaPadrao,
  nextSafra,
  isSilagem,
  estoqueAlimentos,
  nomeLote,
  qtdExtenso,
  safraDaData,
  unidadeExtenso,
  categoriaFinanceiraPadrao,
  naturezaFinanceira,
  talhaoNaSafra,
  baseInsumo,
  unidadeAplicacao,
  today,
  type ItemCompra,
  type MarcoReceita,
} from './calc.ts';
import { GESTACAO_DIAS, PERIODO_SECO_DIAS } from './leite.ts';
import { animaisDoLote, diasOcupacao, uaOcupacao, naArea } from './pastagens.ts';
import { gerarParcelasFinanciamento, parcelasArrendamento, resumoFinanciamento, resumoArrendamento, talhoesArrendamento, safrasArrendamento, talhaoDaSafra, MODALIDADES_SACAS, valorParcela, type Parcela } from './financas.ts';

/** Limpa a lista de parcelas vinda do formulário. */
function limparParcelas(v?: string): Parcela[] {
  let geradas = 0;
  let avulsas = 0;
  return listaJSON(v)
    .map((p) => {
      const avulsa = has(p.avulsa);
      const out: Parcela = { n: avulsa ? 'A' + ++avulsas : String(++geradas), vencimento: String(p.vencimento ?? '').trim(), valor: dec(p.valor), situacao: p.situacao === 'Paga' ? 'Paga' : 'Pendente' };
      // arrendamento: safra de uso, sacas, forma de pagamento e pagamento avulso (antecipado)
      if (has(p.safra)) out.safra = String(p.safra).trim();
      if (has(p.sacas)) out.sacas = dec(p.sacas);
      if (p.forma === 'Grãos' || p.forma === 'Dinheiro') out.forma = p.forma;
      if (avulsa) out.avulsa = '1';
      for (const k of ['amortizacao', 'juros', 'encargos', 'valorPago'] as const) if (has(p[k])) out[k] = dec(p[k]);
      if (out.situacao === 'Paga') out.dataPagamento = String(p.dataPagamento ?? '').trim() || out.vencimento;
      if (has(out.amortizacao) || has(out.juros) || has(out.encargos)) out.valor = String(round(valorParcela(out), 2));
      return out;
    })
    .filter((p) => p.vencimento || has(p.valor));
}
const PARAMS_FINANCIAMENTO = ['valor', 'taxa', 'sistema', 'periodicidade', 'prazo', 'carencia', 'numParcelas', 'primeiroVencimento', 'encargos', 'data', 'antecipacoes'];

export type Errors = Record<string, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const lower = (s?: string) => (s ?? '').trim().toLocaleLowerCase('pt-BR');
const dec = (v: unknown) => String(v ?? '').replace(',', '.').trim();

/** Limpa um produto da compra conforme a categoria (sementes: embalagem e PMS; fertilizantes: embalagem e composição). */
function limparItem(i: ItemCompra, categoria: string, cultura?: string): ItemCompra {
  const quantidade = dec(i.quantidade);
  const preco = dec(i.preco);
  const bruto = n(quantidade) * n(preco);
  const comDesconto = categoria === 'Sementes' || categoria === 'Fertilizantes';
  const desconto = comDesconto ? dec(i.desconto) : '';
  const out: ItemCompra = { produto: String(i.produto ?? '').trim(), quantidade, unidade: String(i.unidade ?? '').trim(), preco, total: String(round(bruto - n(desconto), 2)) };
  if (has(desconto) && n(desconto) > 0) out.desconto = desconto;
  if (has(i.nota)) out.nota = String(i.nota).trim();
  if (categoria === 'Sementes') {
    if (has(i.pms)) out.pms = dec(i.pms);
    const emb = dec(i.sementesEmb) || String(sementesPorEmbalagemPadrao(out.unidade, out.pms, cultura) || '');
    if (emb) out.sementesEmb = emb;
  }
  // classificação e princípio ativo só nos defensivos (e categorias antigas)
  if (categoria !== 'Sementes' && categoria !== 'Fertilizantes' && categoria !== 'Inoculantes') {
    if (has(i.classificacao)) out.classificacao = String(i.classificacao).trim().replace(/\s+/g, ' ');
    if (has(i.principioAtivo)) out.principioAtivo = String(i.principioAtivo).trim();
  }
  if (categoria === 'Inoculantes' && has(i.microrganismos)) out.microrganismos = String(i.microrganismos).trim();
  // defensivos biológicos: agente (microrganismo/ingrediente) e concentração, sem princípio ativo químico obrigatório
  if (categoria === 'Defensivos agrícolas' && ehBiologico(out.classificacao)) {
    if (has(i.microrganismos)) out.microrganismos = String(i.microrganismos).trim();
    if (has(i.concentracao)) out.concentracao = String(i.concentracao).trim();
    if (has(i.concentracao) && has(i.unidadeConcentracao)) out.unidadeConcentracao = String(i.unidadeConcentracao).trim();
  }
  if ((categoria === 'Defensivos agrícolas' || categoria === 'Inoculantes' || categoria === 'Adjuvantes') && has(i.tamEmb)) out.tamEmb = dec(i.tamEmb);
  // adjuvantes: funções sem repetição, separadas por '; ' (não pedem princípio ativo)
  if (categoria === 'Adjuvantes') {
    const fs = funcoesAdjuvante(i.classificacao);
    if (fs.length) out.classificacao = fs.join('; ');
    else delete out.classificacao;
  }
  if (has(i.descricaoNota)) out.descricaoNota = String(i.descricaoNota).trim();
  // fertilizantes em galão, bombona ou saco avulso (L ou kg): tamanho da embalagem e tipo (sólido, líquido, foliar)
  if (categoria === 'Fertilizantes' && has(i.tamEmb) && !['sc', 'big bag', 't'].includes(out.unidade)) out.tamEmb = dec(i.tamEmb);
  if (categoria === 'Fertilizantes' && TIPOS_FERTILIZANTE.includes(String(i.classificacao ?? '').trim())) out.classificacao = String(i.classificacao).trim();
  if (has(i.lote)) out.lote = String(i.lote).trim();
  if (has(i.validade)) out.validade = String(i.validade).trim();
  if (categoria === 'Fertilizantes') {
    if (out.unidade === 'sc' || out.unidade === 'big bag') out.kgEmb = dec(i.kgEmb) || String(kgPorEmbalagemPadrao(out.unidade));
    for (const k of ['n', 'p', 'k', 's'] as const) if (has(i[k])) out[k] = dec(i[k]);
    // Ca, Mg, micronutrientes e outros nutrientes (nome livre) da garantia do produto
    const vistos = new Set<string>();
    const micros = (Array.isArray(i.micros) ? i.micros : [])
      .filter((m) => m && String(m.nome ?? '').trim() && !vistos.has(String(m.nome).trim()) && vistos.add(String(m.nome).trim()))
      .map((m) => ({ nome: String(m.nome).trim(), pct: dec(m.pct) }));
    if (micros.length) out.micros = micros;
  }
  return out;
}

/** Linhas do plantio com os valores calculados gravados (consumo de estoque e custo ficam registrados). */
function gravarPlano(r: Rec, db: Db) {
  const pl = planejarPlantio(r, db);
  const s = (x: number, d: number) => String(round(x, d));
  const opc = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => has(v)));
  r.cultivares = JSON.stringify(
    pl.cultivares.map((c, i) => opc({ cultivar: c.cultivar, area: s(c.area, 4), sementesMetro: dec(listaJSON(r.cultivares)[i].sementesMetro), pms: c.pms ? s(c.pms, 2) : '', sementes: s(c.sementes, 0), custoMil: s(c.custoMil, 4), custo: s(c.custo, 2) })),
  );
  if (pl.tratamentos.length)
    r.tratamentos = JSON.stringify(
      pl.tratamentos.map((t) => opc({ produto: t.produto, precoKg: s(t.precoKg, 4), kg: s(t.kg, 3), kgInformado: t.kgInformado ? '1' : '', custo: s(t.custo, 2) })),
    );
  else delete r.tratamentos;
  if (pl.fertilizantes.length)
    r.fertilizantes = JSON.stringify(
      pl.fertilizantes.map((f) =>
        opc({ produto: f.produto, dose: s(f.dose, 4), unidade: f.unidade, area: s(f.area, 4), kgHa: s(f.kgHa, 4), kg: s(f.kg, 3), preco: s(f.preco, 4), custo: s(f.custo, 2) }),
      ),
    );
  else delete r.fertilizantes;
  if (pl.inoculantes.length)
    r.inoculantes = JSON.stringify(pl.inoculantes.map((i) => opc({ produto: i.produto, microrganismos: i.microrganismos, dose: s(i.dose, 4), unidade: i.unidade, quantidade: s(i.quantidade, 4), unidadeBase: i.unidadeBase, preco: s(i.preco, 4), custo: s(i.custo, 2) })));
  else delete r.inoculantes;
  if (!r.inoculacao || r.inoculacao === 'Sem inoculação') delete r.inoculantes;
  r.custoInoculantes = s(pl.custos.inoculantes, 2);
  r.custoSementes = s(pl.custos.sementes, 2);
  r.custoTratamento = s(pl.custos.tratamento, 2);
  r.custoFertilizantes = s(pl.custos.fertilizantes, 2);
  r.custo = s(pl.custos.total, 2);
  r.custoHa = s(pl.custos.porHa, 2);
}

/** Preenche campos calculados e limpa valores. Não muda o objeto recebido. */
export function normalizeRecord(section: string, input: Rec, db: Db): Rec {
  const s = SECTIONS[section];
  const r: Rec = {};
  for (const f of s.fields) {
    const v = input[f.name];
    if (v === undefined || v === null) continue;
    const str = String(v).trim();
    if (str === '') continue;
    r[f.name] = f.type === 'number' || f.type === 'positive' || f.type === 'integer' ? str.replace(',', '.') : str;
  }
  if (input.id) r.id = input.id;

  const areaTalhao = () => (db.areas ?? []).find((a) => a.id === r.talhao)?.area;
  const anterior = r.id ? (db[section] ?? []).find((x) => x.id === r.id) : undefined;
  // a mesma cultura escrita de jeitos diferentes ("SOJA", "soja") vira um nome só
  if (has(r.cultura)) r.cultura = culturaPadrao(r.cultura);

  if (section === 'financeiro') {
    r.categoria = categoriaFinanceiraPadrao(r.categoria);
    const tipo = TIPO_DA_CATEGORIA[r.categoria];
    if (tipo && !origemTravada(r.origem)) r.tipo = tipo;
    r.natureza = naturezaFinanceira(r);
  }
  if (section === 'forragens') {
    if (r.origem === 'Compra') for (const k of ['talhao', 'abrangencia']) delete r[k];
    if (r.talhao) {
      r.abrangencia ||= 'Área total';
      if (r.abrangencia === 'Área total' && areaTalhao()) r.area = areaTalhao()!;
    } else delete r.abrangencia;
  }
  if (section === 'alimentacao') {
    if (r.animal) delete r.lote;
    const est = estoqueAlimentos(db, r.id).find((e) => lower(e.produto) === lower(r.produto));
    if (est) r.produto = est.produto;
    if (!has(r.preco) && est?.custoKg) r.preco = String(round(est.custoKg, 4));
  }
  if (section === 'perdasAlimento') {
    const est = estoqueAlimentos(db, r.id).find((e) => lower(e.produto) === lower(r.produto));
    if (est) r.produto = est.produto;
  }
  if (section === 'rebanho' && anterior && nomeLote(anterior) !== nomeLote(r)) {
    // transferência entre lotes fica no histórico do animal; pesagens e GMD continuam com ele
    const hist = listaJSON(anterior.historicoLotes);
    hist.push({ data: today(), de: nomeLote(anterior), para: nomeLote(r) });
    r.historicoLotes = JSON.stringify(hist);
  } else if (section === 'rebanho' && anterior?.historicoLotes) r.historicoLotes = anterior.historicoLotes;
  if (section === 'analisesSolo') {
    r.situacao ||= 'Em revisão';
    if (r.situacao === 'Aprovada') r.dataAprovacao = anterior?.situacao === 'Aprovada' && anterior.dataAprovacao ? anterior.dataAprovacao : today();
    else delete r.dataAprovacao;
    if (anterior?.plano && !has(input.plano)) r.plano = anterior.plano;
    else if (has(input.plano)) r.plano = String(input.plano);
  }
  if (section === 'ordenhas') {
    const l = n(r.manha) + n(r.tarde) + n(r.noite);
    r.litros = String(round(l, 2));
    if (!(n(r.descarte) > 0)) delete r.motivoDescarte;
  }
  if (section === 'eventosLeite') {
    if (r.tipo === 'Inseminação artificial' || r.tipo === 'Monta natural') {
      r.partoPrevisto = addDays(r.data, GESTACAO_DIAS);
      r.secagemPrevista = addDays(r.partoPrevisto, -PERIODO_SECO_DIAS);
    } else { delete r.partoPrevisto; delete r.secagemPrevista; }
    if (r.tipo !== 'Parto') { delete r.cria; delete r.sexoCria; }
    if (r.tipo !== 'Diagnóstico de gestação') delete r.resultado;
  }
  if (section === 'sanidadeLeite') {
    if (n(r.carenciaLeite) > 0) r.leiteLiberado = addDays(r.data, n(r.carenciaLeite)); else delete r.leiteLiberado;
    if (n(r.carenciaCarne) > 0) r.carneLiberada = addDays(r.data, n(r.carenciaCarne)); else delete r.carneLiberada;
  }
  if (section === 'vendasLeite') r.valor = String(round(n(r.litros) * n(r.preco) + n(r.bonificacao) - n(r.penalizacao), 2));
  if (section === 'tratoLeite') {
    if (r.vaca) delete r.lote;
    const est = estoqueAlimentos(db, r.id).find((e) => lower(e.produto) === lower(r.produto));
    if (est) r.produto = est.produto;
    if (!has(r.preco) && est?.custoKg) r.preco = String(round(est.custoKg, 4));
  }
  if ((section === 'plantios' || section === 'aplicacoes' || section === 'colheitas') && has(input.maquinasOp)) {
    const ms = listaJSON(String(input.maquinasOp))
      .map((m) => ({ maquina: String(m.maquina ?? ''), implemento: String(m.implemento ?? ''), litros: dec(m.litros), tipoDiesel: m.tipoDiesel || 'S10' }))
      .filter((m) => m.maquina || m.implemento || m.litros)
      .map((m) => Object.fromEntries(Object.entries(m).filter(([, x]) => x !== '')));
    if (ms.length) r.maquinasOp = JSON.stringify(ms);
    else delete r.maquinasOp;
  }
  if (section === 'clima' && r.data && !r.safra) r.safra = safraDaData(r.data);
  if (section === 'ajustes') {
    const e = estoqueInsumos(db).find((x) => x.chave === r.insumo);
    if (e) {
      r.produto = e.produto;
      r.unidade = e.unidade;
    }
  }
  if (section === 'planejamentos') {
    if (!r.area) {
      const a = areaTalhao();
      if (a) r.area = a;
    }
    const xs = listaJSON(r.insumos).filter((i) => has(i.produto)).map((i) => ({ produto: String(i.produto).trim(), dose: String(i.dose ?? '').replace(',', '.'), unidade: String(i.unidade ?? 'kg') }));
    if (xs.length) r.insumos = JSON.stringify(xs);
    else delete r.insumos;
    const mix = itensMix(r);
    if (mix.length) r.mix = JSON.stringify(mix);
    else delete r.mix;
  }
  if (section === 'monitoramentos') {
    // cultura e cultivar do plantio do talhão na safra
    const pls = (db.plantios ?? []).filter((p) => p.talhao === r.talhao && p.safra === r.safra && (!r.data || (p.data ?? '') <= r.data)).sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''));
    const pl = pls.at(-1);
    if (!r.cultura && pl?.cultura) r.cultura = culturaPadrao(pl.cultura);
    if (!r.cultivar && pl) {
      const cvs = [...new Set([pl.cultivar, ...listaJSON(pl.cultivares).map((c) => String(c.cultivar ?? ''))].filter(Boolean))];
      if (cvs.length === 1) r.cultivar = cvs[0];
    }
  }
  if (section === 'plantios' && !r.tipoSafra && has(r.cultura)) r.tipoSafra = inferirTipoSafra(r.cultura, r.data);
  if (section === 'inventarios') {
    // saldo do sistema na data da contagem (sem o próprio inventário), total real e diferença de cada item
    const estoque = new Map(estoqueInsumos(db, r.id).map((e) => [e.chave, e]));
    const fmtq = (v: number) => String(Math.round(v * 1000) / 1000);
    const itens = listaJSON(r.itens)
      .filter((i) => estoque.has(String(i.chave ?? '')))
      .map((i) => {
        const e = estoque.get(String(i.chave))!;
        const contado = [i.fechadas, i.aberta, i.retirar, i.retirarAvulso].some((v) => has(v)) ? 'Sim' : '';
        const t = totaisItem({ ...i, unidade: e.unidade, pms: String(e.pms || '') } as never);
        const sistema = saldoNaData(e, r.data ?? '');
        return {
          ...i, produto: e.produto, categoria: e.categoria, unidade: e.unidade, pms: e.pms ? String(e.pms) : '', contado,
          fisico: contado ? fmtq(t.fisico) : '', aRetirar: contado ? fmtq(t.retirar) : '',
          sistema: fmtq(sistema), real: contado ? fmtq(t.real) : '', diferenca: contado ? fmtq(t.real - sistema) : '',
        };
      });
    r.itens = JSON.stringify(itens);
    if (r.situacao === 'Confirmado') {
      r.confirmadoEm = anterior?.situacao === 'Confirmado' && anterior.confirmadoEm ? anterior.confirmadoEm : new Date().toISOString().slice(0, 10);
    } else delete r.confirmadoEm;
  }
  if (section === 'patrimonio') {
    if (r.tipo === 'Dívida') for (const k of ['categoria', 'situacao', 'dataCompra', 'valorAquisicao', 'lancarCompra']) delete r[k];
    else r.situacao ||= 'Ativo';
    // cada novo valor de mercado entra no histórico de avaliações
    const hist = listaJSON(anterior?.avaliacoes);
    const ult = hist.at(-1);
    if (has(r.valor) && (!ult || n(ult.valor) !== n(r.valor))) hist.push({ data: r.data || today(), valor: r.valor });
    if (hist.length) r.avaliacoes = JSON.stringify(hist);
  }
  if (section === 'receitas') {
    // reajuste, suspensão e reativação ficam no histórico; o cálculo das parcelas usa o valor de cada data
    const hist = listaJSON(anterior?.historico) as unknown as MarcoReceita[];
    const hoje = today();
    if (!hist.length) hist.push({ desde: r.inicio || hoje, valor: r.valor ?? '' });
    else {
      const vigente = [...hist].reverse().find((h) => h.evento !== 'Suspensa');
      if (vigente && n(vigente.valor) !== n(r.valor)) hist.push({ desde: r.reajusteDesde || hoje, valor: r.valor ?? '', evento: 'Reajuste' });
      if (anterior?.situacao !== 'Suspensa' && r.situacao === 'Suspensa') hist.push({ desde: hoje, valor: '0', evento: 'Suspensa' });
      if (anterior?.situacao === 'Suspensa' && r.situacao === 'Ativa') hist.push({ desde: hoje, valor: r.valor ?? '', evento: 'Reativada' });
    }
    // prazo: determinado (duração em anos, término calculado) ou indeterminado; aumentar a duração prorroga o contrato
    r.prazo = r.prazo === 'Determinado' ? 'Determinado' : 'Indeterminado';
    if (r.prazo !== 'Determinado') delete r.duracaoAnos;
    else r.duracaoAnos = dec(r.duracaoAnos);
    if (anterior && anterior.prazo === 'Determinado' && r.prazo === 'Determinado' && n(r.duracaoAnos) > n(anterior.duracaoAnos) && n(anterior.duracaoAnos) > 0) {
      const termAnt = terminoReceita(anterior);
      hist.push({ desde: termAnt ? addDays(termAnt, 1) : today(), valor: r.valor ?? '', evento: 'Prorrogada' });
    }
    r.historico = JSON.stringify(hist);
    delete r.reajusteDesde;
    const res = resumoReceita(r, db);
    if (res.encerradoPeloPrazo && r.situacao === 'Ativa' && res.termino) {
      r.situacao = 'Encerrada';
      r.fim = res.termino;
    }
    if (r.situacao !== 'Encerrada') delete r.fim;
    const fin = resumoReceita(r, db);
    if (fin.termino) r.termino = fin.termino;
    else delete r.termino;
    r.vigencia = fin.termino ? `até ${fmtDate(fin.termino)}` : 'Indeterminado';
    r.numRecebimentos = String(fin.num);
    r.previsto = String(round(fin.previsto, 2));
    r.recebido = String(round(fin.recebido, 2));
    r.pendente = String(round(fin.pendente, 2));
    if (fin.proximo && r.situacao === 'Ativa') r.proximo = fin.proximo.data;
    else delete r.proximo;
  }

  if (section === 'financiamentos') {
    if (r.periodicidade === 'Pagamento único') for (const k of ['sistema', 'carencia', 'numParcelas']) delete r[k];
    const antecip = listaJSON(r.antecipacoes)
      .map((x) => ({ data: String(x.data ?? '').trim(), valor: dec(x.valor), ...(has(x.obs) ? { obs: String(x.obs).trim() } : {}) }))
      .filter((x) => x.data || has(x.valor));
    if (antecip.length) r.antecipacoes = JSON.stringify(antecip);
    else delete r.antecipacoes;
    let ps = limparParcelas(r.parcelas);
    // sem parcelas, ou condições do contrato alteradas sem nenhuma parcela paga: gera de novo
    const mudou = anterior && PARAMS_FINANCIAMENTO.some((k) => (anterior[k] ?? '') !== (r[k] ?? ''));
    if (!ps.length || (mudou && !ps.some((p) => p.situacao === 'Paga'))) ps = gerarParcelasFinanciamento({ ...r, parcelas: '' });
    if (ps.length) r.parcelas = JSON.stringify(ps);
    else delete r.parcelas;
    const x = resumoFinanciamento(r);
    r.saldo = String(x.saldo);
    r.totalPago = String(x.totalPago);
    r.totalAPagar = String(x.totalAPagar);
    if (x.proximo) r.proximoVencimento = x.proximo.vencimento;
    else delete r.proximoVencimento;
    r.situacao = x.quitado ? 'Quitado' : x.atrasadas ? 'Em atraso' : 'Ativo';
  }
  if (section === 'arrendamentos') {
    const campos: Record<string, string> = { 'Sacas por hectare': 'scHa', 'Sacas pela área total': 'scTotal', 'R$ por hectare': 'reaisHa', 'Valor fixo (R$)': 'valorFixo', '% da produção': 'percentual' };
    for (const [mod, k] of Object.entries(campos)) if (r.modalidade !== mod) delete r[k];
    if (!(n(r.numParcelas) > 1)) delete r.periodicidade;
    if (!(n(r.numSafras) > 1)) delete r.numSafras;
    // talhões com a área arrendada de cada um; contratos antigos (um talhão e a área) passam para a lista
    const areaDe = (id: string) => (db.areas ?? []).find((a) => a.id === id);
    const lista = has(r.talhoes) ? listaJSON(r.talhoes) : r.talhao ? [{ talhao: r.talhao, area: r.area ?? '' }] : [];
    const vistos = new Set<string>();
    const ts = lista
      .filter((t) => t.talhao && !vistos.has(String(t.talhao)) && vistos.add(String(t.talhao)))
      .map((t) => ({ talhao: String(t.talhao), area: n(dec(t.area)) > 0 ? dec(t.area) : String(n(areaDe(String(t.talhao))?.area) || '') }));
    if (ts.length) r.talhoes = JSON.stringify(ts);
    else delete r.talhoes;
    const tls = talhoesArrendamento(r, db);
    if (tls[0]) r.talhao = tls[0].talhao;
    else delete r.talhao;
    const safras = safrasArrendamento(r);
    r.periodo = safras.length > 1 ? `${safras[0]} a ${safras[safras.length - 1]}` : (safras[0] ?? '');
    r.talhoesNomes = tls.map((t) => (areaDe(t.talhao)?.nome ?? '—') + (t.parcial ? ` (${fmt(t.area)} ha)` : '')).join(', ');
    const limpas = limparParcelas(r.parcelas);
    const ps = parcelasArrendamento({ ...r, parcelas: JSON.stringify(limpas) }, db);
    if (ps.length && ps.every((p) => p.vencimento)) r.parcelas = JSON.stringify(ps);
    else delete r.parcelas;
    const x = resumoArrendamento(r, db, ps);
    r.area = String(round(x.custo.area, 4));
    r.custo = String(x.custo.total);
    r.custoHa = String(x.custo.porHa);
    r.sacasTotal = String(x.custo.sacas);
    r.pago = String(x.pago);
    r.pagoSc = String(x.pagoSc);
    r.pendente = String(x.pendente);
    r.pendenteSc = String(x.pendenteSc);
    r.situacao = x.situacao;
  }

  if (section === 'ocupacoes') {
    // o lote do rebanho preenche a quantidade e o peso médio; dias de uso e lotação pela área do talhão
    const lt = animaisDoLote(db, r.lote);
    if (!has(r.quantidade) && lt.cabecas) r.quantidade = String(lt.cabecas);
    if (!has(r.pesoMedio) && lt.pesoMedio) r.pesoMedio = String(lt.pesoMedio);
    if (!r.safra && r.entrada) r.safra = safraDaData(r.entrada);
    const area = n((db.areas ?? []).find((a) => a.id === r.talhao)?.area);
    r.dias = String(diasOcupacao(r));
    if (area > 0 && n(r.quantidade) > 0) {
      r.cabHa = String(round(n(r.quantidade) / area, 2));
      r.uaHa = String(round(uaOcupacao(r) / area, 2));
    } else {
      delete r.cabHa;
      delete r.uaHa;
    }
    r.situacao = r.entrada && r.entrada > today() ? 'Prevista' : naArea(r) ? 'Na área' : 'Encerrada';
  }

  if (section === 'plantios' && plantioNovo(r)) {
    for (const [k] of LEGADO_PLANTIO) delete r[k];
    if (!r.area && r.talhao && areaTalhao()) r.area = areaTalhao()!;
    gravarPlano(r, db);
  } else if (section === 'plantios') {
    // registros antigos com a fórmula escrita ("02-20-20") ganham os teores separados
    const npk = parseNPK(input.fertilizante);
    if (npk) {
      r.n ??= npk.n;
      r.p ??= npk.p;
      r.k ??= npk.k;
    }
    if (!r.area && r.talhao && areaTalhao()) r.area = areaTalhao()!;
    const micros = microsDe(r).filter((m) => MICRONUTRIENTES.includes(m.nome));
    if (micros.length) r.micros = JSON.stringify(micros.map((m) => ({ nome: m.nome, pct: String(m.pct ?? '').replace(',', '.').trim() })));
    else delete r.micros;
    if (/milho/i.test(r.cultura ?? '') && !r.sementesSaca) r.sementesSaca = '60000';
    if (r.sacas && !r.pesoSaca) r.pesoSaca = '50';
    const ds = doseSemente(r);
    if (ds) r.semente = String(Math.round(ds * 1000) / 1000);
    else delete r.semente;
    if (r.sacas) r.adubo = String(doseAdubo(r));
    else delete r.adubo;
  }
  if (section === 'aplicacoes') {
    // registros antigos: "Total"/"Parcial" e adubação de cobertura em sacas
    if (r.abrangencia === 'Total') r.abrangencia = 'Área total';
    if (r.abrangencia === 'Parcial') r.abrangencia = 'Área parcial';
    if (!r.abrangencia) r.abrangencia = 'Área total';
    // talhões aplicados: área total (a do talhão) ou parcial (informada) em cada um; a área da aplicação é a soma
    const areaDe = (id: string) => n((db.areas ?? []).find((a) => a.id === id)?.area);
    const ts = talhoesAplicacao(has(input.talhoes) ? { talhoes: String(input.talhoes) } : r).map((t) => {
      const abr = t.abrangencia === 'Área parcial' ? 'Área parcial' : 'Área total';
      return { talhao: t.talhao, abrangencia: abr, area: abr === 'Área total' ? areaDe(t.talhao) : t.area };
    });
    if (ts.length) {
      r.talhoes = JSON.stringify(ts.map((t) => ({ talhao: t.talhao, abrangencia: t.abrangencia, area: String(round(t.area, 4)) })));
      r.talhao = ts[0].talhao;
      r.area = String(round(ts.reduce((a, t) => a + t.area, 0), 4));
      r.abrangencia = ts.every((t) => t.abrangencia === 'Área total') ? 'Área total' : 'Área parcial';
    } else delete r.talhoes;
    // todos os produtos da entrada: preço de Compra X Preço (ou o informado), quantidade e custo de cada um
    const lista = produtosAplicacao({ ...r, sacasCob: input.sacasCob ?? '', pesoCob: input.pesoCob ?? '' })
      .map((p) => {
        // modo por tanque: a quantidade colocada no tanque vira dose por hectare (tanque ÷ calda = hectares por tanque)
        const porTanque = r.modoDose === 'Quantidade por tanque' && n(r.calda) > 0 && n(r.tanque) > 0 && has(p.qtdTanque);
        const dose = porTanque ? String(round(n(dec(p.qtdTanque)) / (n(r.tanque) / n(r.calda)), 6)) : dec(p.dose);
        const pc = precoInsumo(db, p.produto, p.unidade, r.safra);
        const preco = pc !== null ? String(round(pc, 4)) : dec(p.preco);
        const qtd = n(dose) * n(r.area);
        const item: Record<string, string> = {
          tipoAplicacao: String(p.tipoAplicacao ?? '').trim(), classe: /defensiv|adjuv|biol/i.test(p.tipoAplicacao) ? String(p.classe ?? '') : '', produto: String(p.produto ?? '').trim(),
          dose, unidade: String(p.unidade ?? ''), preco, precoFonte: pc !== null ? 'compra' : '', quantidade: qtd ? String(round(qtd, 3)) : '',
          custo: qtd && n(preco) ? String(round(qtd * n(preco), 2)) : '', reentrada: dec(p.reentrada), carencia: /s[óo]lido|corretiv/i.test(p.tipoAplicacao ?? '') ? '' : dec(p.carencia),
          qtdTanque: porTanque ? dec(p.qtdTanque) : '',
        };
        return Object.fromEntries(Object.entries(item).filter(([, v]) => v !== ''));
      })
      .filter((p) => p.produto || p.dose);
    if (lista.length) r.produtos = JSON.stringify(lista);
    else delete r.produtos;
    // aplicação só de sólidos (ureia, KCl, NPK, corretivo): sem calda, tanque e condições de pulverização
    if (lista.length && !pulverizacao({ produtos: JSON.stringify(lista) })) for (const k of ['calda', 'tanque', 'temperatura', 'umidadeAr', 'vento', 'modoDose']) delete r[k];
    else if (!r.modoDose) r.modoDose = 'Dose por hectare';
    for (const k of ['doseNum', 'unidade', 'preco', 'precoFonte', 'quantidadeTotal']) delete r[k];
    r.produto = lista.map((p) => p.produto).filter(Boolean).join(' + ');
    const c = lista.reduce((a, p) => a + n(p.custo), 0);
    if (c > 0) {
      r.custo = String(round(c, 2));
      r.custoHa = String(round(c / n(r.area), 2));
    } else {
      delete r.custo;
      delete r.custoHa;
    }
    // próxima aplicação: cada mudança fica no histórico (programada, reagendada, cancelada)
    if (r.semProxima === 'Sem próxima aplicação prevista') { delete r.proximaData; delete r.proximaEntrada; }
    const agenda = listaJSON(anterior?.agenda);
    const antes = anterior?.semProxima === 'Sem próxima aplicação prevista' ? '' : (anterior?.proximaData ?? '');
    const agora = r.proximaData ?? '';
    if (agora !== antes) agenda.push({ em: today(), evento: !antes ? 'Programada' : !agora ? 'Cancelada' : 'Reagendada', data: agora, anterior: antes });
    if (agenda.length) r.agenda = JSON.stringify(agenda);
  }
  if (section === 'colheitas') {
    // a área colhida é a do talhão
    if (r.talhao && areaTalhao()) r.area = areaTalhao()!;
    if (!/trigo/i.test(r.cultura ?? '')) delete r.ph;
    if (!isSilagem(r.cultura)) delete r.ms;
    // sementes salvas: cultivar do plantio do talhão (se houver só uma) e próxima safra como destino
    if (r.salvarSementes !== 'Sim') {
      for (const k of ['kgSementes', 'cultivarSalva', 'safraDestino', 'pmsSemente', 'germinacao', 'pureza', 'loteSemente', 'custoBeneficiamento', 'custoArmazenamento', 'custoTratamentoSemente']) delete r[k];
      if (r.salvarSementes !== 'Não') delete r.salvarSementes;
    } else {
      if (!r.cultivarSalva) {
        const cvs = [...new Set((db.plantios ?? []).filter((p) => p.talhao === r.talhao && p.safra === r.safra).flatMap((p) => [p.cultivar, ...listaJSON(p.cultivares).map((c) => c.cultivar)]).filter(Boolean))];
        if (cvs.length === 1) r.cultivarSalva = cvs[0];
      }
      if (!r.safraDestino && r.safra) r.safraDestino = nextSafra(r.safra);
    }
  }
  if (section === 'precos') {
    const cat = categoriaCompra(r);
    // nota fiscal antiga do cabeçalho passa para os produtos que não têm a própria
    const notaAntiga = has(input.nota) ? String(input.nota).trim() : '';
    const itens = (has(input.itens) ? itensCompra({ itens: String(input.itens) }) : itensCompra(input))
      .map((i) => limparItem({ ...i, nota: i.nota || notaAntiga }, cat, r.cultura))
      .filter((i) => i.produto || i.quantidade || i.preco);
    if (itens.length) r.itens = JSON.stringify(itens);
    else delete r.itens;
    delete r.nota;
    r.valor = String(round(itens.reduce((a, i) => a + n(i.total), 0), 2));
    // a chave e o XML da nota importada não se perdem ao editar a compra
    if (anterior?.chaveNfe && !r.chaveNfe) r.chaveNfe = anterior.chaveNfe;
    if (anterior?.xmlNfe && !r.xmlNfe) r.xmlNfe = anterior.xmlNfe;
    if (has(r.chaveNfe)) r.chaveNfe = r.chaveNfe.replace(/\D/g, '');
    if (has(r.cnpj)) r.cnpj = r.cnpj.replace(/\D/g, '');
    // a chave e o XML da nota importada não se perdem ao editar a compra
    if (anterior?.chaveNfe && !r.chaveNfe) r.chaveNfe = anterior.chaveNfe;
    if (anterior?.xmlNfe && !r.xmlNfe) r.xmlNfe = anterior.xmlNfe;
    if (has(r.chaveNfe)) r.chaveNfe = r.chaveNfe.replace(/\D/g, '');
    if (has(r.cnpj)) r.cnpj = r.cnpj.replace(/\D/g, '');
  }
  if (section === 'areas') {
    // A área do talhão é sempre a medida no mapa: não dá para digitar nem alterar.
    const ha = areaDoMapa(r.geo);
    if (ha > 0) r.area = String(ha);
  }
  // sementes, fertilizantes e inoculantes não têm estoque mínimo
  if (section === 'estoque' && ['Sementes', 'Fertilizantes', 'Inoculantes'].includes(r.categoria)) delete r.minimo;
  if (section === 'pesagens' && r.frequencia && !r.proximo && r.data) {
    r.proximo = addDays(r.data, n(r.frequencia));
  }
  if (section === 'manejos') {
    if (!r.preco && n(r.precoFrasco) > 0 && n(r.volumeFrasco) > 0)
      r.preco = String(Math.round((n(r.precoFrasco) / n(r.volumeFrasco)) * 10000) / 10000);
    if (!r.custo && n(r.preco) > 0 && n(r.quantidade) > 0)
      r.custo = String(Math.round(n(r.preco) * n(r.quantidade) * 100) / 100);
  }
  return r;
}

export function validateRecord(section: string, r: Rec, db: Db, safras: string[] = []): Errors {
  const s = SECTIONS[section];
  if (!s) return { _: 'Módulo desconhecido.' };
  const e: Errors = {};

  for (const f of s.fields) {
    if (f.computed) continue;
    const v = r[f.name];
    const visible = !f.showIf || f.showIf(r);
    if (!has(v)) {
      if (f.required && visible) e[f.name] = 'Preencha este campo.';
      continue;
    }
    const x = Number(v);
    switch (f.type) {
      case 'number':
        if (!Number.isFinite(x)) e[f.name] = 'Informe um número.';
        else if (x < 0) e[f.name] = 'Não pode ser negativo.';
        break;
      case 'positive':
        if (!Number.isFinite(x) || x <= 0) e[f.name] = 'Informe um número maior que zero.';
        break;
      case 'integer':
        if (!Number.isInteger(x) || x < 0) e[f.name] = 'Informe um número inteiro.';
        break;
      case 'year':
        if (!Number.isInteger(x) || x < 1900 || x > 2100) e[f.name] = 'Informe um ano com 4 dígitos.';
        break;
      case 'date':
        if (!DATE.test(v)) e[f.name] = 'Data inválida.';
        break;
      case 'select':
        if (f.options && !f.options.includes(v)) e[f.name] = 'Escolha uma opção da lista.';
        break;
      case 'safra':
        if (!isValidSafra(v)) e[f.name] = 'Use o formato 2025/26, com anos consecutivos.';
        else if (safras.length && !safras.includes(v)) e[f.name] = 'Safra não cadastrada. Crie em Safras.';
        break;
      case 'micros':
        for (const m of microsDe(r))
          if (!(n(m.pct) > 0 && n(m.pct) <= 100)) e[f.name] = `Informe a % de ${m.nome} (entre 0 e 100).`;
        break;
      case 'area':
      case 'animal':
      case 'vaca':
      case 'machine': {
        const target = REF_TARGET[f.type]!;
        if (!(db[target] ?? []).some((x) => x.id === v)) e[f.name] = 'Registro não encontrado.';
        break;
      }
    }
  }

  const others = (db[section] ?? []).filter((x) => x.id !== r.id);
  const unique = (field: string, msg: string) => {
    if (has(r[field]) && others.some((x) => lower(x[field]) === lower(r[field]))) e[field] = msg;
  };

  // Talhão do registro precisa ser da mesma safra.
  if (r.talhao && r.safra && section !== 'areas' && section !== 'aplicacoes') {
    const t = (db.areas ?? []).find((a) => a.id === r.talhao);
    if (t && t.safra && t.safra !== r.safra && !e.talhao) e.talhao = `Este talhão é da safra ${t.safra}. Importe-o para a safra ${r.safra} em Safras.`;
  }
  // Área do registro não pode passar a área do talhão.
  if (r.talhao && has(r.area) && section !== 'areas' && section !== 'aplicacoes') {
    const t = (db.areas ?? []).find((a) => a.id === r.talhao);
    if (t && n(r.area) > n(t.area) + 1e-9) e.area = `Maior que a área do talhão (${t.area} ha).`;
  }

  // máquinas da operação: cadastradas, sem repetir, implemento puxado por uma máquina com motor
  if (has(r.maquinasOp)) {
    const ms = listaJSON(r.maquinasOp);
    const maq = new Map((db.maquinas ?? []).map((m) => [m.id, m]));
    const vistos = new Set<string>();
    for (const m of ms) {
      if (e.maquinasOp) break;
      const a = maq.get(m.maquina);
      if (!m.maquina) e.maquinasOp = 'Escolha a máquina de cada linha.';
      else if (!a) e.maquinasOp = 'Máquina não encontrada no cadastro.';
      else if (vistos.has(m.maquina)) e.maquinasOp = `${a.nome} aparece duas vezes: o diesel seria contado em dobro.`;
      else if (!MAQUINAS_MOTORIZADAS.includes(a.tipo)) e.maquinasOp = `${a.nome} é um implemento: escolha o trator (ou a máquina com motor) e coloque-o como implemento.`;
      else if (m.implemento && !maq.has(m.implemento)) e.maquinasOp = 'Implemento não encontrado no cadastro.';
      else if (has(m.litros) && !(n(m.litros) >= 0)) e.maquinasOp = 'Informe os litros de diesel.';
      vistos.add(m.maquina);
    }
  }

  switch (section) {
    case 'areas': {
      const la = String(r.latitude ?? '').trim(), lo = String(r.longitude ?? '').trim();
      if (la || lo) {
        const lat = Number(la.replace(',', '.')), lon = Number(lo.replace(',', '.'));
        if (!la || !lo) e[la ? 'longitude' : 'latitude'] = 'Informe a latitude e a longitude.';
        else if (!coordValida(lat, lon)) e.latitude = 'Coordenadas inválidas (latitude entre −90 e 90, longitude entre −180 e 180).';
      }
      // nome único entre os talhões que aparecem juntos numa mesma safra
      const todas = db.areas ?? [];
      const juntos = (x: Rec) =>
        x.safra && r.safra ? x.safra === r.safra
          : !x.safra && !r.safra ? true
            : x.safra ? x.origem !== r.id && talhaoNaSafra(r, x.safra, todas) : r.origem !== x.id && talhaoNaSafra(x, r.safra!, todas);
      if (has(r.nome) && others.some((x) => lower(x.nome) === lower(r.nome) && juntos(x))) e.nome = 'Já existe um talhão com esse nome nesta safra.';
      // Talhão novo só entra pelo arquivo KML (ou copiado de outra safra).
      if (!r.id && !r.origem && !parseGeoField(r.geo).length) e.geo = 'Cadastre o talhão importando o arquivo KML do Google Earth.';
      break;
    }
    case 'ajustes': {
      const est = estoqueInsumos(db, r.id).find((x) => x.chave === r.insumo);
      if (!est) e.insumo = 'Escolha um produto do estoque.';
      else if (n(r.quantidade) > est.saldo + 1e-6) e.quantidade = `Maior que o estoque disponível (${textoSaldo(est, Math.max(0, est.saldo))}).`;
      if (has(r.justificativa) && String(r.justificativa).trim().length < 5) e.justificativa = 'Descreva o motivo do ajuste.';
      break;
    }
    case 'vacas':
      unique('brinco', 'Esse brinco já está cadastrado no gado de leite.');
      if (r.mae && r.mae === r.id) e.mae = 'O animal não pode ser a própria mãe.';
      break;
    case 'ordenhas':
      // vazio = ordenha não registrada; zero é uma produção registrada
      if (![r.manha, r.tarde, r.noite].some(has)) e.manha = 'Informe os litros de pelo menos uma ordenha.';
      if (others.some((x) => x.vaca === r.vaca && x.data === r.data)) e.data = 'Já existe produção dessa vaca nesta data.';
      if (n(r.descarte) > n(r.manha) + n(r.tarde) + n(r.noite) + 1e-9) e.descarte = 'Maior que a produção do dia.';
      break;
    case 'eventosLeite':
      if (r.tipo === 'Parto' && has(r.cria) && !r.id && (db.vacas ?? []).some((v) => lower(v.brinco) === lower(r.cria))) e.cria = 'Já existe animal com esse brinco.';
      if (r.tipo === 'Diagnóstico de gestação' && !r.resultado) e.resultado = 'Informe o resultado.';
      break;
    case 'tratoLeite':
    case 'alimentacao':
    case 'perdasAlimento': {
      if (section === 'tratoLeite') {
        if (!r.vaca && !has(r.lote)) e.lote = 'Escolha o lote ou o animal.';
        const est2 = estoqueAlimentos(db, r.id).find((x) => lower(x.produto) === lower(r.produto));
        if (est2 && n(r.kg) > est2.saldo + 1e-6) e.kg = `Maior que o estoque de ${est2.produto} (${qtdExtenso(Math.max(0, est2.saldo), 'kg', 0)}).`;
        if (!est2 && !(n(r.preco) > 0)) e.preco = 'Alimento fora do estoque: informe o custo por kg.';
        break;
      }
      if (section === 'alimentacao' && !r.animal && !has(r.lote)) e.lote = 'Escolha o lote ou o animal.';
      const est = estoqueAlimentos(db, r.id).find((x) => lower(x.produto) === lower(r.produto));
      if (est && n(r.kg) > est.saldo + 1e-6) e.kg = `Maior que o estoque de ${est.produto} (${qtdExtenso(Math.max(0, est.saldo), 'kg', 0)}).`;
      if (section === 'alimentacao' && !est && !(n(r.preco) > 0)) e.preco = 'Alimento fora do estoque: informe o custo por kg.';
      break;
    }
    case 'analisesSolo': {
      const faixa = (k: string, max: number, nome: string) => { if (has(r[k]) && n(r[k]) > max) e[k] = `${nome} acima do possível (${max}).`; };
      faixa('argila', 100, 'Argila'); faixa('mo', 100, 'Matéria orgânica'); faixa('phAgua', 14, 'pH'); faixa('smp', 14, 'Índice SMP'); faixa('prnt', 200, 'PRNT');
      if (r.situacao === 'Aprovada' && !has(r.responsavel)) e.responsavel = 'Informe o responsável técnico que aprovou.';
      if (others.some((x) => x.talhao === r.talhao && x.data === r.data && lower(x.amostra) === lower(r.amostra) && x.profundidade === r.profundidade))
        e.amostra = 'Já existe essa amostra e profundidade nesta data e talhão.';
      break;
    }
    case 'financiamentos': {
      if (has(r.taxa) && n(r.taxa) > 100) e.taxa = 'Informe a taxa em % ao ano (ex.: 8,5).';
      if (has(r.prazo) && !(n(r.prazo) > 0)) e.prazo = 'Informe o prazo em meses.';
      if (has(r.carencia) && n(r.carencia) >= n(r.prazo)) e.carencia = 'A carência precisa ser menor que o prazo.';
      if (has(r.numParcelas) && !(n(r.numParcelas) > 0)) e.numParcelas = 'Informe pelo menos 1 parcela.';
      if (r.primeiroVencimento && r.data && r.primeiroVencimento <= r.data) e.primeiroVencimento = 'Depois da data da contratação.';
      const ps = listaJSON(r.parcelas) as unknown as Parcela[];
      if (!ps.length && !e.prazo) e.parcelas = 'Não foi possível gerar as parcelas: confira prazo, carência e periodicidade.';
      for (const p of ps) {
        if (e.parcelas) break;
        if (!DATE.test(p.vencimento)) e.parcelas = `Informe o vencimento da parcela ${p.n}.`;
        else if (!(valorParcela(p) > 0)) e.parcelas = `Informe o valor da parcela ${p.n}.`;
        else if (p.situacao === 'Paga' && !DATE.test(p.dataPagamento ?? '')) e.parcelas = `Informe a data de pagamento da parcela ${p.n}.`;
      }
      const antecip = listaJSON(r.antecipacoes);
      for (const x of antecip) {
        if (e.antecipacoes) break;
        if (!DATE.test(x.data)) e.antecipacoes = 'Informe a data de cada amortização antecipada.';
        else if (r.data && x.data < r.data) e.antecipacoes = 'Amortização antes da contratação.';
        else if (!(n(x.valor) > 0)) e.antecipacoes = 'Informe o valor de cada amortização antecipada.';
      }
      if (!e.antecipacoes && antecip.reduce((a, x) => a + n(x.valor), 0) > n(r.valor) + 0.01) e.antecipacoes = 'As amortizações passam do valor financiado.';
      break;
    }
    case 'arrendamentos': {
      const tls = talhoesArrendamento(r, db);
      for (const tl of tls) {
        const t = (db.areas ?? []).find((a) => a.id === tl.talhao);
        if (!t || e.talhoes) continue;
        if (tl.area > tl.areaTalhao + 1e-6) e.talhoes = `A área arrendada em ${t.nome} (${fmt(tl.area)} ha) passa dos ${fmt(tl.areaTalhao)} ha do talhão.`;
        else if (!tl.parcial && t.posse !== 'Arrendada') e.talhoes = `${t.nome} não está marcado como arrendado. Mude o tipo de posse do talhão para Arrendada ou informe a área parcial arrendada.`;
      }
      if (MODALIDADES_SACAS.includes(r.modalidade ?? '') && !(n(r.precoSaca) > 0) && !e.precoSaca) e.precoSaca = 'Informe o valor da saca para converter as sacas em reais.';
      if (has(r.numSafras) && !(n(r.numSafras) >= 1 && n(r.numSafras) <= 30)) e.numSafras = 'Informe de 1 a 30 safras.';
      if (r.fim && r.inicio && r.fim < r.inicio) e.fim = 'Antes do início do contrato.';
      if (has(r.percentual) && n(r.percentual) > 100) e.percentual = 'Informe até 100%.';
      if (has(r.numParcelas) && !(n(r.numParcelas) >= 1)) e.numParcelas = 'Informe pelo menos 1 parcela.';
      for (const p of listaJSON(r.parcelas) as unknown as Parcela[]) {
        if (e.parcelas) break;
        if (!DATE.test(p.vencimento)) e.parcelas = `Informe o vencimento da parcela ${p.n}.`;
        else if (p.situacao === 'Paga' && !DATE.test(p.dataPagamento ?? '')) e.parcelas = `Informe a data de pagamento da parcela ${p.n}.`;
        else if (p.avulsa && !(n(p.valor) > 0)) e.parcelas = `Informe o valor do pagamento antecipado ${p.n}.`;
      }
      // a mesma área não pode ser arrendada duas vezes na mesma safra além da área do talhão
      const safras = safrasArrendamento(r);
      for (const s of safras)
        for (const tl of tls) {
          if (e.talhoes) break;
          const alvo = talhaoDaSafra(db, tl.talhao, s);
          const soma = others
            .filter((x) => safrasArrendamento(x).includes(s))
            .flatMap((x) => talhoesArrendamento(x, db).filter((y) => talhaoDaSafra(db, y.talhao, s) === alvo))
            .reduce((a, y) => a + y.area, tl.area);
          if (soma > tl.areaTalhao + 1e-6) e.talhoes = `Na safra ${s}, os arrendamentos de ${(db.areas ?? []).find((a) => a.id === tl.talhao)?.nome ?? 'um talhão'} somam ${fmt(soma)} ha, mais que os ${fmt(tl.areaTalhao)} ha do talhão.`;
        }
      break;
    }
    case 'ocupacoes':
      if (!(n(r.quantidade) > 0) && !e.quantidade) e.quantidade = 'Informe a quantidade de animais ou escolha um lote com animais ativos.';
      if (r.saida && r.entrada && r.saida < r.entrada) e.saida = 'Antes da entrada na área.';
      break;
    case 'receitas':
      if (r.situacao === 'Encerrada' && !r.fim) e.fim = 'Informe quando a receita foi encerrada.';
      if (r.fim && r.inicio && r.fim < r.inicio) e.fim = 'Antes do primeiro recebimento.';
      if (r.prazo === 'Determinado' && !(n(r.duracaoAnos) > 0)) e.duracaoAnos = 'Informe a duração do contrato em anos.';
      else if (n(r.duracaoAnos) > 99) e.duracaoAnos = 'Duração acima de 99 anos.';
      break;
    case 'patrimonio': {
      const tam = (r.fotos ?? '').length + (r.documentos ?? '').length;
      if (tam > 3_300_000) e.documentos = 'Fotos e documentos passam de 2,5 MB. Remova algum arquivo ou envie versões menores.';
      if (r.situacao === 'Vendido' && !r.dataVenda) e.dataVenda = 'Informe a data da venda.';
      break;
    }
    case 'planejamentos': {
      const a = n((db.areas ?? []).find((x) => x.id === r.talhao)?.area);
      if (a > 0 && n(r.area) > a + 1e-6) e.area = `A área planejada passa a área do talhão (${fmt(a)} ha).`;
      const mix = itensMix(r);
      if (mix.some((m) => !m.cultura)) e.mix = 'Informe a cultura de cada item do mix.';
      else if (mix.some((m) => has(m.proporcao) && !(n(m.proporcao) > 0 && n(m.proporcao) <= 100))) e.mix = 'A participação de cada cultura deve ficar entre 0 e 100%.';
      else if (mix.reduce((x, m) => x + n(m.proporcao), 0) > 100.001) e.mix = 'A soma das participações passa de 100%.';
      break;
    }
    case 'maquinas':
      unique('nome', 'Já existe uma máquina com essa identificação.');
      break;
    case 'precos': {
      const cat = categoriaCompra(r);
      const itens = itensCompra(r);
      if (cat === 'Sementes' && !has(r.cultura)) e.cultura = 'Informe a cultura das sementes.';
      if (has(r.chaveNfe)) {
        if (!/^\d{44}$/.test(r.chaveNfe)) e.itens = 'Chave de acesso da NF-e inválida.';
        const dup = (db.precos ?? []).find((x) => x.id !== r.id && x.chaveNfe === r.chaveNfe && categoriaCompra(x) === cat);
        if (dup) e.itens = `Esta nota fiscal já foi importada em ${fmtDate(dup.data)} (${cat.toLowerCase()}).`;
      }
      if (!itens.length) e.itens = 'Adicione pelo menos um produto.';
      itens.forEach((i, k) => {
        if (e.itens) return;
        const qual = `Produto ${k + 1}`;
        const pct = (v?: string) => has(v) && !(n(v) >= 0 && n(v) <= 100);
        if (!i.produto) e.itens = `${qual}: informe o nome${cat === 'Sementes' ? ' da cultivar' : ''}.`;
        else if (!(n(i.quantidade) > 0)) e.itens = `${i.produto}: informe a quantidade.`;
        else if (!unidadesDaCategoria(cat).includes(i.unidade)) e.itens = `${i.produto}: escolha a unidade.`;
        else if (!(n(i.preco) > 0)) e.itens = `${i.produto}: informe o preço unitário.`;
        else if (has(i.validade) && !DATE.test(i.validade!)) e.itens = `${i.produto}: validade inválida.`;
        else if (n(i.desconto) > n(i.quantidade) * n(i.preco) + 1e-9) e.itens = `${i.produto}: desconto maior que o valor do produto.`;
        else if (cat === 'Defensivos agrícolas' && ehBiologico(i.classificacao) && !has(i.microrganismos)) e.itens = `${i.produto}: informe o microrganismo ou agente biológico.`;
        else if (cat === 'Defensivos agrícolas' && ehBiologico(i.classificacao) && has(i.concentracao) && !has(i.unidadeConcentracao)) e.itens = `${i.produto}: escolha a unidade da concentração.`;
        else if (cat === 'Defensivos agrícolas' && !has(i.principioAtivo) && !ehBiologico(i.classificacao) && !/adjuv|foliar|biol|bioestim|inocul/i.test(i.classificacao ?? '')) e.itens = `${i.produto}: informe o princípio ativo (produto ainda sem cadastro).`;
        else if (cat === 'Inoculantes' && !has(i.microrganismos)) e.itens = `${i.produto}: informe os microrganismos e estirpes.`;
        else if (cat === 'Sementes' && !(n(i.sementesEmb) > 0)) e.itens = `${i.produto}: informe as sementes por embalagem ou o PMS.`;
        else if (cat === 'Sementes' && has(i.pms) && !(n(i.pms) > 0)) e.itens = `${i.produto}: PMS inválido.`;
        else if (cat === 'Fertilizantes' && has(i.kgEmb) && !(n(i.kgEmb) > 0)) e.itens = `${i.produto}: informe os kg por embalagem.`;
        else if (cat === 'Fertilizantes' && (['n', 'p', 'k', 's'] as const).some((x) => pct(i[x]))) e.itens = `${i.produto}: os teores devem ficar entre 0 e 100%.`;
        else if (cat === 'Fertilizantes' && (i.micros ?? []).some((m) => !(n(m.pct) > 0 && n(m.pct) <= 100))) e.itens = `${i.produto}: informe a % de cada micronutriente.`;
      });
      const estoque = !e.itens && conferirEstoqueCompra(db, r.id, r);
      if (estoque) e.itens = estoque;
      break;
    }
    case 'plantios': {
      if (!plantioNovo(r) && r.id) break; // registro antigo, ainda não convertido
      const pl = planejarPlantio(r, db);
      const est = new Map(estoqueInsumos(db, r.id).map((x) => [x.chave, x]));
      if (!pl.cultivares.length) e.cultivares = 'Adicione a cultivar semeada.';
      for (const c of pl.cultivares) {
        if (e.cultivares) break;
        const item = est.get(chaveSemente(c.cultivar));
        if (!c.cultivar) e.cultivares = 'Escolha a cultivar.';
        else if (!item) e.cultivares = `${c.cultivar}: cultivar sem compra em Compra X Preço › Sementes.`;
        else if (item.culturas.length && r.cultura && !item.culturas.some((x) => lower(x) === lower(r.cultura))) e.cultivares = `${c.cultivar}: foi comprada para ${item.culturas.join(', ')}.`;
        else if (!(c.area > 0)) e.cultivares = `${c.cultivar}: informe a área semeada.`;
        else if (!(c.sementesMetro > 0)) e.cultivares = `${c.cultivar}: informe as sementes por metro.`;
        else if (c.falta) e.cultivares = `${c.cultivar}: estoque insuficiente. Faltam ${fmt(c.falta, 0)} sementes. ${c.comprar}`;
      }
      const somaAreas = pl.cultivares.reduce((a, c) => a + c.area, 0);
      if (!e.cultivares && somaAreas > n(r.area) + 1e-6) e.cultivares = `A soma das áreas das cultivares (${fmt(somaAreas)} ha) passa a área semeada (${fmt(n(r.area))} ha).`;
      for (const t of pl.tratamentos) {
        if (e.tratamentos) break;
        if (!t.produto) e.tratamentos = 'Informe o produto ou serviço do tratamento.';
        else if (!(t.precoKg > 0)) e.tratamentos = `${t.produto}: informe o preço por kg de semente tratada.`;
        else if (t.aviso) e.tratamentos = `${t.produto}: ${t.aviso}`;
        else if (t.kg > pl.kgSementes + 0.01 && pl.kgSementes > 0) e.tratamentos = `${t.produto}: mais kg tratados (${fmt(t.kg, 1)}) do que sementes no plantio (${fmt(pl.kgSementes, 1)} kg).`;
      }
      if (r.dataFim && r.data && r.dataFim < r.data) e.dataFim = 'A data de término não pode ser anterior à de início.';
      const ino = pl.inoculantes;
      if (r.inoculacao && r.inoculacao !== 'Sem inoculação') {
        if (!ino.length) e.inoculantes = 'Adicione o inoculante usado.';
        else if (r.inoculacao === 'Coinoculação com produtos separados' && ino.length < 2) e.inoculantes = 'Coinoculação com produtos separados: adicione os dois (ou mais) produtos.';
        else if (r.inoculacao === 'Coinoculação com produto único' && (ino.length !== 1 || !/[+,;]| e /.test(ino[0].microrganismos))) e.inoculantes = 'Coinoculação com produto único: use um produto com dois ou mais microrganismos (ex.: Bradyrhizobium + Azospirillum).';
        for (const i of ino) {
          if (e.inoculantes) break;
          if (!i.produto) e.inoculantes = 'Escolha o inoculante.';
          else if (!(i.dose > 0)) e.inoculantes = `${i.produto}: informe a dose.`;
          else if (!UNIDADES_INOCULACAO.includes(i.unidade)) e.inoculantes = `${i.produto}: escolha a unidade da dose.`;
          else if (i.aviso) e.inoculantes = `${i.produto}: ${i.aviso}`;
          else if (i.item && i.falta) e.inoculantes = `${i.produto}: estoque insuficiente. Faltam ${textoSaldo(i.item, i.falta)}. ${i.comprar}`;
        }
      }
      for (const f of pl.fertilizantes) {
        if (e.fertilizantes) break;
        if (!f.produto) e.fertilizantes = 'Escolha o fertilizante.';
        else if (!f.item) e.fertilizantes = `${f.produto}: fertilizante sem compra em Compra X Preço › Fertilizantes.`;
        else if (!(f.dose > 0)) e.fertilizantes = `${f.produto}: informe a dose.`;
        else if (!UNIDADES_DOSE_FERTILIZANTE.includes(f.unidade)) e.fertilizantes = `${f.produto}: escolha kg/ha ou sc/ha.`;
        else if (!(f.area > 0)) e.fertilizantes = `${f.produto}: informe a área adubada.`;
        else if (f.area > n(r.area) + 1e-6) e.fertilizantes = `${f.produto}: área maior que a área semeada.`;
        else if (f.falta) e.fertilizantes = `${f.produto}: estoque insuficiente. Faltam ${textoSaldo(f.item, f.falta)}. ${f.comprar}`;
      }
      break;
    }
    case 'aplicacoes': {
      const ts = talhoesAplicacao(r);
      const vistos = new Set<string>();
      if (!ts.length) e.talhoes = 'Escolha pelo menos um talhão.';
      for (const tl of ts) {
        if (e.talhoes) break;
        const t = (db.areas ?? []).find((a) => a.id === tl.talhao);
        if (!t) e.talhoes = 'Talhão não encontrado.';
        else if (vistos.has(tl.talhao)) e.talhoes = `${t.nome} aparece duas vezes.`;
        else if (t.safra && r.safra && t.safra !== r.safra) e.talhoes = `${t.nome} é da safra ${t.safra}. Importe-o para a safra ${r.safra} em Safras.`;
        else if (tl.abrangencia === 'Área parcial' && !(tl.area > 0)) e.talhoes = `${t.nome}: informe quantos hectares foram aplicados.`;
        else if (tl.area > n(t.area) + 1e-9) e.talhoes = `${t.nome}: maior que a área do talhão (${t.area} ha).`;
        vistos.add(tl.talhao);
      }
      if (r.modoDose === 'Quantidade por tanque' && pulverizacao(r) && (!(n(r.calda) > 0) || !(n(r.tanque) > 0))) e.calda = 'Para calcular por tanque, informe a calda por hectare e a calda preparada no tanque.';
      const estoque = estoqueInsumos(db, r.id);
      const usado = new Map<string, number>(); // mesmo produto em duas linhas soma
      const ps = produtosAplicacao(r);
      if (!ps.length) e.produtos = 'Adicione pelo menos um produto.';
      for (const p of ps) {
        if (e.produtos) break;
        if (!p.produto) e.produtos = 'Informe o nome de cada produto.';
        else if (!(n(p.dose) > 0)) e.produtos = `${p.produto}: informe a dose por hectare.`;
        else if (!p.unidade) e.produtos = `${p.produto}: escolha a unidade da dose.`;
        else {
          const doProduto = estoque.filter((x) => x.unidade !== 'sementes' && lower(x.produto) === lower(p.produto));
          const b = baseInsumo(p.unidade);
          const est = doProduto.find((x) => x.unidade === b.unidade);
          if (doProduto.length && !est)
            e.produtos = `${p.produto}: comprado em ${unidadeExtenso(doProduto[0].unidade)}; use a dose em ${doProduto[0].unidade === 'L' ? 'L ou mL' : doProduto[0].unidade === 'kg' ? 'kg ou g' : unidadeExtenso(doProduto[0].unidade)}.`;
          else if (est) {
            const precisa = (usado.get(est.chave) ?? 0) + n(p.dose) * n(r.area) * b.fator;
            usado.set(est.chave, precisa);
            if (precisa > est.saldo + 1e-6) e.produtos = `${p.produto}: estoque insuficiente. Disponível ${textoSaldo(est, Math.max(0, est.saldo))}, a entrada usa ${textoSaldo(est, precisa)}.`;
          } else if (!(n(p.preco) > 0)) e.produtos = `${p.produto}: sem compra cadastrada; informe o preço ou cadastre a compra.`;
        }
      }
      if (r.proximaData && r.data && r.proximaData < r.data) e.proximaData = 'A próxima aplicação não pode ser antes desta.';
      break;
    }
    case 'rebanho':
      unique('idAnimal', 'Esse brinco já está cadastrado.');
      if (r.finalidade === 'Matriz' && r.sexo && r.sexo !== 'Fêmea') e.sexo = 'Matriz deve ser fêmea.';
      if (r.finalidade === 'Reprodutor' && r.sexo && r.sexo !== 'Macho') e.sexo = 'Reprodutor deve ser macho.';
      if (r.situacao === 'Ativo' && r.saida) e.saida = 'Animal ativo não tem data de saída.';
      break;
    case 'pesagens':
      if (others.some((x) => x.animal === r.animal && x.data === r.data))
        e.data = 'Já existe pesagem desse animal nesta data.';
      break;
    case 'crias':
      if (r.mae && r.mae === r.pai) e.pai = 'Reprodutor não pode ser a própria matriz.';
      if (r.condicao === 'Viva' && !r.id && (db.rebanho ?? []).some((a) => lower(a.idAnimal) === lower(r.cria)))
        e.cria = 'Já existe animal com essa identificação no rebanho.';
      break;
    case 'financeiro':
      if (r.status === 'Realizado' && !r.data) e.data = 'Lançamento realizado precisa da data de pagamento.';
      if (r.status === 'Pendente' && !r.vencimento) e.vencimento = 'Conta pendente precisa do vencimento.';
      break;
    case 'colheitas': {
      if (r.salvarSementes === 'Sim') {
        if (!(n(r.kgSementes) > 0)) e.kgSementes = 'Informe os kg reservados.';
        else if (n(r.kgSementes) > n(r.kg) + 1e-9) e.kgSementes = 'Maior que a produção líquida desta carga.';
        if (!has(r.cultivarSalva)) e.cultivarSalva = 'Informe a cultivar das sementes.';
        if (!(n(r.pmsSemente) > 0)) e.pmsSemente = 'Informe o PMS para converter em número de sementes.';
        if (r.safraDestino && !isValidSafra(r.safraDestino)) e.safraDestino = 'Use o formato 2026/27.';
        else if (r.safraDestino && r.safra && r.safraDestino <= r.safra) e.safraDestino = 'A semente salva é para uma safra seguinte.';
        for (const k of ['germinacao', 'pureza'] as const) if (has(r[k]) && !(n(r[k]) >= 0 && n(r[k]) <= 100)) e[k] = 'Entre 0 e 100%.';
      }
      // editar a colheita não pode deixar negativo o estoque de sementes já usado nos plantios
      if (r.id) {
        const outras = (db.colheitas ?? []).filter((x) => x.id !== r.id);
        const antes = estoqueInsumos(db);
        const depois = new Map(estoqueInsumos({ ...db, colheitas: [...outras, r] }).map((x) => [x.chave, x]));
        const neg = antes.find((a) => a.unidade === 'sementes' && a.usado > 0 && (depois.get(a.chave)?.saldo ?? -a.usado) < -1e-6 && (depois.get(a.chave)?.saldo ?? -a.usado) < a.saldo - 1e-6);
        if (neg) e.kgSementes = `As sementes de ${neg.produto} já foram usadas em plantios; o estoque ficaria negativo.`;
      }
      const bruto = n(r.bruto);
      const kg = n(r.kg);
      if (has(r.bruto) && bruto < kg) e.bruto = 'Peso bruto não pode ser menor que o líquido.';
      if (has(r.bruto) && n(r.umidadeKg) + n(r.impurezaKg) > bruto - kg + 1e-9)
        e.umidadeKg = 'Descontos maiores que a diferença entre bruto e líquido.';
      if (has(r.nota) && others.some((x) => lower(x.nota) === lower(r.nota) && lower(x.destino) === lower(r.destino) && x.safra === r.safra))
        e.nota = 'Nota/romaneio já lançado para esse destino e safra.';
      break;
    }
  }
  if (section === 'inventarios' && r.situacao === 'Confirmado') {
    const sem = listaJSON(r.itens).find((i) => i.contado === 'Sim' && Math.abs(Number(i.diferenca)) > 1e-6 && !has(i.justificativa));
    if (sem) e.itens = `Justifique a diferença de ${sem.produto} antes de confirmar.`;
    if (!listaJSON(r.itens).some((i) => i.contado === 'Sim')) e.itens = 'Conte pelo menos um produto antes de confirmar.';
  }
  return e;
}

/**
 * A compra não pode ficar menor do que o que já foi usado em plantios e aplicações.
 * `novo` = registro depois da alteração (null = exclusão). Devolve a mensagem de erro ou null.
 */
export function conferirEstoqueCompra(db: Db, id: string | undefined, novo: Rec | null): string | null {
  const outras = (db.precos ?? []).filter((x) => !id || x.id !== id);
  const antes = new Map(estoqueInsumos(db).map((x) => [x.chave, x]));
  const depois = new Map(estoqueInsumos({ ...db, precos: novo ? [...outras, novo] : outras }).map((x) => [x.chave, x]));
  for (const [chave, a] of antes) {
    if (!(a.usado > 0)) continue;
    const saldo = depois.get(chave)?.saldo ?? -a.usado;
    if (saldo < -1e-6 && saldo < a.saldo - 1e-6)
      return `${a.produto}: já foram usados ${textoSaldo(a, a.usado)} em plantios ou aplicações; o estoque ficaria negativo. Ajuste esses registros primeiro.`;
  }
  return null;
}

/** Registros que apontam para (section, id) — impedem a exclusão. */
export function referencesTo(section: string, id: string, db: Db): { section: string; count: number }[] {
  const out: { section: string; count: number }[] = [];
  for (const s of Object.values(SECTIONS)) {
    const fields = s.fields.filter((f) => REF_TARGET[f.type] === section).map((f) => f.name);
    if (!fields.length) continue;
    const count = (db[s.key] ?? []).filter((r) => r.id !== id && fields.some((k) => r[k] === id)).length;
    if (count) out.push({ section: s.key, count });
  }
  return out;
}
