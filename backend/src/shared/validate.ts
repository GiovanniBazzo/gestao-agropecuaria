// Validação e normalização de registros — roda no navegador (feedback imediato)
// e na API (fonte de verdade).
import { SECTIONS, REF_TARGET, MICRONUTRIENTES, LEGADO_PLANTIO, UNIDADES_DOSE_FERTILIZANTE, UNIDADES_TRATAMENTO, unidadesDaCategoria, type Rec } from './sections.ts';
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
  areaDoMapa,
  parseGeoField,
  itensCompra,
  microsDe,
  precoInsumo,
  doseAplicacao,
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
  type ItemCompra,
} from './calc.ts';

export type Errors = Record<string, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const lower = (s?: string) => (s ?? '').trim().toLocaleLowerCase('pt-BR');
const dec = (v: unknown) => String(v ?? '').replace(',', '.').trim();
const pctMicros = (v: unknown) =>
  (Array.isArray(v) ? v : [])
    .filter((m) => m && MICRONUTRIENTES.includes(m.nome))
    .map((m) => ({ nome: String(m.nome), pct: dec(m.pct) }));

/** Limpa um produto da compra conforme a categoria (sementes: embalagem e PMS; fertilizantes: embalagem e composição). */
function limparItem(i: ItemCompra, categoria: string): ItemCompra {
  const quantidade = dec(i.quantidade);
  const preco = dec(i.preco);
  const out: ItemCompra = { produto: String(i.produto ?? '').trim(), quantidade, unidade: String(i.unidade ?? '').trim(), preco, total: String(round(n(quantidade) * n(preco), 2)) };
  if (categoria === 'Sementes') {
    if (has(i.pms)) out.pms = dec(i.pms);
    const emb = dec(i.sementesEmb) || String(sementesPorEmbalagemPadrao(out.unidade, out.pms) || '');
    if (emb) out.sementesEmb = emb;
  }
  if (categoria === 'Fertilizantes') {
    if (out.unidade === 'sc' || out.unidade === 'big bag') out.kgEmb = dec(i.kgEmb) || String(kgPorEmbalagemPadrao(out.unidade));
    for (const k of ['n', 'p', 'k', 's'] as const) if (has(i[k])) out[k] = dec(i[k]);
    const micros = pctMicros(i.micros);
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
      pl.tratamentos.map((t) => opc({ produto: t.produto, dose: s(t.dose, 4), unidade: t.unidade, quantidade: s(t.quantidade, 4), unidadeBase: t.unidadeBase, preco: s(t.preco, 4), custo: s(t.custo, 2) })),
    );
  else delete r.tratamentos;
  if (pl.fertilizantes.length)
    r.fertilizantes = JSON.stringify(
      pl.fertilizantes.map((f) =>
        opc({ produto: f.produto, dose: s(f.dose, 4), unidade: f.unidade, area: s(f.area, 4), kgHa: s(f.kgHa, 4), kg: s(f.kg, 3), preco: s(f.preco, 4), custo: s(f.custo, 2) }),
      ),
    );
  else delete r.fertilizantes;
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
    if (r.abrangencia === 'Área total' && r.talhao && areaTalhao()) r.area = areaTalhao()!;
    if (!has(r.doseNum) && has(input.sacasCob)) {
      r.doseNum = String(n(input.sacasCob) * (n(input.pesoCob) || 50));
      r.unidade = 'kg';
    }
    // preço buscado em Compra X Preço; sem compra, vale o preço informado
    const p = precoInsumo(db, r.produto, r.unidade, r.safra);
    if (p !== null) {
      r.preco = String(round(p, 4));
      r.precoFonte = 'compra';
    } else delete r.precoFonte;
    const dose = doseAplicacao(r);
    if (dose && n(r.area)) r.quantidadeTotal = String(round(dose * n(r.area), 3));
    else delete r.quantidadeTotal;
    const c = custoAplicacao(r);
    if (c > 0) {
      r.custo = String(round(c, 2));
      r.custoHa = String(round(c / n(r.area), 2));
    } else {
      delete r.custo;
      delete r.custoHa;
    }
  }
  if (section === 'colheitas') {
    // a área colhida é a do talhão
    if (r.talhao && areaTalhao()) r.area = areaTalhao()!;
    if (!/trigo/i.test(r.cultura ?? '')) delete r.ph;
  }
  if (section === 'precos') {
    const cat = categoriaCompra(r);
    const itens = (has(input.itens) ? itensCompra({ itens: String(input.itens) }) : itensCompra(input))
      .map((i) => limparItem(i, cat))
      .filter((i) => i.produto || i.quantidade || i.preco);
    if (itens.length) r.itens = JSON.stringify(itens);
    else delete r.itens;
    r.valor = String(round(itens.reduce((a, i) => a + n(i.total), 0), 2));
  }
  if (section === 'areas') {
    // A área do talhão é sempre a medida no mapa: não dá para digitar nem alterar.
    const ha = areaDoMapa(r.geo);
    if (ha > 0) r.area = String(ha);
  }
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

  // Área do registro não pode passar a área do talhão.
  if (r.talhao && has(r.area) && section !== 'areas') {
    const t = (db.areas ?? []).find((a) => a.id === r.talhao);
    if (t && n(r.area) > n(t.area) + 1e-9) e.area = `Maior que a área do talhão (${t.area} ha).`;
  }

  switch (section) {
    case 'areas':
      unique('nome', 'Já existe um talhão com esse nome.');
      // Talhão novo só entra pelo arquivo KML, com o contorno desenhado.
      if (!r.id && !parseGeoField(r.geo).length) e.geo = 'Cadastre o talhão importando o arquivo KML do Google Earth.';
      break;
    case 'maquinas':
      unique('nome', 'Já existe uma máquina com essa identificação.');
      break;
    case 'precos': {
      const cat = categoriaCompra(r);
      const itens = itensCompra(r);
      if (cat === 'Sementes' && !has(r.cultura)) e.cultura = 'Informe a cultura das sementes.';
      if (!itens.length) e.itens = 'Adicione pelo menos um produto.';
      itens.forEach((i, k) => {
        if (e.itens) return;
        const qual = `Produto ${k + 1}`;
        const pct = (v?: string) => has(v) && !(n(v) >= 0 && n(v) <= 100);
        if (!i.produto) e.itens = `${qual}: informe o nome${cat === 'Sementes' ? ' da cultivar' : ''}.`;
        else if (!(n(i.quantidade) > 0)) e.itens = `${i.produto}: informe a quantidade.`;
        else if (!unidadesDaCategoria(cat).includes(i.unidade)) e.itens = `${i.produto}: escolha a unidade.`;
        else if (!(n(i.preco) > 0)) e.itens = `${i.produto}: informe o preço unitário.`;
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
        if (!t.produto) e.tratamentos = 'Escolha o produto do tratamento.';
        else if (!(t.dose > 0)) e.tratamentos = `${t.produto}: informe a dose.`;
        else if (!UNIDADES_TRATAMENTO.includes(t.unidade)) e.tratamentos = `${t.produto}: escolha a unidade da dose.`;
        else if (t.aviso) e.tratamentos = `${t.produto}: ${t.aviso}`;
        else if (!t.item) e.tratamentos = `${t.produto}: produto sem compra em Compra X Preço.`;
        else if (t.falta) e.tratamentos = `${t.produto}: estoque insuficiente. Faltam ${textoSaldo(t.item, t.falta)}. ${t.comprar}`;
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
    case 'aplicacoes':
      if (r.abrangencia === 'Área parcial' && !(n(r.area) > 0)) e.area = 'Informe quantos hectares foram aplicados.';
      if (!n(r.preco) && has(r.doseNum)) e.preco = 'Produto sem compra cadastrada: informe o preço ou cadastre a compra.';
      break;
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
