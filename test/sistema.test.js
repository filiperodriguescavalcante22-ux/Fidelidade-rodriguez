import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fid-'));
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'senha-de-teste-123';
process.env.ADMIN_USER = 'proprietario';
process.env.BASE_URL = 'https://cartao.exemplo.com.br';

const { createApp } = await import('../src/app.js');
const { closeDb } = await import('../src/db.js');

let server, base;
async function subir() {
  const app = await createApp();
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
}
async function descer() {
  await new Promise((r) => server.close(r));
  await closeDb();
}

// "Aparelho": guarda os cookies, como um navegador
function aparelho() {
  const jar = {};
  let csrf = null;
  async function req(url, { method = 'GET', body, admin = false, semCsrf = false } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    const ck = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (ck) headers.cookie = ck;
    if (admin && csrf && !semCsrf) headers['x-csrf-token'] = csrf;
    const r = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
    for (const c of r.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/Max-Age=0/i.test(c)) delete jar[k]; else jar[k] = v;
    }
    const ct = r.headers.get('content-type') || '';
    let data = null;
    if (ct.includes('json')) data = await r.json();
    else if (ct.includes('png')) data = Buffer.from(await r.arrayBuffer());
    else data = await r.text();
    return { status: r.status, data, headers: r.headers };
  }
  return { req, jar, setCsrf: (c) => { csrf = c; } };
}

const dadosA = { nome: 'João Pedro Silva', whatsapp: '(99) 98111-2222', instagram: '@joaopedro' };
const dadosB = { nome: 'Maria Souza', whatsapp: '99 98333-4444', instagram: 'maria.souza' };

let cliA, cliB, adm, idA, codeA;

test('inicia servidor', async () => { await subir(); });

test('1. Cadastro de cliente e validações', async () => {
  cliA = aparelho();
  const r = await cliA.req('/api/cadastro', { method: 'POST', body: dadosA });
  assert.equal(r.status, 201);
  assert.ok(cliA.jar.cli, 'cookie de sessão do cliente criado');

  const ruim = aparelho();
  assert.equal((await ruim.req('/api/cadastro', { method: 'POST', body: { ...dadosB, nome: 'Maria' } })).status, 400, 'exige nome completo');
  assert.equal((await ruim.req('/api/cadastro', { method: 'POST', body: { ...dadosB, whatsapp: '123' } })).status, 400, 'WhatsApp inválido');
  assert.equal((await ruim.req('/api/cadastro', { method: 'POST', body: { ...dadosB, instagram: 'a b!' } })).status, 400, 'Instagram inválido');
  assert.equal((await ruim.req('/api/cadastro', { method: 'POST', body: { ...dadosB, instagram: '' } })).status, 400, 'Instagram obrigatório');

  cliB = aparelho();
  assert.equal((await cliB.req('/api/cadastro', { method: 'POST', body: dadosB })).status, 201);
});

test('1b. Impede cadastro duplicado (mesmo WhatsApp, formatos diferentes)', async () => {
  const outro = aparelho();
  const r = await outro.req('/api/cadastro', { method: 'POST', body: { ...dadosA, nome: 'Outra Pessoa', whatsapp: '+55 99 98111-2222' } });
  assert.equal(r.status, 409);
  assert.ok(!outro.jar.cli, 'não cria sessão em duplicidade');
});

test('2. Acesso ao cartão (e cliente vê só os próprios dados)', async () => {
  const a = await cliA.req('/api/me');
  assert.equal(a.status, 200);
  assert.equal(a.data.nome, 'João Pedro Silva');
  assert.equal(a.data.carimbos, 0);
  assert.equal(a.data.faltam, 10);
  const b = await cliB.req('/api/me');
  assert.equal(b.data.nome, 'Maria Souza');
  assert.equal((await aparelho().req('/api/me')).status, 401, 'sem cookie não acessa');
  assert.equal((await aparelho().req('/api/me', { })).data.nome, undefined);
});

test('3. QR Code oficial: PNG real, decodifica para a URL permanente', async () => {
  const r = await aparelho().req('/qr-oficial.png');
  assert.equal(r.status, 200);
  const png = PNG.sync.read(r.data);
  const q = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(q, 'QR legível');
  assert.equal(q.data, 'https://cartao.exemplo.com.br/entrar');
  const svg = await aparelho().req('/qr-oficial.svg');
  assert.match(svg.data, /<svg/);
  assert.match(svg.data, /#0b1f3f/);
});

test('Administrador: login seguro, bloqueios e rate limit', async () => {
  adm = aparelho();
  assert.equal((await adm.req('/api/admin/dashboard')).status, 401, 'dashboard exige login');
  assert.equal((await cliA.req('/api/admin/dashboard')).status, 401, 'cookie de cliente não vale como admin');
  const ruim = await adm.req('/api/admin/login', { method: 'POST', body: { usuario: 'proprietario', senha: 'errada' } });
  assert.equal(ruim.status, 401);
  const ok = await adm.req('/api/admin/login', { method: 'POST', body: { usuario: 'proprietario', senha: process.env.ADMIN_PASSWORD } });
  assert.equal(ok.status, 200);
  assert.ok(adm.jar.adm);
  adm.setCsrf(ok.data.csrf);
  const sess = await adm.req('/api/admin/sessao');
  assert.equal(sess.data.baseUrl, 'https://cartao.exemplo.com.br');

  const atacante = aparelho();
  let ultimo;
  for (let i = 0; i < 8; i++) ultimo = await atacante.req('/api/admin/login', { method: 'POST', body: { usuario: 'proprietario', senha: 'x' + i } });
  assert.equal(ultimo.status, 429, 'bloqueia força bruta');
});

test('4/5. QR individual: gera, localiza o cliente e NÃO carimba sozinho', async () => {
  const lista = await adm.req('/api/admin/clientes?q=joao');
  assert.equal(lista.data.clientes.length, 1);
  idA = lista.data.clientes[0].id;
  codeA = lista.data.clientes[0].codigo;
  assert.match(codeA, /^[A-Z2-9]{10}$/);
  assert.equal((await adm.req('/api/admin/clientes?q=98333')).data.clientes[0].nome, 'Maria Souza', 'busca por WhatsApp');

  const svg = await adm.req(`/api/admin/clientes/${idA}/qr.svg`);
  assert.equal(svg.status, 200);
  assert.match(svg.data, /<svg/);

  // abrir o link do QR (/a/CODIGO) só redireciona para o painel, sem carimbar
  const redir = await adm.req(`/a/${codeA}`);
  assert.equal(redir.status, 302);
  assert.equal(redir.headers.get('location'), `/admin#carimbar/${codeA}`);
  const achou = await adm.req(`/api/admin/codigo/${codeA}`);
  assert.equal(achou.data.id, idA);
  assert.equal(achou.data.carimbos, 0, 'localizar não adiciona carimbo');
  assert.equal((await adm.req('/api/admin/codigo/ZZZZZZZZZZ')).status, 404);
  assert.equal((await cliA.req(`/api/admin/codigo/${codeA}`)).status, 401, 'cliente não consulta código');
});

test('8. Cliente não consegue carimbar nem manipular o cartão', async () => {
  const alvos = [
    [`/api/admin/clientes/${idA}/carimbo`, { antes: 0 }],
    [`/api/admin/clientes/${idA}/remover-carimbo`, { antes: 0, motivo: 'teste' }],
    ['/api/admin/recompensas/1/utilizar', { servico: 'Corte' }],
  ];
  for (const [url, body] of alvos) {
    assert.equal((await cliA.req(url, { method: 'POST', body })).status, 401, url);
    assert.equal((await cliA.req(url, { method: 'POST', body, admin: true })).status, 401, url);
  }
  // admin sem token CSRF (requisição forjada) é recusado
  assert.equal((await adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes: 0 }, admin: true, semCsrf: true })).status, 403);
  assert.equal((await cliA.req('/api/me', { method: 'POST', body: { carimbos: 10 } })).status, 404, 'cliente não tem rota de escrita no cartão');
  assert.equal((await cliA.req('/api/me')).data.carimbos, 0);
});

test('6. Administrador adiciona carimbo com confirmação e regras', async () => {
  const add = (antes, valor) => adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes, valor }, admin: true });
  assert.equal((await add(0, '15')).status, 400, 'abaixo de R$ 20 não conta');
  const r1 = await add(0, '35,50');
  assert.equal(r1.status, 200);
  assert.equal(r1.data.carimbos, 1);
  assert.match(r1.data.whatsapp, /^https:\/\/wa\.me\/5599981112222\?text=/);
  assert.equal((await add(0)).status, 409, 'toque duplo com quantidade desatualizada é recusado');
  assert.equal((await add(1)).data.carimbos, 2);
  const d = await adm.req(`/api/admin/clientes/${idA}`);
  const car = d.data.historico.filter((h) => h.tipo === 'carimbo');
  assert.equal(car.length, 2);
  assert.equal(car[0].admin, 'proprietario');
  assert.ok(car[0].em);
  assert.equal(car[1].valor, 35.5);
});

test('7. Cartão atualiza em outro celular (link de acesso de uso único)', async () => {
  const lk = await adm.req(`/api/admin/clientes/${idA}/link-acesso`, { method: 'POST', body: {}, admin: true });
  assert.equal(lk.status, 200);
  const token = lk.data.url.split('/acesso/')[1];
  assert.match(lk.data.url, /^https:\/\/cartao\.exemplo\.com\.br\/acesso\//);
  const celular2 = aparelho();
  assert.equal((await celular2.req('/api/me')).status, 401);
  assert.equal((await celular2.req('/api/acesso', { method: 'POST', body: { token } })).status, 200);
  assert.equal((await celular2.req('/api/me')).data.carimbos, 2, 'mesmo cartão no outro celular');
  assert.equal((await aparelho().req('/api/acesso', { method: 'POST', body: { token } })).status, 400, 'link não pode ser reutilizado');
  // GET na página do link não consome o token (pré-visualização do WhatsApp)
  const lk2 = await adm.req(`/api/admin/clientes/${idA}/link-acesso`, { method: 'POST', body: {}, admin: true });
  const t2 = lk2.data.url.split('/acesso/')[1];
  assert.equal((await aparelho().req('/acesso/' + t2)).status, 200);
  assert.equal((await aparelho().req('/api/acesso', { method: 'POST', body: { token: t2 } })).status, 200);

  // novo carimbo feito pelo admin aparece no primeiro aparelho e no segundo
  await adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes: 2 }, admin: true });
  assert.equal((await cliA.req('/api/me')).data.carimbos, 3);
  assert.equal((await celular2.req('/api/me')).data.carimbos, 3);
});

test('Remoção de carimbo exige motivo e fica no histórico', async () => {
  const rm = (antes, motivo) => adm.req(`/api/admin/clientes/${idA}/remover-carimbo`, { method: 'POST', body: { antes, motivo }, admin: true });
  assert.equal((await rm(3, '')).status, 400);
  assert.equal((await rm(3, 'Lançado no cliente errado')).data.carimbos, 2);
  const d = await adm.req(`/api/admin/clientes/${idA}`);
  const rem = d.data.historico.find((h) => h.tipo === 'remocao');
  assert.equal(rem.motivo, 'Lançado no cliente errado');
  assert.equal(rem.antes, 3);
  assert.equal(rem.depois, 2);
  await adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes: 2 }, admin: true });
});

test('9. Conclusão dos 10 carimbos gera recompensa pendente e bloqueia excesso', async () => {
  for (let n = 3; n < 10; n++) {
    const r = await adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes: n }, admin: true });
    assert.equal(r.status, 200);
    assert.equal(r.data.completou, n === 9);
  }
  const me = await cliA.req('/api/me');
  assert.equal(me.data.carimbos, 10);
  assert.equal(me.data.recompensa.status, 'pendente');
  assert.equal((await adm.req(`/api/admin/clientes/${idA}/carimbo`, { method: 'POST', body: { antes: 10 }, admin: true })).status, 409, '11º carimbo bloqueado');
  const dash = await adm.req('/api/admin/dashboard');
  assert.deepEqual(dash.data, { totalClientes: 2, emAndamento: 1, completaram: 1, pendentes: 1, utilizadas: 0 });
});

test('10. Resgate da recompensa: registra, não duplica e reinicia o cartão', async () => {
  const pend = await adm.req('/api/admin/recompensas?status=pendente');
  assert.equal(pend.data.recompensas.length, 1);
  const rid = pend.data.recompensas[0].id;
  assert.equal((await adm.req(`/api/admin/recompensas/${rid}/utilizar`, { method: 'POST', body: { servico: 'Barba grátis' }, admin: true })).status, 400, 'serviço fora da lista');
  const ok = await adm.req(`/api/admin/recompensas/${rid}/utilizar`, { method: 'POST', body: { servico: 'Sobrancelha' }, admin: true });
  assert.equal(ok.status, 200);
  assert.equal((await adm.req(`/api/admin/recompensas/${rid}/utilizar`, { method: 'POST', body: { servico: 'Corte' }, admin: true })).status, 409, 'uso duplicado bloqueado');
  const me = await cliA.req('/api/me');
  assert.equal(me.data.carimbos, 0);
  assert.equal(me.data.recompensa.status, 'utilizada');
  assert.equal(me.data.recompensa.servico, 'Sobrancelha');
  const uso = await adm.req('/api/admin/recompensas?status=utilizada');
  assert.equal(uso.data.recompensas.length, 1);
  const dash = await adm.req('/api/admin/dashboard');
  assert.equal(dash.data.utilizadas, 1);
  assert.equal(dash.data.pendentes, 0);
});

test('Remover carimbo com cartão completo cancela a recompensa pendente', async () => {
  const idB = (await adm.req('/api/admin/clientes?q=maria')).data.clientes[0].id;
  for (let n = 0; n < 10; n++) await adm.req(`/api/admin/clientes/${idB}/carimbo`, { method: 'POST', body: { antes: n }, admin: true });
  assert.equal((await adm.req('/api/admin/dashboard')).data.pendentes, 1);
  await adm.req(`/api/admin/clientes/${idB}/remover-carimbo`, { method: 'POST', body: { antes: 10, motivo: 'Erro de lançamento' }, admin: true });
  assert.equal((await adm.req('/api/admin/dashboard')).data.pendentes, 0);
  assert.equal((await cliB.req('/api/me')).data.carimbos, 9);
});

test('Segurança: cabeçalhos, injeção e logout', async () => {
  const r = await aparelho().req('/entrar');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-powered-by'), null);
  const inj = await adm.req("/api/admin/clientes?q=' OR name IS NOT NULL --");
  assert.equal(inj.status, 200);
  assert.equal(inj.data.clientes.length, 0);
  assert.equal((await adm.req('/api/admin/logout', { method: 'POST', body: {}, admin: true })).status, 200);
  assert.equal((await adm.req('/api/admin/dashboard')).status, 401);
});

test('11. Persistência: dados continuam depois de reiniciar o servidor', async () => {
  await descer();
  await subir();
  const novo = aparelho();
  const r = await novo.req('/api/admin/login', { method: 'POST', body: { usuario: 'proprietario', senha: process.env.ADMIN_PASSWORD } });
  novo.setCsrf(r.data.csrf);
  const lista = await novo.req('/api/admin/clientes');
  assert.equal(lista.data.clientes.length, 2);
  // o cookie do cliente (sessão guardada no banco) continua valendo após fechar o navegador
  const me = await cliA.req('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.nome, 'João Pedro Silva');
  assert.equal(me.data.historico.some((h) => h.tipo === 'recompensa_utilizada'), true);
});

test('encerra', async () => { await descer(); fs.rmSync(DIR, { recursive: true, force: true }); });
