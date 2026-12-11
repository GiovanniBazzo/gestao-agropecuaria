// Validação e normalização de registros — roda no navegador (feedback imediato)
// e na API (fonte de verdade).
import { SECTIONS, REF_TARGET, type Rec } from './sections.ts';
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
} from './calc.ts';

export type Errors = Record<string, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const lower = (s?: string) => (s ?? '').trim().toLocaleLowerCase('pt-BR');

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

  if (section === 'plantios') {
    const npk = parseNPK(r.fertilizante);
    if (npk) {
      r.n ??= npk.n;
      r.p ??= npk.p;
      r.k ??= npk.k;
    }
    if (/milho/i.test(r.cultura ?? '') && !r.sementesSaca) r.sementesSaca = '60000';
    if (r.sacas && !r.pesoSaca) r.pesoSaca = '50';
    const ds = doseSemente(r);
    if (ds) r.semente = String(Math.round(ds * 1000) / 1000);
    else delete r.semente;
    if (r.sacas) r.adubo = String(doseAdubo(r));
    else delete r.adubo;
  }
  if (section === 'aplicacoes') {
    if (r.abrangencia === 'Total' && r.talhao) {
      const t = (db.areas ?? []).find((a) => a.id === r.talhao);
      if (t) r.area = t.area;
    }
    if (r.tipo === 'Adubação de cobertura' && r.sacasCob && !r.pesoCob) r.pesoCob = '50';
    const c = custoAplicacao(r);
    if (c > 0) r.custo = String(Math.round(c * 100) / 100);
    else delete r.custo;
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
