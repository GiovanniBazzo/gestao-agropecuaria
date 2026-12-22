// Importação do XML da NF-e em Compra X Preço: caixa de arrastar e soltar (vários arquivos), leitura no navegador,
// conferência nota a nota com produto, categoria e embalagem sugeridos, e uma compra por categoria
// (estoque, financeiro e histórico de preços saem das compras, só depois da confirmação).
import { useRef, useState, type DragEvent } from 'react';
import {
  CATEGORIAS_COMPRA,
  CLASSIFICACOES_PRODUTO,
  UNIDADES_CONCENTRACAO,
  ehBiologico,
  CULTURAS,
  TIPOS_FERTILIZANTE,
  baseInsumo,
  categoriaCompra,
  categoriaDoItem,
  classificacaoDoItem,
  culturasUnicas,
  embalagemDaDescricao,
  funcoesAdjuvante,
  funcoesDoItem,
  nomeComercial,
  textoComparavel,
  fmt,
  fmtDate,
  formatarChave,
  formatarCnpj,
  kgPorEmbalagemPadrao,
  lerNfe,
  linhasCompra,
  money,
  produtoCorrespondente,
  qtdExtenso,
  round,
  safraDaData,
  sementesPorEmbalagemPadrao,
  tipoFertilizanteDoItem,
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
import { Panel, Tabs } from './ui.tsx';
import { FuncoesAdjuvante } from './FuncoesAdjuvante.tsx';

interface Linha {
  item: ItemNota;
  categoria: string; // '' = não importar
  /** Fertilizantes: sólidos, líquidos ou foliares (classificação do produto). */
  tipoFert: string;
  produto: string;
  quantidade: string;
  unidade: string;
  tamEmb: string;
  kgEmb: string;
  sementesEmb: string;
  pms: string;
  /** De onde veio o tamanho da embalagem: cadastro, memória, descrição da nota ou padrão. */
  origemEmb: string;
  preco: string;
  desconto: string;
  outros: string;
  classificacao: string;
  principioAtivo: string;
  microrganismos: string;
  /** Defensivos biológicos: concentração do agente e a unidade. */
  concentracao: string;
  unidadeConcentracao: string;
  /** Adjuvantes: funções (antideriva, óleo mineral…). */
  funcoes: string[];
  lote: string;
  validade: string;
  /** Composição herdada do cadastro (fertilizantes). */
  extra: Partial<ItemCompra>;
}
type Memoria = Record<string, { produto: string; categoria: string; tipoFert?: string; unidade?: string; tamEmb?: string; kgEmb?: string; sementesEmb?: string }>;
interface Arquivo {
  id: number;
  nome: string;
  xml: string;
  nota?: NotaFiscal;
  /** Motivo de não importar: arquivo inválido ou nota já importada / repetida. */
  erro?: string;
  situacao: 'lendo' | 'pronta' | 'recusada' | 'importada' | 'pulada';
}

/** Agente biológico escrito na descrição da nota (gênero e espécie), para já vir preenchido. */
function agenteDaDescricao(d: string): string {
  const m = /\b(beauveria|metarhizium|trichoderma|bacillus|purpureocillium|paecilomyces|pochonia|cordyceps|isaria|streptomyces|pseudomonas)\s+([a-z]{4,})/i.exec(d);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2].toLowerCase()}` : '';
}
const num = (s: string) => {
  const v = Number(String(s).replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const str = (x: number) => (x ? String(round(x, 6)) : '');
const chaveMemoria = (cnpj: string, i: ItemNota) => `${cnpj}|${i.codigo || i.descricao}`;
const ehMedida = (u: string) => ['L', 'mL', 'kg', 'g'].includes(u);
/** Campo do tamanho da embalagem de cada linha (todas as categorias). */
function campoEmbalagem(l: Pick<Linha, 'categoria' | 'unidade'>): { campo: 'tamEmb' | 'kgEmb' | 'sementesEmb'; rotulo: string } | null {
  if (!l.categoria) return null;
  if (l.categoria === 'Sementes') return { campo: 'sementesEmb', rotulo: 'sementes por embalagem' };
  if (l.unidade === 'sc' || l.unidade === 'big bag') return { campo: 'kgEmb', rotulo: 'kg por embalagem' };
  if (ehMedida(l.unidade)) return { campo: 'tamEmb', rotulo: `${l.unidade} por embalagem` };
  return null;
}
/** Total do produto na nota: quantidade × preço − desconto + frete/IPI/ST/outras despesas. */
const totalLinha = (l: Linha, comOutros: boolean) => num(l.quantidade) * num(l.preco) - num(l.desconto) + (comOutros ? num(l.outros) : 0);
/** A nota vende em embalagem (galão, caixa, bombona…) e não diz quanto cabe nela. */
const pedeEmbalagem = (l: Linha) => !!l.categoria && l.categoria !== 'Sementes' && !unidadeDoItem(l.item.unidade, l.categoria) && ehMedida(l.unidade) && !(num(l.tamEmb) > 0);
const valorCategoria = (l: Pick<Linha, 'categoria' | 'tipoFert'>) => (l.categoria === 'Fertilizantes' ? `Fertilizantes|${l.tipoFert}` : l.categoria);

/** Confere o XML colado antes de processar: vazio, incompleto (cortado na cópia) ou mal formado. */
function problemaXmlColado(texto: string): string {
  const t = texto.trim();
  if (!t) return 'Cole o conteúdo do XML da nota.';
  if (!t.startsWith('<')) return 'O conteúdo colado não é um XML: ele deve começar com "<" (por exemplo, <?xml ...?> ou <nfeProc ...>).';
  if (!/<infNFe[\s>]/.test(t)) return 'O XML colado não é de uma NF-e: não foi encontrado o grupo <infNFe>.';
  if (!/<\/(nfeProc|NFe)>\s*$/.test(t)) return 'O XML parece incompleto: falta o fechamento </NFe> ou </nfeProc> no final. Copie o arquivo inteiro e cole de novo.';
  const doc = new DOMParser().parseFromString(t, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return 'O XML está incompleto ou com erro de formatação. Copie o conteúdo inteiro do arquivo e cole de novo.';
  return '';
}

/** Botão e caixa de importação (arrastar e soltar ou colar o XML), com a fila de notas para conferir. */
export function ImportarNfe() {
  const { db } = useApp();
  const arquivo = useRef<HTMLInputElement>(null);
  const [aberta, setAberta] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [arquivos, setArquivos] = useState<Arquivo[]>([]);
  const [lendo, setLendo] = useState<{ feitos: number; total: number } | null>(null);
  const [conferindo, setConferindo] = useState<number | null>(null);
  const [modo, setModo] = useState<'arquivo' | 'colar'>('arquivo');
  const [colado, setColado] = useState('');
  const [erroColado, setErroColado] = useState('');
  const seq = useRef(0);

  async function adicionar(lista: FileList | File[]) {
    const fs = [...lista];
    if (!fs.length) return;
    setLendo({ feitos: 0, total: fs.length });
    const novos: Arquivo[] = [];
    const chaves = new Set(arquivos.filter((a) => a.nota && a.situacao !== 'recusada').map((a) => a.nota!.chave));
    for (const [k, f] of fs.entries()) {
      const a: Arquivo = { id: ++seq.current, nome: f.name, xml: '', situacao: 'lendo' };
      if (!/\.xml$/i.test(f.name) && !/xml/.test(f.type)) {
        novos.push({ ...a, situacao: 'recusada', erro: 'Formato não aceito: envie o arquivo .xml da nota.' });
      } else {
        try {
          const xml = await f.text();
          const nota = lerNfe(xml);
          const ja = (db.precos ?? []).filter((r) => r.chaveNfe === nota.chave);
          if (ja.length) novos.push({ ...a, xml, nota, situacao: 'recusada', erro: `Nota já importada em ${fmtDate(ja[0].data)} (${ja.map((r) => r.categoria).join(', ')}).` });
          else if (chaves.has(nota.chave)) novos.push({ ...a, xml, nota, situacao: 'recusada', erro: 'Nota repetida nesta importação.' });
          else {
            chaves.add(nota.chave);
            novos.push({ ...a, xml, nota, situacao: 'pronta' });
          }
        } catch (e) {
          novos.push({ ...a, situacao: 'recusada', erro: e instanceof Error ? e.message : 'Não foi possível ler o XML.' });
        }
      }
      setLendo({ feitos: k + 1, total: fs.length });
    }
    setArquivos((xs) => [...xs, ...novos]);
    setLendo(null);
    if (arquivo.current) arquivo.current.value = '';
  }
  /** XML colado: confere se está completo e segue o mesmo processamento dos arquivos (duplicidade pela chave, conferência). */
  async function processarColado() {
    const erro = problemaXmlColado(colado);
    setErroColado(erro);
    if (erro) return;
    const n = arquivos.filter((a) => a.nome.startsWith('XML colado')).length + 1;
    await adicionar([new File([colado.trim()], `XML colado ${n}.xml`, { type: 'text/xml' })]);
    setColado('');
  }
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void adicionar(e.dataTransfer.files);
  };
  const prontas = arquivos.filter((a) => a.situacao === 'pronta');
  const proxima = (depoisDe?: number) => arquivos.find((a) => a.situacao === 'pronta' && a.id !== depoisDe)?.id ?? null;
  const marcar = (id: number, situacao: Arquivo['situacao']) => {
    setArquivos((xs) => xs.map((a) => (a.id === id ? { ...a, situacao } : a)));
    setConferindo(proxima(id));
  };
  const fechar = () => {
    setAberta(false);
    setArquivos([]);
    setConferindo(null);
  };
  const emConferencia = arquivos.find((a) => a.id === conferindo);
  const posicao = emConferencia ? arquivos.filter((a) => a.nota && a.situacao !== 'recusada').findIndex((a) => a.id === conferindo) + 1 : 0;
  const totalFila = arquivos.filter((a) => a.nota && a.situacao !== 'recusada').length;

  if (!aberta)
    return (
      <div className="nfe-acoes no-print">
        <button type="button" className="btn" onClick={() => setAberta(true)}>
          Importar nota fiscal XML
        </button>
      </div>
    );
  if (emConferencia?.nota)
    return (
      <RevisaoNota
        key={emConferencia.id}
        nota={emConferencia.nota}
        xml={emConferencia.xml}
        posicao={totalFila > 1 ? `Nota ${posicao} de ${totalFila}` : ''}
        onImportada={() => marcar(emConferencia.id, 'importada')}
        onPular={() => marcar(emConferencia.id, 'pulada')}
        onVoltar={() => setConferindo(null)}
      />
    );
  return (
    <Panel title="Importar notas fiscais (XML)" className="nfe-caixa no-print" aside={<button type="button" className="btn texto" onClick={fechar}>Fechar</button>}>
      <Tabs<'arquivo' | 'colar'>
        label="Forma de importação"
        value={modo}
        onChange={setModo}
        options={[
          ['arquivo', 'Arquivo XML'],
          ['colar', 'Colar XML'],
        ]}
      />
      {modo === 'arquivo' ? (
        <div
          className={'nfe-soltar' + (arrastando ? ' ativo' : '')}
          onDragEnter={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false);
          }}
          onDrop={soltar}
        >
          <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M12 18v-6M9.5 14.5 12 12l2.5 2.5" />
          </svg>
          <strong>Arraste e solte seus arquivos XML aqui</strong>
          <span className="muted">ou selecione os arquivos do dispositivo</span>
          <input ref={arquivo} type="file" accept=".xml,text/xml,application/xml" multiple hidden onChange={(e) => e.target.files && void adicionar(e.target.files)} />
          <button type="button" className="btn primario" onClick={() => arquivo.current?.click()}>
            Selecionar arquivos
          </button>
          <small className="muted">Formato aceito: .xml (NF-e). Os dados aparecem para conferência antes de salvar.</small>
        </div>
      ) : (
        <div className="nfe-colar">
          <label className="campo largo">
            <span>Conteúdo do XML da NF-e</span>
            <textarea
              value={colado}
              onChange={(e) => {
                setColado(e.target.value);
                setErroColado('');
              }}
              rows={10}
              spellCheck={false}
              placeholder={'Cole aqui o conteúdo completo do XML da nota (de <?xml ... ?> ou <nfeProc ...> até </nfeProc>).'}
              aria-describedby="nfe-colar-info"
            />
          </label>
          <div className="nfe-colar-rodape">
            <small id="nfe-colar-info" className="muted">
              {colado.length.toLocaleString('pt-BR')} caractere(s)
            </small>
            <div className="acoes">
              <button type="button" className="btn texto" disabled={!colado} onClick={() => { setColado(''); setErroColado(''); }}>
                Limpar
              </button>
              <button type="button" className="btn primario" disabled={!colado.trim() || !!lendo} onClick={() => void processarColado()}>
                Adicionar XML colado
              </button>
            </div>
          </div>
          {erroColado && <p className="form-erro" role="alert">{erroColado}</p>}
          <small className="muted">O XML colado é tratado como um arquivo: a nota repetida é recusada pela chave de acesso, os dados aparecem para conferência antes de salvar e o XML original fica guardado com a compra.</small>
        </div>
      )}
      {lendo && (
        <div className="nfe-progresso" role="status">
          <span>
            Lendo arquivos… {lendo.feitos} de {lendo.total}
          </span>
          <progress max={lendo.total} value={lendo.feitos} />
        </div>
      )}
      {arquivos.length > 0 && (
        <ul className="nfe-arquivos">
          {arquivos.map((a) => (
            <li key={a.id} className={'nfe-arq-' + a.situacao}>
              <div>
                <strong>{a.nome}</strong>
                {a.nota && (
                  <small>
                    NF {a.nota.numero} · {a.nota.emitente} · {fmtDate(a.nota.emissao)} · {money(a.nota.valorTotal)} · {a.nota.itens.length} produto(s)
                  </small>
                )}
                {a.erro && <small className="nfe-pendencia">{a.erro}</small>}
              </div>
              <span className="nfe-situacao">{{ lendo: 'Lendo', pronta: 'Pronta para conferir', recusada: 'Não será importada', importada: 'Importada', pulada: 'Pulada' }[a.situacao]}</span>
              {(a.situacao === 'pronta' || a.situacao === 'recusada') && (
                <button type="button" className="btn texto" aria-label={`Remover ${a.nome}`} onClick={() => setArquivos((xs) => xs.filter((x) => x.id !== a.id))}>
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="nfe-rodape">
        <p className="muted small">Estoque e financeiro só mudam depois que você confirmar cada nota.</p>
        <div className="acoes">
          <button type="button" className="btn primario" disabled={!prontas.length || !!lendo} onClick={() => setConferindo(proxima())}>
            {prontas.length > 1 ? `Conferir ${prontas.length} notas` : 'Conferir nota'}
          </button>
        </div>
      </div>
    </Panel>
  );
}

/** Conferência de uma nota: produto, categoria, embalagem, preços; grava uma compra por categoria. */
function RevisaoNota(props: { nota: NotaFiscal; xml: string; posicao: string; onImportada: () => void; onPular: () => void; onVoltar: () => void }) {
  const { nota, xml } = props;
  const { db, farm, farms, setFarms, reload, toast, safraFiltro } = useApp();
  const compras = linhasCompra(db).filter((l) => l.tipo === 'Compra');
  const memoria = (farm.propriedade.nfeProdutos ?? {}) as Memoria;
  const culturas = culturasUnicas([...CULTURAS, ...((farm.propriedade.culturas ?? []) as { cultura?: string }[]).map((c) => c.cultura ?? '')]);
  /** Compras da categoria; adjuvantes antigos, lançados como defensivo classificado como adjuvante, também contam. */
  const daCategoria = (l: LinhaCompra, cat: string) => l.categoria === cat || (cat === 'Adjuvantes' && /adjuv/i.test(l.classificacao ?? ''));
  const produtosDa = (cat: string) => [...new Set(compras.filter((l) => daCategoria(l, cat)).map((l) => l.produto.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  // o mesmo produto em outra embalagem é o mesmo cadastro (compara o nome comercial)
  const mesmoNome = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() || textoComparavel(nomeComercial(a)) === textoComparavel(nomeComercial(b));
  const cadastro = (cat: string, produto: string): LinhaCompra | undefined => [...compras].reverse().find((l) => daCategoria(l, cat) && mesmoNome(l.produto, produto));

  /** Preenche produto, unidade, embalagem e dados do cadastro para a categoria e o produto escolhidos. */
  function montar(item: ItemNota, categoria: string, tipoFert: string, produto: string | undefined, culturaAtual: string, base?: Linha): Linha {
    const lembrado = memoria[chaveMemoria(nota.cnpj, item)];
    const nome = produto ?? (lembrado?.categoria === categoria ? lembrado.produto : '') ?? '';
    // produto novo: só o nome comercial (a embalagem vai para o tamanho; a descrição original fica guardada)
    const prod = nome || produtoCorrespondente(item.descricao, produtosDa(categoria)) || nomeComercial(item.descricao);
    const c = cadastro(categoria, prod);
    const doLembrado = lembrado?.produto === prod ? lembrado : undefined;
    let unidade = unidadeDoItem(item.unidade, categoria);
    let tamEmb = '';
    let origemEmb = '';
    if (categoria && categoria !== 'Sementes' && !unidade) {
      // galão, caixa, bombona, saco avulso: a quantidade é o nº de embalagens; o tamanho vem do cadastro, da memória ou da descrição
      const desc = embalagemDaDescricao(item.descricao);
      const uNota = item.unidade.toUpperCase().replace(/[^A-Z]/g, '');
      // galão, bombona e frasco são de produto líquido; saco, caixa e pacote, de sólido (o tamanho ainda precisa ser conferido)
      const padrao = /^(GL|GAL|GALAO|BD|BOMB|BOMBONA|FR|FRASCO|TB|TAMBOR)$/.test(uNota) || /líquidos|foliares/.test(tipoFert) ? 'L' : /^(SC|SACO|CX|CAIXA|PCT|PACOTE|BL)$/.test(uNota) ? 'kg' : '';
      unidade = doLembrado?.unidade || c?.unidade || desc?.unidade || padrao;
      tamEmb = doLembrado?.tamEmb || c?.tamEmb || (desc && desc.unidade === unidade ? desc.tam : '');
      origemEmb = doLembrado?.tamEmb ? 'última importação' : c?.tamEmb ? 'cadastro do produto' : tamEmb ? 'descrição da nota' : '';
    } else if (!unidade && c) unidade = c.unidade;
    if (unidade && categoria && !unidadesDaCategoria(categoria).includes(unidade)) unidade = '';
    const mesmaUnidade = c && c.unidade === unidade;
    const pms = c?.pms ?? '';
    let kgEmb = '';
    if (categoria === 'Fertilizantes' && (unidade === 'sc' || unidade === 'big bag')) {
      const desc = embalagemDaDescricao(item.descricao);
      kgEmb = (mesmaUnidade && c?.kgEmb) || doLembrado?.kgEmb || (desc?.unidade === 'kg' ? desc.tam : '') || String(kgPorEmbalagemPadrao(unidade));
      origemEmb = mesmaUnidade && c?.kgEmb ? 'cadastro do produto' : doLembrado?.kgEmb ? 'última importação' : desc?.unidade === 'kg' ? 'descrição da nota' : 'padrão (confira)';
    }
    let sementesEmb = '';
    if (categoria === 'Sementes') {
      sementesEmb = (mesmaUnidade && c?.sementesEmb) || doLembrado?.sementesEmb || String(sementesPorEmbalagemPadrao(unidade, pms, culturaAtual) || '');
      origemEmb = mesmaUnidade && c?.sementesEmb ? 'cadastro do produto' : doLembrado?.sementesEmb ? 'última importação' : sementesEmb ? 'padrão (confira)' : '';
    }
    return {
      item,
      categoria,
      tipoFert: categoria === 'Fertilizantes' ? tipoFert || (TIPOS_FERTILIZANTE.includes(c?.classificacao ?? '') ? c!.classificacao! : '') || doLembrado?.tipoFert || tipoFertilizanteDoItem(item) : '',
      produto: prod,
      quantidade: base?.quantidade ?? String(item.quantidade),
      unidade,
      tamEmb,
      kgEmb,
      sementesEmb,
      pms: categoria === 'Sementes' ? pms : '',
      origemEmb,
      preco: base?.preco ?? str(item.valorUnitario),
      desconto: base?.desconto ?? str(item.desconto),
      outros: base?.outros ?? str(item.outros),
      classificacao: categoria === 'Defensivos agrícolas' ? c?.classificacao || classificacaoDoItem(item) : '',
      principioAtivo: categoria === 'Defensivos agrícolas' ? c?.principioAtivo ?? '' : '',
      microrganismos: categoria === 'Inoculantes' ? c?.microrganismos ?? '' : categoria === 'Defensivos agrícolas' ? c?.microrganismos || agenteDaDescricao(item.descricao) : '',
      concentracao: categoria === 'Defensivos agrícolas' ? c?.concentracao ?? '' : '',
      unidadeConcentracao: categoria === 'Defensivos agrícolas' ? c?.unidadeConcentracao ?? '' : '',
      funcoes: categoria === 'Adjuvantes' ? (c && c.categoria === 'Adjuvantes' && funcoesAdjuvante(c.classificacao).length ? funcoesAdjuvante(c.classificacao) : funcoesDoItem(item.descricao)) : [],
      lote: base?.lote ?? item.lote,
      validade: base?.validade ?? item.validade,
      extra: categoria === 'Fertilizantes' && c ? { n: c.n, p: c.p, k: c.k, s: c.s, micros: c.micros } : {},
    };
  }

  // estado inicial: categoria pela memória do fornecedor ou pelo NCM; cultura das sementes já compradas ou da descrição
  const [inicio] = useState(() => {
    const cats = nota.itens.map((i) => memoria[chaveMemoria(nota.cnpj, i)] ?? { categoria: produtoCorrespondente(i.descricao, produtosDa('Adjuvantes')) ? 'Adjuvantes' : categoriaDoItem(i), tipoFert: '' });
    let cult = '';
    nota.itens.forEach((i, k) => {
      if (cult || cats[k].categoria !== 'Sementes') return;
      const p = produtoCorrespondente(i.descricao, produtosDa('Sementes'));
      cult = (p && cadastro('Sementes', p)?.cultura) || culturas.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(i.descricao)) || '';
    });
    const s = safraDaData(nota.emissao);
    return {
      cultura: cult,
      safra: farm.safras.includes(s) ? s : farm.safras.includes(safraFiltro) ? safraFiltro : (farm.safra_ativa ?? ''),
      linhas: nota.itens.map((i, k) => montar(i, cats[k].categoria, cats[k].tipoFert ?? '', undefined, cult)),
    };
  });
  const [linhas, setLinhas] = useState<Linha[]>(inicio.linhas);
  const [fornecedor, setFornecedor] = useState(nota.emitente);
  const [safra, setSafra] = useState(inicio.safra);
  const [cultura, setCultura] = useState(inicio.cultura);
  const [comOutros, setComOutros] = useState(true);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const mudar = (k: number, patch: Partial<Linha>) =>
    setLinhas((ls) =>
      ls.map((l, j) => {
        if (j !== k) return l;
        if ('categoria' in patch) return patch.categoria ? montar(l.item, patch.categoria, patch.tipoFert ?? '', undefined, cultura, l) : { ...l, categoria: '', tipoFert: '' };
        if ('produto' in patch) return { ...montar(l.item, l.categoria, l.tipoFert, patch.produto, cultura, l), produto: patch.produto ?? '' };
        const y = { ...l, ...patch };
        if ('unidade' in patch) {
          if (y.categoria === 'Sementes') y.sementesEmb = String(sementesPorEmbalagemPadrao(y.unidade, y.pms, cultura) || '');
          if (y.categoria === 'Fertilizantes') y.kgEmb = y.unidade === 'sc' || y.unidade === 'big bag' ? String(kgPorEmbalagemPadrao(y.unidade)) : '';
          if (!ehMedida(y.unidade)) y.tamEmb = '';
        }
        if ('tamEmb' in patch || 'kgEmb' in patch || 'sementesEmb' in patch) y.origemEmb = 'informado';
        return y;
      }),
    );

  const importadas = linhas.filter((l) => l.categoria);
  const temSementes = importadas.some((l) => l.categoria === 'Sementes');
  const totalImportado = round(importadas.reduce((a, l) => a + totalLinha(l, comOutros), 0), 2);
  /** Problemas que impedem salvar, por linha (o servidor confere de novo). */
  const pendencia = (l: Linha): string => {
    if (!l.categoria) return '';
    if (!l.produto.trim()) return 'Informe o produto.';
    if (!(num(l.quantidade) > 0)) return 'Informe a quantidade.';
    if (!l.unidade) return `A nota vende em ${l.item.unidade}: escolha a unidade (L, kg…) e o tamanho da embalagem.`;
    if (!(num(l.preco) > 0)) return 'Informe o preço unitário.';
    if (pedeEmbalagem(l)) return `Não foi possível identificar a capacidade da embalagem (${l.item.unidade}): confira e informe quanto cabe em cada uma.`;
    if (l.categoria === 'Fertilizantes' && (l.unidade === 'sc' || l.unidade === 'big bag') && !(num(l.kgEmb) > 0)) return 'Informe os kg por embalagem.';
    if (l.categoria === 'Defensivos agrícolas' && ehBiologico(l.classificacao) && !l.microrganismos.trim()) return 'Informe o microrganismo ou agente biológico.';
    if (l.categoria === 'Defensivos agrícolas' && ehBiologico(l.classificacao) && l.concentracao.trim() && !l.unidadeConcentracao) return 'Escolha a unidade da concentração.';
    if (l.categoria === 'Defensivos agrícolas' && !l.principioAtivo.trim() && !ehBiologico(l.classificacao) && !/adjuv|foliar|biol|bioestim|inocul/i.test(l.classificacao)) return 'Informe o princípio ativo.';
    if (l.categoria === 'Inoculantes' && !l.microrganismos.trim()) return 'Informe os microrganismos.';
    if (l.categoria === 'Sementes' && !(num(l.sementesEmb) > 0)) return 'Informe as sementes por embalagem ou o PMS.';
    return '';
  };
  /** Quantidade total na unidade do estoque e preço por L/kg (ou por mil sementes). */
  const resumo = (l: Linha) => {
    const total = totalLinha(l, comOutros);
    if (l.categoria === 'Sementes') {
      const s = num(l.quantidade) * num(l.sementesEmb);
      return s > 0 ? `${fmt(s, 0)} sementes · ${money(total / (s / 1000))}/mil` : '';
    }
    const b = baseInsumo(l.unidade, l.kgEmb, l.tamEmb);
    const q = num(l.quantidade) * b.fator;
    return q > 0 && l.unidade ? `${qtdExtenso(q, b.unidade, 2)} · ${money(total / q)}/${b.unidade}` : '';
  };

  async function confirmar() {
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
        if (cat === 'Fertilizantes') Object.assign(it, { classificacao: l.tipoFert, kgEmb: l.kgEmb, tamEmb: l.tamEmb });
        if (cat === 'Defensivos agrícolas') Object.assign(it, { classificacao: l.classificacao, principioAtivo: l.principioAtivo, tamEmb: l.tamEmb });
        if (cat === 'Defensivos agrícolas' && ehBiologico(l.classificacao)) Object.assign(it, { microrganismos: l.microrganismos, concentracao: l.concentracao, unidadeConcentracao: l.unidadeConcentracao });
        if (cat === 'Inoculantes') Object.assign(it, { microrganismos: l.microrganismos, tamEmb: l.tamEmb });
        if (cat === 'Adjuvantes') Object.assign(it, { classificacao: l.funcoes.join('; '), tamEmb: l.tamEmb });
        // a descrição original da nota fica guardada no item (o cadastro usa só o nome comercial)
        if (l.item.descricao.trim() !== it.produto) it.descricaoNota = l.item.descricao.trim();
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
      for (const l of importadas)
        nova[chaveMemoria(nota.cnpj, l.item)] = { produto: l.produto.trim(), categoria: l.categoria, tipoFert: l.tipoFert, unidade: l.unidade, tamEmb: l.tamEmb, kgEmb: l.kgEmb, sementesEmb: l.sementesEmb };
      try {
        const f = await api.updateFarm(farm.id, { propriedade: { ...farm.propriedade, nfeProdutos: nova } });
        setFarms(farms.map((x) => (x.id === f.id ? f : x)));
      } catch {
        /* a memória é só conveniência */
      }
      await reload();
      toast(`NF-e ${nota.numero} importada: ${importadas.length} produto(s) em ${registros.length} compra(s). Estoque, financeiro e histórico de preços atualizados.`);
      props.onImportada();
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const msgs = Object.entries(e.fields as unknown as Record<string, Record<string, string>>).map(([i, f]) => `${registros[Number(i)]?.categoria}: ${Object.values(f)[0]}`);
        setErro(msgs.join(' · ') || e.message);
      } else setErro(e instanceof ApiError ? e.message : 'Sem conexão. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  const diferenca = round(nota.valorTotal - totalImportado, 2);
  return (
    <Panel
      title={`Conferir NF-e ${nota.numero}${props.posicao ? ` · ${props.posicao}` : ''}`}
      className="nfe-revisao no-print"
      aside={
        <button type="button" className="btn texto" onClick={props.onVoltar} disabled={salvando}>
          Voltar aos arquivos
        </button>
      }
    >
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
              setLinhas((ls) => ls.map((l) => (l.categoria === 'Sementes' && !l.pms && l.origemEmb !== 'informado' ? { ...l, sementesEmb: String(sementesPorEmbalagemPadrao(l.unidade, l.pms, e.target.value) || l.sementesEmb) } : l)));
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
              <th>Qtde de embalagens</th>
              <th>Unidade</th>
              <th>Tamanho da embalagem</th>
              <th>Preço por embalagem (R$)</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, k) => {
              const p = pendencia(l);
              const cat = l.categoria;
              const lista = cat ? produtosDa(cat) : [];
              const novo = cat && !lista.some((x) => x.toLowerCase() === l.produto.trim().toLowerCase());
              const emb = campoEmbalagem(l);
              const r = cat ? resumo(l) : '';
              return [
                <tr key={`a${k}`} className={!cat ? 'ignorado' : p ? 'pendente' : ''}>
                  <td className="nfe-desc" data-label="Produto na nota">
                    <strong>{l.item.descricao}</strong>
                    <small>
                      {[l.item.codigo && `cód. ${l.item.codigo}`, l.item.ncm && `NCM ${l.item.ncm}`, `${fmt(l.item.quantidade, 4).replace(/,?0+$/, '')} ${l.item.unidade} × ${money(l.item.valorUnitario)}`].filter(Boolean).join(' · ')}
                    </small>
                  </td>
                  <td data-label="Categoria">
                    <select
                      aria-label={`Categoria do produto ${k + 1}`}
                      value={valorCategoria(l)}
                      onChange={(e) => {
                        const [c, t] = e.target.value.split('|');
                        mudar(k, { categoria: c, tipoFert: t ?? '' });
                      }}
                    >
                      <option value="">Não importar</option>
                      <option value="Sementes">Sementes</option>
                      {TIPOS_FERTILIZANTE.map((t) => <option key={t} value={`Fertilizantes|${t}`}>{t}</option>)}
                      <option value="Defensivos agrícolas">Defensivos agrícolas</option>
                      <option value="Adjuvantes">Adjuvantes</option>
                      <option value="Inoculantes">Inoculantes</option>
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
                  <td data-label="Qtde de embalagens">
                    <input aria-label={`Quantidade ${k + 1}`} inputMode="decimal" value={l.quantidade} disabled={!cat} onChange={(e) => mudar(k, { quantidade: e.target.value })} />
                  </td>
                  <td data-label="Unidade">
                    <select aria-label={`Unidade ${k + 1}`} value={l.unidade} disabled={!cat} onChange={(e) => mudar(k, { unidade: e.target.value })}>
                      <option value="">—</option>
                      {(cat ? unidadesDaCategoria(cat) : []).map((u) => <option key={u}>{u}</option>)}
                    </select>
                  </td>
                  <td data-label="Tamanho da embalagem">
                    {emb ? (
                      <>
                        <input
                          aria-label={`Tamanho da embalagem ${k + 1}`}
                          inputMode="decimal"
                          placeholder={emb.campo === 'tamEmb' ? 'avulso' : ''}
                          title={emb.rotulo}
                          value={l[emb.campo]}
                          onChange={(e) => mudar(k, { [emb.campo]: e.target.value })}
                        />
                        <small>{emb.rotulo}</small>
                        {l.origemEmb && l.origemEmb !== 'informado' && <small className={/padrão|descrição/.test(l.origemEmb) ? 'nfe-novo' : 'nfe-ok'}>{l.origemEmb}</small>}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Preço por embalagem (R$)">
                    <input aria-label={`Preço unitário ${k + 1}`} inputMode="decimal" value={l.preco} disabled={!cat} onChange={(e) => mudar(k, { preco: e.target.value })} />
                  </td>
                  <td className="nfe-total" data-label="Total">
                    {cat ? money(totalLinha(l, comOutros)) : '—'}
                    {r && <small>{r}</small>}
                  </td>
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
                              <span>{ehBiologico(l.classificacao) ? 'Princípio ativo / composição (opcional)' : 'Princípio(s) ativo(s)'}</span>
                              <input value={l.principioAtivo} onChange={(e) => mudar(k, { principioAtivo: e.target.value })} />
                            </label>
                            {ehBiologico(l.classificacao) && (
                              <>
                                <label className="mini largo">
                                  <span>Microrganismo / agente biológico</span>
                                  <input aria-label={`Agente biológico ${k + 1}`} value={l.microrganismos} onChange={(e) => mudar(k, { microrganismos: e.target.value })} />
                                </label>
                                <label className="mini">
                                  <span>Concentração</span>
                                  <input aria-label={`Concentração ${k + 1}`} inputMode="decimal" placeholder="ex.: 1 x 10^9" value={l.concentracao} onChange={(e) => mudar(k, { concentracao: e.target.value })} />
                                </label>
                                <label className="mini">
                                  <span>Unidade</span>
                                  <select aria-label={`Unidade da concentração ${k + 1}`} value={l.unidadeConcentracao} onChange={(e) => mudar(k, { unidadeConcentracao: e.target.value })}>
                                    <option value="">Selecione</option>
                                    {UNIDADES_CONCENTRACAO.map((u) => (
                                      <option key={u}>{u}</option>
                                    ))}
                                  </select>
                                </label>
                              </>
                            )}
                          </>
                        )}
                        {cat === 'Fertilizantes' && (
                          <>
                            {(['n', 'p', 'k', 's'] as const).map((x) => (
                              <label key={x} className="mini nfe-nutriente">
                                <span>{x.toUpperCase()} (%)</span>
                                <input inputMode="decimal" value={(l.extra[x] as string | undefined) ?? ''} onChange={(e) => mudar(k, { extra: { ...l.extra, [x]: e.target.value } })} />
                              </label>
                            ))}
                            <label className="mini largo">
                              <span>Micronutrientes e outros (ex.: B 10; Zn 5)</span>
                              <input
                                value={(l.extra.micros ?? []).map((m) => `${m.nome} ${m.pct}`).join('; ')}
                                onChange={(e) =>
                                  mudar(k, {
                                    extra: {
                                      ...l.extra,
                                      micros: e.target.value
                                        .split(';')
                                        .map((t) => /^\s*([^\d]+?)\s*([\d.,]+)?\s*%?\s*$/.exec(t))
                                        .filter((m): m is RegExpExecArray => !!m && !!m[1].trim())
                                        .map((m) => ({ nome: m[1].trim(), pct: (m[2] ?? '').replace(',', '.') })),
                                    },
                                  })
                                }
                              />
                            </label>
                          </>
                        )}
                        {cat === 'Adjuvantes' && <FuncoesAdjuvante value={l.funcoes} onChange={(v) => mudar(k, { funcoes: v })} />}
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
                              onChange={(e) => mudar(k, { pms: e.target.value, sementesEmb: l.unidade !== 'sc' && l.origemEmb !== 'informado' ? String(sementesPorEmbalagemPadrao(l.unidade, e.target.value, cultura) || l.sementesEmb) : l.sementesEmb })}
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
          <button type="button" className="btn texto" onClick={props.onPular} disabled={salvando}>
            {props.posicao ? 'Pular esta nota' : 'Cancelar'}
          </button>
          <button type="button" className="btn primario" onClick={confirmar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar importação'}
          </button>
        </div>
      </div>
    </Panel>
  );
}

/**
 * Notas importadas, com o XML original para baixar. A importação é geral, mas cada aba mostra só as notas que têm
 * produtos das suas categorias, com o valor dessas categorias (a mesma nota aparece em cada aba que lhe diz respeito).
 */
export function NotasImportadas(props: { categorias?: string[] }) {
  const { rows } = useApp();
  // o XML original fica gravado num só registro da nota (que pode ser de outra categoria)
  const xmls = new Map<string, string>();
  for (const r of rows('precos')) if (r.chaveNfe && r.xmlNfe) xmls.set(r.chaveNfe, r.xmlNfe);
  const daAba = (r: Rec) => !props.categorias || props.categorias.includes(categoriaCompra(r));
  const notas = new Map<string, { chave: string; data: string; fornecedor: string; valor: number; categorias: string[]; xml: string; numero: string }>();
  for (const r of rows('precos')) {
    if (!r.chaveNfe || !daAba(r)) continue;
    const x = notas.get(r.chaveNfe) ?? { chave: r.chaveNfe, data: r.data ?? '', fornecedor: r.fornecedor ?? '', valor: 0, categorias: [], xml: '', numero: Number(r.chaveNfe.slice(25, 34)).toString() };
    x.valor += Number(r.valor) || 0;
    x.categorias.push(categoriaCompra(r));
    x.xml = xmls.get(r.chaveNfe) ?? '';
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
              <th>{props.categorias ? 'Valor desta categoria' : 'Valor importado'}</th>
              <th>XML</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => (
              <tr key={x.chave}>
                <td>{fmtDate(x.data)}</td>
                <td title={formatarChave(x.chave)}>{x.numero}</td>
                <td>{x.fornecedor}</td>
                <td>{[...new Set(x.categorias)].join(', ')}</td>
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
