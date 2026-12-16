import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const newToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// Código curto do QR individual (sem caracteres parecidos: 0/O, 1/I)
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newPublicCode(len = 10) {
  const b = crypto.randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALFABETO[b[i] % ALFABETO.length];
  return s;
}

export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Telefone brasileiro: guarda sempre como 55 + DDD + número
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  if (d.length === 11 && d[2] !== '9') return null;
  return '55' + d;
}

export function cleanName(input) {
  const n = String(input ?? '').replace(/\s+/g, ' ').trim();
  if (n.length < 5 || n.length > 80) return null;
  if (n.split(' ').length < 2) return null;
  if (!/^[\p{L}][\p{L}\p{M}' .-]*$/u.test(n)) return null;
  return n;
}

export function cleanInsta(input) {
  const s = String(input ?? '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/$/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) return null;
  return s.toLowerCase();
}

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try {
        out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        /* ignora cookie inválido */
      }
    }
  }
  return out;
}

export function setCookie(req, res, name, value, { maxAgeSec, sameSite = 'Lax' }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', `SameSite=${sameSite}`, `Max-Age=${maxAgeSec}`];
  if (req.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCookie(req, res, name, sameSite = 'Lax') {
  setCookie(req, res, name, '', { maxAgeSec: 0, sameSite });
}

// Limitador simples em memória (por chave)
export function makeLimiter(max, windowMs) {
  const hits = new Map();
  return {
    check(key) {
      const now = Date.now();
      const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
      hits.set(key, arr);
      return arr.length < max;
    },
    hit(key) {
      const arr = hits.get(key) || [];
      arr.push(Date.now());
      hits.set(key, arr);
    },
    reset(key) {
      hits.delete(key);
    },
  };
}

export const waLink = (phoneE164, text) => `https://wa.me/${phoneE164}?text=${encodeURIComponent(text)}`;
