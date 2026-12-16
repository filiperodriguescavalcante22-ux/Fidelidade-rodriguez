import { createApp } from './src/app.js';
import { db } from './src/db.js';

const port = Number(process.env.PORT) || 3000;

if (process.env.NODE_ENV === 'production') {
  if (!process.env.DATABASE_URL) {
    console.error('ERRO: defina DATABASE_URL (banco de dados online) antes de iniciar em produção.');
    process.exit(1);
  }
  if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 8) {
    console.error('ERRO: defina ADMIN_PASSWORD com pelo menos 8 caracteres.');
    process.exit(1);
  }
}

const app = await createApp();
app.listen(port, () => {
  console.log(`Fidelidade Barbearia Rodriguez rodando na porta ${port} (banco: ${db.kind})`);
});
