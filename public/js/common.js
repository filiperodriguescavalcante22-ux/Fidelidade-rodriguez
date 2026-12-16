export const $ = (s, r = document) => r.querySelector(s);

export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

export async function api(url, { method = 'GET', body, csrf } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let r;
  try {
    r = await fetch(url, { method, headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    const e = new Error('Sem conexão. Verifique a internet e tente de novo.');
    e.status = 0;
    throw e;
  }
  let d = null;
  try { d = await r.json(); } catch { /* sem corpo */ }
  if (!r.ok) {
    const e = new Error(d?.erro || 'Algo deu errado. Tente de novo.');
    e.status = r.status;
    throw e;
  }
  return d;
}

export const fmtData = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '');
export function fmtFone(p) {
  const d = String(p || '').replace(/\D/g, '').replace(/^55/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p;
}
export const waLink = (num, texto) => `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
export const instaLink = (u) => `https://instagram.com/${encodeURIComponent(u)}`;

const SCISSORS = '<svg viewBox="0 0 24 24" fill="none" stroke="#0b1f3f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/></svg>';
export const BRAND_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#c9a24b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/></svg>';

export function brand() {
  const b = h('div', { class: 'brand' });
  b.innerHTML = BRAND_ICON;
  b.append(h('span', {}, 'Barbearia Rodriguez'));
  return b;
}

// Desenha o cartão com os 10 espaços. Só anima os carimbos que ainda não estavam preenchidos.
export function renderCard(el, { nome, carimbos, meta = 10 }, { animarDe = 0 } = {}) {
  el.replaceChildren();
  const slots = h('div', { class: 'stamps', role: 'img', 'aria-label': `${carimbos} de ${meta} carimbos` });
  for (let i = 0; i < meta; i++) {
    const on = i < carimbos;
    const s = h('div', { class: 'st' + (on ? ' on' : '') });
    if (on) {
      s.innerHTML = SCISSORS;
      if (i >= animarDe) s.style.setProperty('--i', String(i - animarDe));
      else s.style.animation = 'none';
    }
    slots.append(s);
  }
  const bar = h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i'));
  bar.firstChild.style.width = `${Math.min(100, (carimbos / meta) * 100)}%`;
  el.append(
    h('div', { class: 'fid-top' }, h('span', { class: 't' }, 'Barbearia Rodriguez'), h('span', { class: 'c' }, 'Cartão fidelidade')),
    slots,
    bar,
    h('div', { class: 'fid-bot' },
      h('div', {}, h('div', { class: 'lbl' }, 'Cliente'), h('div', {}, nome)),
      h('div', { class: 'right' }, h('div', { class: 'big' }, `${Math.min(carimbos, meta)}/${meta}`)))
  );
}

export const TIPO_HIST = {
  cadastro: 'Cartão criado',
  carimbo: 'Carimbo conquistado',
  remocao: 'Ajuste de carimbo',
  recompensa_gerada: 'Recompensa conquistada',
  recompensa_utilizada: 'Recompensa utilizada',
  link_acesso: 'Link de acesso gerado',
};
