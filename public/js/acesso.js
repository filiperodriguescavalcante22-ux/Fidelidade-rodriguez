import { $, api, brand } from './common.js';

$('#brand').append(brand());
$('#abrir').addEventListener('click', async () => {
  const token = location.pathname.split('/').pop();
  $('#erro').textContent = '';
  $('#abrir').disabled = true;
  try {
    await api('/api/acesso', { method: 'POST', body: { token } });
    location.replace('/cartao');
  } catch (e) {
    $('#erro').textContent = e.message;
    $('#abrir').disabled = false;
  }
});
