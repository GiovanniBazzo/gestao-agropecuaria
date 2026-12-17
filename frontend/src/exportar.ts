// Exportação de relatórios: Excel (.xlsx montado à mão, com fflate) e PDF (janela de impressão).
import { strToU8, zipSync } from 'fflate';
import { fmt, fmtDate, money } from '@agro/shared';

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

function planilha(sec: Secao) {
  const estilo: Record<TipoColuna, number> = { texto: 0, numero: 2, dinheiro: 3, data: 4 };
  // células coloridas: estilos 5–9 (texto) e 10–14 (número) com o preenchimento do nível
  const comCor = (s0: number, k: number, i: number) => {
    const nv = sec.cores?.[k]?.[i];
    if (nv) return s0 === 2 ? 9 + nv : 4 + nv;
    // colunas centralizadas (ex.: valores da análise de solo)
    if (sec.colunas[i]?.centro) return s0 === 2 ? 16 : s0 === 0 ? 15 : s0;
    return s0;
  };
  const linhas = [
    `<row r="1">${sec.colunas.map((c, i) => `<c r="${letra(i)}1" t="inlineStr" s="1"><is><t>${esc(c.titulo)}</t></is></c>`).join('')}</row>`,
    ...sec.linhas.map((l, k) => {
      const r = k + 2;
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
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${larguras.length ? `<cols>${larguras.join('')}</cols>` : ''}<sheetData>${linhas.join('')}</sheetData></worksheet>`;
}

/** Gera um .xlsx com uma aba por seção. */
export function gerarXlsx(secoes: Secao[]): Blob {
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
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${[1, 2, 3, 4, 5].map((nv) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${CORES_NIVEL[nv][0].slice(1)}"/></patternFill></fill>`).join('')}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="17"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/>${[1, 2, 3, 4, 5].map((nv) => `<xf fillId="${nv + 1}" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`).join('')}${[1, 2, 3, 4, 5].map((nv) => `<xf numFmtId="4" fillId="${nv + 1}" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>`).join('')}<xf applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="4" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>`,
    ),
  };
  secoes.forEach((s, i) => (arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(planilha(s))));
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

/** Abre o relatório numa janela própria e chama a impressão (salvar como PDF). */
export function imprimirRelatorio(titulo: string, subtitulo: string, secoes: Secao[]) {
  const w = window.open('', '_blank');
  if (!w) return false;
  // orientação pela tabela mais larga: retrato até 7 colunas, paisagem acima; fonte menor nas muito largas
  const colunas = Math.max(0, ...secoes.map((s) => s.colunas.length));
  // largura estimada em caracteres: o maior texto de cada coluna (limitado, porque o texto quebra linha)
  const largura = (s: Secao) => s.colunas.reduce((soma, c, i) => soma + Math.min(40, Math.max(c.titulo.length, ...s.linhas.map((l) => String(formatar(l[i], c)).length))), 0);
  const paisagem = colunas > 7 || secoes.some((s) => largura(s) > 120);
  const fonte = colunas > 12 ? 8 : colunas > 9 ? 9 : 10;
  const emissao = new Date().toLocaleDateString('pt-BR');
  const corpo = secoes
    .map(
      (s) => `<section><h2>${esc(s.titulo)}</h2>${
        s.linhas.length
          ? `<table><thead><tr>${s.colunas.map((c) => `<th class="${c.centro ? 'c' : c.tipo && c.tipo !== 'texto' && c.tipo !== 'data' ? 'n' : ''}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>${s.linhas
              .map((l, k) => `<tr>${s.colunas.map((c, i) => { const nv = s.cores?.[k]?.[i]; const cor = nv ? ` style="background:${CORES_NIVEL[nv][0]};color:${CORES_NIVEL[nv][1]};-webkit-print-color-adjust:exact;print-color-adjust:exact"` : ''; return `<td class="${c.centro ? 'c' : c.tipo && c.tipo !== 'texto' && c.tipo !== 'data' ? 'n' : ''}"${cor}>${esc(String(formatar(l[i], c)))}</td>`; }).join('')}</tr>`)
              .join('')}</tbody></table>`
          : `<p class="vazio">${esc(s.vazio ?? 'Sem registros.')}</p>`
      }</section>`,
    )
    .join('');
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
    @page { size: A4 ${paisagem ? 'landscape' : 'portrait'}; margin: 12mm 10mm 14mm; @bottom-right { content: counter(page) ' / ' counter(pages); font-size: 8pt; color: #6f8077; } }
    body { font: ${fonte + 1}px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; color: #14261c; margin: 0; }
    header { border-bottom: 2px solid #143e2d; margin-bottom: 12px; padding-bottom: 6px; }
    h1 { font-size: 18px; margin: 0; color: #143e2d; } header p { margin: 2px 0 0; color: #4a5a50; }
    h2 { font-size: 13px; margin: 16px 0 6px; color: #143e2d; }
    section { break-inside: auto; } h2 { break-after: avoid; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: ${fonte}px; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
    th, td { padding: 3px 5px; border-bottom: 1px solid #d9e0da; text-align: left; vertical-align: middle; overflow-wrap: anywhere; }
    th { background: #eef2ee; font-weight: 600; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .n { text-align: center; white-space: nowrap; } .c { text-align: center; }
    footer { margin-top: 14px; padding-top: 4px; border-top: 1px solid #d9e0da; color: #6f8077; font-size: 9px; }
    .vazio { color: #6f8077; }
  </style></head><body><header><h1>${esc(titulo)}</h1><p>${esc(subtitulo)}</p></header>${corpo}<footer>Integrare · emitido em ${esc(emissao)}</footer></body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}
