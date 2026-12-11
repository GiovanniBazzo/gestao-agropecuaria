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

r = await call('POST', `${F}/areas`, { nome: 'Talhão 1', area: '30', uso: 'Lavoura' });
ok(r.status === 201, 'cria talhão');
const talhao = r.json.id;
r = await call('POST', `${F}/areas`, { nome: 'talhão 1', area: '10' });
ok(r.status === 422 && r.json.fields.nome, 'bloqueia nome duplicado');

r = await call('POST', `${F}/plantios`, { data: '2026-10-10', safra, talhao, cultura: 'Soja', area: '40' });
ok(r.status === 422 && r.json.fields.area, 'área maior que o talhão');
r = await call('POST', `${F}/plantios`, { data: '2026-10-10', safra, talhao, cultura: 'Soja', area: '30', sementesMetro: '14', espacamento: '50', pms: '180', fertilizante: '02-20-20', sacas: '6' });
ok(r.status === 201 && r.json.semente === '50.4' && r.json.adubo === '300' && r.json.p === '20', 'plantio calcula semente/adubo/NPK');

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
ok(r.status === 200 && r.json.count === 6, "backup e restauração (" + JSON.stringify(r.json) + ")");
r = await call('GET', F);
const filha = r.json.rebanho.find((a) => a.idAnimal === 'C1');
ok(r.json.rebanho.some((a) => a.id === filha.mae), 'vínculos preservados na restauração');

r = await call('POST', '/api/auth/logout');
r = await call('GET', '/api/auth/me');
ok(r.status === 401, 'logout');
