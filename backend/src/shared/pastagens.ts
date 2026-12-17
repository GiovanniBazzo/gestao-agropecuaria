// Pastagens: talhões de uso pecuário, utilização pelos animais (lotação, período de uso) e custos de implantação e manutenção.
import { type Rec } from './sections.ts';

import { type Db, n, has, round, today, allCosts, custoTotal, animalMetrics, nomeLote, safraDaData } from './calc.ts';

/** Unidade animal: 450 kg de peso vivo. Sem peso, uma estimativa por tipo de animal. */
export const KG_UA = 450;
const UA_PADRAO: Record<string, number> = { 'Bovinos de corte': 1, 'Bovinos de leite': 1, Ovinos: 0.15, Caprinos: 0.15, Equinos: 1.25, Bubalinos: 1.2, Outros: 1 };


/** Animais ativos de um lote do rebanho: cabeças e peso médio atual. */
export function animaisDoLote(db: Db, lote?: string) {
  if (!has(lote)) return { cabecas: 0, pesoMedio: 0 };
  const ativos = (db.rebanho ?? []).filter((a) => a.situacao === 'Ativo' && nomeLote(a) === lote!.trim());
  const cab = ativos.reduce((s, a) => s + (n(a.quantidade) || 1), 0);
  const peso = ativos.reduce((s, a) => s + animalMetrics(db, a).pesoAtual * (n(a.quantidade) || 1), 0);
  return { cabecas: cab, pesoMedio: cab ? round(peso / cab, 1) : 0 };
}
const dias = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000));
/** Dias de uso: da entrada até a saída (ou até hoje, se os animais ainda estão na área). */
export const diasOcupacao = (r: Rec, hoje = today()) => (r.entrada ? dias(r.entrada, r.saida || (hoje > r.entrada ? hoje : r.entrada)) + 1 : 0);
export const naArea = (r: Rec, hoje = today()) => !!r.entrada && r.entrada <= hoje && (!r.saida || r.saida >= hoje);
/** Unidades animais da ocupação (peso informado ou estimativa pelo tipo). */
export const uaOcupacao = (r: Rec) => n(r.quantidade) * (n(r.pesoMedio) > 0 ? n(r.pesoMedio) / KG_UA : (UA_PADRAO[r.tipoAnimal ?? ''] ?? 1));

export interface ResultadoPastagem {
  safra: string;
  area: number;
  custo: number;
  custoHa: number;
  implantacao: number;
  manutencao: number;
  porCategoria: { categoria: string; valor: number }[];
  ocupacoes: Rec[];
  /** Agora: animais e UA na área. */
  animais: number;
  ua: number;
  lotacaoCabHa: number;
  lotacaoUaHa: number;
  /** Na safra: dias com animais e lotação média (UA/ha ponderada pelos dias). */
  diasUso: number;
  uaHaMedia: number;
  culturas: string[];
}
/** Pastagem de um talhão (e das cópias dele em outras safras), na safra: custos e uso pelos animais. */
export function resultadoPastagem(db: Db, ids: Set<string>, safra: string, hoje = today()): ResultadoPastagem {
  const area = Math.max(0, ...(db.areas ?? []).filter((a) => ids.has(a.id!) && (!a.safra || a.safra === safra)).map((a) => n(a.area))) || Math.max(0, ...(db.areas ?? []).filter((a) => ids.has(a.id!)).map((a) => n(a.area)));
  const custos = allCosts(db).filter((c) => ids.has(c.talhao) && c.safra === safra);
  const cats = new Map<string, number>();
  let implantacao = 0;
  for (const c of custos) {
    const v = custoTotal(c);
    cats.set(c.categoria || 'Outros', (cats.get(c.categoria || 'Outros') ?? 0) + v);
    if (c.fase === 'Plantio' && c.categoria !== 'Arrendamento') implantacao += v;
  }
  const custo = [...cats.values()].reduce((a, v) => a + v, 0);
  const ocupacoes = (db.ocupacoes ?? []).filter((o) => ids.has(o.talhao) && (o.safra || safraDaData(o.entrada)) === safra).sort((a, b) => (b.entrada ?? '').localeCompare(a.entrada ?? ''));
  const agora = ocupacoes.filter((o) => naArea(o, hoje));
  const animais = agora.reduce((a, o) => a + n(o.quantidade), 0);
  const ua = agora.reduce((a, o) => a + uaOcupacao(o), 0);
  // dias distintos com animais e UA·dia, para a lotação média no período de uso
  const diasSet = new Set<string>();
  let uaDias = 0;
  for (const o of ocupacoes) {
    const d = diasOcupacao(o, hoje);
    uaDias += uaOcupacao(o) * d;
    for (let i = 0; i < d && i < 3660; i++) diasSet.add(new Date(Date.parse(o.entrada + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10));
  }
  const diasUso = diasSet.size;
  const plantios = (db.plantios ?? []).filter((p) => ids.has(p.talhao) && p.safra === safra).map((p) => p.cultura).filter(Boolean);
  return {
    safra,
    area,
    custo,
    custoHa: area ? custo / area : 0,
    implantacao,
    manutencao: custo - implantacao - (cats.get('Arrendamento') ?? 0),
    porCategoria: [...cats].map(([categoria, valor]) => ({ categoria, valor })).sort((a, b) => b.valor - a.valor),
    ocupacoes,
    animais,
    ua,
    lotacaoCabHa: area ? animais / area : 0,
    lotacaoUaHa: area ? ua / area : 0,
    diasUso,
    uaHaMedia: area && diasUso ? uaDias / diasUso / area : 0,
    culturas: [...new Set(plantios)],
  };
}
