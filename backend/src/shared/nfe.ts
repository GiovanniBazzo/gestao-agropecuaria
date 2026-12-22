// Leitura do XML da NF-e (modelo 55) para importar compras de insumos. Sem dependências: funciona no navegador e no servidor.
import { round } from './calc.ts';

export interface ItemNota {
  numero: number;
  codigo: string;
  descricao: string;
  ncm: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorProdutos: number;
  desconto: number;
  /** Frete, seguro, outras despesas, IPI e ICMS-ST do item: entram no custo do produto. */
  outros: number;
  lote: string;
  validade: string;
}
export interface NotaFiscal {
  chave: string;
  numero: string;
  serie: string;
  emissao: string; // AAAA-MM-DD
  emitente: string;
  cnpj: string;
  valorProdutos: number;
  desconto: number;
  frete: number;
  seguro: number;
  outrasDespesas: number;
  ipi: number;
  st: number;
  valorTotal: number;
  vencimentos: { data: string; valor: number }[];
  itens: ItemNota[];
}

const tagRe = (nome: string) => new RegExp(`<(?:[\\w-]+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${nome}>`, 'g');
const desescapar = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&');
/** Conteúdo de todas as ocorrências da tag (com ou sem prefixo de namespace). */
const blocos = (xml: string, nome: string) => [...xml.matchAll(tagRe(nome))].map((m) => m[1]);
/** Texto da primeira ocorrência da tag. */
const tag = (xml: string, nome: string) => desescapar((blocos(xml, nome)[0] ?? '').trim());
const num = (xml: string, nome: string) => {
  const v = Number(tag(xml, nome));
  return Number.isFinite(v) ? v : 0;
};

/** Lê uma NF-e (nfeProc ou NFe). Lança erro com mensagem amigável quando o arquivo não é uma NF-e. */
export function lerNfe(xml: string): NotaFiscal {
  const texto = String(xml ?? '').replace(/^﻿/, '');
  const inf = /<(?:[\w-]+:)?infNFe\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?infNFe>/.exec(texto);
  if (!inf) throw new Error('O arquivo não é o XML de uma NF-e (modelo 55).');
  const corpo = inf[2];
  const id = /Id\s*=\s*"([^"]*)"/.exec(inf[1])?.[1] ?? '';
  let chave = id.replace(/^NFe/i, '');
  if (!/^\d{44}$/.test(chave)) chave = tag(texto, 'chNFe');
  if (!/^\d{44}$/.test(chave)) throw new Error('Chave de acesso da NF-e não encontrada no XML.');
  const ide = blocos(corpo, 'ide')[0] ?? '';
  const emit = blocos(corpo, 'emit')[0] ?? '';
  const tot = blocos(corpo, 'ICMSTot')[0] ?? '';
  const emissao = (tag(ide, 'dhEmi') || tag(ide, 'dEmi')).slice(0, 10);
  const itens: ItemNota[] = [...corpo.matchAll(/<(?:[\w-]+:)?det\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?det>/g)].map((m, k) => {
    const det = m[2];
    const prod = blocos(det, 'prod')[0] ?? '';
    const imposto = blocos(det, 'imposto')[0] ?? '';
    const rastro = blocos(prod, 'rastro')[0] ?? '';
    const ipi = num(blocos(imposto, 'IPI')[0] ?? '', 'vIPI');
    const st = num(blocos(imposto, 'ICMS')[0] ?? '', 'vICMSST');
    return {
      numero: Number(/nItem\s*=\s*"(\d+)"/.exec(m[1])?.[1] ?? k + 1),
      codigo: tag(prod, 'cProd'),
      descricao: tag(prod, 'xProd'),
      ncm: tag(prod, 'NCM'),
      cfop: tag(prod, 'CFOP'),
      unidade: tag(prod, 'uCom').toUpperCase(),
      quantidade: num(prod, 'qCom'),
      valorUnitario: num(prod, 'vUnCom'),
      valorProdutos: num(prod, 'vProd'),
      desconto: num(prod, 'vDesc'),
      outros: round(num(prod, 'vFrete') + num(prod, 'vSeg') + num(prod, 'vOutro') + ipi + st, 2),
      lote: tag(rastro, 'nLote'),
      validade: tag(rastro, 'dVal').slice(0, 10),
    };
  });
  if (!itens.length) throw new Error('A nota não tem produtos.');
  return {
    chave,
    numero: tag(ide, 'nNF'),
    serie: tag(ide, 'serie'),
    emissao,
    emitente: tag(emit, 'xNome'),
    cnpj: tag(emit, 'CNPJ') || tag(emit, 'CPF'),
    valorProdutos: num(tot, 'vProd'),
    desconto: num(tot, 'vDesc'),
    frete: num(tot, 'vFrete'),
    seguro: num(tot, 'vSeg'),
    outrasDespesas: num(tot, 'vOutro'),
    ipi: num(tot, 'vIPI'),
    st: num(tot, 'vST'),
    valorTotal: num(tot, 'vNF'),
    vencimentos: blocos(blocos(corpo, 'cobr')[0] ?? '', 'dup').map((d) => ({ data: tag(d, 'dVenc'), valor: num(d, 'vDup') })),
    itens,
  };
}

/** 12.345.678/0001-90 */
export const formatarCnpj = (c: string) => {
  const d = c.replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return c;
};
/** Chave em blocos de 4 dígitos, como no DANFE. */
export const formatarChave = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ');

export const IGNORAR_ITEM = 'Não importar';
/** Categoria de compra provável do item, pelo NCM e pela descrição. Vazio quando não é insumo agrícola. */
export function categoriaDoItem(i: Pick<ItemNota, 'ncm' | 'descricao'>): string {
  const ncm = i.ncm.replace(/\D/g, '');
  const d = textoComparavel(i.descricao);
  if (/inocul|bradyrhiz|azospiril|rhizobium/.test(d)) return 'Inoculantes';
  if (/semente|cultivar/.test(d) || /^(1201|1005|1001|1003|1004|1007|1008|0713|1209)/.test(ncm)) return 'Sementes';
  if (/adjuv|oleo mineral|oleo vegetal|espalhante|antideriva|redutor de espuma|antiespumante|condicionador de agua|corretor de ph|umectante|penetrante/.test(d)) return 'Adjuvantes';
  if (/biofertiliz|bioestimul/.test(d)) return 'Fertilizantes';
  if (/^3808/.test(ncm) || /herbic|fungic|insetic|acaric|nematic|beauveria|metarhizium|trichoderma|bacillus|thuringiensis|baculovirus|biologic/.test(d)) return 'Defensivos agrícolas';
  if (/^(31|2510|2521|2522|2834|2835|2836|3824)/.test(ncm) || /fertiliz|adubo|ureia|calcario|gesso|cloreto de potassio|superfosfato|\bmap\b|npk|foliar/.test(d)) return 'Fertilizantes';
  return '';
}
/** Classificação provável do defensivo (NCM 3808.91 inseticida, .92 fungicida, .93 herbicida). */
export function classificacaoDoItem(i: Pick<ItemNota, 'ncm' | 'descricao'>): string {
  const ncm = i.ncm.replace(/\D/g, '');
  const d = textoComparavel(i.descricao);
  if (/adjuv|oleo|espalhante/.test(d)) return 'Adjuvantes';
  // defensivos biológicos: pelo agente de controle (antes da NCM, que é a mesma dos químicos)
  if (/bionemat|purpureocillium|paecilomyces|pochonia/.test(d)) return 'Bionematicidas';
  if (/bioinset|beauveria|metarhizium|thuringiensis|baculovirus|cordyceps|isaria/.test(d)) return 'Bioinseticidas';
  if (/biofung|trichoderma|bacillus subtilis|bacillus amyloliquefaciens|bacillus velezensis|bacillus pumilus/.test(d)) return 'Biofungicidas';
  if (/bioacar/.test(d)) return 'Bioacaricidas';
  if (/bioherb/.test(d)) return 'Bioherbicidas';
  if (/biologic|bacillus|streptomyces|pseudomonas/.test(d)) return 'Outros agentes biológicos';
  if (/^380891/.test(ncm) || /insetic/.test(d)) return 'Inseticidas';
  if (/^380892/.test(ncm) || /fungic/.test(d)) return 'Fungicidas';
  if (/^380893/.test(ncm) || /herbic/.test(d)) return 'Herbicidas';
  if (/acaric/.test(d)) return 'Acaricidas';
  if (/nematic/.test(d)) return 'Nematicidas';
  return '';
}
/** Unidade comercial da nota convertida para as unidades do sistema. Vazio quando é embalagem (galão, caixa…). */
export function unidadeDoItem(u: string, categoria: string): string {
  const x = u.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (/^(L|LT|LTS|LITRO|LITROS)$/.test(x)) return 'L';
  if (/^(ML)$/.test(x)) return 'mL';
  if (/^(KG|KGS|KILO|QUILO)$/.test(x)) return 'kg';
  if (/^(G|GR|GRAMA)$/.test(x)) return 'g';
  if (/^(T|TON|TONELADA|TN)$/.test(x)) return 't';
  if (/^(SC|SACO|SACA|SCS)$/.test(x)) return categoria === 'Defensivos agrícolas' || categoria === 'Inoculantes' || categoria === 'Adjuvantes' ? '' : 'sc';
  if (/^(BB|BAG|BIGBAG)$/.test(x)) return categoria === 'Sementes' || categoria === 'Fertilizantes' ? 'big bag' : '';
  if (/^(DOSE|DOSES|DS)$/.test(x)) return 'dose';
  if (/^(UN|UND|UNID|PC|PCT)$/.test(x) && (categoria === 'Defensivos agrícolas' || categoria === 'Adjuvantes')) return 'un';
  return '';
}

/** Texto sem acentos, minúsculo e com espaços simples, para comparar nomes. */
export const textoComparavel = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/**
 * Produto já cadastrado que corresponde à descrição da nota: todas as palavras do nome aparecem na descrição
 * ("Fox Xpro" em "FOX XPRO 5L BAYER"). O nome mais longo vence. Vazio quando nenhum serve.
 */
export function produtoCorrespondente(descricao: string, produtos: string[]): string {
  const d = ` ${textoComparavel(descricao)} `;
  // o mesmo produto em outra embalagem: compara só o nome comercial (sem "EMB. 5 L", "20L"…)
  const nome = textoComparavel(nomeComercial(descricao));
  const igual = produtos.find((p) => textoComparavel(nomeComercial(p)) === nome);
  if (igual) return igual;
  let melhor = '';
  let tam = 0;
  for (const p of produtos) {
    const palavras = textoComparavel(nomeComercial(p) || p).split(' ').filter(Boolean);
    if (!palavras.length) continue;
    if (palavras.every((w) => d.includes(` ${w} `)) && textoComparavel(p).length > tam) {
      melhor = p;
      tam = textoComparavel(p).length;
    }
  }
  return melhor;
}

/** Fertilizante sólido, líquido ou foliar, pela descrição e pela unidade da nota. */
export function tipoFertilizanteDoItem(i: Pick<ItemNota, 'descricao' | 'unidade'>): string {
  const d = textoComparavel(i.descricao);
  if (/foliar/.test(d)) return 'Fertilizantes foliares';
  const u = i.unidade.toUpperCase().replace(/[^A-Z]/g, '');
  if (/liquid|fluid|suspensao|solucao/.test(d) || /^(L|LT|LTS|ML|GL|GAL|BD|BOMB)$/.test(u) || /\d\s*(l|lt|lts|litros?)\b/.test(d)) return 'Fertilizantes líquidos';
  return 'Fertilizantes sólidos';
}
/** Tamanho da embalagem escrito na descrição ("FOX XPRO 5L" → 5 L; "KCL SC 50KG" → 50 kg). */
export function embalagemDaDescricao(d: string): { unidade: string; tam: string } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(L|LT|LTS|LITROS?|KG|KGS|ML|G|GR)\b/i.exec(d);
  if (!m) return null;
  const u = m[2].toUpperCase();
  return { unidade: /^L/.test(u) ? 'L' : /^KG/.test(u) ? 'kg' : u === 'ML' ? 'mL' : 'g', tam: m[1].replace(',', '.') };
}

const UN_EMB = '(?:L|LT|LTS|LITROS?|KG|KGS|QUILOS?|ML|G|GR|GRAMAS?)';
const NUM_EMB = '\\d+(?:[.,]\\d+)?';
/** Tamanho com unidade que não é concentração ("5 L", "20KG"; não "480 g/L" nem "10%"). */
const TAM_EMB = `${NUM_EMB}\\s*${UN_EMB}\\b(?!\\s*[/%])`;
const RECIPIENTE = '(?:EMB(?:ALAGEM)?\\.?|GL|GAL(?:AO|ÃO)?|BD|BOMB(?:ONA)?|BB|BALDE|FR|FRASCO|CX|CAIXA|SC|SACO|PCT|PACOTE|TB|TAMBOR|C\\/|COM)';
/**
 * Nome comercial do produto, sem a embalagem: "ABSOLUTO FIX (EMB. 20 L)" → "ABSOLUTO FIX", "DIMIBOR (EMB. 5L)" → "DIMIBOR",
 * "FOX XPRO 5LT" → "FOX XPRO". Formulação e concentração ficam (EC, SC, WG, SL, "480 g/L", "10%").
 */
export function nomeComercial(descricao: string): string {
  let s = ` ${descricao} `;
  // parênteses ou colchetes que só falam da embalagem
  s = s.replace(new RegExp(`[(\\[]\\s*(?:${RECIPIENTE}\\s*(?:DE\\s*)?)?${TAM_EMB}\\s*(?:${RECIPIENTE})?\\s*[)\\]]`, 'gi'), ' ');
  // "EMB. 5 L", "GL 20L", "SC 25 KG", "C/ 20L"
  s = s.replace(new RegExp(`(^|\\s|[-,/])${RECIPIENTE}\\s*(?:DE\\s*)?${TAM_EMB}`, 'gi'), ' ');
  // "5 LT", "20 KG" soltos no nome
  s = s.replace(new RegExp(`(^|\\s|[-,])${TAM_EMB}(?=\\s|$|[-,)])`, 'gi'), ' ');
  s = s.replace(/[(\[]\s*[)\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–,.;:/]+|[\s\-–,.;:/]+$/g, '').trim();
  return s || descricao.trim();
}
/** Funções prováveis do adjuvante pela descrição. */
export function funcoesDoItem(descricao: string): string[] {
  const d = textoComparavel(descricao);
  const f: string[] = [];
  if (/antideriva|anti deriva/.test(d)) f.push('Antideriva');
  if (/corretor de ph|redutor de ph|\bph\b/.test(d)) f.push('Corretor de pH');
  if (/oleo mineral/.test(d)) f.push('Óleo mineral');
  if (/metilad/.test(d)) f.push('Óleo vegetal metilado');
  else if (/oleo vegetal/.test(d)) f.push('Óleo vegetal');
  if (/espalhante|adesivo/.test(d)) f.push('Espalhante adesivo');
  if (/espuma/.test(d)) f.push('Redutor de espuma');
  if (/condicionador/.test(d)) f.push('Condicionador de água');
  if (/umectante/.test(d)) f.push('Umectante');
  if (/penetrante/.test(d)) f.push('Penetrante');
  if (/multifuncional/.test(d)) f.push('Multifuncional');
  return f;
}
