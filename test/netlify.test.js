import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fidnl-'));
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'senha-de-teste-123';
process.env.BASE_URL = 'https://cartao.exemplo.com.br';
// Só para o teste local: a função exige DATABASE_URL em produção.
const { createApp } = await import('../src/app.js');
const { closeDb } = await import('../src/db.js');
const serverless = (await import('serverless-http')).default;
const express = (await import('express')).default;

const PREFIXO = '/.netlify/functions/app';
const outer = express();
outer.set('trust proxy', 1);
outer.use((req, res, next) => { if (req.url.startsWith(PREFIXO)) req.url = req.url.slice(PREFIXO.length) || '/'; next(); });
outer.use(await createApp());
const handler = serverless(outer, { binary: ['image/png'] });

function evento(p, { method = 'GET', body, cookie, csrf } = {}) {
  const headers = { host: 'cartao.exemplo.com.br', 'x-forwarded-proto': 'https', 'x-forwarded-for': '1.2.3.4' };
  if (body) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (csrf) headers['x-csrf-token'] = csrf;
  const [pathname, qs] = p.split('?');
  return { path: pathname, rawUrl: 'https://cartao.exemplo.com.br' + p, httpMethod: method, headers, multiValueHeaders: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, [v]])),
    queryStringParameters: qs ? Object.fromEntries(new URLSearchParams(qs)) : null, body: body ? JSON.stringify(body) : null, isBase64Encoded: false };
}
const cookiesDe = (r) => (r.multiValueHeaders?.['set-cookie'] || (r.headers?.['set-cookie'] ? [r.headers['set-cookie']] : [])).map((c) => c.split(';')[0]).join('; ');

test('função Netlify: caminho com e sem prefixo, cookies Secure e fluxo completo', async () => {
  const cfg = await handler(evento('/api/config'), {});
  assert.equal(cfg.statusCode, 200);
  const cfg2 = await handler(evento(PREFIXO + '/api/config'), {});
  assert.equal(cfg2.statusCode, 200);
  assert.equal(JSON.parse(cfg.body).contatos.instaComercial, 'barbeariarodriguezlp');

  const cad = await handler(evento('/api/cadastro', { method: 'POST', body: { nome: 'Ana Paula Costa', whatsapp: '99 98222-3333', instagram: '@anapaula' } }), {});
  assert.equal(cad.statusCode, 201);
  const sc = JSON.stringify(cad.multiValueHeaders?.['set-cookie'] || cad.headers['set-cookie']);
  assert.match(sc, /Secure/);
  assert.match(sc, /HttpOnly/);
  const ck = cookiesDe(cad);
  assert.equal(JSON.parse((await handler(evento('/api/me', { cookie: ck }), {})).body).nome, 'Ana Paula Costa');

  const lg = await handler(evento('/api/admin/login', { method: 'POST', body: { usuario: 'proprietario', senha: process.env.ADMIN_PASSWORD } }), {});
  assert.equal(lg.statusCode, 200);
  const adm = cookiesDe(lg), csrf = JSON.parse(lg.body).csrf;
  const lista = JSON.parse((await handler(evento('/api/admin/clientes', { cookie: adm }), {})).body);
  const id = lista.clientes[0].id;
  const st = await handler(evento(`/api/admin/clientes/${id}/carimbo`, { method: 'POST', body: { antes: 0 }, cookie: adm, csrf }), {});
  assert.equal(st.statusCode, 200);
  assert.equal((await handler(evento(`/api/admin/clientes/${id}/carimbo`, { method: 'POST', body: { antes: 1 }, cookie: adm }), {})).statusCode, 403, 'sem CSRF recusa');
  assert.equal(JSON.parse((await handler(evento('/api/me', { cookie: ck }), {})).body).carimbos, 1);

  const qr = await handler(evento('/qr-oficial.png'), {});
  assert.equal(qr.statusCode, 200);
  assert.equal(qr.isBase64Encoded, true);
  const red = await handler(evento('/a/ABCDEFGHJK'), {});
  assert.equal(red.statusCode, 302);
});

test('encerra', async () => { await closeDb(); fs.rmSync(DIR, { recursive: true, force: true }); });
