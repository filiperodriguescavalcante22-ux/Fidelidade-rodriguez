import { $, h, api, brand, renderCard, fmtData, fmtFone, waLink, instaLink, TIPO_HIST } from './common.js';

let csrf = null;
let conf = null;
let sess = null;
const A = (url, opts = {}) => api(url, { ...opts, csrf });

const ICONS = {
  inicio: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14c2.2.6 3.5 2.6 3.5 6"/>',
  carimbar: '<path d="M5 13l4 4L19 7"/>',
  recompensas: '<rect x="3" y="8" width="18" height="13" rx="1"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-3-5 0M12 8c2-4 6-3 5 0"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3M21 14v3M14 21h3M21 21h0"/>',
  config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
const NAV = [['inicio', 'Início'], ['clientes', 'Clientes'], ['carimbar', 'Carimbar'], ['recompensas', 'Recompensas'], ['qr', 'QR Code'], ['config', 'Config.']];

function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.7');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}

// ---------- janelas ----------
function sheet(...kids) {
  const ov = h('div', { class: 'ov', onclick: (e) => { if (e.target === ov) fechar(); } }, h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, kids));
  $('#camada').replaceChildren(ov);
  document.body.classList.add('noscroll');
  const f = ov.querySelector('input,textarea,select');
  if (f) f.focus();
  return ov;
}
function fechar() {
  $('#camada').replaceChildren();
  document.body.classList.remove('noscroll');
  if (stopScan) stopScan();
}
const erroP = () => h('p', { class: 'err', role: 'alert' });
const linkExt = (cls, href, txt) => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, txt);

// ---------- login ----------
function mostrarLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#usuario').focus();
}
async function mostrarApp() {
  sess = await api('/api/admin/sessao');
  csrf = sess.csrf;
  $('#quem').textContent = sess.usuario;
  $('#login').hidden = true;
  $('#app').hidden = false;
  rota();
}
$('#form-login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('#erro-login').textContent = '';
  $('#entrar').disabled = true;
  try {
    const r = await api('/api/admin/login', { method: 'POST', body: { usuario: $('#usuario').value, senha: $('#senha').value } });
    csrf = r.csrf;
    $('#senha').value = '';
    await mostrarApp();
  } catch (e) {
    $('#erro-login').textContent = e.message;
  } finally {
    $('#entrar').disabled = false;
  }
});

// ---------- rotas ----------
const view = $('#view');
function rota() {
  const [nome, arg] = (location.hash.slice(1) || 'inicio').split('/');
  const base = ['inicio', 'clientes', 'carimbar', 'recompensas', 'qr', 'config'].includes(nome) ? nome : nome === 'cliente' ? 'clientes' : 'inicio';
  desenharNav(base);
  fechar();
  view.replaceChildren(h('div', { class: 'spin' }, 'Carregando...'));
  window.scrollTo(0, 0);
  const tela = { inicio: vInicio, clientes: vClientes, cliente: vCliente, carimbar: vCarimbar, recompensas: vRecompensas, qr: vQr, config: vConfig }[nome] || vInicio;
  Promise.resolve(tela(arg)).catch(tratar);
}
function tratar(e) {
  if (e.status === 401) { mostrarLogin(); return; }
  view.replaceChildren(h('p', { class: 'err' }, e.message), h('button', { class: 'btn ghost mt', onclick: rota }, 'Tentar de novo'));
}
function desenharNav(ativo) {
  const nav = $('#nav');
  nav.replaceChildren(...NAV.map(([k, t]) => {
    const b = h('button', { type: 'button', 'aria-current': k === ativo ? 'page' : false, onclick: () => { if (location.hash === '#' + k) rota(); else location.hash = k; } }, icon(k), h('span', {}, t));
    return b;
  }));
}
window.addEventListener('hashchange', () => { if (!$('#app').hidden) rota(); });

// ---------- início ----------
async function vInicio() {
  const d = await A('/api/admin/dashboard');
  const st = (n, t) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, t));
  view.replaceChildren(
    h('h1', { class: 'h2' }, 'Início'),
    h('div', { class: 'grid' },
      st(d.totalClientes, 'Clientes cadastrados'),
      st(d.emAndamento, 'Cartões em andamento'),
      st(d.completaram, 'Completaram 10 carimbos'),
      st(d.pendentes, 'Recompensas pendentes'),
      st(d.utilizadas, 'Recompensas utilizadas')),
    h('button', { class: 'btn mt2', onclick: () => { location.hash = 'carimbar'; } }, '+ Adicionar carimbo'));
}

// ---------- clientes ----------
function itemCliente(c, onclick) {
  return h('button', { class: 'item', type: 'button', onclick },
    h('div', {}, h('div', { class: 'n' }, c.nome), h('div', { class: 'mute small' }, `${fmtFone(c.whatsapp)} · @${c.instagram}`)),
    h('span', { class: 'pill' + (c.carimbos >= 10 ? ' g' : '') }, `${c.carimbos}/10`));
}
async function listaBusca(box, q, onPick) {
  const d = await A('/api/admin/clientes?q=' + encodeURIComponent(q));
  box.replaceChildren();
  if (!d.clientes.length) box.append(h('p', { class: 'mute center' }, q ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado ainda.'));
  for (const c of d.clientes) box.append(itemCliente(c, () => onPick(c)));
}
function campoBusca(box, onPick, ph = 'Buscar por nome, WhatsApp ou Instagram') {
  let t = null;
  const inp = h('input', { type: 'search', placeholder: ph, 'aria-label': 'Buscar cliente', autocomplete: 'off',
    oninput: () => { clearTimeout(t); t = setTimeout(() => listaBusca(box, inp.value, onPick).catch(tratar), 300); } });
  listaBusca(box, '', onPick).catch(tratar);
  return inp;
}
function vClientes() {
  const box = h('div', { class: 'mt' });
  const inp = campoBusca(box, (c) => { location.hash = 'cliente/' + c.id; });
  view.replaceChildren(h('h1', { class: 'h2' }, 'Clientes'), inp, box);
}

async function vCliente(id) {
  const c = await A('/api/admin/clientes/' + encodeURIComponent(id));
  const fid = h('section', { class: 'fid' });
  renderCard(fid, { nome: c.nome, carimbos: c.carimbos });
  const rec = c.recompensas.find((r) => r.status === 'pendente');
  const hist = h('ul', { class: 'hist' });
  for (const i of c.historico) {
    let t = i.tipo === 'carimbo' ? `Carimbo ${i.antes}→${i.depois}` : i.tipo === 'remocao' ? `Carimbo removido ${i.antes}→${i.depois}` : (TIPO_HIST[i.tipo] || i.tipo);
    if (i.motivo) t += ` · ${i.motivo}`;
    if (i.valor != null) t += ` · R$ ${i.valor.toFixed(2).replace('.', ',')}`;
    hist.append(h('li', {}, h('span', {}, t, i.admin ? h('span', { class: 'mute small' }, ` (${i.admin})`) : null), h('span', { class: 'd' }, fmtData(i.em))));
  }
  view.replaceChildren(
    h('button', { class: 'back', onclick: () => { location.hash = 'clientes'; } }, '‹ Clientes'),
    h('h1', { class: 'h2' }, c.nome),
    h('p', { class: 'mute' }, fmtFone(c.whatsapp), ' · ', linkExt('', instaLink(c.instagram), '@' + c.instagram)),
    h('div', { class: 'mt' }, fid),
    h('div', { class: 'stack mt' },
      rec
        ? h('button', { class: 'btn', onclick: () => { location.hash = 'recompensas'; } }, 'Recompensa pendente: confirmar uso')
        : h('button', { class: 'btn', onclick: () => confirmarCarimbo(c, () => rota()) }, '+ ADICIONAR CARIMBO'),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', disabled: c.carimbos <= 0, onclick: () => removerCarimbo(c) }, 'Remover carimbo'),
        h('button', { class: 'btn ghost', onclick: () => qrIndividual(c) }, 'QR individual'),
        h('button', { class: 'btn ghost', onclick: () => linkAcesso(c) }, 'Link de acesso')),
      h('div', { class: 'panel' },
        h('h2', { class: 'title' }, 'Mensagens por WhatsApp'),
        h('div', { class: 'row mt' },
          linkExt('btn ghost sm', c.whatsappLinks.cadastro, 'Cadastro'),
          linkExt('btn ghost sm', c.whatsappLinks.carimbo, 'Novo carimbo'),
          linkExt('btn ghost sm', c.whatsappLinks.completo, '10 carimbos'),
          linkExt('btn ghost sm', c.whatsappLinks.utilizada, 'Recompensa usada'))),
      h('div', { class: 'panel' }, h('h2', { class: 'title' }, 'Histórico'), hist)));
}

// ---------- carimbar / remover ----------
function confirmarCarimbo(c, depois) {
  if (c.carimbos >= 10) {
    sheet(h('h2', { class: 'title' }, 'Cartão completo'), h('p', { class: 'mute' }, `${c.nome} já tem 10 carimbos. Confirme o uso da recompensa na aba Recompensas antes de carimbar de novo.`),
      h('button', { class: 'btn', onclick: () => { fechar(); location.hash = 'recompensas'; } }, 'Ir para Recompensas'), h('button', { class: 'btn ghost', onclick: fechar }, 'Fechar'));
    return;
  }
  const valor = h('input', { id: 'valor', inputmode: 'decimal', placeholder: `Ex.: ${conf.valorMinimo},00`, autocomplete: 'off' });
  const erro = erroP();
  const ok = h('button', { class: 'btn', type: 'button' }, 'Confirmar carimbo');
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    erro.textContent = '';
    try {
      const r = await A(`/api/admin/clientes/${c.id}/carimbo`, { method: 'POST', body: { antes: c.carimbos, valor: valor.value } });
      sheet(h('h2', { class: 'title' }, r.completou ? 'Cartão completo!' : 'Carimbo adicionado'),
        h('p', { class: 'mute' }, `${c.nome} agora tem ${r.carimbos}/10.`),
        linkExt('btn', r.whatsapp, 'Avisar no WhatsApp'),
        h('button', { class: 'btn ghost', onclick: () => { fechar(); depois(); } }, 'Concluir'));
    } catch (e) {
      erro.textContent = e.message;
      ok.disabled = false;
      if (e.status === 401) mostrarLogin();
    }
  });
  sheet(h('h2', { class: 'title' }, 'Confirmar carimbo'),
    h('p', {}, c.nome),
    h('div', { class: 'cmp' }, h('div', {}, h('b', {}, `${c.carimbos}`), h('span', {}, 'Atual')), h('b', {}, '→'), h('div', {}, h('b', {}, `${c.carimbos + 1}`), h('span', {}, 'Depois'))),
    h('label', { for: 'valor' }, `Valor do serviço em R$ (opcional, mínimo ${conf.valorMinimo})`, valor),
    erro, ok, h('button', { class: 'btn ghost', onclick: fechar }, 'Cancelar'));
}
function removerCarimbo(c) {
  const motivo = h('textarea', { id: 'motivo', placeholder: 'Ex.: carimbo lançado no cliente errado' });
  const erro = erroP();
  const ok = h('button', { class: 'btn', type: 'button' }, 'Remover carimbo');
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    erro.textContent = '';
    try {
      await A(`/api/admin/clientes/${c.id}/remover-carimbo`, { method: 'POST', body: { antes: c.carimbos, motivo: motivo.value } });
      fechar();
      rota();
    } catch (e) { erro.textContent = e.message; ok.disabled = false; }
  });
  sheet(h('h2', { class: 'title' }, 'Remover carimbo'), h('p', {}, c.nome),
    h('div', { class: 'cmp' }, h('div', {}, h('b', {}, `${c.carimbos}`), h('span', {}, 'Atual')), h('b', {}, '→'), h('div', {}, h('b', {}, `${c.carimbos - 1}`), h('span', {}, 'Depois'))),
    h('label', { for: 'motivo' }, 'Motivo da correção (obrigatório)', motivo), erro, ok, h('button', { class: 'btn ghost', onclick: fechar }, 'Cancelar'));
}
function qrIndividual(c) {
  sheet(h('h2', { class: 'title' }, 'QR individual'), h('p', { class: 'mute small' }, `${c.nome}. O código só localiza o cartão no painel. Quem carimba é você.`),
    h('div', { class: 'qrbox' }, h('img', { src: `/api/admin/clientes/${c.id}/qr.svg`, alt: 'QR individual do cliente', width: '280', height: '280' })),
    h('button', { class: 'btn ghost', onclick: fechar }, 'Fechar'));
}
async function linkAcesso(c) {
  const r = await A(`/api/admin/clientes/${c.id}/link-acesso`, { method: 'POST', body: {} });
  sheet(h('h2', { class: 'title' }, 'Link de acesso'),
    h('p', { class: 'mute small' }, 'Vale por 7 dias e abre o cartão uma única vez, em um novo aparelho.'),
    h('input', { value: r.url, readonly: '', 'aria-label': 'Link de acesso' }),
    linkExt('btn', r.whatsapp, 'Enviar por WhatsApp'), h('button', { class: 'btn ghost', onclick: fechar }, 'Fechar'));
}

// ---------- carimbar (busca ou QR) ----------
let stopScan = null;
function extrairCodigo(raw) {
  const m = String(raw).match(/\/a\/([A-Za-z0-9]{6,20})/);
  if (m) return m[1].toUpperCase();
  return /^[A-Za-z0-9]{10}$/.test(raw) ? raw.toUpperCase() : null;
}
async function escanear(onCode) {
  const video = h('video', { class: 'video', playsinline: '', muted: '', autoplay: '' });
  video.muted = true;
  const msg = h('p', { class: 'mute small center' }, 'Aponte a câmera para o QR code do cliente.');
  sheet(h('h2', { class: 'title' }, 'Escanear QR do cliente'), video, msg, h('button', { class: 'btn ghost', onclick: fechar }, 'Cancelar'));
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  } catch {
    msg.textContent = 'Não consegui abrir a câmera. Libere a permissão da câmera no navegador ou busque o cliente pelo nome.';
    msg.className = 'err center';
    return;
  }
  video.srcObject = stream;
  try { await video.play(); } catch { /* segue */ }
  let ativo = true;
  stopScan = () => { ativo = false; stream.getTracks().forEach((t) => t.stop()); stopScan = null; };
  const det = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const loop = async () => {
    if (!ativo) return;
    try {
      let raw = null;
      if (det) {
        const r = await det.detect(video);
        raw = r[0]?.rawValue || null;
      } else if (video.videoWidth) {
        const esc = Math.min(1, 640 / video.videoWidth);
        cv.width = Math.round(video.videoWidth * esc);
        cv.height = Math.round(video.videoHeight * esc);
        ctx.drawImage(video, 0, 0, cv.width, cv.height);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        raw = window.jsQR(img.data, img.width, img.height)?.data || null;
      }
      const code = raw && extrairCodigo(raw);
      if (code) { fechar(); onCode(code); return; }
    } catch { /* tenta no próximo quadro */ }
    setTimeout(loop, 180);
  };
  loop();
}
function painelCliente(c) {
  const fid = h('section', { class: 'fid' });
  renderCard(fid, { nome: c.nome, carimbos: c.carimbos });
  return h('div', { class: 'stack mt' }, fid,
    c.carimbos >= 10
      ? h('button', { class: 'btn', onclick: () => { location.hash = 'recompensas'; } }, 'Cartão completo: ir para Recompensas')
      : h('button', { class: 'btn', onclick: () => confirmarCarimbo(c, () => { if (location.hash === '#carimbar') rota(); else location.hash = 'carimbar'; }) }, '+ ADICIONAR CARIMBO'),
    h('button', { class: 'btn ghost', onclick: () => { location.hash = 'cliente/' + c.id; } }, 'Abrir ficha do cliente'));
}
async function vCarimbar(code) {
  const topo = h('div', {});
  const box = h('div', { class: 'mt' });
  const sel = h('div', {});
  const escolher = (c) => { sel.replaceChildren(painelCliente(c)); box.hidden = true; window.scrollTo(0, 0); };
  const inp = campoBusca(box, escolher, 'Buscar cliente pelo nome ou WhatsApp');
  topo.append(inp, h('button', { class: 'btn gold mt', onclick: () => escanear((cd) => { location.hash = 'carimbar/' + cd; }) }, 'Escanear QR do cliente'));
  view.replaceChildren(h('h1', { class: 'h2' }, 'Carimbar'), topo, sel, box);
  if (code) {
    try {
      const c = await A('/api/admin/codigo/' + encodeURIComponent(code));
      escolher(c);
    } catch (e) {
      if (e.status === 401) throw e;
      sel.replaceChildren(h('p', { class: 'err mt' }, e.message));
    }
  }
}

// ---------- recompensas ----------
async function vRecompensas() {
  let aba = 'pendente';
  const lista = h('div', {});
  const tabs = h('div', { class: 'tabs' });
  async function carregar() {
    tabs.replaceChildren(
      h('button', { type: 'button', 'aria-pressed': String(aba === 'pendente'), onclick: () => { aba = 'pendente'; carregar(); } }, 'Pendentes'),
      h('button', { type: 'button', 'aria-pressed': String(aba === 'utilizada'), onclick: () => { aba = 'utilizada'; carregar(); } }, 'Utilizadas'));
    const d = await A('/api/admin/recompensas?status=' + aba).catch((e) => { tratar(e); return null; });
    if (!d) return;
    lista.replaceChildren();
    if (!d.recompensas.length) lista.append(h('div', { class: 'panel center mute' }, aba === 'pendente' ? 'Nenhuma recompensa pendente.' : 'Nenhuma recompensa utilizada ainda.'));
    for (const r of d.recompensas) {
      lista.append(h('div', { class: 'panel' },
        h('div', { class: 'n' }, r.nome),
        h('div', { class: 'mute small' }, `${fmtFone(r.whatsapp)} · @${r.instagram}`),
        h('div', { class: 'mute small' }, aba === 'pendente' ? `Conquistada em ${fmtData(r.conquistadaEm)}` : `${r.servico} · usada em ${fmtData(r.utilizadaEm)}`),
        h('div', { class: 'row mt' },
          aba === 'pendente' ? h('button', { class: 'btn sm', onclick: () => usarRecompensa(r, carregar) }, 'Confirmar recompensa utilizada') : null,
          linkExt('btn ghost sm', r.whatsappLink, 'WhatsApp'))));
    }
  }
  view.replaceChildren(h('h1', { class: 'h2' }, 'Recompensas'), tabs, lista);
  await carregar();
}
function usarRecompensa(r, depois) {
  const sel = h('select', { id: 'srv' }, conf.servicos.map((s) => h('option', { value: s }, s)));
  const erro = erroP();
  const ok = h('button', { class: 'btn', type: 'button' }, 'Confirmar uso');
  ok.addEventListener('click', async () => {
    ok.disabled = true;
    try {
      const x = await A(`/api/admin/recompensas/${r.id}/utilizar`, { method: 'POST', body: { servico: sel.value } });
      sheet(h('h2', { class: 'title' }, 'Recompensa registrada'), h('p', { class: 'mute' }, `${r.nome} resgatou ${sel.value}. O cartão voltou a 0/10.`),
        linkExt('btn', x.whatsapp, 'Agradecer no WhatsApp'), h('button', { class: 'btn ghost', onclick: () => { fechar(); depois(); } }, 'Concluir'));
    } catch (e) { erro.textContent = e.message; ok.disabled = false; }
  });
  sheet(h('h2', { class: 'title' }, 'Confirmar recompensa'), h('p', {}, r.nome),
    h('p', { class: 'mute small' }, 'Ao confirmar, a recompensa fica registrada como utilizada e o cartão recomeça em 0/10. Isso não pode ser desfeito.'),
    h('label', { for: 'srv' }, 'Serviço escolhido', sel), erro, ok, h('button', { class: 'btn ghost', onclick: fechar }, 'Cancelar'));
}

// ---------- QR oficial ----------
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nome });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function cartaz() {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = '/qr-oficial.png?t=' + Date.now(); });
  const W = 1200, H = 1700;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  x.fillStyle = '#0b1f3f'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#c9a24b'; x.lineWidth = 3; x.strokeRect(50, 50, W - 100, H - 100);
  x.fillStyle = '#ffffff'; x.textAlign = 'center';
  x.font = '600 64px Georgia, serif'; x.fillText('BARBEARIA RODRIGUEZ', W / 2, 230);
  x.fillStyle = '#c9a24b'; x.fillRect(W / 2 - 90, 275, 180, 3);
  x.fillStyle = '#ffffff'; x.font = '400 44px Georgia, serif'; x.fillText('CARTÃO FIDELIDADE DIGITAL', W / 2, 360);
  const q = 800, qx = (W - q) / 2, qy = 430;
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect(qx - 40, qy - 40, q + 80, q + 80, 28); x.fill();
  x.drawImage(img, qx, qy, q, q);
  x.fillStyle = '#ffffff'; x.font = 'italic 46px Georgia, serif'; x.fillText('Seu cuidado merece ser recompensado.', W / 2, 1400);
  x.fillStyle = '#b4c2dc'; x.font = '34px system-ui, sans-serif'; x.fillText('Aponte a câmera do celular e acesse seu cartão', W / 2, 1480);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}
async function vQr() {
  const erro = erroP();
  view.replaceChildren(
    h('h1', { class: 'h2' }, 'QR Code oficial'),
    h('p', { class: 'mute' }, 'Leva o cliente ao cadastro e ao cartão. Imprima e deixe no balcão.'),
    h('div', { class: 'qrbox mt' }, h('img', { src: '/qr-oficial.png?t=' + Date.now(), alt: 'QR Code oficial da barbearia', width: '280', height: '280' })),
    h('p', { class: 'mute small center mt' }, `Aponta para: ${sess.baseUrl}/entrar`),
    h('p', { class: sess.baseUrlConfigurada ? 'mute small center' : 'err small', hidden: sess.baseUrlConfigurada }, 'Atenção: o servidor ainda não tem BASE_URL definido. Defina com o endereço final do site antes de imprimir, para o QR ser permanente.'),
    h('div', { class: 'stack mt' },
      h('button', { class: 'btn', onclick: async () => { try { baixar(await cartaz(), 'cartaz-qr-barbearia-rodriguez.png'); } catch { erro.textContent = 'Não consegui gerar o cartaz.'; } } }, 'Baixar cartaz para imprimir (PNG)'),
      h('button', { class: 'btn ghost', onclick: async () => { try { const r = await fetch('/qr-oficial.png'); baixar(await r.blob(), 'qr-oficial-barbearia-rodriguez.png'); } catch { erro.textContent = 'Não consegui baixar.'; } } }, 'Baixar só o QR Code (PNG)'),
      erro));
}

// ---------- configurações ----------
async function vConfig() {
  const c = conf.contatos;
  view.replaceChildren(
    h('h1', { class: 'h2' }, 'Configurações'),
    h('div', { class: 'panel stack' },
      h('h2', { class: 'title' }, 'Contatos oficiais'),
      linkExt('btn ghost', waLink(c.whatsapp, 'Olá!'), `WhatsApp ${c.whatsappTexto}`),
      linkExt('btn ghost', instaLink(c.instaComercial), `Instagram comercial @${c.instaComercial}`),
      linkExt('btn ghost', instaLink(c.instaPessoal), `Instagram pessoal @${c.instaPessoal}`)),
    h('div', { class: 'panel' },
      h('h2', { class: 'title' }, 'Regras do programa'),
      h('p', { class: 'mute' }, `10 carimbos completam o cartão. Serviços a partir de R$ ${conf.valorMinimo} contam. Só o administrador adiciona ou remove carimbos. Serviços da recompensa: ${conf.servicos.join(', ')}.`)),
    h('div', { class: 'panel stack' },
      h('h2', { class: 'title' }, 'Segurança'),
      h('button', { class: 'btn ghost', onclick: async () => { await A('/api/admin/encerrar-outras-sessoes', { method: 'POST', body: {} }); sheet(h('p', {}, 'Outras sessões encerradas.'), h('button', { class: 'btn', onclick: fechar }, 'Ok')); } }, 'Encerrar outras sessões'),
      h('button', { class: 'btn', onclick: async () => { try { await A('/api/admin/logout', { method: 'POST', body: {} }); } catch { /* segue */ } csrf = null; mostrarLogin(); } }, 'Sair')));
}

// ---------- início do app ----------
$('#brand-login').append(brand());
$('#brand-app').append(brand());
(async () => {
  try { conf = await api('/api/config'); } catch { /* tenta de novo no login */ }
  try {
    if (!conf) conf = await api('/api/config');
    await mostrarApp();
  } catch (e) {
    mostrarLogin();
  }
})();
