// Definição de todos os módulos (cadastros) da propriedade.
// Usada pelo frontend (formulários/tabelas) e pela API (validação).

export type FieldType =
  | 'text'
  | 'number'
  | 'positive'
  | 'integer'
  | 'year'
  | 'date'
  | 'select'
  | 'textarea'
  | 'photo'
  | 'safra'
  | 'area' // referência a um talhão (id)
  | 'animal' // referência a um animal/lote do rebanho (id)
  | 'vaca' // referência a um animal do gado de leite (id)
  | 'machine' // referência a uma máquina (id)
  | 'cultura' // cultura (lista padrão + culturas da propriedade)
  | 'itens' // lista de produtos de uma compra (JSON)
  | 'micros' // micronutrientes do fertilizante com % (JSON)
  | 'cultivares' // cultivares do plantio, com área, sementes por metro e PMS (JSON)
  | 'fertilizantes' // fertilizantes de base do plantio, com dose e área (JSON)
  | 'tratamentos' // tratamento de sementes cobrado por kg de semente tratada (JSON)
  | 'insumo' // produto do estoque (chave do saldo)
  | 'fotos' // várias fotos padronizadas (JSON)
  | 'documentos' // documentos anexados (JSON)
  | 'produtosAplicacao' // produtos de uma entrada de aplicação (JSON)
  | 'maquinasOp' // máquinas, implementos e diesel de uma operação (JSON)
  | 'inoculantes' // inoculantes do plantio (JSON)
  | 'talhoesAplicacao' // talhões de uma aplicação, cada um com área total ou parcial (JSON)
  | 'talhoesArrendamento' // talhões de um arrendamento, com a área arrendada de cada um (JSON)
  | 'parcelas' // parcelas com vencimento, valor e pagamento (JSON)
  | 'antecipacoes' // amortizações antecipadas de um financiamento (JSON)
  | 'insumosPlano' | 'mixPlano'; // insumos previstos num planejamento, com dose por hectare (JSON)

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  /** Calculado automaticamente; não aparece no formulário. */
  computed?: boolean;
  /** Campos mostrados apenas quando a condição é verdadeira. */
  showIf?: (r: Rec) => boolean;
  hint?: string;
  /** Foto padronizada: recortada e redimensionada para este tamanho (px). */
  foto?: { largura: number; altura: number };
  /** Sugestões de preenchimento (ex.: produtos já comprados). */
  sugestoes?: 'insumos' | 'categoriasFinanceiro' | 'classificacoes' | 'tratamentosSemente' | 'pluviometros' | 'entradas' | 'tiposAplicacao' | 'lotes' | 'alimentos' | 'lotesLeite' | 'formulacoes' | 'cultivaresPlantio' | 'ocorrencias' | 'estadios' | 'aplicacoesTalhao' | 'cultivaresCultura';
  /** Etapa do formulário em que o campo aparece (ex.: Identificação, Sementes). */
  grupo?: string;
  /** Data de término: o calendário abre no mês da data deste campo, que também é o mínimo. */
  inicioDe?: string;
  /** Na linha de total da tabela: média ponderada por este campo (ex.: custo por ha ponderado pela área), em vez da soma. */
  mediaPor?: string;
  /** Rótulo curto no cabeçalho da tabela. */
  rotuloColuna?: string;
}

export type Rec = Record<string, string> & { id?: string };

export type SectorKey =
  | 'agricultura'
  | 'pecuaria'
  | 'forragens'
  | 'maquinas'
  | 'financeiro'
  | 'estoque'
  | 'clima';

export type GroupKey = 'gestao' | 'agricultura' | 'pecuaria' | 'administracao';

export interface Section {
  key: string;
  title: string;
  desc: string;
  group: GroupKey;
  sector: SectorKey;
  fields: Field[];
  /** Campo exibido como título do registro em listas e referências. */
  labelField: string;
  /** Colunas exibidas na tabela (por padrão, as 6 primeiras). */
  columns?: string[];
}

const f = (
  name: string,
  label: string,
  type: FieldType = 'text',
  required = false,
  options?: string[],
  extra: Partial<Field> = {},
): Field => ({ name, label, type, required, options, ...extra });

export const UNIDADES_BASE = ['kg', 'L', 'dose', 'un', 'h', 'sc', 't'];

export const CATEGORIAS_INSUMO = [
  'Sementes',
  'Fertilizantes',
  'Biológicos',
  'Fertilizantes foliares',
  'Defensivos agrícolas',
  'Herbicidas',
  'Fungicidas',
  'Inseticidas',
  'Adjuvantes',
  'Corretivos',
  'Combustível',
  'Serviços',
  'Arrendamento',
  'Mão de obra',
  'Frete',
  'Secagem',
  'Armazenagem',
  'Outros',
];

export const CATEGORIAS_FINANCEIRO = [
  'Compra e venda de gado',
  'Compra e venda de imóveis e terras',
  'Compra e venda de maquinários e implementos',
  'Compra de diesel e lubrificantes',
  'Compra de sementes, fertilizantes e defensivos',
  'Venda de soja, milho, trigo e outras culturas',
  'Manutenção de maquinários',
  'Arrendamentos',
  'Mão de obra',
  'Prestação e contratação de serviços',
  'Receitas passivas',
  'Venda de leite',
  'Financiamentos e empréstimos',
  'Outras receitas e despesas',
];
/** Categorias que definem sozinhas se o lançamento é receita ou despesa. */
export const TIPO_DA_CATEGORIA: Record<string, 'Receita' | 'Despesa'> = {
  'Compra de diesel e lubrificantes': 'Despesa',
  'Compra de sementes, fertilizantes e defensivos': 'Despesa',
  'Venda de soja, milho, trigo e outras culturas': 'Receita',
  'Manutenção de maquinários': 'Despesa',
  'Mão de obra': 'Despesa',
  'Receitas passivas': 'Receita',
  'Venda de leite': 'Receita',
};
/** Investimentos em bens ficam separados dos custos de produção. */
export const CATEGORIAS_INVESTIMENTO = ['Compra e venda de imóveis e terras', 'Compra e venda de maquinários e implementos'];

/** Defensivos biológicos (agentes de controle): diferentes dos inoculantes e dos biofertilizantes. */
export const CLASSES_BIOLOGICO = ['Bioinseticidas', 'Biofungicidas', 'Bionematicidas', 'Bioherbicidas', 'Bioacaricidas', 'Outros agentes biológicos'];
/** Classificação de defensivo biológico (as subclasses e as classificações antigas "Produtos biológicos"/"Biológicos"). */
export const ehBiologico = (classificacao?: string) => {
  const c = (classificacao ?? '').trim().toLowerCase();
  return !!c && (CLASSES_BIOLOGICO.some((x) => x.toLowerCase() === c) || /^bio(insetic|fungic|nematic|herbic|acaric)|agentes? biol|^(produtos? )?biol[oó]gic/.test(c));
};
/** Unidades da concentração do agente biológico. */
export const UNIDADES_CONCENTRACAO = ['UFC/mL', 'UFC/g', 'conídios/mL', 'conídios/g', 'esporos/mL', 'esporos/g', 'g/L', 'g/kg', '%'];
/**
 * Classificação dos defensivos comprados. Os adjuvantes têm categoria própria e os inoculantes também; classificações
 * antigas e as digitadas pelo produtor continuam disponíveis.
 */
export const CLASSIFICACOES_PRODUTO = [
  'Herbicidas',
  'Fungicidas',
  'Inseticidas',
  'Acaricidas',
  'Nematicidas',
  'TS (Tratamento de Sementes)',
  ...CLASSES_BIOLOGICO,
  'Outros',
];
export const CATEGORIAS_MONITORAMENTO = ['Pragas', 'Doenças', 'Plantas daninhas', 'Outros'];
/** Ocorrências mais comuns no Sul do Brasil (lista fixa; o produtor pode digitar outras). */
export const OCORRENCIAS_COMUNS: Record<string, string[]> = {
  Pragas: ['Lagarta-da-soja (Anticarsia gemmatalis)', 'Falsa-medideira (Chrysodeixis includens)', 'Helicoverpa (Helicoverpa armigera)', 'Lagarta-do-cartucho (Spodoptera frugiperda)', 'Percevejo-marrom (Euschistus heros)', 'Percevejo-barriga-verde (Dichelops spp.)', 'Percevejo-verde-pequeno (Piezodorus guildinii)', 'Cigarrinha-do-milho (Dalbulus maidis)', 'Mosca-branca (Bemisia tabaci)', 'Pulgões', 'Tripes', 'Ácaros', 'Vaquinha (Diabrotica speciosa)', 'Corós', 'Lesmas', 'Lagarta-elasmo'],
  Doenças: ['Ferrugem-asiática', 'Mancha-alvo', 'Oídio', 'Antracnose', 'Mofo-branco', 'Crestamento foliar de cercospora', 'Mancha-parda (septoriose)', 'Cercosporiose (milho)', 'Mancha-branca (milho)', 'Ferrugem-comum (milho)', 'Helmintosporiose', 'Enfezamentos (milho)', 'Giberela (trigo)', 'Brusone (trigo)', 'Mancha-amarela (trigo)', 'Ferrugem-da-folha (trigo)'],
  'Plantas daninhas': ['Buva', 'Capim-amargoso', 'Caruru', 'Picão-preto', 'Corda-de-viola', 'Azevém', 'Leiteiro', 'Trapoeraba', 'Capim-pé-de-galinha', 'Milho tiguera', 'Soja tiguera', 'Nabo'],
  Outros: ['Deficiência nutricional', 'Fitotoxidez', 'Estresse hídrico', 'Granizo', 'Geada', 'Falha de estande'],
};
export const ESTADIOS = ['VE', 'VC', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V8', 'V10', 'Vn', 'VT', 'R1', 'R2', 'R3', 'R4', 'R5', 'R5.1', 'R5.3', 'R5.5', 'R6', 'R7', 'R8', 'R9', 'Perfilhamento', 'Elongação', 'Emborrachamento', 'Espigamento', 'Floração', 'Enchimento de grãos', 'Maturação'];
export const TIPOS_SAFRA_OPCOES = ['Verão', 'Safrinha', 'Inverno'];
export const SITUACOES_INVENTARIO = ['Rascunho', 'Confirmado'];
export const TIPOS_AJUSTE_ESTOQUE = ['Perda', 'Avaria', 'Vencimento', 'Devolução'];

export const CATEGORIAS_PATRIMONIO = [
  'Terras e propriedades rurais',
  'Casas e imóveis',
  'Galpões e benfeitorias',
  'Silos e armazéns',
  'Carros, caminhonetes e caminhões',
  'Tratores, colheitadeiras e pulverizadores',
  'Implementos agrícolas',
  'Equipamentos e ferramentas',
  'Rebanhos',
  'Outros bens',
];
/** Depreciação linear padrão (% ao ano) por categoria; terras e imóveis usam valorização. */
export const DEPRECIACAO_PADRAO: Record<string, number> = {
  'Galpões e benfeitorias': 4,
  'Silos e armazéns': 4,
  'Carros, caminhonetes e caminhões': 20,
  'Tratores, colheitadeiras e pulverizadores': 10,
  'Implementos agrícolas': 10,
  'Equipamentos e ferramentas': 10,
  Rebanhos: 0,
  'Outros bens': 10,
};
export const VALORIZA = ['Terras e propriedades rurais', 'Casas e imóveis'];

export const FONTES_RECEITA_PASSIVA = [
  'Receitas de barragens',
  'Arrendamento de terras',
  'Aluguel de imóveis',
  'Aluguel de máquinas e equipamentos',
  'Rendimentos de investimentos',
  'Outras receitas recorrentes',
];
export const TIPOS_ANIMAL_PASTAGEM = ['Bovinos de corte', 'Bovinos de leite', 'Ovinos', 'Caprinos', 'Equinos', 'Bubalinos', 'Outros'];
export const CATEGORIAS_ANIMAL_PASTAGEM = ['Vacas', 'Vacas em lactação', 'Vacas secas', 'Novilhas', 'Terneiros(as)', 'Garrotes', 'Bois', 'Touros', 'Ovelhas', 'Cordeiros', 'Carneiros', 'Cabras', 'Éguas', 'Cavalos', 'Potros', 'Outros'];
export const PERIODICIDADES = ['Mensal', 'Bimestral', 'Trimestral', 'Semestral', 'Anual'];

export const CATEGORIAS_FINANCIAMENTO = ['Custeio agrícola', 'Custeio pecuário', 'Investimentos', 'Máquinas', 'Implementos', 'Imóveis', 'Outros'];
export const SISTEMAS_AMORTIZACAO = ['Price (parcelas iguais)', 'SAC (amortização constante)'];
export const PERIODICIDADES_FINANCIAMENTO = ['Mensal', 'Bimestral', 'Trimestral', 'Semestral', 'Anual', 'Pagamento único'];
export const MODALIDADES_ARRENDAMENTO = ['Sacas por hectare', 'Sacas pela área total', 'R$ por hectare', 'Valor fixo (R$)', '% da produção'];
export const PAGAMENTO_ARRENDAMENTO = ['Em dinheiro', 'Em grãos (entrega direta)'];
const finUnico = (r: Rec) => r.periodicidade === 'Pagamento único';

export const FASES_CUSTO = [
  'Cobertura pré-plantio',
  'Dessecação pré-plantio',
  'Correção do solo',
  'Plantio',
  'Vegetativo',
  'Reprodutivo',
  'Colheita',
  'Pós-colheita',
  'Custos indiretos',
];

export const CULTURAS = ['Soja', 'Milho', 'Milho para silagem', 'Trigo', 'Feijão', 'Aveia', 'Cevada', 'Canola', 'Sorgo', 'Arroz', 'Algodão', 'Pastagem'];
export const CATEGORIAS_COMPRA = ['Sementes', 'Fertilizantes', 'Defensivos agrícolas', 'Adjuvantes', 'Inoculantes'];
/** Funções do adjuvante (o produtor pode marcar várias e digitar outras). Ficam em classificacao, separadas por '; '. */
export const CLASSES_ADJUVANTE = ['Antideriva', 'Corretor de pH', 'Óleo mineral', 'Óleo vegetal', 'Óleo vegetal metilado', 'Espalhante adesivo', 'Redutor de espuma', 'Condicionador de água', 'Umectante', 'Penetrante', 'Multifuncional', 'Outros'];
/** Lista de funções gravada em classificacao ('Antideriva; Óleo mineral'). */
export const funcoesAdjuvante = (c?: string) => [...new Set(String(c ?? '').split(/\s*;\s*/).map((x) => x.trim()).filter((x) => x && !/^adjuvantes?$/i.test(x)))];
/** Tipos de fertilizante (classificação do produto nas compras, no estoque, nas aplicações e no planejamento). */
export const TIPOS_FERTILIZANTE = ['Fertilizantes sólidos', 'Fertilizantes líquidos', 'Fertilizantes foliares'];
/** Unidades de comercialização de cada categoria de compra. */
export const UNIDADES_SEMENTE = ['sc', 'big bag', 't', 'kg'];
export const UNIDADES_FERTILIZANTE = ['kg', 'sc', 'big bag', 't', 'L'];
export const UNIDADES_DEFENSIVO = ['L', 'kg', 'mL', 'g', 'un', 'dose'];
export const UNIDADES_INOCULANTE = ['L', 'mL', 'kg', 'g', 'dose'];
export const UNIDADES_ADJUVANTE = ['L', 'mL', 'kg', 'g', 'un'];
export const UNIDADES_COMPRA = ['kg', 'g', 't', 'sc', 'big bag', 'L', 'mL', 'un', 'dose'];
export const unidadesDaCategoria = (categoria?: string) =>
  categoria === 'Sementes' ? UNIDADES_SEMENTE : categoria === 'Fertilizantes' ? UNIDADES_FERTILIZANTE : categoria === 'Defensivos agrícolas' ? UNIDADES_DEFENSIVO : categoria === 'Inoculantes' ? UNIDADES_INOCULANTE : categoria === 'Adjuvantes' ? UNIDADES_ADJUVANTE : UNIDADES_COMPRA;
/** Dose do fertilizante de base. */
export const UNIDADES_DOSE_FERTILIZANTE = ['kg/ha', 'sc/ha'];
/** Dose do tratamento de sementes: por 100 kg de sementes ou por hectare. */
export const UNIDADES_TRATAMENTO = ['mL/100 kg', 'g/100 kg', 'L/ha', 'mL/ha', 'kg/ha', 'g/ha'];
export const MICRONUTRIENTES = ['B', 'Zn', 'Cu', 'Mn', 'Fe', 'Mo', 'Co', 'Ni'];
/** Entradas no talhão (o produtor pode digitar outras). */
export const ENTRADAS_APLICACAO = [
  'Primeira dessecação',
  'Segunda dessecação',
  'V0',
  'V1',
  'V2',
  'V3',
  'V4',
  'V5',
  'V6',
  'R1',
  'R3',
  'R5',
  'Primeiro tratamento',
  'Segundo tratamento',
  'Terceiro tratamento',
  'Quarto tratamento',
  'Demais tratamentos',
  'Adubação de cobertura',
  'Outras entradas',
];
export const TIPOS_APLICACAO = ['Fertilizantes sólidos', 'Fertilizantes líquidos', 'Fertilizantes foliares', 'Defensivos agrícolas', 'Adjuvantes', 'Produtos biológicos', 'Corretivos de solo', 'Outros'];
export const CLASSES_DEFENSIVO = ['Herbicida', 'Fungicida', 'Inseticida', 'Acaricida', 'Nematicida', 'Adjuvante', 'Outros'];
/** Classificação da compra → tipo de aplicação e classe (para preencher a aplicação sozinha). */
export function tipoPelaClassificacao(classificacao?: string, categoria?: string, unidade?: string): { tipo: string; classe: string } | null {
  const c = (classificacao ?? '').toLowerCase();
  if (categoria === 'Adjuvantes') return { tipo: 'Adjuvantes', classe: 'Adjuvante' };
  if (/foliar/.test(c)) return { tipo: 'Fertilizantes foliares', classe: '' };
  if (/adjuv/.test(c)) return { tipo: 'Adjuvantes', classe: 'Adjuvante' };
  if (ehBiologico(classificacao)) return { tipo: 'Produtos biológicos', classe: CLASSES_BIOLOGICO.find((x) => x.toLowerCase() === c) ?? 'Outros agentes biológicos' };
  if (/biol|inocul|bioestim/.test(c) || categoria === 'Inoculantes') return { tipo: 'Produtos biológicos', classe: '' };
  if (/corretiv|calc[aá]rio|gesso/.test(c)) return { tipo: 'Corretivos de solo', classe: '' };
  const def: Record<string, string> = { herbicida: 'Herbicida', fungicida: 'Fungicida', inseticida: 'Inseticida', acaricida: 'Acaricida', nematicida: 'Nematicida' };
  for (const [k, v] of Object.entries(def)) if (c.startsWith(k)) return { tipo: 'Defensivos agrícolas', classe: v };
  if (/^ts|tratamento de sementes/.test(c)) return { tipo: 'Defensivos agrícolas', classe: 'Outros' };
  if (categoria === 'Fertilizantes') return { tipo: unidade === 'L' ? 'Fertilizantes líquidos' : 'Fertilizantes sólidos', classe: '' };
  if (categoria === 'Defensivos agrícolas') return { tipo: 'Defensivos agrícolas', classe: classificacao ? 'Outros' : '' };
  return null;
}
/** Unidades de dose por hectare na aplicação. */
export const UNIDADES_DOSE_APLICACAO = ['L', 'mL', 'kg', 'g'];
export const OPERACOES_APLICACAO = [
  'Dessecação',
  'V0',
  'Primeiro tratamento',
  'Segundo tratamento',
  'Terceiro tratamento',
  'Quarto tratamento',
  'Quinto tratamento',
  'Sexto tratamento',
  'Sétimo tratamento',
  'Oitavo tratamento',
  'Nono tratamento',
  'Décimo tratamento',
];

export const ORIGENS_REBANHO = ['Própria propriedade', 'De fora da propriedade'];

/** Campos do plantio antigo: mantidos até o registro ser editado no formato novo. */
export const LEGADO_PLANTIO: [string, string][] = [
  ['cultivar', 'Cultivar (antigo)'],
  ['sementesMetro', 'Sementes por metro (antigo)'],
  ['pms', 'PMS (antigo)'],
  ['sementesSaca', 'Sementes por saca (antigo)'],
  ['precoSemente', 'Preço da semente (antigo)'],
  ['sacas', 'Adubo sacas/ha (antigo)'],
  ['pesoSaca', 'Peso da saca (antigo)'],
  ['precoAdubo', 'Preço do adubo (antigo)'],
  ['n', 'N (antigo)'],
  ['p', 'P₂O₅ (antigo)'],
  ['k', 'K₂O (antigo)'],
  ['s', 'S (antigo)'],
  ['micros', 'Micronutrientes (antigo)'],
  ['semente', 'Sementes kg/ha (antigo)'],
  ['adubo', 'Adubo kg/ha (antigo)'],
];

/** Lançamento financeiro gerado por outro módulo: valor e categoria vêm da origem. */
export const ORIGENS_FINANCEIRO = ['vendasLeite', 'precos', 'graos', 'diesel', 'manutencoes', 'rebanho-compra', 'rebanho-venda', 'patrimonio-compra', 'patrimonio-venda', 'financiamentos', 'arrendamentos'];
/** Parcelas de financiamentos e arrendamentos: pagar no financeiro marca a parcela na origem. */
export const ORIGENS_PARCELA = ['financiamentos', 'arrendamentos'];
export const origemTravada = (origem?: string) => !!origem && ORIGENS_FINANCEIRO.includes(origem.split(':')[0]);

export const PROFUNDIDADES_SOLO = ['0–10 cm', '10–20 cm', '0–20 cm', '20–40 cm', 'Outra'];
export const SISTEMAS_SOLO = ['Convencional', 'Plantio direto — implantação', 'Plantio direto consolidado'];
export const CULTURAS_RECOMENDACAO_SOLO = ['Soja', 'Milho', 'Milho para silagem', 'Trigo', 'Feijão', 'Aveia branca', 'Aveia preta', 'Aveia (forragem)'];

export const CATEGORIAS_LEITE = ['Terneira', 'Terneiro', 'Novilha', 'Vaca em lactação', 'Vaca seca', 'Reprodutor'];
export const EVENTOS_REPRODUTIVOS = ['Cio', 'Inseminação artificial', 'Monta natural', 'Diagnóstico de gestação', 'Parto', 'Aborto', 'Secagem'];
export const MANEJOS_LEITE = ['Vacinação', 'Vermifugação', 'Tratamento', 'Mastite clínica', 'Mastite subclínica', 'Outro'];

export const TIPOS_MAQUINA = [
  'Trator',
  'Colheitadeira',
  'Pulverizador autopropelido',
  'Pulverizador hidráulico de três pontos',
  'Pulverizador de arrasto',
  'Pulverizador',
  'Plantadeira',
  'Veículo',
  'Implemento',
  'Outro',
];
/** Máquinas com motor próprio (consomem diesel); as demais são implementos ligados a um trator. */
export const MAQUINAS_MOTORIZADAS = ['Trator', 'Colheitadeira', 'Pulverizador autopropelido', 'Pulverizador', 'Veículo'];
/** A aplicação é uma pulverização? Só fertilizantes sólidos e corretivos dispensam calda, tanque e clima. */
export function pulverizacao(r: Rec) {
  let ps: { tipoAplicacao?: string }[] = [];
  try {
    ps = JSON.parse(r.produtos || '[]');
  } catch {
    ps = [];
  }
  if (!ps.length) return true;
  return !ps.every((p) => /s[óo]lido|corretiv/i.test(p.tipoAplicacao ?? ''));
}

export const TIPOS_INOCULACAO = ['Sem inoculação', 'Inoculação', 'Coinoculação com produtos separados', 'Coinoculação com produto único'];
/** Dose do inoculante: por 50 kg de sementes ou por hectare. */
export const UNIDADES_INOCULACAO = ['mL/50 kg', 'g/50 kg', 'L/ha', 'mL/ha', 'dose/ha', 'dose/50 kg'];

const salvaSemente = (r: Rec) => r.salvarSementes === 'Sim';

const n0 = (v?: string) => Number(v || 0) || 0;
const isTrigo = (r: Rec) => /trigo/i.test(r.cultura ?? '');

const list: Section[] = [
  // ---------------- Agricultura ----------------
  {
    key: 'areas',
    title: 'Talhões',
    desc: 'Os talhões pertencem a uma safra e são cadastrados importando o mapa do Google Earth (KML). Ao iniciar uma safra, importe os talhões da anterior. A área é sempre a medida no mapa.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'nome',
    fields: [
      f('nome', 'Nome do talhão', 'text', true),
      f('safra', 'Safra', 'safra', false, undefined, { hint: 'Talhões antigos, sem safra, aparecem em todas as safras' }),
      f('area', 'Área medida no mapa (ha)', 'positive', false, undefined, { computed: true }),
      f('posse', 'Tipo de posse', 'select', false, ['Própria', 'Arrendada', 'Outra']),
      f('uso', 'Uso atual', 'select', false, ['Lavoura', 'Pastagem', 'Reserva', 'Outro']),
      f('obs', 'Observações', 'textarea'),
      f('latitude', 'Latitude (talhão sem mapa)', 'text', false, undefined, { hint: 'Opcional: só para a previsão do tempo de talhões sem contorno. Ex.: -28,2629' }),
      f('longitude', 'Longitude (talhão sem mapa)', 'text', false, undefined, { hint: 'Ex.: -52,4067' }),
      f('geo', 'Contorno (GeoJSON)', 'text', false, undefined, { computed: true }),
      f('origem', 'Copiado do talhão', 'text', false, undefined, { computed: true }),
    ],
    columns: ['nome', 'safra', 'area', 'posse', 'uso'],
  },
  {
    key: 'plantios',
    title: 'Plantios',
    desc: 'Semeadura por safra e talhão. Só aparecem cultivares e fertilizantes comprados e com saldo; ao salvar, o estoque é baixado e o custo vai para Resultados.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'cultura',
    fields: [
      f('data', 'Data de início do plantio', 'date', true, undefined, { grupo: 'Identificação' }),
      f('dataFim', 'Data de término do plantio', 'date', false, undefined, { hint: 'Deixe em branco enquanto o plantio estiver em andamento', inicioDe: 'data' }),
      f('safra', 'Safra', 'safra', true),
      f('tipoSafra', 'Tipo de safra', 'select', false, TIPOS_SAFRA_OPCOES, { hint: 'Vazio = sugerido pela cultura e pela data (culturas de inverno → Inverno; milho, sorgo e feijão de janeiro a abril → Safrinha)' }),
      f('talhao', 'Talhão', 'area', true),
      f('cultura', 'Cultura', 'cultura', true),
      f('area', 'Área semeada (ha)', 'positive', true, undefined, { hint: 'Preenchida com a área do talhão; pode alterar' }),
      f('obs', 'Observações', 'textarea'),
      f('espacamento', 'Espaçamento entre linhas (cm)', 'positive', true, undefined, { grupo: 'Sementes' }),
      f('incremento', 'Incremento de sementes (%)', 'number', false, undefined, { hint: 'Compensa perdas por transpasse, arremate e outras perdas operacionais' }),
      f('cultivares', 'Cultivares', 'cultivares', true),
      f('tratamentos', 'Tratamento de sementes (R$/kg de semente)', 'tratamentos'),
      f('inoculacao', 'Inoculação', 'select', false, TIPOS_INOCULACAO),
      f('inoculantes', 'Inoculantes', 'inoculantes', false, undefined, { showIf: (r) => !!r.inoculacao && r.inoculacao !== 'Sem inoculação' }),
      f('fertilizantes', 'Fertilizantes de base', 'fertilizantes', false, undefined, { grupo: 'Fertilização' }),
      f('maquinasOp', 'Máquinas e consumo de diesel', 'maquinasOp', false, undefined, { grupo: 'Máquinas e consumo de diesel' }),
      f('custoSementes', 'Custo das sementes (R$)', 'number', false, undefined, { computed: true }),
      f('custoTratamento', 'Custo do tratamento de sementes (R$)', 'number', false, undefined, { computed: true }),
      f('custoFertilizantes', 'Custo dos fertilizantes (R$)', 'number', false, undefined, { computed: true }),
      f('custoInoculantes', 'Custo dos inoculantes (R$)', 'number', false, undefined, { computed: true }),
      f('custo', 'Custo total (R$)', 'number', false, undefined, { computed: true }),
      f('custoHa', 'Custo por ha (R$)', 'number', false, undefined, { computed: true }),
      // registros anteriores à versão 2 (sementes e adubo digitados no próprio plantio)
      ...LEGADO_PLANTIO.map(([nome, rotulo]) => f(nome, rotulo, 'text', false, undefined, { computed: true })),
    ],
    columns: ['data', 'dataFim', 'safra', 'tipoSafra', 'talhao', 'cultura', 'cultivares', 'area', 'custo'],
  },
  {
    key: 'aplicacoes',
    title: 'Aplicações',
    desc: 'Cada entrada no talhão com todos os produtos usados. O preço vem de Compra X Preço, o custo é dose × área, os produtos são baixados do estoque e a próxima aplicação aparece na Visão geral.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('talhao', 'Talhão', 'area', false, undefined, { computed: true }),
      f('cultura', 'Cultura', 'cultura', true),
      f('tipo', 'Entrada', 'text', true, undefined, { sugestoes: 'entradas', hint: 'Escolha da lista ou digite uma entrada nova' }),
      f('estadio', 'Estádio da cultura'),
      f('talhoes', 'Talhões aplicados', 'talhoesAplicacao', true),
      f('abrangencia', 'Abrangência', 'select', false, ['Área total', 'Área parcial'], { computed: true }),
      f('area', 'Hectares aplicados', 'positive', false, undefined, { computed: true }),
      f('produtos', 'Produtos aplicados', 'produtosAplicacao', true),
      f('modoDose', 'Preenchimento das doses', 'select', false, ['Dose por hectare', 'Quantidade por tanque'], { showIf: (r) => pulverizacao(r) }),
      f('calda', 'Calda (L/ha)', 'number', false, undefined, { showIf: (r) => pulverizacao(r) }),
      f('tanque', 'Calda preparada por tanque (L)', 'positive', false, undefined, { showIf: (r) => pulverizacao(r), hint: 'Capacidade do tanque ou o volume parcial abastecido' }),
      f('operador', 'Operador / aplicador'),
      f('maquina', 'Máquina (registro antigo)', 'machine', false, undefined, { showIf: (r) => !!r.maquina }),
      f('temperatura', 'Temperatura (°C)', 'number', false, undefined, { showIf: (r) => pulverizacao(r) }),
      f('umidadeAr', 'Umidade relativa (%)', 'number', false, undefined, { showIf: (r) => pulverizacao(r) }),
      f('vento', 'Vento (km/h)', 'number', false, undefined, { showIf: (r) => pulverizacao(r) }),
      f('maquinasOp', 'Máquinas e consumo de diesel', 'maquinasOp'),
      f('semProxima', 'Próxima aplicação', 'select', false, ['Com data prevista', 'Sem próxima aplicação prevista']),
      f('proximaEntrada', 'Próxima entrada prevista', 'text', false, undefined, { sugestoes: 'entradas', showIf: (r) => r.semProxima !== 'Sem próxima aplicação prevista', hint: 'Ex.: V6, Segundo tratamento' }),
      f('proximaData', 'Data da próxima aplicação', 'date', false, undefined, { showIf: (r) => r.semProxima !== 'Sem próxima aplicação prevista', hint: 'Data planejada da entrada (diferente da carência dos produtos)' }),
      f('obs', 'Observações', 'textarea'),
      f('produto', 'Produtos', 'text', false, undefined, { computed: true }),
      f('custoHa', 'Custo por hectare (R$/ha)', 'number', false, undefined, { computed: true, mediaPor: 'area' }),
      f('custo', 'Custo total (R$)', 'number', false, undefined, { computed: true }),
      f('agenda', 'Histórico da programação', 'text', false, undefined, { computed: true }),
      // registros anteriores (um produto por aplicação)
      f('doseNum', 'Dose (antigo)', 'text', false, undefined, { computed: true }),
      f('unidade', 'Unidade (antigo)', 'text', false, undefined, { computed: true }),
      f('preco', 'Preço (antigo)', 'text', false, undefined, { computed: true }),
      f('precoFonte', 'Origem do preço (antigo)', 'text', false, undefined, { computed: true }),
      f('quantidadeTotal', 'Quantidade total (antigo)', 'text', false, undefined, { computed: true }),
    ],
    // custo por hectare = custo total ÷ hectares aplicados (o total fica em "Ver indicadores")
    columns: ['data', 'talhao', 'cultura', 'tipo', 'produto', 'area', 'custoHa'],
  },
  {
    key: 'precos',
    title: 'Compra X Preço',
    desc: 'Compras e cotações de sementes, fertilizantes e defensivos. Um registro pode ter vários produtos. As compras formam o estoque usado nos plantios e o preço usado nas aplicações.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'fornecedor',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra'),
      f('categoria', 'Categoria', 'select', true, CATEGORIAS_COMPRA),
      f('cultura', 'Cultura da compra', 'cultura', false, undefined, { hint: 'Obrigatória para sementes: define em quais plantios a cultivar aparece' }),
      f('tipo', 'Tipo de registro', 'select', true, ['Compra', 'Cotação']),
      f('fornecedor', 'Fornecedor'),
      f('cnpj', 'CNPJ do fornecedor', 'text', false, undefined, { hint: 'Preenchido automaticamente na importação do XML da nota' }),
      f('chaveNfe', 'Chave de acesso da NF-e', 'text', false, undefined, { computed: true }),
      f('xmlNfe', 'XML da NF-e', 'text', false, undefined, { computed: true }),
      f('nota', 'Nota fiscal (antigo)', 'text', false, undefined, { computed: true }),
      f('itens', 'Produtos', 'itens', true),
      f('valor', 'Valor total (R$)', 'number', false, undefined, { computed: true }),
      f('obs', 'Lote / condições', 'textarea'),
    ],
    columns: ['data', 'categoria', 'cultura', 'fornecedor', 'itens', 'valor'],
  },
  {
    key: 'custos',
    title: 'Custos detalhados',
    desc: 'Cada insumo ou serviço consumido, atribuído à cultura principal beneficiada. Plantios e aplicações com preço já geram custos automáticos.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('talhao', 'Talhão', 'area', true),
      f('cultura', 'Cultura principal beneficiada', 'cultura', true),
      f('fase', 'Etapa', 'select', true, FASES_CUSTO),
      f('categoria', 'Categoria', 'select', true, CATEGORIAS_INSUMO),
      f('produto', 'Produto / serviço', 'text', true),
      f('unidade', 'Unidade base', 'select', true, UNIDADES_BASE),
      f('dose', 'Dose/ha', 'positive', true),
      f('area', 'Área atendida (ha)', 'positive', true),
      f('preco', 'Preço por unidade base (R$)', 'number', true),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'talhao', 'cultura', 'fase', 'produto', 'area'],
  },
  {
    key: 'planejamentos',
    title: 'Planejamento de safras',
    desc: 'Plano de cada talhão por safra e ciclo: cultura, cultivar, datas, produtividade esperada e insumos previstos. O planejamento não mexe no estoque nem no financeiro.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'cultura',
    fields: [
      f('safra', 'Safra', 'safra', true, undefined, { grupo: 'Identificação' }),
      f('tipoSafra', 'Tipo de safra', 'select', true, TIPOS_SAFRA_OPCOES),
      f('talhao', 'Talhão', 'area', true),
      f('area', 'Área (ha)', 'positive', false, undefined, { hint: 'Vem com a área do talhão; altere se o cultivo for parcial' }),
      f('cultura', 'Cultura', 'cultura', true),
      f('finalidade', 'Finalidade', 'select', false, ['Comercial (grão)', 'Silagem', 'Cobertura / adubação verde', 'Pastagem']),
      f('cultivar', 'Cultivar', 'text', false, undefined, { sugestoes: 'cultivaresCultura', hint: 'Só cultivares da cultura escolhida. Digite uma nova se ainda não existir; não precisa estar comprada.' }),
      f('mix', 'Consórcio / mix de culturas', 'mixPlano', false, undefined, { hint: 'Cada cultura do consórcio ou do mix com a sua cultivar (opcional) e a participação.' }),
      f('consorcio', 'Consórcio / mix com (anotação antiga)', 'text', false, undefined, { showIf: (r) => !!r.consorcio }),
      f('dataPlantio', 'Plantio previsto', 'date'),
      f('dataColheita', 'Colheita prevista', 'date'),
      f('scHa', 'Produtividade esperada (sc/ha)', 'number', false, undefined, { showIf: (r) => !r.finalidade || r.finalidade === 'Comercial (grão)' }),
      f('insumos', 'Insumos previstos (dose por hectare)', 'insumosPlano', false, undefined, { grupo: 'Insumos e custos' }),
      f('outrosCustosHa', 'Outros custos previstos (R$/ha)', 'number', false, undefined, { hint: 'Operações, arrendamento, frete, secagem…' }),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['safra', 'tipoSafra', 'talhao', 'cultura', 'cultivar', 'area', 'dataPlantio', 'scHa'],
  },
  {
    key: 'monitoramentos',
    title: 'Monitoramento de pragas e doenças',
    desc: 'Registro manual do que foi encontrado na lavoura: pragas, doenças, plantas daninhas e outras ocorrências, com fotos, recomendação e próxima vistoria. A cultura e a cultivar vêm do plantio do talhão.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'ocorrencia',
    fields: [
      f('data', 'Data', 'date', true, undefined, { grupo: 'Identificação' }),
      f('safra', 'Safra', 'safra', true),
      f('talhao', 'Talhão', 'area', true),
      f('cultura', 'Cultura', 'cultura', false, undefined, { hint: 'Vazio = cultura plantada no talhão' }),
      f('cultivar', 'Cultivar', 'text', false, undefined, { sugestoes: 'cultivaresPlantio', hint: 'Vazio = cultivar do plantio, quando houver uma só' }),
      f('estadio', 'Estádio da cultura', 'text', false, undefined, { sugestoes: 'estadios' }),
      f('categoria', 'Categoria', 'select', true, CATEGORIAS_MONITORAMENTO, { grupo: 'Ocorrência' }),
      f('ocorrencia', 'Ocorrência', 'text', true, undefined, { sugestoes: 'ocorrencias', hint: 'Escolha da lista ou digite' }),
      f('incidencia', 'Incidência (% de plantas ou pontos)', 'number', false, undefined, { showIf: (r) => r.categoria !== 'Plantas daninhas' }),
      f('severidade', 'Severidade (% da área foliar)', 'number', false, undefined, { showIf: (r) => r.categoria === 'Doenças' || r.categoria === 'Outros' }),
      f('metodo', 'Método de amostragem', 'select', false, ['Pano de batida', 'Contagem por planta', 'Contagem por metro', 'Armadilha', 'Rede de varredura', 'Inspeção visual'], { showIf: (r: Rec) => r.categoria === 'Pragas' }),
      f('contagem', 'Insetos contados (média)', 'number', false, undefined, { showIf: (r: Rec) => r.categoria === 'Pragas' }),
      f('unidadeContagem', 'Contagem por', 'select', false, ['pano de batida', 'metro', 'planta', 'armadilha', 'm²'], { showIf: (r: Rec) => r.categoria === 'Pragas' }),
      f('pontos', 'Pontos amostrados', 'integer'),
      f('intensidade', 'Intensidade da infestação', 'select', false, ['Baixa', 'Média', 'Alta'], { showIf: (r) => r.categoria === 'Plantas daninhas' || r.categoria === 'Outros' }),
      f('nivel', 'Situação', 'select', false, ['Abaixo do nível de controle', 'No nível de ação', 'Acima do nível de dano']),
      f('local', 'Local / ponto (coordenadas ou referência)', 'text', false, undefined, { grupo: 'Registro' }),
      f('fotos', 'Fotos', 'fotos', false, undefined, { foto: { largura: 1000, altura: 750 } }),
      f('recomendacao', 'Recomendação', 'textarea'),
      f('aplicacao', 'Aplicação vinculada', 'text', false, undefined, { sugestoes: 'aplicacoesTalhao', hint: 'Aplicação feita (ou programada) por causa desta ocorrência' }),
      f('proximo', 'Próximo monitoramento', 'date'),
      f('responsavel', 'Responsável'),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'talhao', 'cultura', 'estadio', 'categoria', 'ocorrencia', 'nivel', 'proximo'],
  },
  {
    key: 'colheitas',
    title: 'Colheitas',
    desc: 'Registre cada carga conforme o romaneio. A área é a do talhão. Informe os descontos reais em kg e os teores medidos em %.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'cultura',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('talhao', 'Talhão', 'area', true),
      f('cultura', 'Cultura', 'cultura', true),
      f('cultivar', 'Cultivar colhida', 'text', false, undefined, { sugestoes: 'cultivaresPlantio', hint: 'Informe quando o talhão tem mais de uma cultivar e a carga é de uma só (para o comparativo de cultivares)' }),
      f('area', 'Área do talhão (ha)', 'positive', false, undefined, { computed: true }),
      f('nota', 'Nota fiscal / romaneio'),
      f('bruto', 'Peso bruto (kg)', 'number'),
      f('umidade', 'Umidade (%)', 'number'),
      f('umidadeKg', 'Desconto por umidade (kg)', 'number'),
      f('impureza', 'Impureza (%)', 'number'),
      f('impurezaKg', 'Desconto por impureza (kg)', 'number'),
      f('ph', 'PH — peso hectolítrico (kg/hL)', 'number', false, undefined, { showIf: isTrigo }),
      f('kg', 'Produção líquida (kg)', 'number', true, undefined, { hint: 'Na silagem: kg de matéria verde' }),
      f('ms', 'Matéria seca (%)', 'number', false, undefined, { showIf: (r) => /silagem/i.test(r.cultura ?? '') }),
      f('placa', 'Placa'),
      f('destino', 'Destino'),
      f('maquinasOp', 'Máquinas e consumo de diesel', 'maquinasOp'),
      f('salvarSementes', 'Salvar sementes para uso próprio', 'select', false, ['Não', 'Sim'], { hint: 'Reserva para semear na próxima safra, na própria propriedade (não comercializar)' }),
      f('kgSementes', 'Sementes reservadas (kg)', 'positive', false, undefined, { showIf: salvaSemente }),
      f('cultivarSalva', 'Cultivar', 'text', false, undefined, { showIf: salvaSemente, sugestoes: 'cultivaresPlantio', hint: 'Vem do plantio do talhão' }),
      f('safraDestino', 'Safra de destino', 'text', false, undefined, { showIf: salvaSemente, hint: 'Padrão: a próxima safra' }),
      f('pmsSemente', 'PMS das sementes (g)', 'positive', false, undefined, { showIf: salvaSemente }),
      f('germinacao', 'Germinação (%)', 'number', false, undefined, { showIf: salvaSemente }),
      f('pureza', 'Pureza (%)', 'number', false, undefined, { showIf: salvaSemente }),
      f('loteSemente', 'Lote das sementes', 'text', false, undefined, { showIf: salvaSemente }),
      f('custoBeneficiamento', 'Beneficiamento (R$)', 'number', false, undefined, { showIf: salvaSemente }),
      f('custoArmazenamento', 'Armazenamento (R$)', 'number', false, undefined, { showIf: salvaSemente }),
      f('custoTratamentoSemente', 'Tratamento das sementes (R$)', 'number', false, undefined, { showIf: salvaSemente }),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'talhao', 'cultura', 'area', 'nota', 'kg'],
  },
  {
    key: 'graos',
    title: 'Comercialização de grãos',
    desc: 'Controle contratos e entregas. Registre os recebimentos no financeiro.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'cultura',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('cultura', 'Cultura', 'cultura', true),
      f('comprador', 'Comprador / armazém'),
      f('kg', 'Quantidade (kg)', 'positive', true),
      f('preco', 'Preço por saca de 60 kg (R$)', 'number'),
      f('status', 'Situação', 'select', true, ['Armazenado', 'Contratado', 'Entregue']),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'cultura', 'comprador', 'kg', 'preco', 'status'],
  },
  {
    key: 'arrendamentos',
    title: 'Arrendamentos',
    desc: 'Áreas arrendadas de terceiros: um contrato pode ter vários talhões (área total ou parcial) e durar várias safras. O custo entra no talhão na safra de uso; as parcelas em dinheiro vão para o financeiro na data do pagamento e as entregas em grãos não saem do caixa.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'proprietario',
    fields: [
      f('proprietario', 'Proprietário da área', 'text', true, undefined, { grupo: 'Contrato' }),
      f('talhoes', 'Talhões arrendados', 'talhoesArrendamento', true, undefined, { hint: 'Marque um ou mais talhões; a área vem do mapa e pode ser parcial' }),
      f('safra', 'Safra inicial', 'safra', true),
      f('numSafras', 'Duração (safras)', 'integer', false, undefined, { hint: 'Padrão: 1 safra. O valor abaixo vale para cada safra' }),
      f('inicio', 'Início do contrato', 'date', true),
      f('fim', 'Término do contrato', 'date', false, undefined, { inicioDe: 'inicio', hint: 'Vazio: fim da última safra (30/06)' }),
      f('modalidade', 'Modalidade de pagamento', 'select', true, MODALIDADES_ARRENDAMENTO, { grupo: 'Valor' }),
      f('cultura', 'Cultura de referência do pagamento', 'cultura', false, undefined, { hint: 'Só para o preço da saca (ex.: sacas de soja). O custo vai para a cultura plantada no talhão em cada safra' }),
      f('scHa', 'Sacas por hectare (por safra)', 'positive', true, undefined, { showIf: (r) => r.modalidade === 'Sacas por hectare' }),
      f('scTotal', 'Sacas pela área total (por safra)', 'positive', true, undefined, { showIf: (r) => r.modalidade === 'Sacas pela área total' }),
      f('reaisHa', 'Valor por safra (R$/ha)', 'positive', true, undefined, { showIf: (r) => r.modalidade === 'R$ por hectare' }),
      f('valorFixo', 'Valor fixo por safra (R$)', 'positive', true, undefined, { showIf: (r) => r.modalidade === 'Valor fixo (R$)' }),
      f('percentual', 'Percentual da produção (%)', 'positive', true, undefined, { showIf: (r) => r.modalidade === '% da produção', hint: 'Calculado sobre as sacas colhidas na área arrendada' }),
      f('precoSaca', 'Valor da saca (R$)', 'positive', false, undefined, { hint: 'Converte sacas em reais (e reais em sacas)' }),
      f('formaPagamento', 'Forma de pagamento', 'select', true, PAGAMENTO_ARRENDAMENTO, { hint: 'Em grãos: entra no custo, mas não sai do caixa' }),
      f('numParcelas', 'Parcelas por safra', 'integer', false, undefined, { grupo: 'Vencimentos', hint: 'Padrão: 1. Nas safras seguintes, as datas avançam um ano' }),
      f('primeiroVencimento', 'Primeiro vencimento', 'date', true),
      f('periodicidade', 'Periodicidade das parcelas', 'select', false, PERIODICIDADES, { showIf: (r) => n0(r.numParcelas) > 1 }),
      f('parcelas', 'Parcelas e pagamentos', 'parcelas'),
      f('documentos', 'Contrato e documentos', 'documentos', false, undefined, { grupo: 'Documentos' }),
      f('obs', 'Observações', 'textarea'),
      f('talhao', 'Talhão', 'area', false, undefined, { computed: true }),
      f('periodo', 'Safras', 'text', false, undefined, { computed: true }),
      f('talhoesNomes', 'Talhões', 'text', false, undefined, { computed: true }),
      f('area', 'Área (ha)', 'number', false, undefined, { computed: true }),
      f('custoHa', 'Custo por ha por safra (R$/ha)', 'number', false, undefined, { computed: true, mediaPor: 'area' }),
      f('custo', 'Total (R$)', 'number', false, undefined, { computed: true }),
      f('sacasTotal', 'Total (sc)', 'number', false, undefined, { computed: true }),
      f('pago', 'Pago (R$)', 'number', false, undefined, { computed: true }),
      f('pagoSc', 'Pago (sc)', 'number', false, undefined, { computed: true }),
      f('pendente', 'Pendente (R$)', 'number', false, undefined, { computed: true }),
      f('pendenteSc', 'Pendente (sc)', 'number', false, undefined, { computed: true }),
      f('situacao', 'Situação', 'text', false, undefined, { computed: true }),
    ],
    columns: ['periodo', 'talhoesNomes', 'proprietario', 'area', 'custoHa', 'custo', 'sacasTotal', 'pago', 'pendente', 'pendenteSc', 'situacao'],
  },
  {
    key: 'analisesSolo',
    title: 'Fertilidade do Solo',
    desc: 'Análises de solo por talhão e profundidade, interpretadas pelo Manual de Calagem e Adubação RS/SC (2016). O responsável técnico revisa e aprova as recomendações.',
    group: 'agricultura',
    sector: 'agricultura',
    labelField: 'amostra',
    fields: [
      f('data', 'Data da coleta', 'date', true, undefined, { grupo: 'Identificação' }),
      f('safra', 'Safra', 'safra', true),
      f('talhao', 'Talhão', 'area', true),
      f('amostra', 'Amostra', 'text', true, undefined, { hint: 'Ex.: A1, ponto norte' }),
      f('profundidade', 'Profundidade', 'select', true, PROFUNDIDADES_SOLO),
      f('laboratorio', 'Laboratório / laudo'),
      f('argila', 'Argila (%)', 'number', false, undefined, { grupo: 'Tabela 1 — Acidez, matéria orgânica e CTC' }),
      f('mo', 'Matéria orgânica (%)', 'number'),
      f('phAgua', 'pH em água', 'number'),
      f('smp', 'Índice SMP', 'number'),
      f('al', 'Alumínio (cmolc/dm³)', 'number'),
      f('hal', 'H+Al (cmolc/dm³)', 'number', false, undefined, { hint: 'Vazio = estimado pelo índice SMP' }),
      f('p', 'Fósforo Mehlich-1 (mg/dm³)', 'number', false, undefined, { grupo: 'Tabela 2 — Macronutrientes' }),
      f('k', 'Potássio (mg/dm³)', 'number'),
      f('ca', 'Cálcio (cmolc/dm³)', 'number'),
      f('mg', 'Magnésio (cmolc/dm³)', 'number'),
      f('s', 'Enxofre (mg/dm³)', 'number'),
      f('cu', 'Cobre (mg/dm³)', 'number', false, undefined, { grupo: 'Tabela 3 — Micronutrientes' }),
      f('zn', 'Zinco (mg/dm³)', 'number'),
      f('b', 'Boro (mg/dm³)', 'number'),
      f('mn', 'Manganês (mg/dm³)', 'number'),
      f('fe', 'Ferro (mg/dm³)', 'number'),
      f('sistema', 'Sistema de cultivo', 'select', false, SISTEMAS_SOLO, { grupo: 'Recomendação' }),
      f('culturaRec', 'Cultura a implantar', 'select', false, CULTURAS_RECOMENDACAO_SOLO),
      f('expectativa', 'Expectativa de produtividade (t/ha)', 'number', false, undefined, { hint: 'Grãos em t/ha; silagem e forragem em t de matéria seca/ha' }),
      f('cultivo', 'Cultivo após a análise', 'select', false, ['1º cultivo', '2º cultivo']),
      f('anterior', 'Cultura anterior', 'select', false, ['Gramínea', 'Leguminosa', 'Oleaginosa', 'Brassicácea', 'Consórcio', 'Pousio', 'Consorciação ou pousio'], { hint: 'Gramínea: aveia, azevém, trigo, milho · Leguminosa: soja, feijão, ervilhaca · Oleaginosa: canola, girassol · Brassicácea: nabo forrageiro' }),
      f('msAnterior', 'Matéria seca da cultura anterior (t/ha)', 'number', false, undefined, { hint: 'Ajusta o nitrogênio do milho e da silagem' }),
      f('estrategia', 'Correção de P e K', 'select', false, ['Automático', 'Correção gradual', 'Correção total'], { hint: 'Automático: correção gradual (2/3 no 1º cultivo e 1/3 no 2º); total: tudo no 1º cultivo' }),
      f('muitoAlto', 'Teor muito alto', 'select', false, ['Automático', 'Reposição (Tabela 6.1.3)', 'Não aplicar'], { hint: 'Automático: reposição do exportado (Tabela 6.1.3) nos grãos' }),
      f('prnt', 'PRNT do calcário (%)', 'number', false, undefined, { hint: 'Padrão: 100' }),
      f('formulacao', 'Formulação comercial (N-P-K)', 'text', false, undefined, { sugestoes: 'formulacoes', hint: 'Do estoque ou digite, ex.: 05-20-20' }),
      f('situacao', 'Situação técnica', 'select', false, ['Em revisão', 'Aprovada', 'Reprovada'], { grupo: 'Responsável técnico' }),
      f('responsavel', 'Responsável técnico'),
      f('registro', 'Registro profissional (CREA/CFTA)'),
      f('parecer', 'Parecer / ajustes do responsável', 'textarea'),
      f('dataAprovacao', 'Data da aprovação', 'date', false, undefined, { computed: true }),
      f('coleta', 'Coleta', 'text', false, undefined, { computed: true }),
      f('plano', 'Planejamento escolhido', 'text', false, undefined, { computed: true }),
    ],
    columns: ['data', 'safra', 'talhao', 'amostra', 'profundidade', 'situacao'],
  },
  {
    key: 'clima',
    title: 'Chuvas',
    desc: 'Chuva medida em cada pluviômetro da propriedade. O ponto já vem com a localidade da fazenda; cadastre outros pontos digitando um nome novo.',
    group: 'agricultura',
    sector: 'clima',
    labelField: 'local',
    fields: [
      f('data', 'Data', 'date', true),
      f('local', 'Ponto pluviométrico', 'text', true, undefined, { sugestoes: 'pluviometros', hint: 'Escolha um ponto ou digite um novo' }),
      f('mm', 'Precipitação (mm)', 'number', true, undefined, { rotuloColuna: 'Precipitação (mm)' }),
      f('safra', 'Safra', 'safra', false, undefined, { computed: true }),
      f('obs', 'Observações', 'textarea'),
    ],
  },

  // ---------------- Pecuária ----------------
  {
    key: 'rebanho',
    title: 'Rebanho',
    desc: 'Cadastre o brinco e o lote em campos separados. A identificação deve ser única; evite contar o mesmo animal duas vezes.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'idAnimal',
    fields: [
      f('idAnimal', 'Brinco / identificação', 'text', true),
      f('lote', 'Lote'),
      f('especie', 'Espécie', 'select', true, ['Bovinos', 'Ovinos', 'Suínos', 'Equinos', 'Caprinos', 'Outro']),
      f('raca', 'Raça'),
      f('nascimento', 'Nascimento', 'date'),
      f('sexo', 'Sexo', 'select', false, ['Macho', 'Fêmea', 'Misto']),
      f('quantidade', 'Quantidade de animais', 'integer', true, undefined, { hint: '1 para animal individual' }),
      f('pesoInicial', 'Peso de entrada (kg por animal)', 'number'),
      f('peso', 'Peso atual (kg por animal)', 'number'),
      f('situacao', 'Situação', 'select', true, ['Ativo', 'Vendido', 'Óbito', 'Transferido']),
      f('finalidade', 'Finalidade', 'select', false, ['Matriz', 'Reprodutor', 'Cria', 'Recria', 'Engorda']),
      f('chegada', 'Data de chegada', 'date'),
      f('origem', 'Origem', 'select', false, ORIGENS_REBANHO),
      f('compra', 'Valor total de compra (R$)', 'number'),
      f('venda', 'Valor total de venda (R$)', 'number'),
      f('pesoFinal', 'Peso de saída (kg por animal)', 'number'),
      f('saida', 'Data de saída', 'date'),
      f('outros', 'Outros custos (R$ total)', 'number'),
      f('mae', 'Mãe', 'animal', false, undefined, { computed: true }),
      f('historicoLotes', 'Histórico de lotes', 'text', false, undefined, { computed: true }),
      f('pai', 'Pai', 'animal', false, undefined, { computed: true }),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['idAnimal', 'lote', 'especie', 'sexo', 'quantidade', 'situacao'],
  },
  {
    key: 'pesagens',
    title: 'Pesagens',
    desc: 'Histórico de peso individual ou médio do lote. Ao salvar, o peso atual do animal é atualizado.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'animal',
    fields: [
      f('data', 'Data', 'date', true),
      f('animal', 'Animal / lote', 'animal', true),
      f('peso', 'Peso (kg)', 'positive', true),
      f('frequencia', 'Frequência (dias)', 'integer', false, undefined, { hint: '7, 15, 30… preenche a próxima pesagem' }),
      f('proximo', 'Próxima pesagem', 'date'),
    ],
  },
  {
    key: 'crias',
    title: 'Reprodução e crias',
    desc: 'Cada cria viva é cadastrada automaticamente no rebanho. Use o mesmo identificador de parto para gêmeos.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'cria',
    fields: [
      f('data', 'Nascimento', 'date', true),
      f('mae', 'Matriz', 'animal', true),
      f('pai', 'Reprodutor', 'animal'),
      f('paiExterno', 'Pai externo / sêmen'),
      f('cria', 'Identificação da cria', 'text', true),
      f('parto', 'Identificador do parto'),
      f('tipoParto', 'Tipo de parto', 'select', false, ['Normal', 'Assistido', 'Cesariana']),
      f('sexo', 'Sexo', 'select', false, ['Macho', 'Fêmea']),
      f('raca', 'Raça'),
      f('peso', 'Peso ao nascer (kg)', 'number'),
      f('condicao', 'Condição', 'select', true, ['Viva', 'Natimorta', 'Óbito']),
      f('dataDesmame', 'Data do desmame', 'date'),
      f('desmame', 'Peso ao desmame (kg)', 'number'),
    ],
    columns: ['data', 'mae', 'cria', 'sexo', 'peso', 'condicao'],
  },
  {
    key: 'manejos',
    title: 'Manejo animal',
    desc: 'Vacinações, vermifugações, reprodução, tratamentos e outros manejos.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'tipo',
    fields: [
      f('data', 'Data', 'date', true),
      f('animal', 'Animal / lote', 'animal', true),
      f('tipo', 'Tipo de manejo', 'select', true, [
        'Vacinação',
        'Vermifugação',
        'Pesagem',
        'Inseminação / cobertura',
        'Diagnóstico de gestação',
        'Parto',
        'Alimentação',
        'Tratamento',
        'Banho',
        'Modificador orgânico',
        'Tratamento de miíase',
        'Outro',
      ]),
      f('descricao', 'Descrição'),
      f('alvo', 'Doença / parasita alvo'),
      f('produto', 'Produto'),
      f('loteProduto', 'Lote do produto'),
      f('validade', 'Validade', 'date'),
      f('quantidade', 'Quantidade utilizada', 'number'),
      f('unidade', 'Unidade', 'select', false, ['mL', 'L', 'g', 'kg', 'dose', 'un']),
      f('volumeFrasco', 'Quantidade na embalagem (mesma unidade)', 'positive'),
      f('precoFrasco', 'Preço da embalagem (R$)', 'number'),
      f('preco', 'Preço por unidade (R$)', 'number'),
      f('custo', 'Custo total (R$)', 'number'),
      f('carencia', 'Carência'),
      f('responsavel', 'Responsável'),
      f('proximo', 'Próximo manejo previsto', 'date'),
      f('foto', 'Foto do produto', 'photo'),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'animal', 'tipo', 'produto', 'proximo', 'custo'],
  },
  {
    key: 'ocupacoes',
    title: 'Utilização das pastagens',
    desc: 'Entrada e saída dos animais em cada talhão de pastagem: período de uso, lotação (cabeças e UA por hectare) e histórico de cada área. O lote do rebanho preenche a quantidade e o peso.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'lote',
    fields: [
      f('talhao', 'Talhão / pastagem', 'area', true),
      f('safra', 'Safra', 'safra', false, undefined, { hint: 'Vazio: pela data de entrada' }),
      f('tipoAnimal', 'Tipo de animal', 'select', true, TIPOS_ANIMAL_PASTAGEM),
      f('categoria', 'Categoria', 'select', false, CATEGORIAS_ANIMAL_PASTAGEM),
      f('lote', 'Lote', 'text', false, undefined, { sugestoes: 'lotes', hint: 'Preenche a quantidade e o peso médio do lote' }),
      f('quantidade', 'Cabeças', 'integer', false, undefined, { hint: 'Quantidade de animais. Vazio: animais ativos do lote' }),
      f('pesoMedio', 'Peso médio (kg)', 'positive', false, undefined, { hint: 'Para a lotação em UA (450 kg); vazio: peso do lote' }),
      f('entrada', 'Entrada na área', 'date', true),
      f('saida', 'Saída da área', 'date', false, undefined, { inicioDe: 'entrada', hint: 'Vazio: os animais ainda estão na área' }),
      f('obs', 'Observações', 'textarea'),
      f('dias', 'Dias de uso', 'integer', false, undefined, { computed: true }),
      f('cabHa', 'Lotação (cab/ha)', 'number', false, undefined, { computed: true }),
      f('uaHa', 'Lotação (UA/ha)', 'number', false, undefined, { computed: true }),
      f('situacao', 'Situação', 'text', false, undefined, { computed: true }),
    ],
    columns: ['talhao', 'tipoAnimal', 'categoria', 'lote', 'quantidade', 'entrada', 'saida', 'dias', 'uaHa', 'situacao'],
  },
  {
    key: 'forragens',
    title: 'Forragens',
    desc: 'Produção própria ou compra de alimentos. Na produção própria, escolha o talhão da safra: a área vem dele (total ou parcial). Informe os custos totais da área usada.',
    group: 'pecuaria',
    sector: 'forragens',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra'),
      f('produto', 'Alimento', 'text', true),
      f('origem', 'Origem', 'select', true, ['Produção própria', 'Compra']),
      f('talhao', 'Talhão', 'area', false, undefined, { showIf: (r) => r.origem !== 'Compra' }),
      f('abrangencia', 'Área usada', 'select', false, ['Área total', 'Área parcial'], { showIf: (r) => r.origem !== 'Compra' && !!r.talhao }),
      f('area', 'Área (ha)', 'number', false, undefined, { showIf: (r) => r.origem !== 'Compra' && (!r.talhao || r.abrangencia === 'Área parcial') }),
      f('sementes', 'Sementes (R$)', 'number'),
      f('adubo', 'Adubação (R$)', 'number'),
      f('defensivos', 'Defensivos (R$)', 'number'),
      f('maquinas', 'Máquinas (R$)', 'number'),
      f('colheita', 'Colheita (R$)', 'number'),
      f('armazenagem', 'Armazenagem (R$)', 'number'),
      f('compra', 'Compra / outros (R$)', 'number'),
      f('kg', 'Quantidade produzida/comprada (kg)', 'positive', true),
      f('ms', 'Matéria seca (%)', 'number'),
    ],
    columns: ['data', 'produto', 'origem', 'talhao', 'area', 'kg', 'ms'],
  },
  {
    key: 'alimentacao',
    title: 'Consumo de alimentos',
    desc: 'Consumo do lote ou do animal no período. Silagem e forragens do estoque são baixadas automaticamente.',
    group: 'pecuaria',
    sector: 'forragens',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('lote', 'Lote', 'text', false, undefined, { sugestoes: 'lotes', hint: 'Consumo do lote inteiro (ou escolha um animal)' }),
      f('animal', 'Animal', 'animal', false),
      f('produto', 'Alimento (silagem, feno, ração…)', 'text', true, undefined, { sugestoes: 'alimentos', hint: 'Alimentos do estoque são baixados automaticamente' }),
      f('kg', 'Quantidade total (kg)', 'positive', true),
      f('preco', 'Custo por kg (R$)', 'number', false, undefined, { hint: 'Vazio = custo médio do estoque' }),
      f('dias', 'Dias de fornecimento', 'positive'),
    ],
  },

  // ---------------- Administração ----------------
  {
    key: 'perdasAlimento',
    title: 'Perdas de alimentos',
    desc: 'Perdas de silagem e forragens na ensilagem, no armazenamento e no fornecimento. Saem do estoque de alimentos.',
    group: 'pecuaria',
    sector: 'forragens',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('produto', 'Alimento', 'text', true, undefined, { sugestoes: 'alimentos' }),
      f('etapa', 'Etapa', 'select', true, ['Ensilagem', 'Armazenamento', 'Fornecimento']),
      f('kg', 'Quantidade perdida (kg)', 'positive', true),
      f('obs', 'Causa / observações', 'textarea'),
    ],
  },
  // ---------------- Gado de leite ----------------
  {
    key: 'vacas',
    title: 'Gado de leite — animais',
    desc: 'Cadastro individual do gado de leite, separado do gado de corte. O histórico fica com o animal, independente da safra.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'brinco',
    fields: [
      f('brinco', 'Brinco', 'text', true),
      f('nome', 'Nome'),
      f('raca', 'Raça'),
      f('nascimento', 'Nascimento', 'date'),
      f('origem', 'Origem', 'select', false, ['Nascida na propriedade', 'Comprada']),
      f('categoria', 'Categoria', 'select', true, CATEGORIAS_LEITE),
      f('lote', 'Lote', 'text', false, undefined, { sugestoes: 'lotesLeite' }),
      f('situacao', 'Situação', 'select', true, ['Ativa', 'Vendida', 'Morta', 'Descartada']),
      f('mae', 'Mãe', 'vaca'),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['brinco', 'nome', 'raca', 'categoria', 'lote', 'situacao'],
  },
  {
    key: 'ordenhas',
    title: 'Produção de leite',
    desc: 'Produção individual por ordenha. O leite descartado (tratamento, carência, colostro) não conta como vendável.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'vaca',
    fields: [
      f('data', 'Data', 'date', true),
      f('vaca', 'Vaca', 'vaca', true),
      f('manha', 'Manhã (L)', 'number'),
      f('tarde', 'Tarde (L)', 'number'),
      f('noite', 'Noite (L)', 'number'),
      f('descarte', 'Leite descartado (L)', 'number'),
      f('motivoDescarte', 'Motivo do descarte', 'select', false, ['Carência de medicamento', 'Mastite', 'Colostro', 'Outro'], { showIf: (r) => !!r.descarte && Number(r.descarte) > 0 }),
      f('litros', 'Total do dia (L)', 'number', false, undefined, { computed: true }),
    ],
    columns: ['data', 'vaca', 'manha', 'tarde', 'noite', 'litros', 'descarte'],
  },
  {
    key: 'eventosLeite',
    title: 'Reprodução (leite)',
    desc: 'Cio, inseminação, monta, diagnóstico, parto, aborto e secagem. A previsão de parto e de secagem é calculada a partir da cobertura.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'tipo',
    fields: [
      f('data', 'Data', 'date', true),
      f('vaca', 'Vaca', 'vaca', true),
      f('tipo', 'Evento', 'select', true, EVENTOS_REPRODUTIVOS),
      f('semen', 'Sêmen / touro', 'text', false, undefined, { showIf: (r) => r.tipo === 'Inseminação artificial' || r.tipo === 'Monta natural' }),
      f('resultado', 'Resultado', 'select', false, ['Prenhe', 'Vazia'], { showIf: (r) => r.tipo === 'Diagnóstico de gestação' }),
      f('cria', 'Identificação da cria', 'text', false, undefined, { showIf: (r) => r.tipo === 'Parto', hint: 'A cria é cadastrada nos animais, vinculada à mãe' }),
      f('sexoCria', 'Sexo da cria', 'select', false, ['Fêmea', 'Macho'], { showIf: (r) => r.tipo === 'Parto' }),
      f('custo', 'Custo (R$)', 'number'),
      f('obs', 'Observações', 'textarea'),
      f('partoPrevisto', 'Parto previsto', 'date', false, undefined, { computed: true }),
      f('secagemPrevista', 'Secagem prevista', 'date', false, undefined, { computed: true }),
    ],
    columns: ['data', 'vaca', 'tipo', 'semen', 'resultado', 'partoPrevisto'],
  },
  {
    key: 'sanidadeLeite',
    title: 'Sanidade (leite)',
    desc: 'Vacinas, vermífugos, tratamentos e mastite, com carência do leite e da carne. Leite em carência não pode ser vendido.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'tipo',
    fields: [
      f('data', 'Data', 'date', true),
      f('vaca', 'Vaca', 'vaca', true),
      f('tipo', 'Manejo', 'select', true, MANEJOS_LEITE),
      f('quarto', 'Quarto mamário', 'select', false, ['AD', 'AE', 'PD', 'PE', 'Vários'], { showIf: (r) => /mastite/i.test(r.tipo ?? '') }),
      f('produto', 'Medicamento / vacina'),
      f('dose', 'Dose'),
      f('custo', 'Custo (R$)', 'number'),
      f('carenciaLeite', 'Carência do leite (dias)', 'integer'),
      f('carenciaCarne', 'Carência da carne (dias)', 'integer'),
      f('proximo', 'Próxima dose / retorno', 'date'),
      f('obs', 'Observações', 'textarea'),
      f('leiteLiberado', 'Leite liberado em', 'date', false, undefined, { computed: true }),
      f('carneLiberada', 'Carne liberada em', 'date', false, undefined, { computed: true }),
    ],
    columns: ['data', 'vaca', 'tipo', 'produto', 'leiteLiberado', 'custo'],
  },
  {
    key: 'qualidadeLeite',
    title: 'Qualidade do leite',
    desc: 'Resultados do laticínio: CCS, CPP e composição, com bonificações e penalizações.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'data',
    fields: [
      f('data', 'Data da análise', 'date', true),
      f('ccs', 'CCS (mil células/mL)', 'number'),
      f('cpp', 'CPP (mil UFC/mL)', 'number'),
      f('gordura', 'Gordura (%)', 'number'),
      f('proteina', 'Proteína (%)', 'number'),
      f('lactose', 'Lactose (%)', 'number'),
      f('solidos', 'Sólidos totais (%)', 'number'),
      f('bonificacao', 'Bonificação (R$)', 'number'),
      f('penalizacao', 'Penalização (R$)', 'number'),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'ccs', 'cpp', 'gordura', 'proteina', 'bonificacao', 'penalizacao'],
  },
  {
    key: 'tratoLeite',
    title: 'Alimentação (leite)',
    desc: 'Silagem, feno, pré-secado, pastagem, concentrado e suplementos por lote ou animal. Alimentos do estoque são baixados automaticamente.',
    group: 'pecuaria',
    sector: 'forragens',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('lote', 'Lote', 'text', false, undefined, { sugestoes: 'lotesLeite' }),
      f('vaca', 'Animal', 'vaca'),
      f('tipo', 'Tipo de alimento', 'select', true, ['Silagem', 'Feno', 'Pré-secado', 'Pastagem', 'Concentrado', 'Suplemento']),
      f('produto', 'Alimento', 'text', true, undefined, { sugestoes: 'alimentos' }),
      f('kg', 'Quantidade total (kg)', 'positive', true),
      f('dias', 'Dias de fornecimento', 'positive'),
      f('preco', 'Custo por kg (R$)', 'number', false, undefined, { hint: 'Vazio = custo médio do estoque' }),
    ],
    columns: ['data', 'lote', 'vaca', 'tipo', 'produto', 'kg'],
  },
  {
    key: 'vendasLeite',
    title: 'Venda de leite',
    desc: 'Leite entregue ao laticínio e preço por litro. Cada venda entra sozinha no financeiro como receita.',
    group: 'pecuaria',
    sector: 'pecuaria',
    labelField: 'laticinio',
    fields: [
      f('data', 'Data do pagamento', 'date', true),
      f('referencia', 'Mês de referência', 'text', true, undefined, { hint: 'Ex.: 2026-11' }),
      f('laticinio', 'Laticínio', 'text', true),
      f('litros', 'Litros vendidos', 'positive', true),
      f('preco', 'Preço (R$/L)', 'positive', true),
      f('bonificacao', 'Bonificação (R$)', 'number'),
      f('penalizacao', 'Desconto / penalização (R$)', 'number'),
      f('status', 'Situação', 'select', true, ['Recebido', 'A receber']),
      f('valor', 'Valor líquido (R$)', 'number', false, undefined, { computed: true }),
    ],
    columns: ['data', 'referencia', 'laticinio', 'litros', 'preco', 'valor', 'status'],
  },
  {
    key: 'financeiro',
    title: 'Financeiro',
    desc: 'Receitas e despesas da propriedade. Compras, vendas, diesel, manutenções e bens entram sozinhos; o consumo nos talhões não entra aqui, para não contar duas vezes.',
    group: 'administracao',
    sector: 'financeiro',
    labelField: 'descricao',
    fields: [
      f('categoria', 'Categoria', 'text', true, undefined, { sugestoes: 'categoriasFinanceiro', hint: 'Escolha da lista ou digite uma nova', showIf: (r) => !origemTravada(r.origem) }),
      f('tipo', 'Tipo', 'select', true, ['Receita', 'Despesa'], { showIf: (r) => !origemTravada(r.origem) }),
      f('status', 'Situação', 'select', true, ['Realizado', 'Pendente']),
      f('data', 'Data de pagamento / recebimento', 'date', false, undefined, { rotuloColuna: 'Pago / recebido em' }),
      f('vencimento', 'Vencimento', 'date'),
      f('atividade', 'Atividade', 'select', true, ['Agricultura', 'Pecuária', 'Leite', 'Geral'], { showIf: (r) => !origemTravada(r.origem) }),
      f('descricao', 'Descrição', 'text', true, undefined, { showIf: (r) => !origemTravada(r.origem) }),
      f('valor', 'Valor (R$)', 'positive', true, undefined, { showIf: (r) => !origemTravada(r.origem) }),
      f('safra', 'Safra (opcional)', 'safra', false, undefined, { showIf: (r) => !origemTravada(r.origem) }),
      f('talhao', 'Talhão (opcional)', 'area', false, undefined, { showIf: (r) => !origemTravada(r.origem) }),
      f('cultura', 'Cultura (opcional)', 'cultura', false, undefined, { showIf: (r) => !origemTravada(r.origem) }),
      f('obs', 'Observações', 'textarea'),
      f('natureza', 'Natureza', 'text', false, undefined, { computed: true }),
      f('origem', 'Origem', 'text', false, undefined, { computed: true }),
    ],
    columns: ['data', 'vencimento', 'tipo', 'categoria', 'descricao', 'valor', 'status'],
  },
  {
    key: 'financiamentos',
    title: 'Financiamentos',
    desc: 'Financiamentos e empréstimos, independentes da safra. As parcelas entram nas contas a pagar; pagar no financeiro dá baixa na parcela. A liberação do crédito não entra como receita, e as compras feitas com ele já estão nos custos.',
    group: 'administracao',
    sector: 'financeiro',
    labelField: 'instituicao',
    fields: [
      f('instituicao', 'Instituição financeira', 'text', true, undefined, { grupo: 'Contrato' }),
      f('contrato', 'Número do contrato'),
      f('tipo', 'Tipo', 'select', true, ['Financiamento', 'Empréstimo']),
      f('categoria', 'Classificação', 'select', true, CATEGORIAS_FINANCIAMENTO),
      f('linha', 'Linha de crédito', 'text', false, undefined, { hint: 'Ex.: Pronaf, Pronamp, Moderfrota, recursos livres' }),
      f('finalidade', 'Finalidade', 'text', true),
      f('data', 'Data da contratação', 'date', true, undefined, { grupo: 'Condições' }),
      f('valor', 'Valor financiado (R$)', 'positive', true),
      f('taxa', 'Taxa de juros (% ao ano)', 'number', true),
      f('sistema', 'Sistema de amortização', 'select', true, SISTEMAS_AMORTIZACAO, { showIf: (r) => !finUnico(r) }),
      f('periodicidade', 'Periodicidade dos pagamentos', 'select', true, PERIODICIDADES_FINANCIAMENTO),
      f('prazo', 'Prazo total (meses)', 'integer', true),
      f('carencia', 'Carência (meses)', 'integer', false, undefined, { showIf: (r) => !finUnico(r), hint: 'Os juros da carência são pagos com a primeira parcela' }),
      f('numParcelas', 'Quantidade de parcelas', 'integer', false, undefined, { showIf: (r) => !finUnico(r), hint: 'Vazio = calculada pelo prazo, carência e periodicidade' }),
      f('primeiroVencimento', 'Primeiro vencimento', 'date', false, undefined, { hint: 'Vazio = após a carência' }),
      f('encargos', 'Outros encargos (R$)', 'number', false, undefined, { hint: 'IOF, seguro, tarifas: divididos entre as parcelas' }),
      f('parcelas', 'Parcelas', 'parcelas', false, undefined, { grupo: 'Parcelas' }),
      f('antecipacoes', 'Amortizações antecipadas', 'antecipacoes'),
      f('documentos', 'Contrato e documentos', 'documentos', false, undefined, { grupo: 'Documentos' }),
      f('obs', 'Observações', 'textarea'),
      f('saldo', 'Saldo devedor (R$)', 'number', false, undefined, { computed: true }),
      f('totalPago', 'Total pago (R$)', 'number', false, undefined, { computed: true }),
      f('totalAPagar', 'Total a pagar (R$)', 'number', false, undefined, { computed: true }),
      f('proximoVencimento', 'Próximo vencimento', 'date', false, undefined, { computed: true }),
      f('situacao', 'Situação', 'text', false, undefined, { computed: true }),
    ],
    columns: ['instituicao', 'categoria', 'data', 'valor', 'saldo', 'totalAPagar', 'proximoVencimento', 'situacao'],
  },
  {
    key: 'estoque',
    title: 'Estoque',
    desc: 'Sementes, fertilizantes e defensivos comprados têm o saldo calculado sozinho (compras menos o usado). Use esta lista para os demais itens.',
    group: 'administracao',
    sector: 'estoque',
    labelField: 'produto',
    fields: [
      f('produto', 'Produto', 'text', true),
      f('categoria', 'Categoria', 'select', true, [
        'Sementes',
        'Fertilizantes',
        'Defensivos',
        'Ração',
        'Medicamentos',
        'Combustível',
        'Grãos',
        'Outros',
      ]),
      f('quantidade', 'Quantidade disponível', 'number', true),
      f('unidade', 'Unidade', 'select', true, ['kg', 'L', 't', 'sc', 'un', 'dose']),
      f('minimo', 'Estoque mínimo', 'number', false, undefined, { showIf: (r) => !['Sementes', 'Fertilizantes', 'Inoculantes'].includes(r.categoria) }),
      f('validade', 'Validade', 'date'),
      f('obs', 'Observações', 'textarea'),
    ],
  },
  {
    key: 'maquinas',
    title: 'Máquinas',
    desc: 'Frota de tratores, colheitadeiras, veículos e implementos.',
    group: 'administracao',
    sector: 'maquinas',
    labelField: 'nome',
    fields: [
      f('nome', 'Identificação', 'text', true),
      f('tipo', 'Tipo', 'select', true, TIPOS_MAQUINA),
      f('modelo', 'Marca / modelo'),
      f('ano', 'Ano', 'year'),
      f('horimetro', 'Horímetro atual (h)', 'number'),
      f('foto', 'Foto da máquina', 'photo', false, undefined, { foto: { largura: 800, altura: 600 } }),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['foto', 'nome', 'tipo', 'modelo', 'ano', 'horimetro'],
  },
  {
    key: 'diesel',
    title: 'Diesel',
    desc: 'Compras de combustível por posto e safra. O consumo vai em Abastecimentos.',
    group: 'administracao',
    sector: 'maquinas',
    labelField: 'posto',
    fields: [
      f('data', 'Data de compra', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('posto', 'Posto / fornecedor', 'text', true),
      f('tipo', 'Tipo', 'select', true, ['S10', 'S500', 'Outro']),
      f('nota', 'Nota fiscal'),
      f('litros', 'Litros', 'positive', true),
      f('preco', 'Preço (R$/L)', 'number', true),
    ],
  },
  {
    key: 'abastecimentos',
    title: 'Abastecimentos',
    desc: 'Consumo de diesel por máquina e safra.',
    group: 'administracao',
    sector: 'maquinas',
    labelField: 'maquina',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('maquina', 'Máquina', 'machine', true),
      f('tipo', 'Tipo', 'select', true, ['S10', 'S500', 'Outro']),
      f('talhao', 'Talhão', 'area'),
      f('operacao', 'Operação'),
      f('litros', 'Litros', 'positive', true),
      f('horimetro', 'Horímetro', 'number'),
    ],
  },
  {
    key: 'manutencoes',
    title: 'Manutenções',
    desc: 'Serviços e revisões da frota. Registre os pagamentos separadamente no financeiro.',
    group: 'administracao',
    sector: 'maquinas',
    labelField: 'tipo',
    fields: [
      f('data', 'Data', 'date', true),
      f('maquina', 'Máquina', 'machine', true),
      f('tipo', 'Tipo', 'select', true, ['Revisão', 'Reparo', 'Abastecimento', 'Troca de óleo', 'Outro']),
      f('horimetro', 'Horímetro (h)', 'number'),
      f('litros', 'Combustível (L)', 'number'),
      f('custo', 'Custo (R$)', 'number'),
      f('proximo', 'Próxima revisão', 'date'),
      f('obs', 'Descrição', 'textarea'),
    ],
  },
  {
    key: 'operacoes',
    title: 'Horas de máquinas',
    desc: 'Trabalho por máquina e talhão.',
    group: 'administracao',
    sector: 'maquinas',
    labelField: 'maquina',
    fields: [
      f('data', 'Data', 'date', true),
      f('maquina', 'Máquina', 'machine', true),
      f('talhao', 'Talhão', 'area'),
      f('safra', 'Safra', 'safra'),
      f('horas', 'Horas trabalhadas', 'positive', true),
      f('litros', 'Combustível (L)', 'number'),
      f('obs', 'Atividade', 'textarea'),
    ],
  },
  {
    key: 'contratos',
    title: 'Contratos',
    desc: 'Outros contratos da propriedade. Financiamentos e arrendamentos têm módulos próprios, com parcelas integradas ao financeiro.',
    group: 'administracao',
    sector: 'financeiro',
    labelField: 'nome',
    fields: [
      f('nome', 'Contrato / credor', 'text', true),
      f('tipo', 'Tipo', 'select', true, ['Arrendamento', 'Financiamento', 'Empréstimo']),
      f('data', 'Início', 'date'),
      f('vencimento', 'Vencimento', 'date'),
      f('valor', 'Valor contratado (R$)', 'number'),
      f('saldo', 'Saldo devedor (R$)', 'number'),
      f('obs', 'Condições / parcelas', 'textarea'),
    ],
  },
  {
    key: 'patrimonio',
    title: 'Patrimônio',
    desc: 'Todos os bens e dívidas da propriedade, independentes da safra. Compra e venda de bens vão para o financeiro; cada nova avaliação fica no histórico.',
    group: 'administracao',
    sector: 'financeiro',
    labelField: 'nome',
    fields: [
      f('nome', 'Identificação do bem', 'text', true),
      f('tipo', 'Tipo', 'select', true, ['Bem', 'Dívida']),
      f('categoria', 'Categoria', 'select', true, CATEGORIAS_PATRIMONIO, { showIf: (r) => r.tipo !== 'Dívida' }),
      f('situacao', 'Situação', 'select', false, ['Ativo', 'Vendido', 'Baixado'], { showIf: (r) => r.tipo !== 'Dívida' }),
      f('marca', 'Marca', 'text', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores', 'Implementos agrícolas', 'Equipamentos e ferramentas'].includes(r.categoria ?? '') }),
      f('modelo', 'Modelo', 'text', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores', 'Implementos agrícolas', 'Equipamentos e ferramentas'].includes(r.categoria ?? '') }),
      f('ano', 'Ano de fabricação / construção', 'year', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Casas e imóveis', 'Galpões e benfeitorias', 'Silos e armazéns', 'Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores', 'Implementos agrícolas', 'Equipamentos e ferramentas'].includes(r.categoria ?? '') }),
      f('areaBem', 'Área (ha)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Terras e propriedades rurais'].includes(r.categoria ?? '') }),
      f('areaConstruida', 'Área construída (m²)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Casas e imóveis', 'Galpões e benfeitorias'].includes(r.categoria ?? '') }),
      f('localizacao', 'Localização / matrícula', 'text', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Terras e propriedades rurais', 'Casas e imóveis', 'Galpões e benfeitorias', 'Silos e armazéns'].includes(r.categoria ?? '') }),
      f('capacidade', 'Capacidade (t)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Silos e armazéns'].includes(r.categoria ?? '') }),
      f('potencia', 'Potência (cv)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores'].includes(r.categoria ?? '') }),
      f('horimetro', 'Horímetro (h)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Tratores, colheitadeiras e pulverizadores', 'Equipamentos e ferramentas'].includes(r.categoria ?? '') }),
      f('quilometragem', 'Quilometragem (km)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Carros, caminhonetes e caminhões'].includes(r.categoria ?? '') }),
      f('placa', 'Placa / chassi', 'text', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores'].includes(r.categoria ?? '') }),
      f('cabecas', 'Cabeças', 'integer', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Rebanhos'].includes(r.categoria ?? '') }),
      f('dataCompra', 'Data de compra', 'date', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' }),
      f('valorAquisicao', 'Valor de aquisição (R$)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' }),
      f('lancarCompra', 'Lançar a compra no financeiro', 'select', false, ['Sim', 'Não'], { showIf: (r) => r.tipo !== 'Dívida' && !!r.valorAquisicao }),
      f('valor', 'Valor atual de mercado (R$)', 'number', true, undefined, { hint: 'Na dívida: saldo devedor' }),
      f('data', 'Data da avaliação', 'date'),
      f('conservacao', 'Estado de conservação', 'select', false, ['Novo', 'Ótimo', 'Bom', 'Regular', 'Ruim'], { showIf: (r) => r.tipo !== 'Dívida' && !['Terras e propriedades rurais', 'Rebanhos'].includes(r.categoria ?? '') }),
      f('valorizacao', 'Valorização (% ao ano)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Terras e propriedades rurais', 'Casas e imóveis'].includes(r.categoria ?? ''), hint: 'Usada para estimar o valor atual a partir da compra' }),
      f('depreciacao', 'Depreciação (% ao ano)', 'number', false, undefined, { showIf: (r) => r.tipo !== 'Dívida' && ['Galpões e benfeitorias', 'Silos e armazéns', 'Carros, caminhonetes e caminhões', 'Tratores, colheitadeiras e pulverizadores', 'Implementos agrícolas', 'Equipamentos e ferramentas', 'Rebanhos', 'Outros bens'].includes(r.categoria ?? ''), hint: 'Vazio = padrão da categoria' }),
      f('dataVenda', 'Data da venda', 'date', false, undefined, { showIf: (r) => r.situacao === 'Vendido' }),
      f('valorVenda', 'Valor da venda (R$)', 'number', false, undefined, { showIf: (r) => r.situacao === 'Vendido' }),
      f('fotos', 'Fotos', 'fotos', false, undefined, { foto: { largura: 800, altura: 600 } }),
      f('documentos', 'Documentos (escritura, nota, CRLV…)', 'documentos'),
      f('obs', 'Observações', 'textarea'),
      f('avaliacoes', 'Histórico de avaliações', 'text', false, undefined, { computed: true }),
    ],
    columns: ['nome', 'tipo', 'categoria', 'situacao', 'valorAquisicao', 'valor'],
  },
  {
    key: 'ajustes',
    title: 'Ajustes de estoque',
    desc: 'Saídas do estoque por perda, avaria, vencimento ou devolução. A justificativa é obrigatória e o estoque não pode ficar negativo.',
    group: 'administracao',
    sector: 'estoque',
    labelField: 'produto',
    fields: [
      f('data', 'Data', 'date', true),
      f('safra', 'Safra', 'safra'),
      f('insumo', 'Produto do estoque', 'insumo', true),
      f('lote', 'Lote (opcional)'),
      f('tipo', 'Motivo', 'select', true, TIPOS_AJUSTE_ESTOQUE),
      f('quantidade', 'Quantidade retirada (na unidade do estoque)', 'positive', true),
      f('justificativa', 'Justificativa', 'textarea', true),
      f('produto', 'Produto', 'text', false, undefined, { computed: true }),
      f('unidade', 'Unidade', 'text', false, undefined, { computed: true }),
    ],
    columns: ['data', 'produto', 'tipo', 'quantidade', 'unidade', 'justificativa'],
  },
  {
    key: 'inventarios',
    title: 'Inventário de estoque',
    desc: 'Contagem física dos insumos no fim do ciclo. Ao confirmar, a diferença entre o real e o sistema vira ajuste de estoque (sobra pelo custo médio, falta como saída).',
    group: 'administracao',
    sector: 'estoque',
    labelField: 'data',
    fields: [
      f('data', 'Data da contagem', 'date', true),
      f('safra', 'Safra', 'safra', true),
      f('ciclo', 'Ciclo', 'select', false, TIPOS_SAFRA_OPCOES),
      f('responsavel', 'Responsável', 'text', true),
      f('situacao', 'Situação', 'select', true, SITUACOES_INVENTARIO),
      f('itens', 'Itens contados', 'text', false, undefined, { computed: true }),
      f('confirmadoEm', 'Confirmado em', 'text', false, undefined, { computed: true }),
      f('obs', 'Observações', 'textarea'),
    ],
    columns: ['data', 'safra', 'ciclo', 'responsavel', 'situacao'],
  },
  {
    key: 'receitas',
    title: 'Receitas passivas',
    desc: 'Rendas recorrentes (barragens, arrendamentos, aluguéis, investimentos). Continuam ativas na troca de safra; confirme cada recebimento para lançar no financeiro.',
    group: 'administracao',
    sector: 'financeiro',
    labelField: 'descricao',
    fields: [
      f('fonte', 'Fonte', 'select', true, FONTES_RECEITA_PASSIVA),
      f('descricao', 'Origem da receita', 'text', true, undefined, { hint: 'Ex.: arrendamento área norte, aluguel da casa da vila' }),
      f('valor', 'Valor por recebimento (R$)', 'positive', true),
      f('reajusteDesde', 'Novo valor vale a partir de', 'date', false, undefined, { hint: 'Ao reajustar, informe desde quando vale o novo valor' }),
      f('periodicidade', 'Periodicidade', 'select', true, PERIODICIDADES),
      f('inicio', 'Primeiro recebimento', 'date', true),
      f('prazo', 'Prazo do contrato', 'select', false, ['Determinado', 'Indeterminado'], { hint: 'Indeterminado: gera recebimentos até ser encerrado' }),
      f('duracaoAnos', 'Duração (anos)', 'positive', false, undefined, { showIf: (r) => r.prazo === 'Determinado', hint: 'Para renovar ou prorrogar, aumente a duração; os recebimentos já feitos não mudam' }),
      f('situacao', 'Situação', 'select', true, ['Ativa', 'Suspensa', 'Encerrada']),
      f('fim', 'Encerrada em', 'date', false, undefined, { showIf: (r) => r.situacao === 'Encerrada' }),
      f('obs', 'Observações', 'textarea'),
      f('historico', 'Histórico de valores', 'text', false, undefined, { computed: true }),
      f('termino', 'Término', 'date', false, undefined, { computed: true }),
      f('vigencia', 'Vigência', 'text', false, undefined, { computed: true }),
      f('numRecebimentos', 'Recebimentos previstos', 'number', false, undefined, { computed: true }),
      f('previsto', 'Total previsto (R$)', 'positive', false, undefined, { computed: true }),
      f('recebido', 'Recebido (R$)', 'positive', false, undefined, { computed: true }),
      f('pendente', 'A receber (R$)', 'positive', false, undefined, { computed: true }),
      f('proximo', 'Próximo recebimento', 'date', false, undefined, { computed: true }),
    ],
    columns: ['descricao', 'fonte', 'valor', 'periodicidade', 'vigencia', 'previsto', 'recebido', 'pendente', 'situacao'],
  },
  {
    key: 'tarefas',
    title: 'Agenda',
    desc: 'Planeje atividades da propriedade e acompanhe os compromissos.',
    group: 'administracao',
    sector: 'clima',
    labelField: 'descricao',
    fields: [
      f('data', 'Data prevista', 'date', true),
      f('atividade', 'Atividade', 'select', true, ['Agricultura', 'Pecuária', 'Financeiro', 'Máquinas', 'Geral']),
      f('descricao', 'Descrição', 'text', true),
      f('status', 'Situação', 'select', true, ['Pendente', 'Concluída']),
      f('obs', 'Observações', 'textarea'),
    ],
  },
];

export const SECTIONS: Record<string, Section> = Object.fromEntries(list.map((s) => [s.key, s]));
export const SECTION_KEYS = list.map((s) => s.key);

export const SECTORS: Record<SectorKey, { title: string; color: string }> = {
  agricultura: { title: 'Agricultura', color: '#2E6A48' },
  pecuaria: { title: 'Pecuária', color: '#7A5538' },
  forragens: { title: 'Alimentação e forragens', color: '#647F35' },
  maquinas: { title: 'Máquinas e diesel', color: '#8A6726' },
  financeiro: { title: 'Financeiro', color: '#2F6378' },
  estoque: { title: 'Estoque e compras', color: '#5F6283' },
  clima: { title: 'Clima e agenda', color: '#3A76A0' },
};

/** Campos de referência entre módulos: tipo do campo → seção referenciada. */
export const REF_TARGET: Partial<Record<FieldType, string>> = {
  area: 'areas',
  animal: 'rebanho',
  machine: 'maquinas',
  vaca: 'vacas',
};

export function hasField(section: string, name: string) {
  return SECTIONS[section]?.fields.some((x) => x.name === name) ?? false;
}
