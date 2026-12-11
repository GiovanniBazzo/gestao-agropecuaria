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
r = await call('POST', `${F}/plantios`, { data: '2026-10-10', safra, talhao, cultura: 'Soja', area: '30', sementesMetro: '14', espacamento: '50', pms: '180', n: '2', p: '20', k: '20', sacas: '6' });
ok(r.status === 201 && r.json.semente === '50.4' && r.json.adubo === '300' && r.json.p === '20', 'plantio calcula semente/adubo/NPK');
r = await call('POST', `${F}/plantios`, { data: '2026-10-11', safra, talhao, cultura: 'Milho' });
ok(r.status === 201 && Number(r.json.area) === haMapa, 'plantio usa a área do talhão');

r = await call('POST', `${F}/precos`, { data: '2026-09-01', safra, categoria: 'Defensivos agrícolas', tipo: 'Compra', cultura: 'Soja',
  itens: JSON.stringify([{ produto: 'Fox Xpro', quantidade: '20', unidade: 'L', preco: '200' }, { produto: 'Glifosato', quantidade: '100', unidade: 'L', preco: '25' }]) });
ok(r.status === 201 && r.json.valor === '6500' && JSON.parse(r.json.itens).length === 2, 'compra com vários produtos');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-20', safra, talhao, cultura: 'Soja', tipo: 'Primeiro tratamento', produto: 'fox xpro', abrangencia: 'Área parcial', area: '10', doseNum: '0.5', unidade: 'L' });
ok(r.status === 201 && r.json.precoFonte === 'compra' && r.json.custo === '1000' && r.json.custoHa === '100' && r.json.quantidadeTotal === '5', 'aplicação busca o preço da compra');
r = await call('POST', `${F}/aplicacoes`, { data: '2026-11-20', safra, talhao, cultura: 'Soja', tipo: 'Dessecação', produto: 'Fox Xpro', abrangencia: 'Área parcial', doseNum: '0.5', unidade: 'L' });
ok(r.status === 422 && r.json.fields.area, 'área parcial exige hectares');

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

r = await call('GET', `/api/farms/${farm.id}/backup`);
const backup = r.json;
r = await call('POST', `/api/farms/${farm.id}/restore`, backup);
ok(r.status === 200 && r.json.count === 9, "backup e restauração (" + JSON.stringify(r.json) + ")");
r = await call('GET', F);
const filha = r.json.rebanho.find((a) => a.idAnimal === 'C1');
ok(r.json.rebanho.some((a) => a.id === filha.mae), 'vínculos preservados na restauração');

r = await call('POST', '/api/auth/logout');
r = await call('GET', '/api/auth/me');
ok(r.status === 401, 'logout');
