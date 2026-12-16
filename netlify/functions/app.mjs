// Função do Netlify: roda o mesmo servidor (src/app.js) sob demanda.
process.env.PG_POOL_MAX ||= '1';
process.env.NODE_ENV ||= 'production';

import express from 'express';
import serverless from 'serverless-http';
import { createApp } from '../../src/app.js';

const PREFIXO = '/.netlify/functions/app';
let cache = null;

async function montar() {
  const inner = await createApp();
  const outer = express();
  outer.set('trust proxy', 1);
  // O Netlify pode entregar o caminho com ou sem o prefixo da função.
  outer.use((req, res, next) => {
    if (req.url.startsWith(PREFIXO)) req.url = req.url.slice(PREFIXO.length) || '/';
    next();
  });
  outer.use(inner);
  return serverless(outer, { binary: ['image/png'] });
}

export const handler = async (event, context) => {
  if (!process.env.DATABASE_URL) {
    return { statusCode: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ erro: 'DATABASE_URL não configurada no Netlify.' }) };
  }
  if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 8) {
    return { statusCode: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ erro: 'ADMIN_PASSWORD não configurada no Netlify.' }) };
  }
  context.callbackWaitsForEmptyEventLoop = false;
  cache ||= montar();
  const h = await cache;
  return h(event, context);
};
