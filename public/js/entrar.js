import { $, api, brand } from './common.js';

$('#brand').append(brand());
const sec = { inicio: $('#inicio'), cadastro: $('#cadastro'), recuperar: $('#recuperar') };
const mostrar = (k) => { for (const [n, el] of Object.entries(sec)) el.hidden = n !== k; };

let config = null;
api('/api/config').then((c) => { config = c; }).catch(() => {});

$('#acessar').addEventListener('click', async () => {
  const btn = $('#acessar');
  btn.disabled = true;
  $('#msg-inicio').textContent = '';
  try {
    await api('/api/me');
    location.href = '/cartao';
  } catch (e) {
    if (e.status === 401) mostrar('cadastro');
    else $('#msg-inicio').textContent = e.message;
  } finally {
    btn.disabled = false;
  }
});

$('#ja-tenho').addEventListener('click', (ev) => {
  ev.preventDefault();
  const num = config?.contatos?.whatsapp || '5599984365952';
  $('#wa-recuperar').href = `https://wa.me/${num}?text=${encodeURIComponent('Olá! Já tenho cadastro no cartão fidelidade e preciso de um novo link de acesso.')}`;
  mostrar('recuperar');
});
$('#voltar').addEventListener('click', () => mostrar('cadastro'));

$('#cadastro').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const erro = $('#erro');
  erro.textContent = '';
  const btn = $('#criar');
  btn.disabled = true;
  try {
    await api('/api/cadastro', {
      method: 'POST',
      body: { nome: $('#nome').value, whatsapp: $('#whatsapp').value, instagram: $('#instagram').value },
    });
    try { sessionStorage.setItem('novoCadastro', '1'); } catch { /* ignora */ }
    location.href = '/cartao';
  } catch (e) {
    erro.textContent = e.message;
    if (e.status === 409) $('#ja-tenho').focus();
  } finally {
    btn.disabled = false;
  }
});
