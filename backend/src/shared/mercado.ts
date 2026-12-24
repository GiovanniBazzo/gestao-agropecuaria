// Cotações de mercado da Visão geral: leitura das fontes gratuitas, sem valores estimados.
// - Grãos (soja, milho e trigo na Bolsa de Chicago): JSON público do Notícias Agrícolas (dados do CME Group).
// - Boi gordo no Brasil: JSON público do Notícias Agrícolas (Cepea/Esalq, Scot Consultoria, Datagro).
// - Mercado pecuário do RS: página pública de cotações do Orelhano Agronegócios.
import { mercadoCbotAberto } from './cotacoes.ts';

export const NA_BASE = 'https://www.noticiasagricolas.com.br';
export const NA_COTACOES = `${NA_BASE}/cotacoes/`;
export const NA_BOI = `${NA_BASE}/cotacoes/boi-gordo`;
export const ORELHANO = 'https://orelhano.com.br/';
export const ORELHANO_COTACOES = 'https://orelhano.com.br/index.php?exe=cotacoes';

/** "12,8475", "+17,25", "R$ 7.000,00", "0,30%" → número (null quando não há número). */
export function numeroBR(s: unknown): number | null {
  const t = String(s ?? '').replace(/[^\d,.\-+]/g, '');
  if (!/\d/.test(t)) return null;
  const v = Number(t.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}

/** Tabela do JSON do Notícias Agrícolas: colunas e linhas chegam como objetos indexados pelo código da coluna. */
export interface TabelaNA {
  titulo: string;
  slug: string;
  link: string;
  data: string;
  rodape?: string | null;
  legenda?: string | null;
  colunas: Record<string, string> | string[];
  valores: Record<string, Record<string, string>> | string[][];
}
/** Linhas da tabela como listas na ordem das colunas. */
export function linhasTabela(t: TabelaNA): { colunas: string[]; linhas: string[][] } {
  const chaves = Array.isArray(t.colunas) ? t.colunas.map((_, i) => String(i)) : Object.keys(t.colunas);
  const colunas = Array.isArray(t.colunas) ? t.colunas : chaves.map((k) => (t.colunas as Record<string, string>)[k]);
  const brutas = Array.isArray(t.valores) ? t.valores : Object.values(t.valores ?? {});
  const linhas = brutas.map((l) => (Array.isArray(l) ? l.map(String) : chaves.map((k) => String((l as Record<string, string>)[k] ?? ''))));
  return { colunas, linhas };
}
const semHtml = (s?: string | null) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** Fonte original citada no rodapé ("Fonte: CME Group" → "CME Group"). */
export const fonteOriginal = (t: TabelaNA) => semHtml(t.rodape).match(/Fonte:\s*([^.;|]+)/i)?.[1].trim() ?? '';
/** "2026-12-23 16:52:52" (horário de Brasília) → instante. */
export const instanteNA = (data: string) => new Date(data.replace(' ', 'T') + '-03:00');

// ---------------------------------------------------------------- grãos (Chicago)
export const GRAOS_CBOT = [
  { chave: 'soja', nome: 'Soja', simbolo: 'ZS', tabela: 'soja/soja-bolsa-de-chicago-cme-group', investing: 'https://br.investing.com/commodities/us-soybeans' },
  { chave: 'milho', nome: 'Milho', simbolo: 'ZC', tabela: 'milho/milho-bolsa-de-chicago-cme-group', investing: 'https://br.investing.com/commodities/us-corn' },
  { chave: 'trigo', nome: 'Trigo', simbolo: 'ZW', tabela: 'trigo/trigo-bolsa-de-chicago-cme-group', investing: 'https://br.investing.com/commodities/us-wheat' },
] as const;
export type ChaveGrao = (typeof GRAOS_CBOT)[number]['chave'];

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "Janeiro/27" → "2027-01". */
export function vencimentoMes(contrato: string): string {
  const m = /^\s*([a-zç]+)\s*\/\s*(\d{2,4})/i.exec(contrato);
  if (!m) return '';
  const mes = MESES.indexOf(m[1].toLowerCase()) + 1;
  if (!mes) return '';
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

export interface ContratoGrao {
  contrato: string;
  vencimento: string;
  /** US¢ por bushel. */
  preco: number;
  /** US¢ por bushel. */
  variacao: number | null;
  variacaoPct: number | null;
}
export interface CotacaoGrao extends ContratoGrao {
  chave: ChaveGrao;
  nome: string;
  simbolo: string;
  /** Horário da tabela na fonte (Brasília), "AAAA-MM-DD HH:MM:SS". */
  data: string;
  /** Registrada com o pregão aberto (intradiária) ou depois dele (fechamento). */
  tipo: 'intradiaria' | 'fechamento';
  fonteOriginal: string;
  link: string;
  investing: string;
  /** Demais vencimentos publicados. */
  contratos: ContratoGrao[];
}
/** Lê a tabela de Chicago de uma commodity: o primeiro vencimento é o contrato de referência. Preço em US¢/bushel. */
export function lerGraoNA(tabelas: TabelaNA[], chave: ChaveGrao): CotacaoGrao | null {
  const g = GRAOS_CBOT.find((x) => x.chave === chave)!;
  const t = tabelas.find((x) => x.slug === g.tabela);
  if (!t) return null;
  const { colunas, linhas } = linhasTabela(t);
  const i = (re: RegExp) => colunas.findIndex((c) => re.test(c));
  const [ic, ip, iv, ipct] = [i(/contrato|m[eê]s/i), i(/fechamento|us\$/i), i(/cents/i), i(/%/)];
  if (ic < 0 || ip < 0) return null;
  const contratos: ContratoGrao[] = linhas
    .map((l) => {
      const dolares = numeroBR(l[ip]);
      if (dolares === null || dolares <= 0) return null;
      return {
        contrato: l[ic].trim(),
        vencimento: vencimentoMes(l[ic]),
        preco: Math.round(dolares * 100 * 100) / 100,
        variacao: iv >= 0 ? numeroBR(l[iv]) : null,
        variacaoPct: ipct >= 0 ? numeroBR(l[ipct]) : null,
      };
    })
    .filter((x): x is ContratoGrao => !!x);
  if (!contratos.length) return null;
  return {
    ...contratos[0],
    chave,
    nome: g.nome,
    simbolo: g.simbolo,
    data: t.data,
    tipo: mercadoCbotAberto(instanteNA(t.data)) ? 'intradiaria' : 'fechamento',
    fonteOriginal: fonteOriginal(t) || 'CME Group',
    link: t.link,
    investing: g.investing,
    contratos,
  };
}

// ---------------------------------------------------------------- boi gordo — Brasil
export const UFS: Record<string, string> = {
  Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceará: 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', Goiás: 'GO',
  Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR', Pernambuco: 'PE',
  Piauí: 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO', Roraima: 'RR', 'Santa Catarina': 'SC',
  'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO',
};
const SIGLAS = new Set(Object.values(UFS));
/** "SP Barretos" → SP/Barretos; "Alagoas" → AL; "SC" → SC. */
export function ufDaPraca(praca: string): { uf: string; local: string } {
  const p = praca.replace(/\*+/g, '').trim();
  const m = /^([A-Z]{2})\b\s*(.*)$/.exec(p);
  if (m && SIGLAS.has(m[1])) return { uf: m[1], local: m[2].trim() || m[1] };
  const nome = Object.keys(UFS).find((n) => n.toLowerCase() === p.toLowerCase());
  return nome ? { uf: UFS[nome], local: nome } : { uf: '', local: p };
}

export interface PracaBoi {
  uf: string;
  praca: string;
  unidade: 'R$/@' | 'R$/kg';
  vista: number | null;
  prazo: number | null;
  vaca: number | null;
}
export interface EstadoBoi {
  uf: string;
  estado: string;
  boi: number | null;
  boiVar: number | null;
  vaca: number | null;
  vacaVar: number | null;
  novilha: number | null;
  novilhaVar: number | null;
}
export interface Indicador {
  data: string;
  valor: number | null;
  variacaoPct: number | null;
}
export interface BoiBrasil {
  cepea: { vista: Indicador | null; prazo: Indicador | null; publicado: string; fonte: string; link: string } | null;
  pracas: { linhas: PracaBoi[]; data: string; fonte: string; nota: string; link: string } | null;
  estados: { linhas: EstadoBoi[]; data: string; fonte: string; link: string } | null;
}
/** "23/12/2026" → "2026-12-23". */
const dataBR = (s: string) => {
  const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
};
function indicadorDe(t?: TabelaNA): Indicador | null {
  if (!t) return null;
  const { linhas } = linhasTabela(t);
  const l = linhas[0];
  if (!l) return null;
  return { data: dataBR(l[0]) || t.data.slice(0, 10), valor: numeroBR(l[1]), variacaoPct: numeroBR(l[2]) };
}
export function lerBoiNA(tabelas: TabelaNA[]): BoiBrasil {
  const por = (slug: string) => tabelas.find((t) => t.slug.toLowerCase() === slug.toLowerCase());
  const tVista = por('boi-gordo/boi-gordo-indicador-esalq-bmf');
  const tPrazo = por('boi-gordo/boi-gordo-media-sp-a-prazo');
  const tScot = por('boi-gordo/boi-gordo-scot-consultoria');
  const [tBoi, tVaca, tNovilha] = ['boi-gordo/indicador-do-boi', 'boi-gordo/indicador-da-vaca', 'boi-gordo/indicador-da-novilha'].map(por);

  const pracas = tScot
    ? linhasTabela(tScot).linhas.map((l): PracaBoi => {
        const { uf, local } = ufDaPraca(l[0]);
        const kg = /\(kg\)/i.test(l[0]);
        return { uf, praca: local.replace(/\(kg\)/i, '').trim(), unidade: kg ? 'R$/kg' : 'R$/@', vista: numeroBR(l[1]), prazo: numeroBR(l[2]), vaca: numeroBR(l[3]) };
      })
    : [];
  const estados = new Map<string, EstadoBoi>();
  const juntar = (t: TabelaNA | undefined, campo: 'boi' | 'vaca' | 'novilha') => {
    if (!t) return;
    for (const l of linhasTabela(t).linhas) {
      const { uf, local } = ufDaPraca(l[0]);
      if (!uf) continue;
      const e = estados.get(uf) ?? { uf, estado: local, boi: null, boiVar: null, vaca: null, vacaVar: null, novilha: null, novilhaVar: null };
      e[campo] = numeroBR(l[1]);
      e[`${campo}Var`] = numeroBR(l[2]);
      estados.set(uf, e);
    }
  };
  juntar(tBoi, 'boi');
  juntar(tVaca, 'vaca');
  juntar(tNovilha, 'novilha');
  const vista = indicadorDe(tVista);
  return {
    cepea: vista ? { vista, prazo: indicadorDe(tPrazo), publicado: tVista!.data, fonte: fonteOriginal(tVista!) || 'Cepea/Esalq', link: tVista!.link } : null,
    pracas: tScot && pracas.length ? { linhas: pracas, data: tScot.data, fonte: fonteOriginal(tScot) || 'Scot Consultoria', nota: semHtml(tScot.legenda), link: tScot.link } : null,
    estados: estados.size ? { linhas: [...estados.values()].sort((a, b) => a.estado.localeCompare(b.estado, 'pt-BR')), data: [tBoi, tVaca, tNovilha].map((t) => t?.data ?? '').sort().pop()!, fonte: fonteOriginal(tBoi ?? tVaca!) || 'Datagro', link: (tBoi ?? tVaca!).link } : null,
  };
}

// ---------------------------------------------------------------- mercado pecuário do RS (Orelhano)
export interface ItemPecuario {
  animal: string;
  categoria: string;
  preco: number;
  /** Como o valor é comercializado. */
  unidade: 'R$/kg vivo' | 'R$/kg carcaça' | 'R$/kg' | 'R$/cabeça';
  prazo: string;
}
export interface GrupoPecuario {
  titulo: string;
  /** Observações da tabela (desconto à vista, condições). */
  nota: string;
  /** Desconto para pagamento à vista (%), quando publicado. */
  descontoVista: number | null;
  atualizado: string;
  itens: ItemPecuario[];
}
export interface MercadoRS {
  grupos: GrupoPecuario[];
  /** Data da publicação mais recente (AAAA-MM-DD). */
  atualizado: string;
  arrendamento: string;
}
const texto = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, ' · ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&aacute;/g, 'á')
    .replace(/&atilde;/g, 'ã')
    .replace(/&ccedil;/g, 'ç')
    .replace(/&eacute;/g, 'é')
    .replace(/&ecirc;/g, 'ê')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
/** Unidade pela categoria: kg vivo, kg de carcaça, por cabeça (matrizes) ou por kg (reposição). */
export function unidadePecuaria(animal: string, categoria: string, preco: number): ItemPecuario['unidade'] {
  const c = `${animal} ${categoria}`.toLowerCase();
  if (/carca/.test(c)) return 'R$/kg carcaça';
  if (/kg\s*vivo/.test(c)) return 'R$/kg vivo';
  if (/cria|prenh|cabe/.test(c) || preco >= 500) return 'R$/cabeça';
  return 'R$/kg';
}
/** Lê as tabelas de cotação da página do Orelhano (Gado Gordo, Gado a Invernar…). */
export function lerOrelhano(html: string): MercadoRS {
  const grupos: GrupoPecuario[] = [];
  for (const tab of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const titulo = texto(/<th[^>]*colspan[^>]*>([\s\S]*?)<\/th>/i.exec(tab)?.[1] ?? '');
    const rodape = texto(/<tfoot[\s\S]*?<\/tfoot>/i.exec(tab)?.[0] ?? '');
    const corpo = /<tbody[\s\S]*?<\/tbody>/i.exec(tab)?.[0] ?? '';
    const itens: ItemPecuario[] = [];
    for (const tr of corpo.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
      const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => texto(m[1]));
      if (tds.length < 3) continue;
      const preco = numeroBR(tds[2]);
      if (preco === null || preco <= 0) continue;
      const [animal, categoria] = [tds[0], tds[1]];
      itens.push({ animal, categoria, preco, unidade: unidadePecuaria(animal, categoria, preco), prazo: (tds[3] ?? '').replace(/^Á/, 'À') });
    }
    if (!titulo || !itens.length) continue;
    const desconto = /(\d+(?:,\d+)?)\s*%\s*de desconto/i.exec(rodape);
    grupos.push({
      titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1).toLowerCase(),
      nota: rodape.replace(/\s*·?\s*Atualizado em \d{2}\/\d{2}\/\d{4}/i, '').replace(/^·\s*/, '').trim(),
      descontoVista: desconto ? numeroBR(desconto[1]) : null,
      atualizado: dataBR(/Atualizado em (\d{2}\/\d{2}\/\d{4})/i.exec(rodape)?.[1] ?? ''),
      itens,
    });
  }
  const arrendamento = /Valor de Arrendamento:\s*([\d.,]+)/i.exec(texto(html))?.[1] ?? '';
  return { grupos, atualizado: grupos.map((g) => g.atualizado).filter(Boolean).sort().pop() ?? '', arrendamento };
}
/** Chave de um item para comparar duas publicações. */
export const chaveItemPecuario = (grupo: string, i: Pick<ItemPecuario, 'animal' | 'categoria'>) => `${grupo}|${i.animal}|${i.categoria}`.toLowerCase().replace(/\s+/g, ' ').trim();
