// Importação do XML da NF-e em Compra X Preço: lê a nota no navegador, sugere produto, categoria e embalagem,
// e grava uma compra por categoria (estoque, financeiro e histórico de preços saem das compras).
import { useRef, useState } from 'react';
import {
  CATEGORIAS_COMPRA,
  CLASSIFICACOES_PRODUTO,
  CULTURAS,
  categoriaDoItem,
  classificacaoDoItem,
  culturasUnicas,
  fmt,
  fmtDate,
  formatarChave,
  formatarCnpj,
  kgPorEmbalagemPadrao,
  lerNfe,
  linhasCompra,
  money,
  produtoCorrespondente,
  round,
  safraDaData,
  sementesPorEmbalagemPadrao,
  unidadeDoItem,
  unidadesDaCategoria,
  type ItemCompra,
  type ItemNota,
  type LinhaCompra,
  type NotaFiscal,
  type Rec,
} from '@agro/shared';
import { api, ApiError } from '../api.ts';
import { useApp } from '../state.tsx';
import { Panel } from './ui.tsx';

interface Linha {
  item: ItemNota;
  categoria: string; // '' = não importar
  produto: string;
  quantidade: string;
  unidade: string;
  tamEmb: string;
  kgEmb: string;
  sementesEmb: string;
  pms: string;
  preco: string;
  desconto: string;
  outros: string;
  classificacao: string;
  principioAtivo: string;
  microrganismos: string;
  lote: string;
  validade: string;
  /** Composição herdada do cadastro (fertilizantes). */
  extra: Partial<ItemCompra>;
}
type Memoria = Record<string, { produto: string; categoria: string; unidade?: string; tamEmb?: string; kgEmb?: string; sementesEmb?: string }>;

const num = (s: string) => {
  const v = Number(String(s).replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const str = (x: number) => (x ? String(round(x, 6)) : '');
/** "FOX XPRO 5L" → 5 L (tamanho da embalagem escrito na descrição). */
function embalagemDaDescricao(d: string): { unidade: string; tam: string } | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(L|LT|LTS|LITROS?|KG|ML|G)\b/i.exec(d);
  if (!m) return null;
  const u = m[2].toUpperCase();
  return { unidade: /^L/.test(u) ? 'L' : u === 'KG' ? 'kg' : u === 'ML' ? 'mL' : 'g', tam: m[1].replace(',', '.') };
}
const chaveMemoria = (cnpj: string, i: ItemNota) => `${cnpj}|${i.codigo || i.descricao}`;

/** Total do produto na nota: quantidade × preço − desconto + frete/IPI/ST/outras despesas. */
const totalLinha = (l: Linha, comOutros: boolean) => num(l.quantidade) * num(l.preco) - num(l.desconto) + (comOutros ? num(l.outros) : 0);

export function ImportarNfe() {
  const { db, farm, farms, setFarms, reload, toast, safraFiltro } = useApp();
  const arquivo = useRef<HTMLInputElement>(null);
  const [nota, setNota] = useState<NotaFiscal | null>(null);
  const [xml, setXml] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [fornecedor, setFornecedor] = useState('');
  const [safra, setSafra] = useState('');
  const [cultura, setCultura] = useState('');
  const [comOutros, setComOutros] = useState(true);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const compras = linhasCompra(db).filter((l) => l.tipo === 'Compra');
  const memoria = (farm.propriedade.nfeProdutos ?? {}) as Memoria;
  const culturas = culturasUnicas([...CULTURAS, ...((farm.propriedade.culturas ?? []) as { cultura?: string }[]).map((c) => c.cultura ?? '')]);
  const produtosDa = (cat: string) => [...new Set(compras.filter((l) => l.categoria === cat).map((l) => l.produto.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const cadastro = (cat: string, produto: string): LinhaCompra | undefined =>
    [...compras].reverse().find((l) => l.categoria === cat && l.produto.trim().toLowerCase() === produto.trim().toLowerCase());

  /** Preenche produto, unidade, embalagem e dados do cadastro para a categoria e o produto escolhidos. */
  function montar(item: ItemNota, categoria: string, produto: string | undefined, cnpj: string, culturaAtual: string, base?: Linha): Linha {
    const lembrado = memoria[chaveMemoria(cnpj, item)];
    const nome = produto ?? (lembrado?.categoria === categoria ? lembrado.produto : '') ?? '';
    const prod = nome || produtoCorrespondente(item.descricao, produtosDa(categoria)) || item.descricao;
    const c = cadastro(categoria, prod);
    let unidade = unidadeDoItem(item.unidade, categoria);
    let tamEmb = '';
    if (categoria === 'Defensivos agrícolas' || categoria === 'Inoculantes') {
      if (!unidade) {
        // galão, caixa, bombona: a quantidade é o nº de embalagens e o tamanho vem do cadastro, da memória ou da descrição
        const desc = embalagemDaDescricao(item.descricao);
        unidade = (lembrado?.produto === prod && lembrado.unidade) || c?.unidade || desc?.unidade || '';
        tamEmb = (lembrado?.produto === prod && lembrado.tamEmb) || c?.tamEmb || (desc && desc.unidade === unidade ? desc.tam : '');
      }
    } else if (!unidade && c) unidade = c.unidade;
    if (unidade && !unidadesDaCategoria(categoria).includes(unidade)) unidade = '';
    const mesmaUnidade = c && c.unidade === unidade;
    const pms = c?.pms ?? '';
    return {
      item,
      categoria,
      produto: prod,
      quantidade: base?.quantidade ?? String(item.quantidade),
      unidade,
      tamEmb,
      kgEmb: categoria === 'Fertilizantes' && (unidade === 'sc' || unidade === 'big bag') ? (mesmaUnidade && c?.kgEmb) || (lembrado?.produto === prod && lembrado.kgEmb) || String(kgPorEmbalagemPadrao(unidade)) : '',
      sementesEmb:
        categoria === 'Sementes' ? (mesmaUnidade && c?.sementesEmb) || (lembrado?.produto === prod && lembrado.sementesEmb) || String(sementesPorEmbalagemPadrao(unidade, pms, culturaAtual) || '') : '',
      pms: categoria === 'Sementes' ? pms : '',
      preco: base?.preco ?? str(item.valorUnitario),
      desconto: base?.desconto ?? str(item.desconto),
      outros: base?.outros ?? str(item.outros),
      classificacao: categoria === 'Defensivos agrícolas' ? c?.classificacao || classificacaoDoItem(item) : '',
      principioAtivo: categoria === 'Defensivos agrícolas' ? c?.principioAtivo ?? '' : '',
      microrganismos: categoria === 'Inoculantes' ? c?.microrganismos ?? '' : '',
      lote: item.lote,
      validade: item.validade,
      extra: categoria === 'Fertilizantes' && c ? { n: c.n, p: c.p, k: c.k, s: c.s, micros: c.micros } : {},
    };
  }

  async function abrir(f: File) {
    setErro('');
    let lida: NotaFiscal;
    const texto = await f.text();
    try {
      lida = lerNfe(texto);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o XML.');
      return;
    }
    const ja = (db.precos ?? []).filter((r) => r.chaveNfe === lida.chave);
    if (ja.length) {
      setErro(`A nota ${lida.numero} (${lida.emitente}) já foi importada em ${fmtDate(ja[0].data)}: ${ja.map((r) => r.categoria).join(', ')}. Para corrigir, edite as compras existentes.`);
      return;
    }
    // cultura: a das sementes já compradas desse produto ou a que aparece na descrição
    const cats = lida.itens.map((i) => memoria[chaveMemoria(lida.cnpj, i)]?.categoria ?? categoriaDoItem(i));
    let cult = '';
    lida.itens.forEach((i, k) => {
      if (cult || cats[k] !== 'Sementes') return;
      const p = produtoCorrespondente(i.descricao, produtosDa('Sementes'));
      cult = (p && cadastro('Sementes', p)?.cultura) || culturas.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(i.descricao)) || '';
    });
    const s = safraDaData(lida.emissao);
    setNota(lida);
    setXml(texto);
    setFornecedor(lida.emitente);
    setSafra(farm.safras.includes(s) ? s : farm.safras.includes(safraFiltro) ? safraFiltro : (farm.safra_ativa ?? ''));
    setCultura(cult);
    setLinhas(lida.itens.map((i, k) => montar(i, cats[k], undefined, lida.cnpj, cult)));
  }

  const mudar = (k: number, patch: Partial<Linha>) =>
    setLinhas((ls) =>
      ls.map((l, j) => {
        if (j !== k) return l;
        if ('categoria' in patch) return patch.categoria ? montar(l.item, patch.categoria, undefined, nota!.cnpj, cultura, l) : { ...l, categoria: '' };
        if ('produto' in patch) return { ...montar(l.item, l.categoria, patch.produto, nota!.cnpj, cultura, l), produto: patch.produto ?? '' };
        const y = { ...l, ...patch };
        if ('unidade' in patch) {
          if (y.categoria === 'Sementes') y.sementesEmb = String(sementesPorEmbalagemPadrao(y.unidade, y.pms, cultura) || '');
          if (y.categoria === 'Fertilizantes') y.kgEmb = y.unidade === 'sc' || y.unidade === 'big bag' ? String(kgPorEmbalagemPadrao(y.unidade)) : '';
        }
        return y;
      }),
    );

  function fechar() {
    setNota(null);
    setXml('');
    setLinhas([]);
    setErro('');
    if (arquivo.current) arquivo.current.value = '';
  }

  const importadas = linhas.filter((l) => l.categoria);
  const temSementes = importadas.some((l) => l.categoria === 'Sementes');
  const totalImportado = round(importadas.reduce((a, l) => a + totalLinha(l, comOutros), 0), 2);
  /** Problemas que impedem salvar, por linha (o servidor confere de novo). */
  const pendencia = (l: Linha): string => {
    if (!l.categoria) return '';
    if (!l.produto.trim()) return 'Informe o produto.';
    if (!(num(l.quantidade) > 0)) return 'Informe a quantidade.';
    if (!l.unidade) return 'Escolha a unidade.';
    if (!(num(l.preco) > 0)) return 'Informe o preço unitário.';
    if ((l.categoria === 'Defensivos agrícolas' || l.categoria === 'Inoculantes') && !unidadeDoItem(l.item.unidade, l.categoria) && !(num(l.tamEmb) > 0))
      return `A nota vende em ${l.item.unidade}: informe o tamanho da embalagem.`;
    if (l.categoria === 'Defensivos agrícolas' && !l.principioAtivo.trim() && !/adjuv|foliar|biol|bioestim|inocul/i.test(l.classificacao)) return 'Informe o princípio ativo.';
    if (l.categoria === 'Inoculantes' && !l.microrganismos.trim()) return 'Informe os microrganismos.';
    if (l.categoria === 'Sementes' && !(num(l.sementesEmb) > 0)) return 'Informe as sementes por embalagem ou o PMS.';
    return '';
  };

  async function confirmar() {
    if (!nota) return;
    if (!importadas.length) return setErro('Escolha a categoria de pelo menos um produto.');
    if (temSementes && !cultura) return setErro('Informe a cultura das sementes.');
    if (!safra) return setErro('Escolha a safra.');
    const k = linhas.findIndex((l) => pendencia(l));
    if (k >= 0) return setErro(`Produto ${linhas[k].item.numero} (${linhas[k].item.descricao}): ${pendencia(linhas[k])}`);
    setErro('');
    const porCategoria = CATEGORIAS_COMPRA.map((cat) => [cat, importadas.filter((l) => l.categoria === cat)] as const).filter(([, ls]) => ls.length);
    const registros: Rec[] = porCategoria.map(([cat, ls], j) => {
      const comDesconto = cat === 'Sementes' || cat === 'Fertilizantes';
      const itens: ItemCompra[] = ls.map((l) => {
        const q = num(l.quantidade);
        // frete, IPI, ST e outras despesas entram no preço; o desconto fica separado só onde o cadastro tem desconto
        const acrescimo = (comOutros ? num(l.outros) : 0) - (comDesconto ? 0 : num(l.desconto));
        const preco = round(num(l.preco) + acrescimo / q, 6);
        const it: ItemCompra = { produto: l.produto.trim(), quantidade: l.quantidade, unidade: l.unidade, preco: String(preco), total: '', nota: nota.numero, ...l.extra };
        if (comDesconto && num(l.desconto) > 0) it.desconto = l.desconto;
        if (l.lote) it.lote = l.lote;
        if (l.validade) it.validade = l.validade;
        if (cat === 'Sementes') Object.assign(it, { sementesEmb: l.sementesEmb, pms: l.pms });
        if (cat === 'Fertilizantes' && l.kgEmb) it.kgEmb = l.kgEmb;
        if (cat === 'Defensivos agrícolas') Object.assign(it, { classificacao: l.classificacao, principioAtivo: l.principioAtivo, tamEmb: l.tamEmb });
        if (cat === 'Inoculantes') Object.assign(it, { microrganismos: l.microrganismos, tamEmb: l.tamEmb });
        return it;
      });
      return {
        data: nota.emissao,
        safra,
        categoria: cat,
        cultura: cat === 'Sementes' || cultura ? cultura : '',
        tipo: 'Compra',
        fornecedor: fornecedor.trim(),
        cnpj: nota.cnpj,
        chaveNfe: nota.chave,
        // o XML original fica guardado uma vez só, na primeira compra da nota
        ...(j === 0 ? { xmlNfe: xml } : {}),
        itens: JSON.stringify(itens),
        obs: `Importada do XML da NF-e ${nota.numero}${nota.serie ? ' série ' + nota.serie : ''}`,
      };
    });
    setSalvando(true);
    try {
      await api.saveMany(farm.id, 'precos', registros);
      // lembra o produto escolhido para cada código do fornecedor: na próxima nota já vem preenchido
      const nova: Memoria = { ...memoria };
      for (const l of importadas) nova[chaveMemoria(nota.cnpj, l.item)] = { produto: l.produto.trim(), categoria: l.categoria, unidade: l.unidade, tamEmb: l.tamEmb, kgEmb: l.kgEmb, sementesEmb: l.sementesEmb };
      try {
        const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, nfeProdutos: nova } });
        setFarms(farms.map((x) => (x.id === f.id ? f : x)));
      } catch {
        /* a memória é só conveniência */
      }
      await reload();
      toast(`NF-e ${nota.numero} importada: ${importadas.length} produto(s) em ${registros.length} compra(s). Estoque, financeiro e histórico de preços atualizados.`);
      fechar();
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const msgs = Object.entries(e.fields as unknown as Record<string, Record<string, string>>).map(([i, f]) => `${registros[Number(i)]?.categoria}: ${Object.values(f)[0]}`);
        setErro(msgs.join(' · ') || e.message);
      } else setErro(e instanceof ApiError ? e.message : 'Sem conexão. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  const seletor = (
    <div className="nfe-acoes no-print">
      <input ref={arquivo} type="file" accept=".xml,text/xml,application/xml" hidden onChange={(e) => e.target.files?.[0] && abrir(e.target.files[0])} />
      <button type="button" className="btn" onClick={() => arquivo.current?.click()}>
        Importar XML da nota fiscal
      </button>
      {!nota && erro && <p className="form-erro" role="alert">{erro}</p>}
    </div>
  );
  if (!nota) return seletor;

  const diferenca = round(nota.valorTotal - totalImportado, 2);
  return (
    <>
      {seletor}
      <Panel title={`Revisar NF-e ${nota.numero}`} className="nfe-revisao no-print" aside={<button type="button" className="btn texto" onClick={fechar}>Cancelar</button>}>
        <dl className="nfe-cabecalho">
          <div><dt>Fornecedor</dt><dd>{nota.emitente}</dd></div>
          <div><dt>CNPJ</dt><dd>{formatarCnpj(nota.cnpj)}</dd></div>
          <div><dt>Emissão</dt><dd>{fmtDate(nota.emissao)}</dd></div>
          <div><dt>Número / série</dt><dd>{nota.numero}{nota.serie ? ` / ${nota.serie}` : ''}</dd></div>
          <div><dt>Valor da nota</dt><dd>{money(nota.valorTotal)}</dd></div>
          <div><dt>Produtos / descontos</dt><dd>{money(nota.valorProdutos)} / {money(nota.desconto)}</dd></div>
          <div><dt>Frete, seguro, IPI, ST e outras</dt><dd>{money(nota.frete + nota.seguro + nota.ipi + nota.st + nota.outrasDespesas)}</dd></div>
          {nota.vencimentos.length > 0 && <div><dt>Vencimentos</dt><dd>{nota.vencimentos.map((v) => `${fmtDate(v.data)} ${money(v.valor)}`).join(' · ')}</dd></div>}
          <div className="nfe-chave"><dt>Chave de acesso</dt><dd>{formatarChave(nota.chave)}</dd></div>
        </dl>
        <div className="campos nfe-campos">
          <label className="campo">
            <span>Fornecedor</span>
            <input value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
          </label>
          <label className="campo">
            <span>Safra</span>
            <select value={safra} onChange={(e) => setSafra(e.target.value)}>
              <option value="">Selecione</option>
              {farm.safras.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="campo">
            <span>Cultura{temSementes ? ' (obrigatória para sementes)' : ' (opcional)'}</span>
            <select
              value={cultura}
              onChange={(e) => {
                setCultura(e.target.value);
                setLinhas((ls) => ls.map((l) => (l.categoria === 'Sementes' && !l.pms ? { ...l, sementesEmb: String(sementesPorEmbalagemPadrao(l.unidade, l.pms, e.target.value) || l.sementesEmb) } : l)));
              }}
            >
              <option value="">{temSementes ? 'Selecione' : 'Nenhuma'}</option>
              {culturas.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className="campo-check">
          <input type="checkbox" checked={comOutros} onChange={(e) => setComOutros(e.target.checked)} />
          Incluir frete, seguro, IPI, ST e outras despesas no custo dos produtos
        </label>
        <datalist id="nfe-classificacoes">{CLASSIFICACOES_PRODUTO.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="tabela-wrap">
          <table className="tabela-nfe">
            <thead>
              <tr>
                <th>Produto na nota</th>
                <th>Categoria</th>
                <th>Produto no sistema</th>
                <th>Qtde</th>
                <th>Unidade</th>
                <th>Embalagem</th>
                <th>Preço unit. (R$)</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, k) => {
                const p = pendencia(l);
                const cat = l.categoria;
                const lista = cat ? produtosDa(cat) : [];
                const novo = cat && !lista.some((x) => x.toLowerCase() === l.produto.trim().toLowerCase());
                const emb =
                  cat === 'Sementes' ? ['sementesEmb', 'sementes/emb.'] : cat === 'Fertilizantes' && l.kgEmb ? ['kgEmb', 'kg/emb.'] : cat === 'Defensivos agrícolas' || cat === 'Inoculantes' ? ['tamEmb', `${l.unidade || 'un'}/emb.`] : null;
                return [
                  <tr key={`a${k}`} className={!cat ? 'ignorado' : p ? 'pendente' : ''}>
                    <td className="nfe-desc" data-label="Produto na nota">
                      <strong>{l.item.descricao}</strong>
                      <small>
                        {[l.item.codigo && `cód. ${l.item.codigo}`, l.item.ncm && `NCM ${l.item.ncm}`, `${fmt(l.item.quantidade, 4).replace(/,?0+$/, '')} ${l.item.unidade} × ${money(l.item.valorUnitario)}`].filter(Boolean).join(' · ')}
                      </small>
                    </td>
                    <td data-label="Categoria">
                      <select aria-label={`Categoria do produto ${k + 1}`} value={cat} onChange={(e) => mudar(k, { categoria: e.target.value })}>
                        <option value="">Não importar</option>
                        {CATEGORIAS_COMPRA.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    </td>
                    <td data-label="Produto no sistema">
                      {cat ? (
                        <>
                          <input aria-label={`Produto no sistema ${k + 1}`} list={`nfe-produtos-${k}`} value={l.produto} onChange={(e) => mudar(k, { produto: e.target.value })} />
                          <datalist id={`nfe-produtos-${k}`}>{lista.map((x) => <option key={x} value={x} />)}</datalist>
                          <small className={novo ? 'nfe-novo' : 'nfe-ok'}>{novo ? 'Produto novo' : 'Já cadastrado'}</small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Qtde">
                      <input aria-label={`Quantidade ${k + 1}`} inputMode="decimal" value={l.quantidade} disabled={!cat} onChange={(e) => mudar(k, { quantidade: e.target.value })} />
                    </td>
                    <td data-label="Unidade">
                      <select aria-label={`Unidade ${k + 1}`} value={l.unidade} disabled={!cat} onChange={(e) => mudar(k, { unidade: e.target.value })}>
                        <option value="">—</option>
                        {(cat ? unidadesDaCategoria(cat) : []).map((u) => <option key={u}>{u}</option>)}
                      </select>
                    </td>
                    <td data-label="Embalagem">
                      {emb ? (
                        <input aria-label={`Embalagem ${k + 1}`} inputMode="decimal" placeholder={emb[1]} title={emb[1]} value={l[emb[0] as 'tamEmb']} onChange={(e) => mudar(k, { [emb[0]]: e.target.value })} />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Preço unit. (R$)">
                      <input aria-label={`Preço unitário ${k + 1}`} inputMode="decimal" value={l.preco} disabled={!cat} onChange={(e) => mudar(k, { preco: e.target.value })} />
                    </td>
                    <td className="nfe-total" data-label="Total">{cat ? money(totalLinha(l, comOutros)) : '—'}</td>
                  </tr>,
                  cat ? (
                    <tr key={`b${k}`} className={'nfe-detalhe' + (p ? ' pendente' : '')}>
                      <td colSpan={8}>
                        <div className="nfe-detalhe-campos">
                          <label className="mini">
                            <span>Desconto (R$)</span>
                            <input aria-label={`Desconto ${k + 1}`} inputMode="decimal" value={l.desconto} onChange={(e) => mudar(k, { desconto: e.target.value })} />
                          </label>
                          <label className="mini">
                            <span>Frete, IPI, ST e outras (R$)</span>
                            <input aria-label={`Frete e outros ${k + 1}`} inputMode="decimal" value={l.outros} disabled={!comOutros} onChange={(e) => mudar(k, { outros: e.target.value })} />
                          </label>
                          {cat === 'Defensivos agrícolas' && (
                            <>
                              <label className="mini">
                                <span>Classificação</span>
                                <input list="nfe-classificacoes" value={l.classificacao} onChange={(e) => mudar(k, { classificacao: e.target.value })} />
                              </label>
                              <label className="mini largo">
                                <span>Princípio(s) ativo(s)</span>
                                <input value={l.principioAtivo} onChange={(e) => mudar(k, { principioAtivo: e.target.value })} />
                              </label>
                            </>
                          )}
                          {cat === 'Inoculantes' && (
                            <label className="mini largo">
                              <span>Microrganismos e estirpes</span>
                              <input value={l.microrganismos} onChange={(e) => mudar(k, { microrganismos: e.target.value })} />
                            </label>
                          )}
                          {cat === 'Sementes' && (
                            <label className="mini">
                              <span>PMS (g)</span>
                              <input
                                inputMode="decimal"
                                value={l.pms}
                                onChange={(e) => mudar(k, { pms: e.target.value, sementesEmb: l.unidade !== 'sc' ? String(sementesPorEmbalagemPadrao(l.unidade, e.target.value, cultura) || l.sementesEmb) : l.sementesEmb })}
                              />
                            </label>
                          )}
                          <label className="mini">
                            <span>Lote</span>
                            <input value={l.lote} onChange={(e) => mudar(k, { lote: e.target.value })} />
                          </label>
                          <label className="mini">
                            <span>Validade</span>
                            <input type="date" value={l.validade} onChange={(e) => mudar(k, { validade: e.target.value })} />
                          </label>
                          {p && <span className="nfe-pendencia">{p}</span>}
                        </div>
                      </td>
                    </tr>
                  ) : null,
                ];
              })}
            </tbody>
          </table>
        </div>
        <div className="nfe-rodape">
          <p>
            {importadas.length} de {linhas.length} produto(s) · total importado <strong>{money(totalImportado)}</strong>
            {Math.abs(diferenca) >= 0.01 && <> · diferença para o valor da nota: {money(diferenca)}{importadas.length < linhas.length ? ' (produtos não importados)' : ''}</>}
          </p>
          {erro && <p className="form-erro" role="alert">{erro}</p>}
          <div className="acoes">
            <button type="button" className="btn texto" onClick={fechar} disabled={salvando}>
              Cancelar
            </button>
            <button type="button" className="btn primario" onClick={confirmar} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Confirmar importação'}
            </button>
          </div>
        </div>
      </Panel>
    </>
  );
}

/** Notas importadas, com o XML original para baixar. */
export function NotasImportadas() {
  const { rows } = useApp();
  const notas = new Map<string, { chave: string; data: string; fornecedor: string; valor: number; categorias: string[]; xml: string; numero: string }>();
  for (const r of rows('precos')) {
    if (!r.chaveNfe) continue;
    const x = notas.get(r.chaveNfe) ?? { chave: r.chaveNfe, data: r.data ?? '', fornecedor: r.fornecedor ?? '', valor: 0, categorias: [], xml: '', numero: Number(r.chaveNfe.slice(25, 34)).toString() };
    x.valor += Number(r.valor) || 0;
    x.categorias.push(r.categoria ?? '');
    if (r.xmlNfe) x.xml = r.xmlNfe;
    notas.set(r.chaveNfe, x);
  }
  const lista = [...notas.values()].sort((a, b) => b.data.localeCompare(a.data));
  if (!lista.length) return null;
  const baixar = (x: (typeof lista)[number]) => {
    const url = URL.createObjectURL(new Blob([x.xml], { type: 'application/xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `NFe${x.chave}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <details className="nfe-importadas no-print">
      <summary>Notas fiscais importadas ({lista.length})</summary>
      <div className="tabela-wrap">
        <table className="tabela-centro">
          <thead>
            <tr>
              <th>Emissão</th>
              <th>NF</th>
              <th>Fornecedor</th>
              <th>Categorias</th>
              <th>Valor importado</th>
              <th>XML</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.chave}>
                <td>{fmtDate(x.data)}</td>
                <td title={formatarChave(x.chave)}>{x.numero}</td>
                <td>{x.fornecedor}</td>
                <td>{x.categorias.join(', ')}</td>
                <td>{money(x.valor)}</td>
                <td>{x.xml ? <button type="button" className="btn texto" onClick={() => baixar(x)}>Baixar</button> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
