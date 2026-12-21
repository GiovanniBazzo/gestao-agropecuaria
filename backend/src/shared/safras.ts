// Tipos de safra (Verão, Safrinha, Inverno), situação de cada ciclo (ativo ou finalizado) e inventário de estoque.
import {
  baseInsumo,
  chaveInsumo,
  chaveSemente,
  culturaPadrao,
  has,
  linhasCompra,
  listaJSON,
  n,
  safraDaData,
  sementesPorEmbalagemPadrao,
  talhoesAplicacao,
  type SaldoInsumo,
} from './calc.ts';
import type { Rec } from './sections.ts';

type Db = Record<string, Rec[]>;

export const TIPOS_SAFRA = ['Verão', 'Safrinha', 'Inverno'] as const;
export type TipoSafra = (typeof TIPOS_SAFRA)[number];

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Culturas de inverno (cereais, forrageiras e coberturas de inverno). */
const INVERNO = ['trigo', 'aveia', 'cevada', 'centeio', 'triticale', 'canola', 'azevem', 'nabo', 'ervilhaca', 'tremoco', 'ervilha forrageira'];
/** Culturas que costumam ir para a segunda safra (safrinha) quando plantadas de janeiro a abril. */
const SEGUNDA = ['milho', 'sorgo', 'feijao', 'girassol', 'milheto', 'trigo mourisco', 'soja'];

/** Tipo de safra sugerido pela cultura e pela data de plantio. */
export function inferirTipoSafra(cultura?: string, data?: string): TipoSafra {
  const c = semAcento(culturaPadrao(cultura));
  if (INVERNO.some((x) => c.includes(x))) return 'Inverno';
  const mes = Number((data ?? '').slice(5, 7));
  if (mes >= 1 && mes <= 4 && SEGUNDA.some((x) => c.includes(x))) return 'Safrinha';
  return 'Verão';
}

const tipoValido = (t?: string): TipoSafra | '' => ((TIPOS_SAFRA as readonly string[]).includes(t ?? '') ? (t as TipoSafra) : '');
const mesmaCultura = (a?: string, b?: string) => semAcento(culturaPadrao(a)) === semAcento(culturaPadrao(b));

/** Tipo de safra de um plantio: o escolhido no cadastro ou o sugerido pela cultura e data. */
export const tipoDoPlantio = (p: Rec): TipoSafra => tipoValido(p.tipoSafra) || inferirTipoSafra(p.cultura, p.data);

/**
 * Tipo de safra de qualquer registro ligado a talhão e cultura (aplicação, colheita, custo):
 * o do plantio da mesma cultura no talhão e na safra (o mais recente antes da data do registro).
 * Sem plantio, o tipo sugerido pela cultura.
 */
export function tipoDoRegistro(section: string, r: Rec, db: Db): TipoSafra | '' {
  if (section === 'plantios') return tipoDoPlantio(r);
  if (tipoValido(r.tipoSafra)) return r.tipoSafra as TipoSafra;
  if (!has(r.cultura)) return '';
  const safra = r.safra || safraDaData(r.data);
  const talhoes = new Set(section === 'aplicacoes' ? talhoesAplicacao(r).map((t) => t.talhao) : [r.talhao]);
  const pl = (db.plantios ?? [])
    .filter((p) => (p.safra || safraDaData(p.data)) === safra && talhoes.has(p.talhao) && mesmaCultura(p.cultura, r.cultura))
    .sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''));
  if (!pl.length) return inferirTipoSafra(r.cultura, r.data);
  const antes = pl.filter((p) => !r.data || (p.data ?? '') <= r.data);
  return tipoDoPlantio(antes.at(-1) ?? pl[0]);
}

/** Seções em que o filtro por tipo de safra se aplica. */
export const SECOES_TIPO_SAFRA = ['plantios', 'aplicacoes', 'colheitas', 'custos'];

// ---------------- Ciclos (safra + tipo) ----------------
export interface EstadoCiclo {
  status: 'ativa' | 'finalizada';
  finalizadaEm?: string;
  reabertaEm?: string;
  /** Situação do estoque no encerramento. */
  estoque?: 'conferido' | 'nao_conferido';
  conferidoEm?: string;
  inventario?: string; // id do inventário que conferiu
}
export interface CiclosSafra {
  tipos: TipoSafra[];
  estado: Partial<Record<TipoSafra, EstadoCiclo>>;
}
/** Ciclos salvos na propriedade (propriedade.ciclos), por safra. */
export type CiclosPropriedade = Record<string, CiclosSafra>;

/** Ciclos de uma safra: os cadastrados ou, nas safras antigas, os tipos encontrados nos plantios (no mínimo Verão). */
export function ciclosDaSafra(salvos: CiclosPropriedade | undefined, safra: string, db: Db): CiclosSafra {
  const s = salvos?.[safra];
  const dosPlantios = new Set((db.plantios ?? []).filter((p) => (p.safra || safraDaData(p.data)) === safra).map(tipoDoPlantio));
  const tipos = TIPOS_SAFRA.filter((t) => s?.tipos?.includes(t) || dosPlantios.has(t) || (!s?.tipos?.length && t === 'Verão'));
  return { tipos, estado: s?.estado ?? {} };
}
export const cicloFinalizado = (salvos: CiclosPropriedade | undefined, safra: string, tipo: string) => salvos?.[safra]?.estado?.[tipo as TipoSafra]?.status === 'finalizada';

/** Ciclos finalizados sem conferência de estoque (aviso na visão geral e nas notificações). */
export function inventariosPendentes(salvos: CiclosPropriedade | undefined): { safra: string; tipo: TipoSafra; finalizadaEm?: string }[] {
  const out: { safra: string; tipo: TipoSafra; finalizadaEm?: string }[] = [];
  for (const [safra, c] of Object.entries(salvos ?? {}))
    for (const t of TIPOS_SAFRA) {
      const e = c.estado?.[t];
      if (e?.status === 'finalizada' && e.estoque !== 'conferido') out.push({ safra, tipo: t, finalizadaEm: e.finalizadaEm });
    }
  return out.sort((a, b) => a.safra.localeCompare(b.safra));
}

// ---------------- Inventário de estoque ----------------
export interface EmbalagemInsumo {
  rotulo: string; // "Galão de 20 L", "Saca de 50 kg"
  fator: number; // quanto uma embalagem vale na unidade de controle
}
/** Tamanhos de embalagem já comprados de cada produto (para contar embalagens fechadas). */
export function embalagensDosInsumos(db: Db): Map<string, EmbalagemInsumo[]> {
  const m = new Map<string, EmbalagemInsumo[]>();
  for (const l of linhasCompra(db)) {
    if (l.tipo !== 'Compra' || !has(l.produto)) continue;
    let chave: string, fator: number, rotulo: string;
    if (l.categoria === 'Sementes') {
      fator = n(l.sementesEmb) || sementesPorEmbalagemPadrao(l.unidade, l.pms, l.cultura);
      chave = chaveSemente(l.produto);
      rotulo = `${l.unidade === 'big bag' ? 'Big Bag' : l.unidade === 'sc' ? 'Saca' : l.unidade || 'Embalagem'} de ${Math.round(fator).toLocaleString('pt-BR')} sementes`;
    } else {
      const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
      fator = b.fator;
      chave = chaveInsumo(l.produto, b.unidade);
      const nome = l.unidade === 'sc' ? 'Saca' : l.unidade === 'big bag' ? 'Big Bag' : l.unidade === 'L' || l.unidade === 'mL' ? (n(l.tamEmb) > 0 ? 'Galão' : 'Litro') : n(l.tamEmb) > 0 ? 'Embalagem' : l.unidade || 'Unidade';
      rotulo = fator === 1 && !(n(l.tamEmb) > 0) && l.unidade !== 'sc' && l.unidade !== 'big bag' ? `${b.unidade} (avulso)` : `${nome} de ${fator.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${b.unidade}`;
    }
    if (!(fator > 0)) continue;
    const lista = m.get(chave) ?? [];
    if (!lista.some((e) => Math.abs(e.fator - fator) < 1e-9)) lista.push({ rotulo, fator });
    m.set(chave, lista);
  }
  return m;
}

/** Saldo do produto no fim de uma data (movimentos até ela, inclusive). */
export function saldoNaData(e: SaldoInsumo, data: string, ignorarInventario?: string) {
  return e.movimentos.reduce((s, mv) => {
    if ((mv.data ?? '') > data) return s;
    if (ignorarInventario && mv.section === 'inventarios' && mv.id === ignorarInventario) return s;
    return s + (mv.tipo === 'Entrada' ? mv.quantidade : -mv.quantidade);
  }, 0);
}

export interface ItemInventario {
  chave: string;
  produto: string;
  categoria: string;
  unidade: string; // unidade de controle
  fator: string; // tamanho da embalagem escolhida (na unidade de controle)
  fechadas: string; // embalagens fechadas na propriedade
  aberta: string; // restante das embalagens abertas (na unidade de controle; sementes em kg)
  retirar: string; // embalagens compradas e ainda não retiradas na cooperativa/revenda
  retirarAvulso: string; // quantidade a retirar fora de embalagem
  sistema: string; // saldo do sistema na data
  real: string;
  diferenca: string;
  justificativa: string;
  contado: string; // 'Sim' quando o produto foi conferido
  pms?: string;
}
export const itensInventario = (r: Rec): ItemInventario[] => listaJSON(r.itens) as unknown as ItemInventario[];

/** Estoque físico (na propriedade), a retirar e total real de um item do inventário. */
export function totaisItem(i: Partial<ItemInventario>) {
  const fator = n(i.fator) || 1;
  const abertaBase = i.unidade === 'sementes' && n(i.pms) > 0 ? (n(i.aberta) * 1e6) / n(i.pms) : n(i.aberta);
  const fisico = n(i.fechadas) * fator + abertaBase;
  const retirar = n(i.retirar) * fator + n(i.retirarAvulso);
  return { fisico, retirar, real: fisico + retirar };
}
