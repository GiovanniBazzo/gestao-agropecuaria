// Teste rápido de ponta a ponta da API: node scripts/smoke.mjs [baseUrl]
const base = process.argv[2] ?? 'http://localhost:3001';
let cookie = '';
async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const json = await res.json();
  return { status: res.status, json };
}
const ok = (cond, msg) => {
  console.log((cond ? 'ok   ' : 'FALHA') + ' ' + msg);
  if (!cond) process.exitCode = 1;
};

const email = `smoke-${Date.now()}@exemplo.com`;
let r = await call('POST', '/api/auth/register', { email, senha: '12345678', nome: 'Smoke', fazenda: 'Fazenda Smoke' });
ok(r.status === 201, 'cadastro');
const farm = r.json.farms[0];
const safra = farm.safras[0];
const F = `/api/farms/${farm.id}/records`;

// quadrado de ~550 m x ~550 m perto de Passo Fundo (≈ 30 ha)
const geo = JSON.stringify([[[-28.12, -52.62], [-28.12, -52.6144], [-28.125, -52.6144], [-28.125, -52.62]]]);
r = await call('POST', `${F}/areas`, { nome: 'Talhão 1', area: '30', uso: 'Lavoura' });
ok(r.status === 422 && r.json.fields.geo, 'talhão sem KML é recusado');
r = await call('POST', `${F}/areas`, { nome: 'Talhão 1', area: '999', uso: 'Lavoura', geo });
const haMapa = Number(r.json.area);
ok(r.status === 201 && haMapa > 29 && haMapa < 31, `cria talhão com área do mapa (${haMapa} ha)`);
const talhao = r.json.id;
r = await call('PUT', `${F}/areas/${talhao}`, { ...r.json, area: '500', obs: 'editado' });
ok(r.status === 200 && Number(r.json.area) === haMapa && r.json.obs === 'editado', 'edição não muda a área medida');
r = await call('POST', `${F}/areas`, { nome: 'talhão 1', geo });
ok(r.status === 422 && r.json.fields.nome, 'bloqueia nome duplicado');

r = await call('POST', `${F}/plantios`, { data: '2026-10-10', safra, talhao, cultura: 'Soja', area: '40' });
ok(r.status === 422 && r.json.fields.area, 'área maior que o talhão');

// V2: compra de sementes em sacas de 60 mil, fertilizante com composição, plantio com baixa de estoque
r = await call('POST', `${F}/precos`, { data: '2026-09-01', safra, categoria: 'Sementes', tipo: 'Compra', fornecedor: 'Sementes X',
  itens: JSON.stringify([{ produto: 'BMX Zeus', quantidade: '70', unidade: 'sc', preco: '300', pms: '200', sementesEmb: '60000' }]) });
ok(r.status === 422 && r.json.fields.cultura, 'compra de sementes exige a cultura');
r = await call('POST', `${F}/precos`, { data: '2026-09-01', safra, categoria: 'Sementes', tipo: 'Compra', cultura: 'Soja', fornecedor: 'Sementes X',
  itens: JSON.stringify([{ produto: 'BMX Zeus', quantidade: '70', unidade: 'sc', preco: '300', pms: '200', sementesEmb: '60000' }]) });
const compraSemente = r.json.id;
ok(r.status === 201 && JSON.parse(r.json.itens)[0].sementesEmb === '60000' && r.json.valor === '21000', 'compra de sementes: saca de 60 mil');
r = await call('POST', `${F}/precos`, { data: '2026-09-01', safra, categoria: 'Fertilizantes', tipo: 'Compra',
  itens: JSON.stringify([{ produto: '02-20-20', quantidade: '100', unidade: 'sc', preco: '150', n: '2', p: '20', k: '20' }]) });
ok(r.status === 201 && JSON.parse(r.json.itens)[0].kgEmb === '50', 'compra de fertilizante com composição');
const plantioV2 = (extra) => ({ data: '2026-10-10', safra, talhao, cultura: 'Soja', area: '16.4', espacamento: '50',
  cultivares: JSON.stringify([{ cultivar: 'BMX Zeus', sementesMetro: '12.5', pms: '200' }]), ...extra });
r = await call('POST', `${F}/plantios`, plantioV2({ incremento: '3' }));
ok(r.status === 422 && /Faltam 23\.000 sementes\. Necessário adquirir mais 1 saca inteira/.test(r.json.fields?.cultivares), 'estoque de sementes insuficiente');
r = await call('POST', `${F}/plantios`, plantioV2({ incremento: '0', fertilizantes: JSON.stringify([{ produto: '02-20-20', dose: '6', unidade: 'sc/ha' }]) }));
const pv2 = r.json;
ok(r.status === 201 && JSON.parse(pv2.cultivares)[0].sementes === '4100000' && JSON.parse(pv2.fertilizantes)[0].kg === '4920' && pv2.custo === String(Math.round(((4100000 / 60000) * 300 + 4920 * 3) * 100) / 100),
  'plantio V2 calcula sementes, fertilizante e custo');
r = await call('POST', `${F}/plantios`, { data: '2026-10-11', safra, talhao, cultura: 'Soja', espacamento: '50', cultivares: JSON.stringify([{ cultivar: 'BMX Zeus', sementesMetro: '0.1' }]) });
ok(r.status === 201 && Number(r.json.area) === haMapa, 'plantio usa a área do talhão');
r = await call('PUT', `${F}/plantios/${pv2.id}`, { ...pv2, incremento: '3' });
ok(r.status === 422, 'edição recalcula e confere o estoque sem contar a baixa duas vezes');
r = await call('DELETE', `${F}/precos/${compraSemente}`);
ok(r.status === 409, 'compra já usada não pode ser excluída');

r = await call('POST', `${F}/precos`, { data: '2026-09-01', safra, categoria: 'Defensivos agrícolas', tipo: 'Compra', cultura: 'Soja',
  itens: JSON.stringify([{ produto: 'Fox Xpro', quantidade: '20', unidade: 'L', preco: '200', principioAtivo: 'Bixafem' }, { produto: 'Glifosato', quantidade: '100', unidade: 'L', preco: '25', principioAtivo: 'Glifosato' }]) });
ok(r.status === 201 && r.json.valor === '6500' && JSON.parse(r.json.itens).length === 2, 'compra com vários produtos');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-20', safra, talhao, cultura: 'Soja', tipo: 'Primeiro tratamento', produto: 'fox xpro', abrangencia: 'Área parcial', area: '10', doseNum: '0.5', unidade: 'L' });
ok(r.status === 201 && JSON.parse(r.json.produtos)[0].precoFonte === 'compra' && r.json.custo === '1000' && r.json.custoHa === '100' && JSON.parse(r.json.produtos)[0].quantidade === '5', 'aplicação busca o preço da compra');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-22', safra, talhao, cultura: 'Soja', tipo: 'V4', abrangencia: 'Área parcial', area: '5', proximaData: '2026-12-05',
  produtos: JSON.stringify([{ tipoAplicacao: 'Defensivos agrícolas', classe: 'Fungicida', produto: 'Fox Xpro', dose: '0.4', unidade: 'L' }, { tipoAplicacao: 'Defensivos agrícolas', classe: 'Herbicida', produto: 'Glifosato', dose: '2', unidade: 'L' }]) });
ok(r.status === 201 && r.json.produto === 'Fox Xpro + Glifosato' && r.json.custo === String(0.4 * 5 * 200 + 2 * 5 * 25) && JSON.parse(r.json.agenda)[0].evento === 'Programada', 'entrada com vários produtos e próxima aplicação');
const entrada = r.json.id;
r = await call('POST', `${F}/aplicacoes/excluir`, { ids: [entrada] });
ok(r.status === 200 && r.json.excluidos === 1, 'exclusão em lote vai para a lixeira');
r = await call('GET', `/api/farms/${farm.id}/lixeira`);
const naLixeira = r.json.find((x) => x._id === entrada);
ok(!!naLixeira, 'registro aparece na lixeira');
r = await call('POST', `/api/farms/${farm.id}/lixeira/restaurar`, { ids: [naLixeira.id] });
ok(r.status === 200 && r.json.restaurados === 1, 'restaura da lixeira');
r = await call('GET', F);
ok(r.json.aplicacoes.some((a) => a.id === entrada), 'registro restaurado volta com o mesmo id');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-20', safra, talhao, cultura: 'Soja', tipo: 'Dessecação', produto: 'Fox Xpro', abrangencia: 'Área parcial', doseNum: '0.5', unidade: 'L' });
ok(r.status === 422 && r.json.fields.talhoes, 'área parcial exige hectares');

r = await call('POST', `${F}/rebanho`, { idAnimal: 'M1', especie: 'Bovinos', quantidade: '1', situacao: 'Ativo', sexo: 'Fêmea', finalidade: 'Matriz' });
ok(r.status === 201, 'cria matriz');
const mae = r.json.id;
r = await call('POST', `${F}/crias`, { data: '2026-11-01', mae, cria: 'C1', condicao: 'Viva', peso: '35' });
ok(r.status === 201, 'registra cria');
r = await call('POST', `${F}/pesagens`, { data: '2026-12-01', animal: mae, peso: '420', frequencia: '30' });
ok(r.status === 201 && r.json.proximo === '2026-12-31', 'pesagem calcula próxima');

r = await call('GET', F);
ok(r.json.rebanho.length === 2, 'cria viva entrou no rebanho');
ok(r.json.rebanho.find((a) => a.id === mae).peso === '420', 'pesagem atualizou peso do animal');

r = await call('DELETE', `${F}/rebanho/${mae}`);
ok(r.status === 409, 'bloqueia exclusão com vínculos');

r = await call('POST', `${F}/financeiro`, { tipo: 'Despesa', status: 'Pendente', atividade: 'Geral', categoria: 'Outros', descricao: 'x', valor: '10' });
ok(r.status === 422 && r.json.fields.vencimento, 'pendente exige vencimento');

// pecuária e silagem
r = await call('POST', `${F}/colheitas`, { data: '2027-02-10', safra, talhao, cultura: 'milho silagem', kg: '100000', ms: '34' });
ok(r.status === 201 && r.json.cultura === 'Milho para silagem' && r.json.ms === '34', 'colheita de milho para silagem com matéria seca');
r = await call('POST', `${F}/alimentacao`, { data: '2027-02-15', lote: 'Engorda', produto: 'silagem de milho', kg: '200000' });
ok(r.status === 422 && /Maior que o estoque/.test(r.json.fields?.kg), 'consumo maior que o estoque de silagem é recusado');
r = await call('POST', `${F}/alimentacao`, { data: '2027-02-15', lote: 'Engorda', produto: 'silagem de milho', kg: '20000', preco: '0.1' });
ok(r.status === 201 && r.json.produto === 'Silagem de milho', 'consumo do lote baixa o estoque de silagem');

// fertilidade do solo
r = await call('POST', `${F}/analisesSolo`, { data: '2026-07-01', safra, talhao, amostra: 'A1', profundidade: '0–20 cm', argila: '45', mo: '3.2', phAgua: '5.1', smp: '5.6', al: '0.6', p: '7.5', k: '85', ca: '4.2', mg: '1.6', culturaRec: 'Soja', situacao: 'Aprovada' });
ok(r.status === 422 && r.json.fields?.responsavel, 'aprovação exige responsável técnico');
r = await call('POST', `${F}/analisesSolo`, { data: '2026-07-01', safra, talhao, amostra: 'A1', profundidade: '0–20 cm', argila: '45', mo: '3.2', phAgua: '5.1', smp: '5.6', al: '0.6', p: '7.5', k: '85', ca: '4.2', mg: '1.6', culturaRec: 'Soja', situacao: 'Aprovada', responsavel: 'Eng. X' });
ok(r.status === 201 && r.json.situacao === 'Aprovada' && !!r.json.dataAprovacao, 'análise de solo aprovada');

// gado de leite
r = await call('POST', `${F}/vacas`, { brinco: 'V1', categoria: 'Vaca em lactação', situacao: 'Ativa' });
const vaca = r.json.id;
ok(r.status === 201, 'cadastra vaca de leite');
r = await call('POST', `${F}/ordenhas`, { data: '2026-11-01', vaca, manha: '12', tarde: '10,5' });
ok(r.status === 201 && r.json.litros === '22.5', 'produção por ordenha');
r = await call('POST', `${F}/eventosLeite`, { data: '2026-11-02', vaca, tipo: 'Parto', cria: 'V1-C', sexoCria: 'Fêmea' });
r = await call('GET', F);
ok(r.json.vacas.some((v) => v.brinco === 'V1-C' && v.mae === vaca && v.categoria === 'Terneira'), 'parto cadastra a cria ligada à mãe');
r = await call('POST', `${F}/vendasLeite`, { data: '2026-11-30', referencia: '2026-11', laticinio: 'X', litros: '100', preco: '2.5', status: 'Recebido' });
const venda = r.json.id;
r = await call('GET', F);
ok(r.json.financeiro.some((f) => f.origem === `vendasLeite:${venda}` && f.tipo === 'Receita' && f.valor === '250'), 'venda de leite entra no financeiro');

r = await call('POST', `${F}/ordenhas/lote`, { registros: [{ data: '2026-11-03', vaca, manha: '0' }, { data: '2026-11-04', vaca, manha: '11', tarde: '' }] });
ok(r.status === 200 && r.json.salvos.length === 2 && r.json.salvos[0].litros === '0' && r.json.salvos[0].manha === '0', 'produção do dia em lote (zero é diferente de vazio)');
const o4 = r.json.salvos[1];
r = await call('POST', `${F}/ordenhas/lote`, { registros: [{ id: o4.id, data: '2026-11-04', vaca, manha: '11', tarde: '9' }] });
ok(r.status === 200 && r.json.salvos[0].litros === '20', 'segunda ordenha completa o mesmo registro');
r = await call('POST', `${F}/ordenhas/lote`, { registros: [{ data: '2026-11-05', vaca }] });
ok(r.status === 422 && r.json.fields['0'], 'linha sem nenhuma ordenha é recusada');

r = await call('POST', `${F}/analisesSolo/lote`, { registros: ['0–10 cm', '10–20 cm'].map((profundidade, i) => ({ data: '2026-07-02', safra, talhao, amostra: 'C9', profundidade, coleta: 'col-1', argila: '40', p: String(10 - i * 4), culturaRec: 'Soja', sistema: 'Plantio direto consolidado', estrategia: 'Correção total' })) });
ok(r.status === 200 && r.json.salvos.length === 2 && r.json.salvos.every((x) => x.coleta === 'col-1' && x.estrategia === 'Correção total'), 'coleta com duas profundidades salva junta');

r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-25', safra, cultura: 'Soja', tipo: 'V5', talhoes: JSON.stringify([{ talhao, abrangencia: 'Área parcial', area: '3' }]),
  produtos: JSON.stringify([{ tipoAplicacao: 'Defensivos agrícolas', classe: 'Herbicida', produto: 'Glifosato', dose: '1', unidade: 'L' }]) });
ok(r.status === 201 && r.json.area === '3' && JSON.parse(r.json.talhoes).length === 1, 'aplicação com lista de talhões');

r = await call('POST', `${F}/colheitas`, { data: '2027-03-05', safra, talhao, cultura: 'Soja', kg: '30000', salvarSementes: 'Sim', kgSementes: '1000', cultivarSalva: 'BMX Zeus', pmsSemente: '200', custoBeneficiamento: '300' });
ok(r.status === 201 && r.json.safraDestino && r.json.kgSementes === '1000', 'colheita com sementes salvas para a próxima safra');

// V3: financeiro integrado, estoque, culturas, safras
r = await call('GET', F);
const finCompras = r.json.financeiro.filter((f) => (f.origem ?? '').startsWith('precos:'));
ok(finCompras.length === 3 && finCompras.every((f) => f.tipo === 'Despesa' && f.categoria === 'Compra de sementes, fertilizantes e defensivos'), 'compras entram sozinhas no financeiro');
r = await call('DELETE', `${F}/financeiro/${finCompras[0].id}`);
ok(r.status === 409, 'lançamento automático não é excluído no financeiro');
r = await call('PUT', `${F}/financeiro/${finCompras[0].id}`, { ...finCompras[0], status: 'Pendente', vencimento: '2027-01-10', valor: '1' });
ok(r.status === 200 && r.json.status === 'Pendente' && r.json.valor === finCompras[0].valor, 'conta a pagar: muda a situação, não o valor');
r = await call('POST', `${F}/diesel`, { data: '2026-09-02', safra, posto: 'Posto', tipo: 'S10', litros: '100', preco: '6' });
const diesel = r.json.id;
r = await call('GET', F);
ok(r.json.financeiro.some((f) => f.origem === `diesel:${diesel}` && f.valor === '600'), 'compra de diesel vai para o financeiro');
await call('DELETE', `${F}/diesel/${diesel}`);
r = await call('GET', F);
ok(!r.json.financeiro.some((f) => f.origem === `diesel:${diesel}`), 'excluir a compra remove o lançamento');
r = await call('POST', `${F}/ajustes`, { data: '2026-11-25', insumo: 'I|fox xpro|L', tipo: 'Avaria', quantidade: '100', justificativa: 'vazou' });
ok(r.status === 422 && r.json.fields.quantidade, 'ajuste não deixa o estoque negativo');
r = await call('POST', `${F}/ajustes`, { data: '2026-11-25', insumo: 'I|fox xpro|L', tipo: 'Avaria', quantidade: '1', justificativa: 'embalagem furada' });
ok(r.status === 201 && r.json.produto === 'Fox Xpro' && r.json.unidade === 'L', 'ajuste de estoque com justificativa');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-21', safra, talhao, cultura: 'SOJA', tipo: 'Segundo tratamento', produto: 'Fox Xpro', abrangencia: 'Área parcial', area: '10', doseNum: '2', unidade: 'L' });
ok(r.status === 422 && /estoque insuficiente/.test(r.json.fields?.produtos), 'aplicação sem estoque é recusada');
r = await call('POST', `${F}/colheitas`, { data: '2027-03-01', safra, talhao, cultura: 'SOJA', kg: '1000' });
ok(r.status === 201 && r.json.cultura === 'Soja', 'cultura padronizada (SOJA → Soja)');
r = await call('PUT', `/api/farms/${farm.id}`, { safras: [safra, '2030/31'] });
r = await call('POST', `${F}/areas`, { nome: 'Talhão 1', safra: '2030/31', origem: talhao, area: '1', geo });
ok(r.status === 201, 'talhão copiado para outra safra');
r = await call('POST', `/api/farms/${farm.id}/safras/excluir`, { safra: '2030/31' });
ok(r.status === 200 && r.json.removidos === 1 && !r.json.farm.safras.includes('2030/31'), 'exclui safra com seus registros');

// financiamentos e arrendamentos: parcelas nas contas a pagar, pagamento no financeiro marca a parcela
r = await call('POST', `${F}/financiamentos`, { instituicao: 'Banco Teste', tipo: 'Financiamento', categoria: 'Máquinas', finalidade: 'Trator', data: '2026-01-10', valor: '90000', taxa: '10', periodicidade: 'Anual', prazo: '36', sistema: 'SAC (amortização constante)' });
ok(r.status === 201 && JSON.parse(r.json.parcelas).length === 3 && r.json.saldo === '90000', 'financiamento gera as parcelas');
const fin = r.json;
r = await call('GET', F);
const parcelasFin = r.json.financeiro.filter((f) => (f.origem ?? '').startsWith(`financiamentos:${fin.id}:`));
ok(parcelasFin.length === 3 && parcelasFin.every((f) => f.status === 'Pendente' && f.vencimento), 'parcelas vão para as contas a pagar');
const p1 = parcelasFin.find((f) => f.origem.endsWith(':1'));
r = await call('PUT', `${F}/financeiro/${p1.id}`, { ...p1, status: 'Realizado', data: '2027-01-09' });
ok(r.status === 200 && r.json.status === 'Realizado', 'paga a parcela no financeiro');
r = await call('GET', F);
const finDepois = r.json.financiamentos.find((x) => x.id === fin.id);
ok(JSON.parse(finDepois.parcelas)[0].situacao === 'Paga' && finDepois.saldo === '60000', 'parcela marcada como paga no financiamento');
const tal = r.json.areas.find((x) => x.id === talhao);
r = await call('POST', `${F}/arrendamentos`, { talhao, safra, proprietario: 'Vizinho', inicio: '2026-07-01', modalidade: 'R$ por hectare', reaisHa: '1000', formaPagamento: 'Em dinheiro', primeiroVencimento: '2027-05-10' });
ok(r.status === 422 && /arrendado/.test(r.json.fields?.talhoes), 'arrendamento só em talhão arrendado');
await call('PUT', `${F}/areas/${talhao}`, { ...tal, posse: 'Arrendada' });
r = await call('POST', `${F}/arrendamentos`, { talhao, safra, proprietario: 'Vizinho', inicio: '2026-07-01', modalidade: 'R$ por hectare', reaisHa: '1000', formaPagamento: 'Em dinheiro', primeiroVencimento: '2027-05-10' });
ok(r.status === 201 && Number(r.json.custo) > 0, 'arrendamento calcula o custo');
const arr = r.json;
r = await call('GET', F);
ok(r.json.financeiro.some((f) => f.origem === `arrendamentos:${arr.id}:1` && f.categoria === 'Arrendamentos'), 'arrendamento nas contas a pagar');
r = await call('DELETE', `${F}/financiamentos/${fin.id}`);
r = await call('GET', F);
ok(!r.json.financeiro.some((f) => (f.origem ?? '').startsWith(`financiamentos:${fin.id}`)), 'excluir o financiamento remove as parcelas do financeiro');

r = await call('GET', `/api/farms/${farm.id}/backup`);
const backup = r.json;
r = await call('POST', `/api/farms/${farm.id}/restore`, backup);
ok(r.status === 200 && r.json.count === 34, "backup e restauração (" + JSON.stringify(r.json) + ")");
r = await call('GET', F);
const filha = r.json.rebanho.find((a) => a.idAnimal === 'C1');
ok(r.json.rebanho.some((a) => a.id === filha.mae), 'vínculos preservados na restauração');

r = await call('POST', '/api/auth/logout');
r = await call('GET', '/api/auth/me');
ok(r.status === 401, 'logout');
