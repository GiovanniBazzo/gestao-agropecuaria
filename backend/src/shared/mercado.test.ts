import { describe, expect, it } from 'vitest';
import { lerBoiNA, lerGraoNA, lerOrelhano, numeroBR, ufDaPraca, vencimentoMes, type TabelaNA } from './mercado.ts';

const soja: TabelaNA = {
  titulo: 'Soja - Bolsa de Chicago', slug: 'soja/soja-bolsa-de-chicago-cme-group', link: 'https://www.noticiasagricolas.com.br/cotacoes/soja/soja-bolsa-de-chicago-cme-group',
  data: '2026-12-23 16:52:52', rodape: '<p>Fonte: CME Group</p>', legenda: '',
  colunas: { 50: 'Contrato - Mês', 51: 'Fechamento (US$ / Bushel)', 52: 'Variação (cents/bu)', 374: 'Variação (%)' },
  valores: { 1: { 50: 'Janeiro/27', 51: '12,8475', 52: '+17,25', 374: '+1,36' }, 2: { 50: 'Março/27', 51: '12,8425', 52: '-1,75', 374: '-0,14' } },
};

describe('cotações de mercado', () => {
  it('converte números no formato brasileiro', () => {
    expect(numeroBR('R$ 7.000,00')).toBe(7000);
    expect(numeroBR('+17,25')).toBe(17.25);
    expect(numeroBR('-0,82')).toBe(-0.82);
    expect(numeroBR('0,30%')).toBe(0.3);
    expect(numeroBR('—')).toBeNull();
    expect(vencimentoMes('Janeiro/27')).toBe('2027-01');
    expect(vencimentoMes('Março/27')).toBe('2027-03');
  });
  it('lê Chicago em US¢/bushel com contrato, variação e fechamento', () => {
    const c = lerGraoNA([soja], 'soja')!;
    expect(c.preco).toBe(1284.75);
    expect(c.variacao).toBe(17.25);
    expect(c.variacaoPct).toBe(1.36);
    expect(c.contrato).toBe('Janeiro/27');
    expect(c.vencimento).toBe('2027-01');
    expect(c.tipo).toBe('fechamento'); // 16:52 de Brasília = 13:52 em Chicago, depois do pregão
    expect(c.fonteOriginal).toBe('CME Group');
    expect(c.contratos).toHaveLength(2);
    expect(lerGraoNA([soja], 'milho')).toBeNull();
  });
  it('separa praças por estado e respeita R$/kg do RS', () => {
    expect(ufDaPraca('SP Barretos')).toEqual({ uf: 'SP', local: 'Barretos' });
    expect(ufDaPraca('Alagoas')).toEqual({ uf: 'AL', local: 'Alagoas' });
    expect(ufDaPraca('MT Cuiabá*')).toEqual({ uf: 'MT', local: 'Cuiabá' });
    const b = lerBoiNA([
      { titulo: 'Indicador', slug: 'boi-gordo/boi-gordo-indicador-esalq-bmf', link: 'x', data: '2026-12-23 18:59:31', rodape: 'Fonte: Cepea/Esalq', colunas: { 73: 'Data', 76: 'à vista R$', 78: 'Variação (%)' }, valores: { 1: { 73: '23/12/2026', 76: '395,20', 78: '0,30%' } } },
      { titulo: 'Scot', slug: 'boi-gordo/boi-gordo-scot-consultoria', link: 'y', data: '2026-12-22 00:00:00', rodape: 'Fonte: Scot Consultoria', colunas: { 141: 'Município', 229: 'vista', 230: 'prazo', 231: 'vaca' }, valores: { 1: { 141: 'SP Barretos', 229: '389,00', 230: '393,00', 231: '368,50' }, 2: { 141: 'RS Oeste (kg)', 229: '13,50', 230: '13,70', 231: '12,40' } } },
      { titulo: 'Boi', slug: 'boi-gordo/indicador-do-boi', link: 'z', data: '2026-12-22 17:18:23', rodape: 'Fonte: Datagro', colunas: { 942: 'Estado', 943: 'Preço', 944: 'Var', 945: 'US$' }, valores: { 1: { 942: 'São Paulo', 943: '393,62', 944: '-0,20', 945: '69,63' } } },
      { titulo: 'Vaca', slug: 'boi-gordo/indicador-da-vaca', link: 'z', data: '2026-12-22 17:17:05', rodape: 'Fonte: Datagro', colunas: { 950: 'Estado', 951: 'R$/@', 952: 'Var', 953: 'US$' }, valores: { 1: { 950: 'São Paulo', 951: '370,10', 952: '+0,50', 953: '65' } } },
    ]);
    expect(b.cepea?.vista).toEqual({ data: '2026-12-23', valor: 395.2, variacaoPct: 0.3 });
    expect(b.pracas?.linhas[1]).toEqual({ uf: 'RS', praca: 'Oeste', unidade: 'R$/kg', vista: 13.5, prazo: 13.7, vaca: 12.4 });
    expect(b.estados?.linhas[0]).toMatchObject({ uf: 'SP', boi: 393.62, boiVar: -0.2, vaca: 370.1, vacaVar: 0.5, novilha: null });
    expect(b.estados?.fonte).toBe('Datagro');
  });
  it('lê as tabelas do Orelhano com unidade, prazo, desconto à vista e data', () => {
    const html = `<table><thead><tr><th colspan="4">Gado Gordo</th></tr><tr><th>Animal</th></tr></thead>
      <tfoot><tr><th colspan="4">Para pagamento à vista: 2,5% de desconto<br />Atualizado em 11/12/2026</th></tr></tfoot>
      <tbody><tr><td class="col1">Novilhos</td><td>Kg Vivo</td><td class="center">R$ 14,00</td><td class="center">30 dias</td></tr>
      <tr><td>Novilhos </td><td>Carcaça </td><td>R$ 30,50</td><td>30 dias</td></tr></tbody></table>
      <table><thead><tr><th colspan="4">Gado A Invernar</th></tr></thead><tfoot><tr><th colspan="4">Atualizado em 11/12/2026</th></tr></tfoot>
      <tbody><tr><td>Vacas</td><td>Com Cria ao Pé</td><td>R$ 7.000,00</td><td>Á Vista</td></tr><tr><td>Terneiros</td><td>0 a 12 Meses</td><td>R$ 16,00</td><td>Á Vista</td></tr></tbody></table>
      <p>Valor de Arrendamento: 13,50</p>`;
    const m = lerOrelhano(html);
    expect(m.atualizado).toBe('2026-12-11');
    expect(m.arrendamento).toBe('13,50');
    expect(m.grupos.map((g) => g.titulo)).toEqual(['Gado gordo', 'Gado a invernar']);
    expect(m.grupos[0].descontoVista).toBe(2.5);
    expect(m.grupos[0].nota).toBe('Para pagamento à vista: 2,5% de desconto');
    expect(m.grupos[0].itens.map((i) => i.unidade)).toEqual(['R$/kg vivo', 'R$/kg carcaça']);
    expect(m.grupos[1].itens).toEqual([
      { animal: 'Vacas', categoria: 'Com Cria ao Pé', preco: 7000, unidade: 'R$/cabeça', prazo: 'À Vista' },
      { animal: 'Terneiros', categoria: '0 a 12 Meses', preco: 16, unidade: 'R$/kg', prazo: 'À Vista' },
    ]);
  });
});
