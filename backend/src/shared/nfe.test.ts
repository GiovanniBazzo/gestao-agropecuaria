import { describe, expect, it } from 'vitest';
import { categoriaDoItem, classificacaoDoItem, lerNfe, produtoCorrespondente, unidadeDoItem } from './nfe.ts';
import { ehBiologico, tipoPelaClassificacao } from './sections.ts';

const XML_EXEMPLO = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe43251212345678000190550010000123451000123456" versao="4.00">
<ide><cUF>43</cUF><nNF>12345</nNF><serie>1</serie><dhEmi>2025-12-10T09:30:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000190</CNPJ><xNome>Agropecu&#225;ria Exemplo &amp; Cia Ltda</xNome></emit>
<det nItem="1"><prod><cProd>A1</cProd><xProd>FOX XPRO 5L BAYER</xProd><NCM>38089299</NCM><CFOP>5102</CFOP><uCom>GL</uCom><qCom>4.0000</qCom><vUnCom>950.0000000000</vUnCom><vProd>3800.00</vProd><vDesc>100.00</vDesc><vFrete>20.00</vFrete>
<rastro><nLote>L-778</nLote><qLote>4</qLote><dFab>2025-06-01</dFab><dVal>2027-06-01</dVal></rastro></prod>
<imposto><ICMS><ICMS00><vICMS>0</vICMS></ICMS00></ICMS><IPI><IPITrib><vIPI>15.00</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>B2</cProd><xProd>SEMENTE SOJA BMX ZEUS IPRO TSI</xProd><NCM>12011000</NCM><CFOP>5102</CFOP><uCom>SC</uCom><qCom>10</qCom><vUnCom>300</vUnCom><vProd>3000.00</vProd></prod><imposto></imposto></det>
<det nItem="3"><prod><cProd>C3</cProd><xProd>CLORETO DE POTASSIO GRANULADO</xProd><NCM>31042090</NCM><CFOP>5102</CFOP><uCom>TON</uCom><qCom>2</qCom><vUnCom>3200</vUnCom><vProd>6400.00</vProd></prod><imposto></imposto></det>
</infNFe></NFe><protNFe><infProt><chNFe>43251212345678000190550010000123451000123456</chNFe></infProt></protNFe></nfeProc>`;

describe('NF-e', () => {
  it('lê cabeçalho, produtos, lote e outros valores', () => {
    const n = lerNfe(XML_EXEMPLO);
    expect(n.chave).toBe('43251212345678000190550010000123451000123456');
    expect(n.numero).toBe('12345');
    expect(n.emissao).toBe('2025-12-10');
    expect(n.emitente).toBe('Agropecuária Exemplo & Cia Ltda');
    expect(n.cnpj).toBe('12345678000190');
    expect(n.itens).toHaveLength(3);
    const [a, b, c] = n.itens;
    expect(a).toMatchObject({ codigo: 'A1', unidade: 'GL', quantidade: 4, valorUnitario: 950, valorProdutos: 3800, desconto: 100, outros: 35, lote: 'L-778', validade: '2027-06-01' });
    expect(b.desconto).toBe(0);
    expect(c.quantidade).toBe(2);
  });
  it('recusa arquivos que não são NF-e', () => {
    expect(() => lerNfe('<html></html>')).toThrow(/NF-e/);
  });
  it('classifica e converte unidades', () => {
    expect(categoriaDoItem({ ncm: '38089299', descricao: 'FOX XPRO' })).toBe('Defensivos agrícolas');
    expect(classificacaoDoItem({ ncm: '38089299', descricao: 'FOX XPRO' })).toBe('Fungicidas');
    expect(categoriaDoItem({ ncm: '12011000', descricao: 'SOJA BMX' })).toBe('Sementes');
    expect(categoriaDoItem({ ncm: '31042090', descricao: 'KCL' })).toBe('Fertilizantes');
    expect(categoriaDoItem({ ncm: '30029000', descricao: 'INOCULANTE BRADYRHIZOBIUM' })).toBe('Inoculantes');
    expect(categoriaDoItem({ ncm: '40169990', descricao: 'ANEL DE VEDACAO' })).toBe('');
    expect(unidadeDoItem('TON', 'Fertilizantes')).toBe('t');
    expect(unidadeDoItem('LT', 'Defensivos agrícolas')).toBe('L');
    expect(unidadeDoItem('GL', 'Defensivos agrícolas')).toBe('');
    expect(unidadeDoItem('SC', 'Sementes')).toBe('sc');
  });
  it('encontra o produto cadastrado pelo nome', () => {
    expect(produtoCorrespondente('FOX XPRO 5L BAYER', ['Fox', 'Fox Xpro', 'Elatus'])).toBe('Fox Xpro');
    expect(produtoCorrespondente('SEMENTE SOJA BMX ZEUS IPRO', ['BMX Zeus IPRO', 'NS 5445'])).toBe('BMX Zeus IPRO');
    expect(produtoCorrespondente('UREIA', ['Fox Xpro'])).toBe('');
  });
});

describe('fertilizantes e embalagens', () => {
  it('separa sólidos, líquidos e foliares e lê a embalagem', async () => {
    const { tipoFertilizanteDoItem, embalagemDaDescricao } = await import('./nfe.ts');
    expect(tipoFertilizanteDoItem({ descricao: 'CLORETO DE POTASSIO', unidade: 'TON' })).toBe('Fertilizantes sólidos');
    expect(tipoFertilizanteDoItem({ descricao: 'FERTILIZANTE LIQUIDO NPK 10-10-10 20L', unidade: 'GL' })).toBe('Fertilizantes líquidos');
    expect(tipoFertilizanteDoItem({ descricao: 'BORO 10L', unidade: 'UN' })).toBe('Fertilizantes líquidos');
    expect(tipoFertilizanteDoItem({ descricao: 'ADUBO FOLIAR MANGANES', unidade: 'L' })).toBe('Fertilizantes foliares');
    expect(embalagemDaDescricao('FERT LIQ 20 LT')).toEqual({ unidade: 'L', tam: '20' });
    expect(embalagemDaDescricao('KCL SC 50KG')).toEqual({ unidade: 'kg', tam: '50' });
    expect(embalagemDaDescricao('UREIA GRANULADA')).toBeNull();
  });
});

import { nomeComercial as nc, funcoesDoItem, produtoCorrespondente as pc, categoriaDoItem as cat } from './nfe.ts';
describe('nome comercial (sem embalagem)', () => {
  it('tira a embalagem e mantém formulação e concentração', () => {
    const casos: [string, string][] = [
      ['ABSOLUTO FIX (EMB. 20 L)', 'ABSOLUTO FIX'],
      ['BLAVITY (EMB. 5 L)', 'BLAVITY'],
      ['MATCH EC (EMB. 5 L)', 'MATCH EC'],
      ['DIMIBOR (EMB. 5L)', 'DIMIBOR'],
      ['ROUNDUP ORIGINAL MAIS (20 L)', 'ROUNDUP ORIGINAL MAIS'],
      ['FOX XPRO EMB 20L', 'FOX XPRO'],
      ['NIMBUS 5 LT', 'NIMBUS'],
      ['KCL SC 50KG', 'KCL'],
      ['GLIFOSATO 480 G/L SL GL 20L', 'GLIFOSATO 480 G/L SL'],
      ['PRIORI XTRA SC - 5 L', 'PRIORI XTRA SC'],
      ['UREIA 45% 25 KG', 'UREIA 45%'],
      ['ENGEO PLENO S', 'ENGEO PLENO S'],
    ];
    for (const [d, e] of casos) expect(nc(d), d).toBe(e);
  });
  it('reconhece o mesmo produto em outra embalagem', () => {
    expect(pc('BLAVITY (EMB. 20 L)', ['BLAVITY', 'OUTRO'])).toBe('BLAVITY');
    expect(pc('BLAVITY (EMB. 20 L)', ['BLAVITY 5L'])).toBe('BLAVITY 5L');
  });
  it('adjuvantes', () => {
    expect(cat({ ncm: '38089199', descricao: 'NIMBUS OLEO MINERAL 5L' })).toBe('Adjuvantes');
    expect(funcoesDoItem('AGRAL ESPALHANTE ADESIVO ANTIDERIVA')).toEqual(['Antideriva', 'Espalhante adesivo']);
  });
});

describe('defensivos biológicos', () => {
  const item = (descricao: string, ncm = '38089199') => ({ descricao, ncm });
  it('classifica pelo agente de controle e mantém inoculantes e biofertilizantes separados', () => {
    expect(categoriaDoItem(item('BOVERIL BEAUVERIA BASSIANA PO', '30029000'))).toBe('Defensivos agrícolas');
    expect(classificacaoDoItem(item('BOVERIL BEAUVERIA BASSIANA PO'))).toBe('Bioinseticidas');
    expect(classificacaoDoItem(item('TRICHODERMA HARZIANUM SC'))).toBe('Biofungicidas');
    expect(classificacaoDoItem(item('NEMAT PURPUREOCILLIUM LILACINUM'))).toBe('Bionematicidas');
    expect(categoriaDoItem(item('INOCULANTE BRADYRHIZOBIUM SOJA', '30029000'))).toBe('Inoculantes');
    expect(categoriaDoItem(item('BIOFERTILIZANTE LIQUIDO 20L', '31010000'))).toBe('Fertilizantes');
  });
  it('reconhece as subclasses e as classificações antigas', () => {
    expect(ehBiologico('Bioinseticidas')).toBe(true);
    expect(ehBiologico('Outros agentes biológicos')).toBe(true);
    expect(ehBiologico('Produtos biológicos')).toBe(true);
    expect(ehBiologico('Inseticidas')).toBe(false);
    expect(ehBiologico('Bioestimulantes')).toBe(false);
    expect(tipoPelaClassificacao('Biofungicidas', 'Defensivos agrícolas')).toEqual({ tipo: 'Produtos biológicos', classe: 'Biofungicidas' });
  });
});
