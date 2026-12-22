// Relatórios em PDF no padrão Integrare, gerados no navegador e baixados direto (sem janela de impressão).
// Um único modelo para todas as abas: cabeçalho com as logos, propriedade, safra e data de emissão,
// tabelas com o cabeçalho repetido em cada página, gráficos, numeração de páginas e orientação automática.
import type { jsPDF as JsPDF } from 'jspdf';

export type CelulaPdf = string | { texto: string; fundo?: string; cor?: string; negrito?: boolean; colSpan?: number; centro?: boolean };
export interface ColunaPdf {
  titulo: string;
  /** Números, valores e datas ficam centralizados; textos à esquerda. */
  centro?: boolean;
}
export type BlocoPdf =
  | { tipo: 'titulo'; texto: string }
  | { tipo: 'texto'; texto: string; discreto?: boolean }
  | { tipo: 'metricas'; itens: { rotulo: string; valor: string; detalhe?: string }[] }
  | { tipo: 'tabela'; titulo?: string; colunas: ColunaPdf[]; linhas: CelulaPdf[][]; rodape?: CelulaPdf[][]; vazio?: string }
  | { tipo: 'barras'; titulo?: string; itens: { rotulo: string; valor: number; texto: string; cor?: string }[] }
  | { tipo: 'imagem'; titulo?: string; dataUrl: string; largura: number; altura: number }
  | { tipo: 'colunas'; titulo?: string; itens: { rotulo: string; valor: number | null }[]; unidade: string; linha?: boolean; cor?: string; legenda?: string };

export interface RelatorioPdf {
  titulo: string;
  propriedade?: string;
  logo?: string;
  safra?: string;
  /** Linhas abaixo do título: período, filtros escolhidos… */
  info?: string[];
  blocos: BlocoPdf[];
  /** Força a orientação; sem isso, paisagem quando alguma tabela é larga. */
  paisagem?: boolean;
}

// identidade visual (mesmas cores do sistema)
const VERDE = '#143E2D';
const VERDE_MEIO = '#205740';
const TINTA = '#14261C';
const TINTA_2 = '#4A5A50';
const LINHA = '#D9E0DA';
const NEVOA = '#EEF2EE';
const MARGEM = 12;
const TOPO = 30; // altura reservada ao cabeçalho de cada página
const BASE = 14; // altura reservada ao rodapé

/** A fonte padrão do PDF não tem índices nem alguns símbolos: troca por equivalentes legíveis. */
export function textoPdf(s: string): string {
  const sub: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁺': '+', '⁻': '-' };
  return s
    .replace(/[₀-₉⁰¹²³⁴⁺⁻]/g, (c) => sub[c] ?? c)
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/[✓✔]/g, 'ok')
    .replace(/\u2212/g, '-')
    .replace(/[  ]/g, ' ')
    .replace(/[^\u0000-ÿ–—‘’“”•…€]/g, '');
}

/** Nome padronizado dos arquivos: Integrare_Titulo_Propriedade_Safra_AAAA-MM-DD.ext */
export function nomeArquivo(titulo: string, ext: 'pdf' | 'xlsx', propriedade?: string, safra?: string) {
  const limpo = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '');
  const base = titulo.split(' — ')[0];
  const hoje = new Date();
  const data = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  return ['Integrare', limpo(base), propriedade ? limpo(propriedade) : '', safra ? limpo(safra) : '', data].filter(Boolean).join('_') + '.' + ext;
}

const rgb = (cor: string): [number, number, number] => {
  const m = cor.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  const r = cor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return r ? [+r[1], +r[2], +r[3]] : [0, 0, 0];
};

/** Símbolo do Integrare desenhado em vetor (três chevrons e o ponto de conexão). */
function marca(doc: JsPDF, x: number, y: number, tam: number) {
  const k = tam / 100;
  const p = (px: number, py: number): [number, number] => [x + px * k, y + py * k];
  doc.setLineCap('round');
  doc.setLineJoin('round');
  doc.setLineWidth(7.5 * k);
  const chevron = (cor: string, pts: [number, number][]) => {
    doc.setDrawColor(...rgb(cor));
    doc.line(...pts[0], ...pts[1]);
    doc.line(...pts[1], ...pts[2]);
  };
  doc.setFillColor(...rgb('#1F4A36'));
  doc.circle(...p(50, 7), 5.5 * k, 'F');
  chevron('#1F4A36', [p(9, 77), p(50, 19), p(91, 77)]);
  chevron('#6B9A5E', [p(24, 77), p(50, 41), p(76, 77)]);
  chevron('#BE9F5C', [p(38, 77), p(50, 60), p(62, 77)]);
}

function tamanhoImagem(dataUrl: string): Promise<{ w: number; h: number } | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => ok(null);
    img.src = dataUrl;
  });
}

/** Gera o PDF e baixa o arquivo. */
async function montarPdf(r: RelatorioPdf): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const larga = r.blocos.some((b) => b.tipo === 'tabela' && (b.colunas.length > 7 || estimarLargura(b) > 125));
  const paisagem = r.paisagem ?? larga;
  const doc = new jsPDF({ orientation: paisagem ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const util = W - 2 * MARGEM;
  let y = TOPO + 2;
  const novaPagina = () => {
    doc.addPage();
    y = TOPO + 2;
  };
  const garantir = (h: number) => {
    if (y + h > H - BASE) novaPagina();
  };
  const titulo = (t: string, conteudo = 12) => {
    garantir(9 + conteudo);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...rgb(VERDE));
    doc.text(textoPdf(t), MARGEM, y + 4);
    doc.setDrawColor(...rgb(LINHA));
    doc.setLineWidth(0.3);
    doc.line(MARGEM, y + 6, W - MARGEM, y + 6);
    y += 9;
  };

  // linhas de identificação logo abaixo do cabeçalho da primeira página
  if (r.info?.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...rgb(TINTA_2));
    for (const linha of r.info) {
      const partes = doc.splitTextToSize(textoPdf(linha), util) as string[];
      for (const p of partes) {
        doc.text(p, MARGEM, y + 3);
        y += 4.2;
      }
    }
    y += 2;
  }

  for (const b of r.blocos) {
    if (b.tipo === 'titulo') {
      const prox = r.blocos[r.blocos.indexOf(b) + 1];
      titulo(b.texto, prox?.tipo === 'colunas' ? 70 : prox?.tipo === 'imagem' ? Math.min(90, (prox.altura / prox.largura) * util) : prox?.tipo === 'metricas' ? 18 : prox?.tipo === 'barras' ? Math.min(prox.itens.length, 4) * 6.5 : 22);
    }
    else if (b.tipo === 'texto') {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(b.discreto ? 7.8 : 9);
      doc.setTextColor(...rgb(b.discreto ? TINTA_2 : TINTA));
      const partes = doc.splitTextToSize(textoPdf(b.texto), util) as string[];
      garantir(partes.length * 4 + 2);
      for (const p of partes) {
        doc.text(p, MARGEM, y + 3);
        y += 3.9;
      }
      y += 2.5;
    } else if (b.tipo === 'metricas') {
      const porLinha = Math.min(b.itens.length, paisagem ? 6 : 4) || 1;
      const gap = 2.5;
      const lw = (util - gap * (porLinha - 1)) / porLinha;
      const altura = b.itens.some((i) => i.detalhe) ? 19 : 15;
      for (let i = 0; i < b.itens.length; i += porLinha) {
        garantir(altura + 3);
        b.itens.slice(i, i + porLinha).forEach((it, k) => {
          const x = MARGEM + k * (lw + gap);
          doc.setDrawColor(...rgb(LINHA));
          doc.setFillColor(255, 255, 255);
          doc.setLineWidth(0.3);
          doc.roundedRect(x, y, lw, altura, 1.5, 1.5, 'FD');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(...rgb(TINTA_2));
          doc.text(doc.splitTextToSize(textoPdf(it.rotulo), lw - 4)[0] as string, x + lw / 2, y + 4.8, { align: 'center' });
          doc.setFont('helvetica', 'bold');
          let fs = 12;
          doc.setFontSize(fs);
          while (fs > 7 && doc.getTextWidth(textoPdf(it.valor)) > lw - 4) doc.setFontSize((fs -= 0.5));
          doc.setTextColor(...rgb(TINTA));
          doc.text(textoPdf(it.valor), x + lw / 2, y + 10.5, { align: 'center' });
          if (it.detalhe) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.8);
            doc.setTextColor(...rgb(TINTA_2));
            const linhas = doc.splitTextToSize(textoPdf(it.detalhe), lw - 4) as string[];
            linhas.slice(0, 2).forEach((l, j) => doc.text(l, x + lw / 2, y + 14.3 + j * 2.8, { align: 'center' }));
          }
        });
        y += altura + 3;
      }
      y += 1;
    } else if (b.tipo === 'tabela') {
      if (b.titulo) titulo(b.titulo, 22);
      if (!b.linhas.length) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...rgb(TINTA_2));
        garantir(6);
        doc.text(textoPdf(b.vazio ?? 'Sem registros.'), MARGEM, y + 3);
        y += 7;
        continue;
      }
      garantir(16);
      const nCol = b.colunas.length;
      const fonte = nCol > 12 ? 6.6 : nCol > 9 ? 7.2 : nCol > 6 ? 7.8 : 8.4;
      const celula = (c: CelulaPdf, coluna?: ColunaPdf) => {
        if (typeof c === 'string') return { content: textoPdf(c), styles: { halign: coluna?.centro ? ('center' as const) : ('left' as const) } };
        return {
          content: textoPdf(c.texto),
          colSpan: c.colSpan,
          styles: {
            halign: c.centro ?? coluna?.centro ? ('center' as const) : ('left' as const),
            ...(c.fundo ? { fillColor: rgb(c.fundo) } : {}),
            ...(c.cor ? { textColor: rgb(c.cor) } : {}),
            ...(c.negrito ? { fontStyle: 'bold' as const } : {}),
          },
        };
      };
      autoTable(doc, {
        startY: y,
        margin: { top: TOPO + 2, bottom: BASE + 2, left: MARGEM, right: MARGEM },
        head: [b.colunas.map((c) => ({ content: textoPdf(c.titulo), styles: { halign: c.centro ? ('center' as const) : ('left' as const) } }))],
        body: b.linhas.map((l) => {
          let i = 0;
          return l.map((c) => {
            const cel = celula(c, b.colunas[i]);
            i += typeof c === 'string' ? 1 : (c.colSpan ?? 1);
            return cel;
          });
        }),
        foot: b.rodape?.map((l) => {
          let i = 0;
          return l.map((c) => {
            const cel = celula(c, b.colunas[i]);
            i += typeof c === 'string' ? 1 : (c.colSpan ?? 1);
            return cel;
          });
        }),
        showHead: 'everyPage',
        showFoot: 'lastPage',
        rowPageBreak: 'avoid',
        theme: 'plain',
        styles: { font: 'helvetica', fontSize: fonte, cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 }, textColor: rgb(TINTA), lineColor: rgb(LINHA), lineWidth: { bottom: 0.2 }, valign: 'middle', overflow: 'linebreak' },
        headStyles: { fillColor: rgb(VERDE_MEIO), textColor: [255, 255, 255], fontStyle: 'bold', valign: 'middle', lineWidth: 0 },
        footStyles: { fillColor: rgb(NEVOA), textColor: rgb(TINTA), fontStyle: 'bold', lineWidth: { top: 0.4 }, lineColor: rgb(VERDE_MEIO) },
        alternateRowStyles: { fillColor: [250, 251, 249] },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y) + 6;
    } else if (b.tipo === 'barras') {
      if (b.titulo) titulo(b.titulo, Math.min(b.itens.length, 4) * 6.5);
      const max = Math.max(...b.itens.map((i) => Math.abs(i.valor)), 1);
      const rotW = Math.min(70, util * 0.32);
      const valW = 32;
      const trilho = util - rotW - valW - 6;
      doc.setFontSize(8);
      for (const it of b.itens) {
        const linhas = doc.splitTextToSize(textoPdf(it.rotulo), rotW) as string[];
        const h = Math.max(6, linhas.length * 3.4 + 2);
        garantir(h);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...rgb(TINTA));
        linhas.forEach((l, j) => doc.text(l, MARGEM + rotW, y + 3.6 + j * 3.4 - (linhas.length - 1) * 1.7, { align: 'right' }));
        const x0 = MARGEM + rotW + 3;
        doc.setFillColor(...rgb(NEVOA));
        doc.rect(x0, y + 1.2, trilho, 3.6, 'F');
        doc.setFillColor(...rgb(it.cor ?? (it.valor < 0 ? '#A62A22' : VERDE_MEIO)));
        doc.rect(x0, y + 1.2, Math.max(0.6, (Math.abs(it.valor) / max) * trilho), 3.6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.text(textoPdf(it.texto), W - MARGEM, y + 4.1, { align: 'right' });
        y += h;
      }
      y += 4;
    } else if (b.tipo === 'colunas') {
      const altura = 62;
      if (b.titulo) titulo(b.titulo, altura + 8);
      garantir(altura + 8);
      colunas(doc, b, MARGEM, y, util, altura);
      y += altura + 6;
    } else if (b.tipo === 'imagem') {
      const w = Math.min(util, b.largura);
      const h = (b.altura / b.largura) * w;
      if (b.titulo) titulo(b.titulo, h + 2);
      garantir(h + 2);
      doc.addImage(b.dataUrl, 'PNG', MARGEM + (util - w) / 2, y, w, h, undefined, 'FAST');
      y += h + 5;
    }
  }

  // cabeçalho e rodapé em todas as páginas
  const total = doc.getNumberOfPages();
  const emissao = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const logo = r.logo && r.logo.startsWith('data:image') ? r.logo : '';
  const tamLogo = logo ? await tamanhoImagem(logo) : null;
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    marca(doc, MARGEM, 8.5, 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...rgb(VERDE));
    doc.text('INTEGRARE', MARGEM + 13, 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...rgb(TINTA_2));
    doc.text('Gestão & inteligência agropecuária', MARGEM + 13, 16);
    // título e identificação
    let xDir = W - MARGEM;
    if (logo && tamLogo) {
      const h = 13;
      const w = Math.min(34, (tamLogo.w / tamLogo.h) * h);
      try {
        const formato = logo.startsWith('data:image/png') ? 'PNG' : logo.startsWith('data:image/webp') ? 'WEBP' : 'JPEG';
        doc.addImage(logo, formato, W - MARGEM - w, 6.5, w, Math.min(h, (tamLogo.h / tamLogo.w) * w));
        xDir -= w + 4;
      } catch {
        /* logo em formato não suportado: segue sem ela */
      }
    }
    const x0 = MARGEM + 62;
    const larguraTitulo = xDir - x0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...rgb(TINTA));
    doc.text(doc.splitTextToSize(textoPdf(r.titulo), larguraTitulo)[0] as string, xDir, 11.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...rgb(TINTA_2));
    const ident = [r.propriedade, r.safra ? `Safra ${r.safra}` : '', `Emitido em ${emissao}`].filter(Boolean).join('  ·  ');
    doc.text(doc.splitTextToSize(textoPdf(ident), larguraTitulo)[0] as string, xDir, 16.5, { align: 'right' });
    doc.setDrawColor(...rgb(VERDE));
    doc.setLineWidth(0.6);
    doc.line(MARGEM, 22, W - MARGEM, 22);
    // rodapé
    doc.setDrawColor(...rgb(LINHA));
    doc.setLineWidth(0.3);
    doc.line(MARGEM, H - 10, W - MARGEM, H - 10);
    doc.setFontSize(7);
    doc.setTextColor(...rgb(TINTA_2));
    doc.text(textoPdf(`Integrare · O campo conectado. A gestão simplificada.${r.propriedade ? ' · ' + r.propriedade : ''}`), MARGEM, H - 6);
    doc.text(`Página ${p} de ${total}`, W - MARGEM, H - 6, { align: 'right' });
  }

  doc.save(nomeArquivo(r.titulo, 'pdf', r.propriedade, r.safra));
}

/** Colunas verticais (e a linha opcional ligando os topos) desenhadas em vetor no PDF. */
function colunas(doc: JsPDF, b: Extract<BlocoPdf, { tipo: 'colunas' }>, x0: number, y0: number, largura: number, altura: number) {
  const cor = rgb(b.cor ?? '#2F6FA7');
  const n = b.itens.length;
  const rot = n > 14;
  const max = Math.max(0, ...b.itens.map((i) => i.valor ?? 0));
  const min = Math.min(0, ...b.itens.map((i) => i.valor ?? 0));
  const bruto = (Math.max(max, -min) || 10) / 4;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot;
  const topo = max > 0 || min === 0 ? passo * Math.ceil((max || (min < 0 ? 0 : 10)) / passo) : 0;
  const fundo = min < 0 ? -passo * Math.ceil(-min / passo) : 0;
  const rotEixo = Math.max(String(Math.round(topo)).length, String(Math.round(fundo)).length);
  const pad = { l: Math.max(12, 5 + rotEixo * 1.6), r: 2, t: 8, b: rot ? 15 : 7 };
  const larg = largura - pad.l - pad.r;
  const banda = larg / Math.max(1, n);
  const bw = Math.max(0.8, Math.min(12, banda * 0.62));
  const cx = (i: number) => x0 + pad.l + banda * i + banda / 2;
  const y = (v: number) => y0 + pad.t + ((topo - v) / (topo - fundo || 1)) * (altura - pad.t - pad.b);
  const base = y(0);
  const chao = y(fundo);
  const fv = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 100 || Number.isInteger(v) ? 0 : 1 });
  // legenda
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setFillColor(...cor);
  doc.rect(x0 + pad.l, y0 + 1, 4, 2.6, 'F');
  doc.setTextColor(...rgb(TINTA_2));
  doc.text(textoPdf(b.legenda ?? `Precipitação (${b.unidade})`), x0 + pad.l + 5.5, y0 + 3.3);
  if (b.itens.some((i) => i.valor === null)) {
    const lx = x0 + pad.l + 50;
    doc.setDrawColor(...rgb('#9AAA9F'));
    doc.setLineDashPattern([0.8, 0.6], 0);
    doc.rect(lx, y0 + 1, 4, 2.6);
    doc.setLineDashPattern([], 0);
    doc.text('Sem registro', lx + 5.5, y0 + 3.3);
  }
  // eixo
  for (let v = fundo; v <= topo + 1e-9; v += passo) {
    doc.setDrawColor(...rgb(v ? '#E3E9E4' : '#9AAA9F'));
    doc.setLineWidth(0.2);
    doc.line(x0 + pad.l, y(v), x0 + largura - pad.r, y(v));
    doc.setFontSize(6.5);
    doc.setTextColor(...rgb(TINTA_2));
    doc.text(fv(v), x0 + pad.l - 1.5, y(v) + 1, { align: 'right' });
  }
  doc.text(b.unidade, x0 + 2, y0 + pad.t + (altura - pad.t - pad.b) / 2, { angle: 90 });
  const passoRot = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(larg / (rot ? 5 : 14)))));
  b.itens.forEach((it, i) => {
    if (it.valor === null) {
      doc.setDrawColor(...rgb('#9AAA9F'));
      doc.setLineDashPattern([0.8, 0.6], 0);
      doc.rect(cx(i) - bw / 2, base - 2.5, bw, 2.5);
      doc.setLineDashPattern([], 0);
    } else {
      doc.setFillColor(...(b.linha ? (cor.map((c) => Math.round(c + (255 - c) * 0.45)) as [number, number, number]) : cor));
      const hb = Math.max(0.35, base - y(it.valor));
      doc.rect(cx(i) - bw / 2, base - hb, bw, hb, 'F');
      if (n <= 24) {
        doc.setFontSize(6.3);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...rgb(TINTA));
        doc.text(fv(it.valor), cx(i), it.valor < 0 ? base + hb + 2.6 : base - hb - (b.linha ? 2.4 : 1.2), { align: 'center' });
        doc.setFont('helvetica', 'normal');
      }
    }
    if (i % passoRot === 0) {
      doc.setFontSize(6.5);
      doc.setTextColor(...rgb(TINTA_2));
      if (rot) doc.text(textoPdf(it.rotulo), cx(i) + 1, chao + 2.5, { angle: 40, align: 'right' });
      else doc.text(textoPdf(it.rotulo), cx(i), chao + 4, { align: 'center' });
    }
  });
  if (b.linha) {
    doc.setDrawColor(...cor);
    doc.setLineWidth(0.55);
    let ant: [number, number] | null = null;
    b.itens.forEach((it, i) => {
      if (it.valor === null) {
        ant = null;
        return;
      }
      const p: [number, number] = [cx(i), y(it.valor)];
      if (ant) doc.line(ant[0], ant[1], p[0], p[1]);
      ant = p;
    });
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.4);
    b.itens.forEach((it, i) => it.valor !== null && doc.circle(cx(i), y(it.valor), 0.8, 'FD'));
  }
}

function estimarLargura(b: Extract<BlocoPdf, { tipo: 'tabela' }>) {
  const txt = (c: CelulaPdf) => (typeof c === 'string' ? c : c.texto);
  return b.colunas.reduce((soma, c, i) => soma + Math.min(32, Math.max(c.titulo.length * 0.8, ...b.linhas.slice(0, 200).map((l) => Math.max(...txt(l[i] ?? '').split('\n').map((s) => s.length))))), 0);
}

// ---------------- Página → relatório ----------------

const visivel = (el: Element) => {
  const h = el as HTMLElement;
  if (!h.isConnected) return false;
  const st = getComputedStyle(h);
  return st.display !== 'none' && st.visibility !== 'hidden' && (h.offsetParent !== null || st.position === 'fixed');
};
const textoDe = (el: Element) =>
  ((el as HTMLElement).innerText ?? el.textContent ?? '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();

/** Cor de fundo própria da célula (ex.: níveis da análise de solo), ignorando fundos neutros da tabela. */
function fundoProprio(el: Element): string | undefined {
  const c = getComputedStyle(el).backgroundColor;
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
  if (!m || (m[4] !== undefined && +m[4] < 0.2)) return undefined;
  const [r, g, b] = [+m[1], +m[2], +m[3]];
  const claro = r > 236 && g > 236 && b > 230;
  const cinza = Math.max(r, g, b) - Math.min(r, g, b) < 14;
  return claro || cinza ? undefined : c;
}
function corPropria(el: Element): string | undefined {
  const c = getComputedStyle(el).color;
  const [r, g, b] = rgb(c);
  // texto colorido (lucro, prejuízo, alertas); tons de cinza e o preto do texto ficam com a cor padrão
  return Math.max(r, g, b) - Math.min(r, g, b) > 40 ? c : undefined;
}

const ignorar = (el: Element) =>
  el.matches('.no-print, nav, form, button, .btn, dialog, .toast, .pagina-topo, .aba-lista, [role="tablist"], .acoes-tabela, .combo-lista, script, style, input[type="file"]') ||
  el.classList.contains('print-only');

function tabelaDoDom(t: HTMLTableElement): Extract<BlocoPdf, { tipo: 'tabela' }> | null {
  const cab = [...(t.tHead?.rows ?? [])].at(-1) ?? null;
  const corpo = [...t.tBodies].flatMap((tb) => [...tb.rows]).filter((r) => visivel(r) && !r.matches('.detalhe, .no-print'));
  const pe = [...(t.tFoot?.rows ?? [])].filter(visivel);
  const fora = (c: Element) => c.matches('.sel, .acoes, .no-print') || /^a[çc][õo]es$/i.test(textoDe(c)) || (!textoDe(c) && !!c.querySelector('input[type="checkbox"], button'));
  // colunas sem conteúdo útil para o relatório (seleção, botões de ação)
  const ref = cab ?? corpo[0];
  if (!ref) return null;
  const indices: number[] = [];
  let pos = 0;
  const descartar = new Set<number>();
  for (const c of [...ref.cells]) {
    if (fora(c)) for (let k = 0; k < c.colSpan; k++) descartar.add(pos + k);
    for (let k = 0; k < c.colSpan; k++) indices.push(pos + k);
    pos += c.colSpan;
  }
  const centro = (c: Element) => c.matches('.n, .c, .centro') || getComputedStyle(c).textAlign === 'center';
  const valorCelula = (c: HTMLTableCellElement): string => {
    const campos = [...c.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input:not([type="checkbox"]):not([type="hidden"]), select')];
    if (campos.length) return campos.map((x) => (x instanceof HTMLSelectElement ? (x.selectedOptions[0]?.text ?? '') : x.value || x.placeholder)).filter(Boolean).join(' ');
    if (c.querySelector('button, .btn')) {
      const copia = c.cloneNode(true) as HTMLElement;
      copia.querySelectorAll('button, .btn, .no-print').forEach((b) => b.remove());
      return (copia.textContent ?? '').replace(/\s+/g, ' ').trim();
    }
    return textoDe(c);
  };
  const linha = (r: HTMLTableRowElement, cabecalho = false): CelulaPdf[] => {
    const out: CelulaPdf[] = [];
    let p = 0;
    for (const c of [...r.cells]) {
      const span = c.colSpan;
      const manter = [...Array(span).keys()].filter((k) => !descartar.has(p + k)).length;
      if (manter > 0) {
        const fundo = cabecalho ? undefined : fundoProprio(c);
        const cor = cabecalho ? undefined : corPropria(c.querySelector('strong, span, b') ?? c) ?? corPropria(c);
        out.push({ texto: valorCelula(c), colSpan: manter > 1 ? manter : undefined, centro: centro(c), fundo, cor: fundo ? getComputedStyle(c).color : cor, negrito: !!c.querySelector(':scope > strong:only-child') || c.tagName === 'TH' });
      }
      p += span;
    }
    return out;
  };
  const colunas: ColunaPdf[] = cab
    ? linha(cab, true).flatMap((c) => {
        const cc = c as Exclude<CelulaPdf, string>;
        return [...Array(cc.colSpan ?? 1).keys()].map((k) => ({ titulo: k ? '' : cc.texto, centro: cc.centro }));
      })
    : indices.filter((i) => !descartar.has(i)).map(() => ({ titulo: '' }));
  const linhas = corpo.map((r) => linha(r)).filter((l) => l.some((c) => (typeof c === 'string' ? c : c.texto)));
  if (!linhas.length && !pe.length) return null;
  return { tipo: 'tabela', colunas, linhas, rodape: pe.length ? pe.map((r) => linha(r)) : undefined };
}

async function svgParaPng(svg: SVGSVGElement): Promise<{ dataUrl: string; largura: number; altura: number } | null> {
  const box = svg.getBoundingClientRect();
  if (box.width < 50 || box.height < 30) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  // estilos calculados nos textos e formas, para o desenho sair igual fora da página
  const orig = [svg, ...svg.querySelectorAll('*')];
  const copia = [clone, ...clone.querySelectorAll('*')];
  orig.forEach((o, i) => {
    const st = getComputedStyle(o);
    const c = copia[i] as SVGElement;
    if (o.tagName === 'text' || o.tagName === 'tspan') c.setAttribute('style', `font-family:Helvetica,Arial,sans-serif;font-size:${st.fontSize};font-weight:${st.fontWeight};fill:${st.fill}`);
    else if (st.display === 'none') c.setAttribute('display', 'none');
  });
  clone.querySelectorAll('title').forEach((t) => t.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(box.width));
  clone.setAttribute('height', String(box.height));
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const img = new Image();
  const ok = await new Promise<boolean>((res) => {
    img.onload = () => res(true);
    img.onerror = () => res(false);
    img.src = url;
  });
  if (!ok) return null;
  const escala = 2.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(box.width * escala);
  canvas.height = Math.round(box.height * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  // 1 px da tela ≈ 0,2 mm no papel (um gráfico de 900 px ocupa ~180 mm)
  return { dataUrl: canvas.toDataURL('image/png'), largura: box.width * 0.2, altura: box.height * 0.2 };
}

/** Lê o que está na tela (títulos, filtros, indicadores, tabelas e gráficos) e monta os blocos do relatório. */
export async function blocosDaPagina(raiz: Element): Promise<BlocoPdf[]> {
  const blocos: BlocoPdf[] = [];
  const filtros = (el: Element) => {
    const pares: string[] = [];
    for (const campo of el.querySelectorAll('label.campo')) {
      if (!visivel(campo)) continue;
      const rotulo = textoDe(campo.querySelector(':scope > span') ?? campo).split('\n')[0];
      const x = campo.querySelector<HTMLInputElement | HTMLSelectElement>('select, input:not([type="checkbox"]):not([type="file"]), textarea');
      if (!x) continue;
      const v = x instanceof HTMLSelectElement ? (x.selectedOptions[0]?.text ?? '') : x.type === 'date' && x.value ? x.value.split('-').reverse().join('/') : x.type === 'number' && x.value !== '' ? Number(x.value).toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : x.value || (x as HTMLInputElement).placeholder;
      if (v) pares.push(`${rotulo}: ${v}`);
    }
    return pares.join('  ·  ');
  };
  const visitar = async (el: Element): Promise<void> => {
    if (ignorar(el) || !visivel(el)) return;
    if (el.matches('.painel-topo')) {
      const h = el.querySelector('h2, h3');
      if (h && textoDe(h)) blocos.push({ tipo: 'titulo', texto: textoDe(h) });
      return;
    }
    if (el.matches('.campos')) {
      const f = filtros(el);
      if (f) blocos.push({ tipo: 'texto', texto: f });
      return;
    }
    if (el.matches('.metricas')) {
      const itens = [...el.querySelectorAll('.metrica')].map((m) => {
        const dds = [...m.querySelectorAll('dd')];
        const principal = dds.find((d) => !d.classList.contains('metrica-sub'));
        return { rotulo: textoDe(m.querySelector('dt') ?? m), valor: principal ? [...principal.childNodes].map((x) => (x.textContent ?? '').trim()).filter(Boolean).join(' ') : '—', detalhe: dds.filter((d) => d.classList.contains('metrica-sub')).map(textoDe).join(' ') || undefined };
      });
      if (itens.length) blocos.push({ tipo: 'metricas', itens });
      return;
    }
    if (el instanceof HTMLTableElement) {
      const t = tabelaDoDom(el);
      if (t) blocos.push(t);
      return;
    }
    if (el.matches('[data-grafico]')) {
      try {
        const g = JSON.parse((el as HTMLElement).dataset.grafico ?? '{}');
        blocos.push({ tipo: 'colunas', itens: g.itens ?? [], unidade: g.unidade ?? '', linha: g.linha, cor: g.cor, legenda: g.legenda });
      } catch {
        /* gráfico sem dados legíveis */
      }
      return;
    }
    if (el.matches('ul.barras')) {
      const itens = [...el.querySelectorAll(':scope > li')].map((li) => {
        const barra = li.querySelector<HTMLElement>('.barra');
        const largura = parseFloat(barra?.style.width ?? '0') || 0;
        const fundo = barra ? getComputedStyle(barra).backgroundColor : undefined;
        const texto = textoDe(li.querySelector('.barra-valor') ?? li);
        const neg = /^-|−/.test(texto.replace(/^R\$\s*/, ''));
        return { rotulo: textoDe(li.querySelector('.barra-rotulo') ?? li), valor: neg ? -largura : largura, texto, cor: fundo };
      });
      if (itens.length) blocos.push({ tipo: 'barras', itens });
      return;
    }
    if (el instanceof SVGSVGElement) {
      if (el.closest('button, .btn, .marca, .logo')) return;
      const img = await svgParaPng(el);
      if (img) blocos.push({ tipo: 'imagem', ...img });
      return;
    }
    if (el.matches('.legenda-grafico')) {
      blocos.push({ tipo: 'texto', texto: textoDe(el).replace(/\n/g, '  ·  '), discreto: true });
      return;
    }
    if (el.matches('p.muted, p.small, .nota-modulo, .aviso, .alerta-linha')) {
      const t = textoDe(el);
      if (t && t.length < 600) blocos.push({ tipo: 'texto', texto: t, discreto: true });
      return;
    }
    for (const filho of [...el.children]) await visitar(filho);
  };
  await visitar(raiz);
  // títulos sem conteúdo logo depois (painéis vazios) saem do relatório
  return blocos.filter((b, i) => b.tipo !== 'titulo' || (blocos[i + 1] && blocos[i + 1].tipo !== 'titulo'));
}

/** Contexto da propriedade atual (nome, logo e safra), definido pelo aplicativo. */
let contexto: { propriedade?: string; logo?: string; safra?: string } = {};
export function definirContextoPdf(c: typeof contexto) {
  contexto = c;
}
export const contextoPdf = () => contexto;

/** Exporta a página aberta como PDF no modelo padrão. */
export async function exportarPaginaPdf(titulo: string, info?: string) {
  await comIndicador('Gerando PDF…', async () => {
  const raiz = document.querySelector('main .conteudo') ?? document.querySelector('main') ?? document.body;
  const blocos = await blocosDaPagina(raiz);
  const nome = titulo.split(' — ')[0];
  await montarPdf({
    titulo: nome,
    propriedade: contexto.propriedade,
    logo: contexto.logo,
    safra: info?.match(/safra (\d{4}\/\d{2})/i)?.[1] ?? contexto.safra,
    info: info && !/^safra\s\S+$/i.test(info) ? [info.charAt(0).toUpperCase() + info.slice(1)] : undefined,
    blocos,
  });
  });
}

// ---------------- indicador de geração (todas as abas) ----------------
let gerando = false;
function aviso(texto: string, erro = false) {
  document.querySelector('.aviso-exportacao')?.remove();
  const el = document.createElement('div');
  el.className = 'aviso-exportacao no-print' + (erro ? ' erro' : '');
  el.setAttribute('role', erro ? 'alert' : 'status');
  el.innerHTML = erro ? '' : '<span class="girando" aria-hidden="true"></span>';
  el.append(texto);
  if (erro) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Fechar';
    b.onclick = () => el.remove();
    el.append(b);
    setTimeout(() => el.remove(), 8000);
  }
  document.body.append(el);
  return el;
}
/** Executa uma exportação mostrando "Gerando…" e, se falhar, uma mensagem de erro (o botão nunca fica sem resposta). */
export async function comIndicador(texto: string, tarefa: () => Promise<void> | void): Promise<boolean> {
  if (gerando) return false;
  gerando = true;
  const el = aviso(texto);
  try {
    await new Promise((ok) => setTimeout(ok, 30)); // deixa o aviso aparecer antes do trabalho pesado
    await tarefa();
    el.remove();
    return true;
  } catch (e) {
    console.error(e);
    el.remove();
    aviso('Não foi possível gerar o arquivo. Verifique a conexão e tente de novo.', true);
    return false;
  } finally {
    gerando = false;
  }
}
/** Gera e baixa o PDF com indicador de carregamento e mensagem de erro. */
export async function gerarPdf(r: RelatorioPdf): Promise<void> {
  await comIndicador('Gerando PDF…', () => montarPdf(r));
}
