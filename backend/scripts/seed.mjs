// Cria uma conta de demonstração com dados de exemplo.
// Uso (com a API rodando): npm run seed -w api
// Login: demo@exemplo.com / demo12345
const base = process.argv[2] ?? 'http://localhost:3001';
let cookie = '';
async function call(method, path, body) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${json.error} ${JSON.stringify(json.fields ?? '')}`);
  return json;
}

const email = 'demo@exemplo.com';
const senha = 'demo12345';
let s;
try {
  s = await call('POST', '/api/auth/register', { email, senha, nome: 'Produtor Demo', fazenda: 'Fazenda Boa Vista' });
} catch {
  s = await call('POST', '/api/auth/login', { email, senha });
  console.log('Conta demo já existe — entrando e substituindo os dados.');
}
const farm = s.farms[0];
const F = `/api/farms/${farm.id}`;
await call('POST', `${F}/restore`, { format: 'gestao-agropecuaria-react', farm: { nome: 'Fazenda Boa Vista', safras: ['2024/25', '2025/26'] }, records: {} });
await call('PUT', F, {
  nome: 'Fazenda Boa Vista',
  safras: ['2024/25', '2025/26'],
  safra_ativa: '2025/26',
  propriedade: { responsavel: 'Produtor Demo', municipio: 'Passo Fundo / RS', area: '420', app: '18', reserva: '84', culturas: [{ cultura: 'Soja', area: '230' }, { cultura: 'Milho', area: '60' }, { cultura: 'Pastagem', area: '28' }] },
});
const add = (section, data) => call('POST', `${F}/records/${section}`, data);

const sq = (x0, y0, dx, dy) => JSON.stringify([[[y0, x0], [y0, x0 + dx], [y0 - dy, x0 + dx + 0.002], [y0 - dy, x0]]]);
const t1 = await add('areas', { nome: 'Coxilha', area: '120', posse: 'Própria', uso: 'Lavoura', geo: sq(-52.62, -28.12, 0.012, 0.009) });
const t2 = await add('areas', { nome: 'Sanga Funda', area: '110', posse: 'Arrendada', uso: 'Lavoura', geo: sq(-52.605, -28.122, 0.011, 0.01) });
const t3 = await add('areas', { nome: 'Várzea', posse: 'Própria', uso: 'Lavoura', geo: sq(-52.628, -28.134, 0.008, 0.0068) });
const t4 = await add('areas', { nome: 'Potreiro do Açude', posse: 'Própria', uso: 'Pastagem', geo: sq(-52.612, -28.136, 0.006, 0.0045) });

const trator = await add('maquinas', { nome: 'Trator JD 6110', tipo: 'Trator', modelo: 'John Deere 6110J', ano: '2019', horimetro: '5320' });
const colhe = await add('maquinas', { nome: 'Colheitadeira S550', tipo: 'Colheitadeira', modelo: 'John Deere S550', ano: '2016', horimetro: '3100' });
const pulv = await add('maquinas', { nome: 'Pulverizador 3000', tipo: 'Pulverizador autopropelido', modelo: 'Jacto Uniport 3030', ano: '2020' });
const plantadeira = await add('maquinas', { nome: 'Plantadeira 13 linhas', tipo: 'Plantadeira', modelo: 'Stara Absoluta', ano: '2018' });

const proxima = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return d.toISOString().slice(0, 10); };
const compra = (data, safra, categoria, fornecedor, itens, cultura = '') =>
  add('precos', { data, safra, tipo: 'Compra', categoria, fornecedor, cultura, itens: JSON.stringify(itens) });
for (const [safra, ano, adubo, glifo, fox] of [['2024/25', 2024, '3.15', '24', '205'], ['2025/26', 2025, '3.30', '22', '210']]) {
  const sc = String(Math.round(Number(adubo) * 50));
  await compra(`${ano}-08-01`, safra, 'Fertilizantes', 'Cotrijal', [
    { produto: '02-20-20', quantidade: '1500', unidade: 'sc', kgEmb: '50', preco: sc, n: '2', p: '20', k: '20', s: '4' },
    { produto: '08-20-20', quantidade: '500', unidade: 'sc', kgEmb: '50', preco: sc, n: '8', p: '20', k: '20', micros: [{ nome: 'Zn', pct: '0.5' }, { nome: 'B', pct: '0.3' }] },
  ]);
  await compra(`${ano}-09-02`, safra, 'Defensivos agrícolas', 'Agro Sul', [
    { produto: 'Glifosato 480', quantidade: '1000', unidade: 'L', preco: glifo, classificacao: 'Herbicidas', principioAtivo: 'Glifosato', lote: `GL${ano}`, validade: `${ano + 2}-06-30` },
    { produto: 'Fox Xpro', quantidade: '200', unidade: 'L', preco: fox, classificacao: 'Fungicidas', principioAtivo: 'Bixafem + protioconazol + trifloxistrobina', lote: `FX${ano}`, validade: `${ano + 1}-12-31` },
    { produto: 'Standak Top', quantidade: '30', unidade: 'L', preco: '390', classificacao: 'TS (Tratamento de Sementes)', principioAtivo: 'Fipronil + piraclostrobina + tiofanato-metílico', lote: `ST${ano}`, validade: `${ano + 2}-03-31` },
  ]);
  await compra(`${ano}-09-05`, safra, 'Inoculantes', 'Agro Sul', [{ produto: 'Bradyrhizobium + Azospirillum Duo', quantidade: '40', unidade: 'L', tamEmb: '1', preco: '95', microrganismos: 'Bradyrhizobium japonicum SEMIA 5079 + Azospirillum brasilense Ab-V5', lote: `IN${ano}`, validade: `${ano + 1}-06-30`, nota: `55${ano}` }]);
  await compra(`${ano}-09-10`, safra, 'Sementes', 'Sementes Boa Safra', [{ produto: 'NS 5445', quantidade: '1200', unidade: 'sc', sementesEmb: '60000', pms: '175', preco: '290' }], 'Soja');
  await compra(`${ano}-09-10`, safra, 'Sementes', 'Sementes Boa Safra', [{ produto: 'P3016', quantidade: '70', unidade: 'sc', sementesEmb: '60000', pms: '330', preco: '1450' }], 'Milho');
}

for (const [safra, ano, sc] of [['2024/25', 2024, 58], ['2025/26', 2025, 66]]) {
  for (const [t, cult, area] of [[t1, 'Soja', '120'], [t2, 'Soja', '110'], [t3, 'Milho', '60']]) {
    const milho = cult === 'Milho';
    const pl = await add('plantios', {
      data: `${ano}-10-${milho ? '05' : '22'}`, safra, talhao: t.id, cultura: cult, area, espacamento: milho ? '50' : '45', incremento: '3',
      cultivares: JSON.stringify([{ cultivar: milho ? 'P3016' : 'NS 5445', sementesMetro: milho ? '3.2' : '13', pms: milho ? '330' : '175' }]),
      tratamentos: milho ? '' : JSON.stringify([{ produto: 'Standak Top', precoKg: '0.95' }]),
      dataFim: `${ano}-10-${milho ? '07' : '25'}`,
      inoculacao: milho ? 'Sem inoculação' : 'Coinoculação com produto único',
      inoculantes: milho ? '' : JSON.stringify([{ produto: 'Bradyrhizobium + Azospirillum Duo', dose: '100', unidade: 'mL/50 kg' }]),
      fertilizantes: JSON.stringify([{ produto: milho ? '08-20-20' : '02-20-20', dose: milho ? '8' : '6', unidade: 'sc/ha' }]),
      maquinasOp: JSON.stringify([{ maquina: trator.id, implemento: plantadeira.id, litros: String(Math.round(Number(area) * 4.5)) }]),
    });
    if (!pl.id) throw new Error('plantio: ' + JSON.stringify(pl));
    await add('aplicacoes', { data: `${ano}-09-25`, safra, talhao: t.id, tipo: 'Dessecação', produto: 'Glifosato 480', cultura: cult, abrangencia: 'Área total', doseNum: '3', unidade: 'L', calda: '100', tanque: '3000', maquina: trator.id, operador: 'Joel' });
    await add('aplicacoes', { data: `${ano}-12-10`, safra, talhao: t.id, tipo: 'Primeiro tratamento', produto: 'Fox Xpro', cultura: cult, abrangencia: 'Área total', doseNum: '0.5', unidade: 'L', calda: '120', tanque: '3000', operador: 'Joel', maquinasOp: JSON.stringify([{ maquina: pulv.id, litros: String(Math.round(Number(area) * 0.8)) }]), ...(ano === 2025 ? { proximaData: proxima(milho ? -2 : t === t1 ? 0 : 6) } : { semProxima: 'Sem próxima aplicação prevista' }) });
    const total = (Number(area) * (milho ? sc * 2.6 : sc)) * 60;
    for (let i = 0; i < 3; i++) {
      const kg = Math.round(total / 3);
      const salva = ano === 2025 && !milho && t === t1 && i === 0 ? { salvarSementes: 'Sim', kgSementes: '6000', cultivarSalva: 'NS 5445', pmsSemente: '175', germinacao: '88', pureza: '98', loteSemente: 'SS-2026', custoBeneficiamento: '1800', custoArmazenamento: '600' } : {};
      await add('colheitas', { ...salva, data: `${ano + 1}-0${milho ? 2 : 3}-${10 + i}`, safra, talhao: t.id, cultura: cult, area, nota: `${safra.slice(2, 4)}${t.nome.slice(0, 2)}${i}`, bruto: String(Math.round(kg * 1.06)), umidade: String(14 + i), umidadeKg: String(Math.round(kg * 0.03)), impureza: '1', impurezaKg: String(Math.round(kg * 0.01)), kg: String(kg), destino: 'Cotrijal' });
    }
    const receita = (total / 60) * (milho ? 68 : 128);
  }
  await add('graos', { data: `${ano + 1}-04-20`, safra, cultura: 'Soja', comprador: 'Cotrijal', kg: '600000', preco: '128', status: ano === 2025 ? 'Contratado' : 'Entregue' });
  await add('graos', { data: `${ano + 1}-05-02`, safra, cultura: 'Soja', comprador: 'Bunge', kg: '400000', preco: '131', status: 'Armazenado' });
  await add('diesel', { data: `${ano}-09-01`, safra, posto: 'Posto Rodoviário', tipo: 'S10', nota: `NF${ano}1`, litros: '8000', preco: ano === 2025 ? '6.19' : '5.92' });
  await add('abastecimentos', { data: `${ano}-10-20`, safra, maquina: trator.id, tipo: 'S10', talhao: t1.id, operacao: 'Plantio', litros: '2100', horimetro: '5100' });
  await add('abastecimentos', { data: `${ano + 1}-03-10`, safra, maquina: colhe.id, tipo: 'S10', talhao: t2.id, operacao: 'Colheita', litros: '3400' });
  await add('operacoes', { data: `${ano}-10-21`, safra, maquina: trator.id, talhao: t1.id, horas: '46', litros: '2100', obs: 'Plantio' });
  await add('operacoes', { data: `${ano + 1}-03-11`, safra, maquina: colhe.id, talhao: t2.id, horas: '62', litros: '3400', obs: 'Colheita' });
}
// arrendamento da Sanga Funda (12 sc/ha) e financiamentos com parcelas vencidas já pagas
const hojeIso = new Date().toISOString().slice(0, 10);
const pagarVencidas = async (sec, r) => {
  const ps = JSON.parse(r.parcelas ?? '[]').map((x) => (x.vencimento < hojeIso ? { ...x, situacao: 'Paga', dataPagamento: x.vencimento } : x));
  return call('PUT', `${F}/records/${sec}/${r.id}`, { ...r, parcelas: JSON.stringify(ps) });
};
for (const [safra, ano] of [['2024/25', 2024], ['2025/26', 2025]]) {
  const arr = await add('arrendamentos', { talhao: t2.id, safra, proprietario: 'Família Rossi', inicio: `${ano}-07-01`, fim: `${ano + 1}-06-30`, modalidade: 'Sacas por hectare', cultura: 'Soja', scHa: '12', precoSaca: '128', formaPagamento: 'Em dinheiro', numParcelas: '2', periodicidade: 'Semestral', primeiroVencimento: `${ano + 1}-05-10` });
  if (!arr.id) throw new Error('arrendamento: ' + JSON.stringify(arr));
  await pagarVencidas('arrendamentos', arr);
}
for (const fin of [
  { instituicao: 'Banco do Brasil', contrato: '40/2024-117', tipo: 'Financiamento', categoria: 'Máquinas', linha: 'Moderfrota', finalidade: 'Colheitadeira S550', data: '2024-03-15', valor: '480000', taxa: '8.5', sistema: 'Price (parcelas iguais)', periodicidade: 'Semestral', prazo: '84', carencia: '12' },
  { instituicao: 'Sicredi', contrato: 'CUS-2025-0931', tipo: 'Financiamento', categoria: 'Custeio agrícola', linha: 'Pronamp custeio', finalidade: 'Custeio da soja 2025/26', data: '2025-08-20', valor: '350000', taxa: '8', periodicidade: 'Pagamento único', prazo: '10' },
  { instituicao: 'Cresol', contrato: 'EMP-7781', tipo: 'Empréstimo', categoria: 'Implementos', linha: 'Recursos livres', finalidade: 'Plantadeira', data: '2026-02-05', valor: '120000', taxa: '14', sistema: 'SAC (amortização constante)', periodicidade: 'Mensal', prazo: '24', carencia: '3' },
]) {
  const r = await add('financiamentos', fin);
  if (!r.id) throw new Error('financiamento: ' + JSON.stringify(r));
  await pagarVencidas('financiamentos', r);
}
await add('custos', { data: '2025-08-10', safra: '2025/26', talhao: t1.id, cultura: 'Soja', fase: 'Correção do solo', categoria: 'Corretivos', produto: 'Calcário dolomítico', unidade: 't', dose: '2', area: '120', preco: '185' });
await add('custos', { data: '2025-06-01', safra: '2025/26', talhao: t1.id, cultura: 'Soja', fase: 'Cobertura pré-plantio', categoria: 'Sementes', produto: 'Aveia preta', unidade: 'kg', dose: '60', area: '120', preco: '1.9' });

for (const [i, mm] of [42, 18, 65, 110, 31, 77, 24, 58, 96, 12, 40, 83].entries())
  await add('clima', { data: `2025-${String(i + 1).padStart(2, '0')}-15`, local: i % 2 ? 'Sede' : 'Coxilha', mm: String(mm) });

const animais = [];
for (const [id, sexo, fin, lote, peso] of [
  ['BR-101', 'Fêmea', 'Matriz', 'Matrizes', '455'],
  ['BR-102', 'Fêmea', 'Matriz', 'Matrizes', '470'],
  ['BR-103', 'Fêmea', 'Matriz', 'Matrizes', '440'],
  ['TR-01', 'Macho', 'Reprodutor', 'Matrizes', '780'],
  ['NV-201', 'Macho', 'Engorda', 'Novilhos', '310'],
  ['NV-202', 'Macho', 'Engorda', 'Novilhos', '298'],
  ['NV-203', 'Macho', 'Engorda', 'Novilhos', '325'],
]) {
  animais.push(
    await add('rebanho', { idAnimal: id, lote, especie: 'Bovinos', raca: 'Angus', sexo, quantidade: '1', pesoInicial: peso, situacao: 'Ativo', finalidade: fin, chegada: '2025-06-01', origem: 'De fora da propriedade', compra: String(Number(peso) * 13) }),
  );
}
for (const a of animais.slice(4))
  for (const [d, g] of [['2025-08-01', 52], ['2025-10-01', 105], ['2025-12-01', 160]])
    await add('pesagens', { data: d, animal: a.id, peso: String(Number(a.pesoInicial) + g + Math.round(Math.random() * 15)), frequencia: '60' });
await add('crias', { data: '2025-09-14', mae: animais[0].id, pai: animais[3].id, cria: 'BZ-301', sexo: 'Fêmea', peso: '34', condicao: 'Viva', tipoParto: 'Normal', raca: 'Angus' });
for (const a of animais) await add('manejos', { data: '2025-11-05', animal: a.id, tipo: 'Vacinação', produto: 'Aftosa', quantidade: '5', unidade: 'mL', volumeFrasco: '50', precoFrasco: '42', proximo: '2026-05-05', responsavel: 'Joel' });
await add('manejos', { data: '2025-12-01', animal: animais[4].id, tipo: 'Vermifugação', produto: 'Ivermectina 1%', quantidade: '6', unidade: 'mL', preco: '0.45', proximo: '2026-12-12' });
// milho para silagem no Potreiro do Açude: custos, colheita (matéria verde e seca) e perdas
for (const [produto, categoria, fase, dose, unidade, preco] of [['Semente milho silagem', 'Sementes', 'Plantio', '1', 'sc', '1450'], ['08-20-20', 'Fertilizantes', 'Plantio', '400', 'kg', '3.3'], ['Colheita e ensilagem', 'Serviços', 'Colheita', '1', 'un', '1800']])
  await add('custos', { data: '2025-10-01', safra: '2025/26', talhao: t4.id, cultura: 'Milho para silagem', fase, categoria, produto, unidade, dose, area: '20', preco });
for (const [d, kg, ms] of [['2026-02-10', '420000', '33'], ['2026-02-11', '380000', '35']])
  await add('colheitas', { data: d, safra: '2025/26', talhao: t4.id, cultura: 'Milho para silagem', kg, ms, destino: 'Silo trincheira' });
await add('perdasAlimento', { data: '2026-02-12', produto: 'Silagem de milho', etapa: 'Ensilagem', kg: '24000', obs: 'Compactação e vedação' });
await add('forragens', { data: '2025-11-20', safra: '2025/26', produto: 'Feno de aveia', origem: 'Compra', compra: '18000', kg: '30000', ms: '85' });
for (const a of animais.slice(4)) await add('alimentacao', { data: '2026-03-01', animal: a.id, produto: 'Silagem de milho', kg: '1500', dias: '60' });
await add('alimentacao', { data: '2026-03-01', lote: animais[0].lote || 'Matrizes', produto: 'Silagem de milho', kg: '60000', dias: '60' });
await add('alimentacao', { data: '2026-03-01', lote: animais[0].lote || 'Matrizes', produto: 'Feno de aveia', kg: '8000', dias: '60' });
await add('financeiro', { tipo: 'Despesa', status: 'Pendente', vencimento: '2026-12-01', atividade: 'Geral', categoria: 'Arrendamentos', descricao: 'Arrendamento Sanga Funda', valor: '96000' });
await add('financeiro', { tipo: 'Despesa', status: 'Pendente', vencimento: '2026-12-20', atividade: 'Geral', categoria: 'Outras receitas e despesas', descricao: 'Conta de energia', valor: '1840' });
await add('financeiro', { tipo: 'Receita', status: 'Pendente', vencimento: '2027-01-15', atividade: 'Pecuária', categoria: 'Compra e venda de gado', descricao: 'Venda novilhos (2ª parcela)', valor: '38000' });
await add('estoque', { produto: 'Glifosato 480', categoria: 'Defensivos', quantidade: '60', unidade: 'L', minimo: '100' });
await add('estoque', { produto: 'Semente soja NS 5445', categoria: 'Sementes', quantidade: '180', unidade: 'sc', minimo: '40' });
await add('estoque', { produto: 'Vacina aftosa', categoria: 'Medicamentos', quantidade: '2', unidade: 'dose', minimo: '10', validade: '2026-11-30' });
await add('manutencoes', { data: '2026-06-10', maquina: trator.id, tipo: 'Revisão', horimetro: '5300', custo: '3800', proximo: '2026-12-14', obs: 'Revisão 5.000 h' });
await add('contratos', { nome: 'Arrendamento Sanga Funda', tipo: 'Arrendamento', data: '2023-07-01', vencimento: '2028-06-30', valor: '480000', saldo: '240000' });
await add('contratos', { nome: 'Pronaf — colheitadeira', tipo: 'Financiamento', data: '2021-03-01', vencimento: '2029-03-01', valor: '900000', saldo: '410000' });
await add('patrimonio', { nome: 'Terra própria (310 ha)', tipo: 'Bem', categoria: 'Terras e propriedades rurais', areaBem: '310', localizacao: 'Matrícula 12.345 — Passo Fundo', dataCompra: '2012-05-10', valorAquisicao: '9300000', lancarCompra: 'Não', valorizacao: '5', valor: '18600000', data: '2025-12-01' });
await add('patrimonio', { nome: 'Trator JD 6110J', tipo: 'Bem', categoria: 'Tratores, colheitadeiras e pulverizadores', marca: 'John Deere', modelo: '6110J', ano: '2019', potencia: '110', horimetro: '5320', dataCompra: '2019-08-01', valorAquisicao: '480000', lancarCompra: 'Não', valor: '390000', data: '2025-12-01', conservacao: 'Bom' });
await add('patrimonio', { nome: 'Galpão de máquinas', tipo: 'Bem', categoria: 'Galpões e benfeitorias', areaConstruida: '600', localizacao: 'Sede', ano: '2015', dataCompra: '2015-03-01', valorAquisicao: '320000', lancarCompra: 'Não', valor: '350000', data: '2025-12-01', conservacao: 'Bom' });
await add('patrimonio', { nome: 'Hilux 2022', tipo: 'Bem', categoria: 'Carros, caminhonetes e caminhões', marca: 'Toyota', modelo: 'Hilux SRV', ano: '2022', quilometragem: '68000', placa: 'IXY-2A22', dataCompra: '2022-02-15', valorAquisicao: '260000', lancarCompra: 'Não', valor: '215000', data: '2025-12-01', conservacao: 'Ótimo' });
await add('receitas', { fonte: 'Arrendamento de terras', descricao: 'Área norte (40 ha) — vizinho', valor: '24000', periodicidade: 'Semestral', inicio: '2025-01-10', situacao: 'Ativa' });
await add('receitas', { fonte: 'Aluguel de imóveis', descricao: 'Casa da vila', valor: '1800', periodicidade: 'Mensal', inicio: '2025-06-05', situacao: 'Ativa' });
await add('receitas', { fonte: 'Receitas de barragens', descricao: 'Irrigação — Barragem do arroio', valor: '9000', periodicidade: 'Anual', inicio: '2024-11-20', situacao: 'Ativa' });
await add('tarefas', { data: '2026-12-02', atividade: 'Máquinas', descricao: 'Calibrar pulverizador', status: 'Pendente' });
await add('tarefas', { data: '2026-12-18', atividade: 'Pecuária', descricao: 'Pesagem dos novilhos', status: 'Pendente' });
// análises de solo (Fertilidade do solo, Beta)
const analise = (data, safra, talhao, amostra, profundidade, v) => add('analisesSolo', { data, safra, talhao, amostra, profundidade, laboratorio: 'Lab. UPF', sistema: 'Plantio direto consolidado', culturaRec: 'Soja', expectativa: '4', cultivo: '1º cultivo', anterior: 'Gramínea', prnt: '85', ...v });
await analise('2024-07-10', '2024/25', t1.id, 'C1', '0–10 cm', { argila: '48', mo: '3.0', phAgua: '5.2', smp: '5.7', al: '0.5', p: '6.5', k: '78', ca: '3.6', mg: '1.3', s: '7', cu: '0.8', zn: '0.6', b: '0.3', mn: '9' });
await analise('2025-07-12', '2025/26', t1.id, 'C1', '0–10 cm', { argila: '48', mo: '3.2', phAgua: '5.3', smp: '5.8', al: '0.4', p: '8.9', k: '92', ca: '4.1', mg: '1.5', s: '9', cu: '0.9', zn: '0.7', b: '0.35', mn: '10', situacao: 'Aprovada', responsavel: 'Eng. Agr. Marina Souza', registro: 'CREA-RS 123456', parecer: 'De acordo com a recomendação.' });
await analise('2025-07-12', '2025/26', t1.id, 'C1', '10–20 cm', { argila: '52', mo: '2.4', phAgua: '5.0', smp: '5.5', al: '1.1', p: '3.8', k: '55', ca: '2.6', mg: '0.9', s: '6', cu: '0.7', zn: '0.3', b: '0.2', mn: '7' });
await analise('2025-07-12', '2025/26', t2.id, 'S1', '0–20 cm', { sistema: 'Convencional', culturaRec: 'Milho', expectativa: '9', argila: '35', mo: '2.2', phAgua: '5.0', smp: '5.4', al: '0.9', p: '9', k: '60', ca: '2.4', mg: '0.8', s: '4', cu: '0.3', zn: '0.4', b: '0.1', mn: '4' });

// gado de leite
const dia = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const vacas = [];
for (const [brinco, nome, cat] of [['L-01', 'Estrela', 'Vaca em lactação'], ['L-02', 'Mimosa', 'Vaca em lactação'], ['L-03', 'Pintada', 'Vaca em lactação'], ['L-04', 'Bonita', 'Vaca seca'], ['L-05', 'Faceira', 'Novilha']])
  vacas.push(await add('vacas', { brinco, nome, raca: 'Holandesa', nascimento: '2021-03-10', origem: 'Nascida na propriedade', categoria: cat, lote: cat === 'Novilha' ? 'Recria' : 'Lactação', situacao: 'Ativa' }));
for (const [i, v] of vacas.slice(0, 3).entries()) {
  await add('eventosLeite', { data: dia(-120 - i * 30), vaca: v.id, tipo: 'Parto' });
  await add('eventosLeite', { data: dia(-60 - i * 10), vaca: v.id, tipo: 'Inseminação artificial', semen: 'Touro Alfa', custo: '85' });
  if (i < 2) await add('eventosLeite', { data: dia(-25 - i * 10), vaca: v.id, tipo: 'Diagnóstico de gestação', resultado: 'Prenhe' });
  for (let d = -30; d <= -1; d++) {
    const base = 28 - i * 4 - (i === 2 && d > -7 ? 6 : 0);
    await add('ordenhas', { data: dia(d), vaca: v.id, manha: String(base * 0.55), tarde: String(base * 0.45) });
  }
}
await add('eventosLeite', { data: dia(-200), vaca: vacas[3].id, tipo: 'Inseminação artificial', semen: 'Touro Beta' });
await add('eventosLeite', { data: dia(-150), vaca: vacas[3].id, tipo: 'Diagnóstico de gestação', resultado: 'Prenhe' });
await add('sanidadeLeite', { data: dia(-2), vaca: vacas[2].id, tipo: 'Mastite clínica', quarto: 'AD', produto: 'Antibiótico intramamário', custo: '95', carenciaLeite: '4' });
await add('sanidadeLeite', { data: dia(-40), vaca: vacas[0].id, tipo: 'Vacinação', produto: 'Brucelose / clostridioses', custo: '18', proximo: dia(5) });
for (const [m, ccs, cpp] of [[-60, 380, 45], [-30, 310, 38], [-1, 290, 30]]) await add('qualidadeLeite', { data: dia(m), ccs: String(ccs), cpp: String(cpp), gordura: '3.6', proteina: '3.2', lactose: '4.5', solidos: '12.1', bonificacao: '120' });
await add('tratoLeite', { data: dia(-15), lote: 'Lactação', tipo: 'Silagem', produto: 'Silagem de milho', kg: '9000', dias: '30' });
await add('tratoLeite', { data: dia(-15), lote: 'Lactação', tipo: 'Concentrado', produto: 'Ração 22% PB', kg: '1800', preco: '2.1', dias: '30' });
await add('vendasLeite', { data: dia(-1), referencia: dia(-31).slice(0, 7), laticinio: 'Laticínio Serrano', litros: '1950', preco: '2.45', bonificacao: '120', status: 'Recebido' });
await add('financeiro', { tipo: 'Despesa', status: 'Realizado', data: dia(-10), atividade: 'Leite', categoria: 'Mão de obra', descricao: 'Ordenhador', valor: '2400' });
await add('financeiro', { tipo: 'Despesa', status: 'Realizado', data: dia(-8), atividade: 'Leite', categoria: 'Outras receitas e despesas', descricao: 'Energia da ordenha', valor: '640' });

// compras e vendas cadastradas antes também entram no financeiro
await call('POST', `/api/farms/${farm.id}/financeiro/importar`);
console.log(`Dados de demonstração criados. Entre com ${email} / ${senha}`);
