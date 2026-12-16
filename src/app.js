import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { initDb, db } from './db.js';
import {
  HttpError, sha256, newToken, newPublicCode, safeEqual, normalizePhone, cleanName, cleanInsta,
  parseCookies, setCookie, clearCookie, makeLimiter, waLink,
} from './util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

export const META = 10;
export const VALOR_MINIMO = 20;
export const SERVICOS = ['Corte', 'Depilação nasal', 'Sobrancelha', 'Limpeza de pele', 'Hidratação', 'Camuflagem', 'Pomadas', 'Fones'];
export const CONTATOS = {
  whatsapp: '5599984365952',
  whatsappTexto: '+55 99 98436-5952',
  instaPessoal: 'filiperodrigueslp',
  instaComercial: 'barbeariarodriguezlp',
};

const DIA = 24 * 3600 * 1000;
const CLIENTE_SESSAO_DIAS = 365;
const ADMIN_OCIOSO_HORAS = 12;
const ADMIN_MAX_DIAS = 7;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

function msgTemplates(nome, url) {
  return {
    cadastro: `Olá, ${nome}! Seja bem-vindo ao programa de fidelidade da Barbearia Rodriguez! Seu cartão digital está disponível. Agora você pode acompanhar seus carimbos diretamente pelo celular.`,
    carimbo: `Olá, ${nome}! Você acaba de receber um novo carimbo na Barbearia Rodriguez! Continue acumulando para conquistar sua recompensa.`,
    completo: `Parabéns, ${nome}! Você completou seu cartão fidelidade! Agora pode resgatar sua recompensa na Barbearia Rodriguez.`,
    utilizada: 'Obrigado por participar do nosso programa de fidelidade! Esperamos você novamente na Barbearia Rodriguez.',
    acesso: `Olá, ${nome}! Este é o seu acesso ao cartão fidelidade digital da Barbearia Rodriguez: ${url}`,
  };
}

export async function createApp() {
  await initDb();
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'media-src': ["'self'", 'blob:'],
          'connect-src': ["'self'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      hsts: isProd,
    })
  );
  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  const baseUrl = (req) => (process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') : `${req.protocol}://${req.get('host')}`);

  // ---------- autenticação ----------
  async function clienteAtual(req) {
    const tok = parseCookies(req).cli;
    if (!tok) return null;
    const { rows } = await db.query(
      `SELECT c.* FROM client_sessions s JOIN clients c ON c.id = s.client_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [sha256(tok)]
    );
    return rows[0] || null;
  }
  const exigeCliente = wrap(async (req, res, next) => {
    const c = await clienteAtual(req);
    if (!c) throw new HttpError(401, 'Sessão não encontrada.');
    req.cliente = c;
    next();
  });

  async function criarSessaoCliente(req, res, clientId) {
    const tok = newToken();
    await db.query('INSERT INTO client_sessions (token_hash, client_id, expires_at) VALUES ($1,$2,$3)', [
      sha256(tok), clientId, new Date(Date.now() + CLIENTE_SESSAO_DIAS * DIA),
    ]);
    setCookie(req, res, 'cli', tok, { maxAgeSec: CLIENTE_SESSAO_DIAS * 86400, sameSite: 'Lax' });
  }

  const exigeAdmin = wrap(async (req, res, next) => {
    const tok = parseCookies(req).adm;
    if (!tok) throw new HttpError(401, 'Faça login.');
    const { rows } = await db.query(
      'SELECT * FROM admin_sessions WHERE token_hash = $1 AND expires_at > now() AND created_at > $2',
      [sha256(tok), new Date(Date.now() - ADMIN_MAX_DIAS * DIA)]
    );
    const s = rows[0];
    if (!s) throw new HttpError(401, 'Sessão expirada. Faça login novamente.');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const h = req.get('x-csrf-token');
      if (!h || !safeEqual(h, s.csrf)) throw new HttpError(403, 'Requisição não autorizada.');
    }
    await db.query('UPDATE admin_sessions SET expires_at = $1 WHERE token_hash = $2', [
      new Date(Date.now() + ADMIN_OCIOSO_HORAS * 3600 * 1000), s.token_hash,
    ]);
    req.admin = { usuario: s.admin_user, csrf: s.csrf, hash: s.token_hash };
    next();
  });

  // ---------- páginas ----------
  const page = (file) => (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(PUBLIC_DIR, file));
  };
  app.get('/', (req, res) => res.redirect(302, '/entrar'));
  app.get('/entrar', page('entrar.html'));
  app.get('/cartao', page('cartao.html'));
  app.get('/acesso/:token', page('acesso.html'));
  app.get('/admin', page('admin.html'));
  app.get('/a/:code', (req, res) => {
    const code = String(req.params.code).replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
    res.redirect(302, `/admin#carimbar/${code}`);
  });
  app.use(express.static(PUBLIC_DIR, { index: false, maxAge: isProd ? '1h' : 0 }));

  // ---------- QR code oficial (permanente: aponta para /entrar) ----------
  const qrOpts = { margin: 4, errorCorrectionLevel: 'H', color: { dark: '#0b1f3f', light: '#ffffff' } };
  app.get('/qr-oficial.png', wrap(async (req, res) => {
    const buf = await QRCode.toBuffer(`${baseUrl(req)}/entrar`, { ...qrOpts, width: 1024 });
    res.type('png').set('Cache-Control', 'no-store').send(buf);
  }));
  app.get('/qr-oficial.svg', wrap(async (req, res) => {
    const svg = await QRCode.toString(`${baseUrl(req)}/entrar`, { ...qrOpts, type: 'svg' });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  }));

  // ---------- API pública / cliente ----------
  app.get('/api/config', (req, res) => {
    res.json({ contatos: CONTATOS, meta: META, servicos: SERVICOS, valorMinimo: VALOR_MINIMO });
  });

  const limCadastro = makeLimiter(10, 60 * 60 * 1000);
  app.post('/api/cadastro', wrap(async (req, res) => {
    if (!limCadastro.check(req.ip)) throw new HttpError(429, 'Muitas tentativas. Tente novamente mais tarde.');
    limCadastro.hit(req.ip);
    const nome = cleanName(req.body?.nome);
    const phone = normalizePhone(req.body?.whatsapp);
    const insta = cleanInsta(req.body?.instagram);
    if (!nome) throw new HttpError(400, 'Digite seu nome completo.');
    if (!phone) throw new HttpError(400, 'Digite um WhatsApp válido com DDD. Exemplo: (99) 98436-5952.');
    if (!insta) throw new HttpError(400, 'Digite seu Instagram. Exemplo: @seuusuario.');
    const id = crypto.randomUUID();
    try {
      await db.tx(async (t) => {
        await t.query('INSERT INTO clients (id, name, phone, instagram, public_code) VALUES ($1,$2,$3,$4,$5)', [
          id, nome, phone, insta, newPublicCode(),
        ]);
        await t.query("INSERT INTO history (client_id, type, qty_before, qty_after) VALUES ($1,'cadastro',0,0)", [id]);
      });
    } catch (e) {
      if (String(e.message).includes('clients_phone_key') || e.code === '23505' || /unique/i.test(e.message)) {
        throw new HttpError(409, 'Este WhatsApp já tem cadastro. Peça ao barbeiro o link de acesso ao seu cartão.');
      }
      throw e;
    }
    await criarSessaoCliente(req, res, id);
    res.status(201).json({ ok: true });
  }));

  app.get('/api/me', exigeCliente, wrap(async (req, res) => {
    const c = req.cliente;
    const { rows: hist } = await db.query(
      `SELECT type, delta, qty_after, created_at FROM history
       WHERE client_id = $1 AND type IN ('cadastro','carimbo','remocao','recompensa_gerada','recompensa_utilizada')
       ORDER BY id DESC LIMIT 50`, [c.id]);
    const { rows: rw } = await db.query(
      `SELECT id, status, earned_at, used_at, service FROM rewards
       WHERE client_id = $1 AND status IN ('pendente','utilizada') ORDER BY id DESC LIMIT 1`, [c.id]);
    const primeiro = c.name.split(' ')[0];
    res.set('Cache-Control', 'no-store').json({
      nome: c.name, primeiroNome: primeiro, instagram: c.instagram,
      carimbos: c.stamps, meta: META, faltam: META - c.stamps,
      recompensa: rw[0] ? { status: rw[0].status, conquistadaEm: iso(rw[0].earned_at), utilizadaEm: iso(rw[0].used_at), servico: rw[0].service } : null,
      historico: hist.map((h) => ({ tipo: h.type, delta: h.delta, depois: h.qty_after, em: iso(h.created_at) })),
      contatos: CONTATOS,
      mensagemBoasVindas: `Olá! Sou ${c.name} e acabei de ativar meu cartão fidelidade digital da Barbearia Rodriguez.`,
    });
  }));

  app.get('/api/me/qr.svg', exigeCliente, wrap(async (req, res) => {
    const svg = await QRCode.toString(`${baseUrl(req)}/a/${req.cliente.public_code}`, { ...qrOpts, type: 'svg' });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  }));

  app.post('/api/sair', wrap(async (req, res) => {
    const tok = parseCookies(req).cli;
    if (tok) await db.query('DELETE FROM client_sessions WHERE token_hash = $1', [sha256(tok)]);
    clearCookie(req, res, 'cli');
    res.json({ ok: true });
  }));

  const limAcesso = makeLimiter(20, 15 * 60 * 1000);
  app.post('/api/acesso', wrap(async (req, res) => {
    if (!limAcesso.check(req.ip)) throw new HttpError(429, 'Muitas tentativas. Tente novamente mais tarde.');
    limAcesso.hit(req.ip);
    const tok = String(req.body?.token || '');
    if (tok.length < 20 || tok.length > 100) throw new HttpError(400, 'Link inválido.');
    const { rows } = await db.query(
      `UPDATE magic_links SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING client_id`, [sha256(tok)]);
    if (!rows[0]) throw new HttpError(400, 'Este link já foi usado ou expirou. Peça um novo ao barbeiro.');
    await criarSessaoCliente(req, res, rows[0].client_id);
    res.json({ ok: true });
  }));

  // ---------- API administrativa ----------
  const limLogin = makeLimiter(6, 15 * 60 * 1000);
  app.post('/api/admin/login', wrap(async (req, res) => {
    const key = req.ip;
    if (!limLogin.check(key)) throw new HttpError(429, 'Muitas tentativas. Aguarde 15 minutos.');
    const esperadoUser = process.env.ADMIN_USER || 'proprietario';
    const esperadaSenha = process.env.ADMIN_PASSWORD;
    if (!esperadaSenha || esperadaSenha.length < 8) throw new HttpError(503, 'Senha do administrador não configurada no servidor.');
    const u = String(req.body?.usuario ?? '');
    const p = String(req.body?.senha ?? '');
    const okUser = safeEqual(u.trim().toLowerCase(), esperadoUser.toLowerCase());
    const okPass = safeEqual(p, esperadaSenha);
    if (!(okUser && okPass)) {
      limLogin.hit(key);
      throw new HttpError(401, 'Usuário ou senha incorretos.');
    }
    limLogin.reset(key);
    const tok = newToken();
    const csrf = newToken(24);
    await db.query('DELETE FROM admin_sessions WHERE expires_at < now()');
    await db.query('INSERT INTO admin_sessions (token_hash, admin_user, csrf, expires_at) VALUES ($1,$2,$3,$4)', [
      sha256(tok), esperadoUser, csrf, new Date(Date.now() + ADMIN_OCIOSO_HORAS * 3600 * 1000),
    ]);
    setCookie(req, res, 'adm', tok, { maxAgeSec: ADMIN_MAX_DIAS * 86400, sameSite: 'Strict' });
    res.json({ ok: true, csrf, usuario: esperadoUser });
  }));

  app.get('/api/admin/sessao', exigeAdmin, (req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true, csrf: req.admin.csrf, usuario: req.admin.usuario, baseUrl: baseUrl(req), baseUrlConfigurada: !!process.env.BASE_URL });
  });

  app.post('/api/admin/logout', exigeAdmin, wrap(async (req, res) => {
    await db.query('DELETE FROM admin_sessions WHERE token_hash = $1', [req.admin.hash]);
    clearCookie(req, res, 'adm', 'Strict');
    res.json({ ok: true });
  }));

  app.post('/api/admin/encerrar-outras-sessoes', exigeAdmin, wrap(async (req, res) => {
    await db.query('DELETE FROM admin_sessions WHERE token_hash <> $1', [req.admin.hash]);
    res.json({ ok: true });
  }));

  app.get('/api/admin/dashboard', exigeAdmin, wrap(async (req, res) => {
    const q = async (sql) => Number((await db.query(sql)).rows[0].n);
    res.set('Cache-Control', 'no-store').json({
      totalClientes: await q('SELECT count(*)::int AS n FROM clients'),
      emAndamento: await q('SELECT count(*)::int AS n FROM clients WHERE stamps < 10'),
      completaram: await q('SELECT count(DISTINCT client_id)::int AS n FROM rewards WHERE status IN (\'pendente\',\'utilizada\')'),
      pendentes: await q("SELECT count(*)::int AS n FROM rewards WHERE status = 'pendente'"),
      utilizadas: await q("SELECT count(*)::int AS n FROM rewards WHERE status = 'utilizada'"),
    });
  }));

  const clienteResumo = (c) => ({
    id: c.id, nome: c.name, whatsapp: c.phone, instagram: c.instagram, codigo: c.public_code,
    carimbos: c.stamps, faltam: META - c.stamps, criadoEm: iso(c.created_at),
  });

  app.get('/api/admin/clientes', exigeAdmin, wrap(async (req, res) => {
    const termo = String(req.query.q || '').trim().slice(0, 60);
    const dig = termo.replace(/\D/g, '');
    const like = `%${termo.toLowerCase().replace(/[%_]/g, '')}%`;
    const { rows } = await db.query(
      `SELECT * FROM clients
       WHERE $1 = '' OR lower(name) LIKE $2 OR lower(instagram) LIKE $2 OR ($3 <> '' AND phone LIKE $4)
       ORDER BY name ASC LIMIT 200`,
      [termo, like, dig, `%${dig}%`]);
    res.set('Cache-Control', 'no-store').json({ clientes: rows.map(clienteResumo) });
  }));

  async function detalhesCliente(c, req) {
    const { rows: hist } = await db.query(
      'SELECT type, delta, qty_before, qty_after, reason, value, admin_user, created_at FROM history WHERE client_id = $1 ORDER BY id DESC LIMIT 100', [c.id]);
    const { rows: rw } = await db.query(
      "SELECT id, status, earned_at, used_at, service FROM rewards WHERE client_id = $1 AND status <> 'cancelada' ORDER BY id DESC", [c.id]);
    const nome = c.name.split(' ')[0];
    const t = msgTemplates(nome, '');
    const wa = (txt) => waLink(c.phone, txt);
    return {
      ...clienteResumo(c),
      historico: hist.map((h) => ({
        tipo: h.type, delta: h.delta, antes: h.qty_before, depois: h.qty_after, motivo: h.reason,
        valor: h.value == null ? null : Number(h.value), admin: h.admin_user, em: iso(h.created_at),
      })),
      recompensas: rw.map((r) => ({ id: r.id, status: r.status, conquistadaEm: iso(r.earned_at), utilizadaEm: iso(r.used_at), servico: r.service })),
      whatsappLinks: { cadastro: wa(t.cadastro), carimbo: wa(t.carimbo), completo: wa(t.completo), utilizada: wa(t.utilizada) },
    };
  }

  app.get('/api/admin/clientes/:id', exigeAdmin, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT * FROM clients WHERE id = $1', [String(req.params.id).slice(0, 60)]);
    if (!rows[0]) throw new HttpError(404, 'Cliente não encontrado.');
    res.set('Cache-Control', 'no-store').json(await detalhesCliente(rows[0], req));
  }));

  app.get('/api/admin/codigo/:code', exigeAdmin, wrap(async (req, res) => {
    const code = String(req.params.code).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
    const { rows } = await db.query('SELECT * FROM clients WHERE public_code = $1', [code]);
    if (!rows[0]) throw new HttpError(404, 'Código não encontrado.');
    res.set('Cache-Control', 'no-store').json(clienteResumo(rows[0]));
  }));

  app.get('/api/admin/clientes/:id/qr.svg', exigeAdmin, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT public_code FROM clients WHERE id = $1', [String(req.params.id).slice(0, 60)]);
    if (!rows[0]) throw new HttpError(404, 'Cliente não encontrado.');
    const svg = await QRCode.toString(`${baseUrl(req)}/a/${rows[0].public_code}`, { ...qrOpts, type: 'svg' });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  }));

  // Adicionar carimbo (somente administrador, com confirmação da quantidade atual)
  app.post('/api/admin/clientes/:id/carimbo', exigeAdmin, wrap(async (req, res) => {
    const antes = Number(req.body?.antes);
    const valorRaw = req.body?.valor;
    let valor = null;
    if (valorRaw !== undefined && valorRaw !== null && valorRaw !== '') {
      valor = Number(String(valorRaw).replace(',', '.'));
      if (!Number.isFinite(valor) || valor < 0 || valor > 100000) throw new HttpError(400, 'Valor do serviço inválido.');
      if (valor < VALOR_MINIMO) throw new HttpError(400, `Serviços abaixo de R$ ${VALOR_MINIMO} não geram carimbo.`);
    }
    const r = await db.tx(async (t) => {
      const { rows } = await t.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [String(req.params.id).slice(0, 60)]);
      const c = rows[0];
      if (!c) throw new HttpError(404, 'Cliente não encontrado.');
      if (c.stamps >= META) throw new HttpError(409, 'Este cliente já completou o cartão. Confirme a recompensa antes de carimbar de novo.');
      if (!Number.isInteger(antes) || antes !== c.stamps) throw new HttpError(409, 'O cartão mudou enquanto você confirmava. Abra o cliente de novo.');
      const depois = c.stamps + 1;
      await t.query('UPDATE clients SET stamps = $1 WHERE id = $2', [depois, c.id]);
      await t.query("INSERT INTO history (client_id, type, delta, qty_before, qty_after, value, admin_user) VALUES ($1,'carimbo',1,$2,$3,$4,$5)",
        [c.id, c.stamps, depois, valor, req.admin.usuario]);
      let completou = false;
      if (depois === META) {
        completou = true;
        await t.query("INSERT INTO rewards (client_id, status) VALUES ($1,'pendente')", [c.id]);
        await t.query("INSERT INTO history (client_id, type, qty_before, qty_after, admin_user) VALUES ($1,'recompensa_gerada',$2,$2,$3)", [c.id, depois, req.admin.usuario]);
      }
      return { c, depois, completou };
    });
    const nome = r.c.name.split(' ')[0];
    const t = msgTemplates(nome, '');
    res.json({
      ok: true, carimbos: r.depois, completou: r.completou,
      whatsapp: waLink(r.c.phone, r.completou ? t.completo : t.carimbo),
    });
  }));

  // Remover carimbo (correção de erro, com motivo obrigatório)
  app.post('/api/admin/clientes/:id/remover-carimbo', exigeAdmin, wrap(async (req, res) => {
    const motivo = String(req.body?.motivo ?? '').trim();
    const antes = Number(req.body?.antes);
    if (motivo.length < 3 || motivo.length > 200) throw new HttpError(400, 'Escreva o motivo da correção (mínimo 3 letras).');
    const r = await db.tx(async (t) => {
      const { rows } = await t.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [String(req.params.id).slice(0, 60)]);
      const c = rows[0];
      if (!c) throw new HttpError(404, 'Cliente não encontrado.');
      if (c.stamps <= 0) throw new HttpError(409, 'Este cartão não tem carimbos para remover.');
      if (!Number.isInteger(antes) || antes !== c.stamps) throw new HttpError(409, 'O cartão mudou enquanto você confirmava. Abra o cliente de novo.');
      const depois = c.stamps - 1;
      await t.query('UPDATE clients SET stamps = $1 WHERE id = $2', [depois, c.id]);
      if (c.stamps === META) {
        await t.query("UPDATE rewards SET status = 'cancelada' WHERE client_id = $1 AND status = 'pendente'", [c.id]);
      }
      await t.query("INSERT INTO history (client_id, type, delta, qty_before, qty_after, reason, admin_user) VALUES ($1,'remocao',-1,$2,$3,$4,$5)",
        [c.id, c.stamps, depois, motivo, req.admin.usuario]);
      return depois;
    });
    res.json({ ok: true, carimbos: r });
  }));

  app.get('/api/admin/recompensas', exigeAdmin, wrap(async (req, res) => {
    const status = req.query.status === 'utilizada' ? 'utilizada' : 'pendente';
    const { rows } = await db.query(
      `SELECT r.id, r.status, r.earned_at, r.used_at, r.service, c.id AS client_id, c.name, c.phone, c.instagram
       FROM rewards r JOIN clients c ON c.id = r.client_id WHERE r.status = $1
       ORDER BY r.id DESC LIMIT 200`, [status]);
    res.set('Cache-Control', 'no-store').json({
      recompensas: rows.map((r) => ({
        id: r.id, status: r.status, conquistadaEm: iso(r.earned_at), utilizadaEm: iso(r.used_at), servico: r.service,
        clienteId: r.client_id, nome: r.name, whatsapp: r.phone, instagram: r.instagram,
        whatsappLink: waLink(r.phone, status === 'pendente' ? msgTemplates(r.name.split(' ')[0], '').completo : msgTemplates('', '').utilizada),
      })),
    });
  }));

  app.post('/api/admin/recompensas/:id/utilizar', exigeAdmin, wrap(async (req, res) => {
    const servico = String(req.body?.servico ?? '');
    if (!SERVICOS.includes(servico)) throw new HttpError(400, 'Escolha o serviço da recompensa.');
    const rid = Number(req.params.id);
    if (!Number.isInteger(rid)) throw new HttpError(400, 'Recompensa inválida.');
    const r = await db.tx(async (t) => {
      const { rows } = await t.query('SELECT * FROM rewards WHERE id = $1 FOR UPDATE', [rid]);
      const rw = rows[0];
      if (!rw) throw new HttpError(404, 'Recompensa não encontrada.');
      if (rw.status !== 'pendente') throw new HttpError(409, 'Esta recompensa já foi utilizada ou cancelada.');
      const { rows: cr } = await t.query('SELECT * FROM clients WHERE id = $1 FOR UPDATE', [rw.client_id]);
      const c = cr[0];
      await t.query("UPDATE rewards SET status = 'utilizada', used_at = now(), service = $1, admin_user = $2 WHERE id = $3", [servico, req.admin.usuario, rid]);
      await t.query('UPDATE clients SET stamps = 0 WHERE id = $1', [c.id]);
      await t.query("INSERT INTO history (client_id, type, delta, qty_before, qty_after, reason, admin_user) VALUES ($1,'recompensa_utilizada',$2,$3,0,$4,$5)",
        [c.id, -c.stamps, c.stamps, servico, req.admin.usuario]);
      return c;
    });
    res.json({ ok: true, whatsapp: waLink(r.phone, msgTemplates('', '').utilizada) });
  }));

  app.post('/api/admin/clientes/:id/link-acesso', exigeAdmin, wrap(async (req, res) => {
    const { rows } = await db.query('SELECT * FROM clients WHERE id = $1', [String(req.params.id).slice(0, 60)]);
    const c = rows[0];
    if (!c) throw new HttpError(404, 'Cliente não encontrado.');
    const tok = newToken();
    await db.query('INSERT INTO magic_links (token_hash, client_id, expires_at) VALUES ($1,$2,$3)', [sha256(tok), c.id, new Date(Date.now() + 7 * DIA)]);
    await db.query("INSERT INTO history (client_id, type, admin_user) VALUES ($1,'link_acesso',$2)", [c.id, req.admin.usuario]);
    const url = `${baseUrl(req)}/acesso/${tok}`;
    res.json({ ok: true, url, whatsapp: waLink(c.phone, msgTemplates(c.name.split(' ')[0], url).acesso) });
  }));

  // ---------- erros ----------
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Não encontrado.' }));
  app.use((req, res) => res.status(404).type('text').send('Página não encontrada.'));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ erro: err.message });
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') return res.status(400).json({ erro: 'Requisição inválida.' });
    console.error(err);
    res.status(500).json({ erro: 'Erro interno. Tente novamente.' });
  });

  return app;
}
