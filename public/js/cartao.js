import { $, h, api, brand, renderCard, fmtData, waLink, instaLink, TIPO_HIST } from './common.js';

$('#brand').append(brand());
let ultimo = null;
let primeiraVez = true;

function textoHist(i) {
  if (i.tipo === 'carimbo') return `Carimbo conquistado (${i.depois}/10)`;
  if (i.tipo === 'remocao') return `Ajuste de carimbo (${i.depois}/10)`;
  return TIPO_HIST[i.tipo] || i.tipo;
}

function desenhar(d) {
  $('#carregando').hidden = true;
  $('#conteudo').hidden = false;
  const pend = d.recompensa?.status === 'pendente';
  const usada = d.recompensa?.status === 'utilizada';
  const novo = (() => { try { return sessionStorage.getItem('novoCadastro') === '1'; } catch { return false; } })();

  const bv = $('#boasvindas');
  bv.hidden = !novo;
  if (novo) {
    $('#bv-titulo').textContent = `Bem-vindo, ${d.primeiroNome}!`;
    $('#bv-wa').href = waLink(d.contatos.whatsapp, d.mensagemBoasVindas);
  }
  $('#premio').hidden = !pend;
  $('#usada').hidden = !(usada && d.carimbos < d.meta && d.recompensa.utilizadaEm);
  if (usada) $('#usada-txt').textContent = `Você resgatou ${d.recompensa.servico || 'sua recompensa'} em ${fmtData(d.recompensa.utilizadaEm)}. Um novo cartão já está valendo.`;

  const antes = ultimo ? ultimo.carimbos : 0;
  const mudou = !ultimo || ultimo.carimbos !== d.carimbos;
  if (mudou) renderCard($('#cartao'), { nome: d.nome, carimbos: d.carimbos, meta: d.meta }, { animarDe: primeiraVez ? 0 : Math.min(antes, d.carimbos) });
  primeiraVez = false;
  $('#status').textContent = pend ? 'Cartão completo: 10/10 carimbos.' : `${d.carimbos} de ${d.meta} carimbos. Faltam ${d.faltam}.`;

  const ul = $('#hist');
  ul.replaceChildren();
  if (!d.historico.length) ul.append(h('li', {}, 'Nenhum registro ainda.'));
  for (const i of d.historico) ul.append(h('li', {}, h('span', {}, textoHist(i)), h('span', { class: 'd' }, fmtData(i.em))));

  $('#c-wa').href = waLink(d.contatos.whatsapp, `Olá! Sou ${d.nome}, cliente do cartão fidelidade.`);
  $('#c-ig1').href = instaLink(d.contatos.instaComercial);
  $('#c-ig2').href = instaLink(d.contatos.instaPessoal);
  ultimo = d;
}

async function carregar() {
  try {
    const d = await api('/api/me');
    $('#erro').textContent = '';
    desenhar(d);
  } catch (e) {
    if (e.status === 401) { location.replace('/entrar'); return; }
    $('#erro').textContent = e.message;
  }
}

$('#ver-qr').addEventListener('click', () => {
  const box = $('#qrbox');
  box.hidden = !box.hidden;
  if (!box.hidden) $('#qr-img').src = '/api/me/qr.svg?t=' + Date.now();
  $('#ver-qr').textContent = box.hidden ? 'Mostrar meu código' : 'Esconder meu código';
});
$('#sair').addEventListener('click', async () => {
  try { await api('/api/sair', { method: 'POST', body: {} }); } catch { /* segue */ }
  try { sessionStorage.removeItem('novoCadastro'); } catch { /* ignora */ }
  location.replace('/entrar');
});

carregar();
setInterval(() => { if (!document.hidden) carregar(); }, 12000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(); });
