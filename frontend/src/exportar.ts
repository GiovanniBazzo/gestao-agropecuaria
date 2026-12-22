// Exportação de relatórios: Excel (.xlsx montado à mão, com fflate) e PDF (modelo padrão em pdf.ts).
import { strToU8, zipSync } from 'fflate';
import { fmt, fmtDate, money } from '@agro/shared';
import { comIndicador, contextoPdf, gerarPdf, nomeArquivo, type BlocoPdf } from './pdf.ts';

export type TipoColuna = 'texto' | 'numero' | 'dinheiro' | 'data';
export interface Coluna {
  titulo: string;
  tipo?: TipoColuna;
  casas?: number;
  centro?: boolean;
}
export type Celula = string | number | null | undefined;
export interface Secao {
  titulo: string;
  colunas: Coluna[];
  linhas: Celula[][];
  vazio?: string;
  /** Nível de cor por célula: 1 vermelho, 2 laranja, 3 amarelo, 4 verde-claro, 5 verde-escuro. */
  cores?: (number | null | undefined)[][];
}
export const CORES_NIVEL: Record<number, [string, string]> = { 1: ['#E74C3C', '#FFFFFF'], 2: ['#F39C12', '#1B1B1B'], 3: ['#F7DC6F', '#1B1B1B'], 4: ['#A9DFBF', '#1B1B1B'], 5: ['#1E8449', '#FFFFFF'] };

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letra = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letra(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
/** Data ISO → número de série do Excel. */
const serial = (iso: string) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;

function planilha(sec: Secao, meta?: string[]) {
  const topo = meta?.length ? meta.length + 1 : 0; // linhas de identificação + uma em branco
  const estilo: Record<TipoColuna, number> = { texto: 0, numero: 2, dinheiro: 3, data: 4 };
  // células coloridas: estilos 5–9 (texto) e 10–14 (número) com o preenchimento do nível
  const comCor = (s0: number, k: number, i: number) => {
    const nv = sec.cores?.[k]?.[i];
    if (nv) return s0 === 2 ? 9 + nv : 4 + nv;
    // colunas centralizadas (ex.: valores da análise de solo)
    if (sec.colunas[i]?.centro) return s0 === 2 ? 16 : s0 === 0 ? 15 : s0;
    return s0;
  };
  const cab = topo + 1;
  const linhas = [
    ...(meta ?? []).map((m, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr" s="${i ? 18 : 17}"><is><t xml:space="preserve">${esc(m)}</t></is></c></row>`),
    `<row r="${cab}">${sec.colunas.map((c, i) => `<c r="${letra(i)}${cab}" t="inlineStr" s="1"><is><t>${esc(c.titulo)}</t></is></c>`).join('')}</row>`,
    ...sec.linhas.map((l, k) => {
      const r = k + cab + 1;
      return `<row r="${r}">${l
        .map((v, i) => {
          const ref = `${letra(i)}${r}`;
          const tipo = sec.colunas[i]?.tipo ?? 'texto';
          if (v === null || v === undefined || v === '') return '';
          if (tipo === 'data' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return `<c r="${ref}" s="4"><v>${serial(v)}</v></c>`;
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${comCor(estilo[tipo] === 2 ? 2 : estilo[tipo], k, i)}"><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr" s="${comCor(0, k, i)}"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
        })
        .join('')}</row>`;
    }),
  ];
  const larguras = sec.colunas.map((c, i) => {
    const max = Math.max(c.titulo.length, ...sec.linhas.map((l) => String(l[i] ?? '').length));
    return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(10, max + 2))}" customWidth="1"/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${cab}" topLeftCell="A${cab + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${larguras.length ? `<cols>${larguras.join('')}</cols>` : ''}<sheetData>${linhas.join('')}</sheetData></worksheet>`;
}

/** Gera um .xlsx com uma aba por seção. */
export function gerarXlsx(secoes: Secao[], meta?: string[]): Blob {
  const nomes = new Set<string>();
  const abas = secoes.map((s) => {
    let nome = s.titulo.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Planilha';
    for (let i = 2; nomes.has(nome); i++) nome = `${nome.slice(0, 28)} ${i}`;
    nomes.add(nome);
    return nome;
  });
  const arquivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${secoes.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${abas.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${secoes.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${secoes.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    // estilos: 0 padrão, 1 cabeçalho em negrito, 2 número, 3 moeda, 4 data
    'xl/styles.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF143E2D"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF4A5A50"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${[1, 2, 3, 4, 5].map((nv) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${CORES_NIVEL[nv][0].slice(1)}"/></patternFill></fill>`).join('')}<fill><patternFill patternType="solid"><fgColor rgb="FF205740"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FFD9E0DA"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="19"><xf/><xf fontId="1" fillId="7" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="4" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="165" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>${[1, 2, 3, 4, 5].map((nv) => `<xf fillId="${nv + 1}" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`).join('')}${[1, 2, 3, 4, 5].map((nv) => `<xf numFmtId="4" fillId="${nv + 1}" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`).join('')}<xf applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="4" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf fontId="2" applyFont="1"/><xf fontId="3" applyFont="1"/></cellXfs></styleSheet>`,
    ),
  };
  secoes.forEach((s, i) => (arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(planilha(s, meta?.length ? [meta[0] + ' — ' + s.titulo, ...meta.slice(1)] : undefined))));
  const zip = zipSync(arquivos, { level: 6 });
  return new Blob([zip as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const formatar = (v: Celula, c: Coluna) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'number') return c.tipo === 'dinheiro' ? money(v) : fmt(v, c.casas ?? 2);
  if (c.tipo === 'data') return fmtDate(v);
  return v;
};

/** Converte as seções de um relatório em blocos do PDF padrão. */
export function blocosDeSecoes(secoes: Secao[]): BlocoPdf[] {
  return secoes.map((s) => ({
    tipo: 'tabela' as const,
    titulo: s.titulo,
    vazio: s.vazio,
    colunas: s.colunas.map((c) => ({ titulo: c.titulo, centro: c.centro || (!!c.tipo && c.tipo !== 'texto') })),
    linhas: s.linhas.map((l, k) =>
      s.colunas.map((c, i) => {
        const nv = s.cores?.[k]?.[i];
        const texto = String(formatar(l[i], c));
        return nv ? { texto, fundo: CORES_NIVEL[nv][0], cor: CORES_NIVEL[nv][1], centro: true } : texto;
      }),
    ),
  }));
}

/** Gera o PDF do relatório no modelo padrão Integrare e baixa o arquivo. */
export function imprimirRelatorio(titulo: string, subtitulo: string, secoes: Secao[]) {
  const ctx = contextoPdf();
  const info = subtitulo.replace(/\s*·?\s*emitido em [\d/]+/i, '').replace(/^Emitido em [\d/]+$/i, '').trim();
  void gerarPdf({ titulo: titulo.split(' — ').filter((p) => p !== ctx.propriedade).join(' — '), propriedade: ctx.propriedade, logo: ctx.logo, safra: ctx.safra, info: info ? [info] : undefined, blocos: blocosDeSecoes(secoes) });
  return true;
}

/** Baixa o Excel com a identificação da propriedade no topo de cada aba e o nome de arquivo padronizado. */
export function baixarXlsx(titulo: string, secoes: Secao[]) {
  const ctx = contextoPdf();
  const nome = titulo.split(' — ').filter((p) => p !== ctx.propriedade).join(' — ');
  const meta = [nome, [ctx.propriedade, ctx.safra ? 'Safra ' + ctx.safra : '', 'Emitido em ' + new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ')];
  void comIndicador('Gerando Excel…', () => baixar(gerarXlsx(secoes, meta), nomeArquivo(nome, 'xlsx', ctx.propriedade, ctx.safra)));
}
