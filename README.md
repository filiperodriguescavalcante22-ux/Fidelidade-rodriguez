# Cartão Fidelidade Digital · Barbearia Rodriguez

Sistema real com banco de dados PostgreSQL, cadastro de clientes, login do proprietário, painel administrativo, QR Codes e mensagens por WhatsApp.

## O que o sistema faz

**Cliente** (abre pelo QR Code oficial, `/entrar`)
- Cadastra nome completo, WhatsApp e Instagram uma única vez.
- Volta ao cartão sem cadastrar de novo (sessão segura no aparelho).
- Vê o cartão com 10 carimbos animados, quantos faltam, histórico e situação da recompensa.
- Em outro celular, entra por um link de uso único enviado pelo barbeiro.
- Só vê os próprios dados e não consegue criar nem alterar carimbos.

**Proprietário** (`/admin`, protegido por usuário e senha)
Início, Clientes, Carimbar, Recompensas, QR Code e Configurações, tudo pelo celular.
- Carimbar por busca ou escaneando o QR individual do cliente pela câmera.
- Confirmação antes de carimbar (nome, quantidade atual e depois). Data, hora e responsável ficam registrados.
- Remover carimbo exige motivo. Recompensa registrada uma vez só, sem uso duplicado.
- QR oficial em PNG, com cartaz azul-marinho e branco para imprimir.
- Mensagens de WhatsApp prontas (cadastro, novo carimbo, 10 carimbos, recompensa utilizada, link de acesso).

## Segurança

- Senha do administrador fica só nas variáveis do servidor, nunca no código.
- Sessões guardadas no banco (só o hash do token), cookies HttpOnly e Secure.
- Proteção CSRF em todas as operações do administrador e cookie SameSite.
- Todas as regras validadas no servidor (limite de 10 carimbos, valor mínimo de R$ 20, quantidade confirmada, motivo obrigatório).
- Telefone único (sem cadastro duplicado). Consultas SQL parametrizadas.
- Limite de tentativas de login e de cadastro, cabeçalhos de segurança e CSP.
- Escanear o QR individual apenas abre o cliente no painel. Nunca carimba sozinho.

## Publicar no Netlify passo a passo (sem custo para começar)

As telas são HTML puro e o servidor roda como função do Netlify. Os dados ficam num banco PostgreSQL online. Você vai usar 3 serviços grátis: **GitHub** (guarda o código), **Neon** (banco de dados) e **Netlify** (coloca o site no ar). Faça uma vez, de preferência num computador.

> Importante: arrastar só o `index.html` no "Netlify Drop" **não serve** para este sistema, porque o Drop publica apenas páginas, sem a função do servidor e sem banco. Por isso o caminho é pelo GitHub.

### 1. GitHub
1. Crie uma conta em github.com e um repositório novo chamado `fidelidade-rodriguez` (privado).
2. Extraia o .zip deste projeto e envie todos os arquivos para o repositório (**Add file > Upload files**). Não envie a pasta `node_modules`.

### 2. Banco de dados (Neon)
1. Crie uma conta em neon.tech e um projeto novo (região mais próxima, por exemplo São Paulo).
2. Copie a **connection string** com a opção de conexão em pool (o endereço tem `-pooler`). Ela começa com `postgresql://` e será o `DATABASE_URL`.
3. As tabelas são criadas sozinhas no primeiro acesso.

### 3. Site no ar (Netlify)
1. Crie uma conta em netlify.com e escolha **Add new site > Import an existing project > GitHub**, selecionando o repositório. O arquivo `netlify.toml` já traz as configurações. Deixe o comando de build vazio e confirme o diretório de publicação `public`.
2. Antes de publicar, abra **Site configuration > Environment variables** e adicione:

| Variável | Valor |
|---|---|
| `DATABASE_URL` | a connection string do Neon |
| `ADMIN_USER` | o usuário que você quiser (ex.: `filipe`) |
| `ADMIN_PASSWORD` | uma senha forte, com 12 caracteres ou mais |
| `BASE_URL` | o endereço final do site, sem `/` no fim (veja o passo 4) |

3. Clique em **Deploy**. O Netlify gera um endereço como `https://nome-aleatorio.netlify.app`. Você pode trocar o nome em **Site configuration > Change site name**.
4. Com o endereço definitivo, atualize `BASE_URL` e faça **Deploys > Trigger deploy** de novo.

### 4. Imprimir o QR Code
1. Abra `SEU-ENDERECO/admin` no celular e entre.
2. Vá em **QR Code**, confira o endereço mostrado e baixe o cartaz para imprimir.
3. O QR aponta para `BASE_URL/entrar`. Para ele ser **permanente**, use sempre o mesmo endereço. O ideal é ter um domínio próprio (ex.: `cartao.barbeariarodriguez.com.br`), configurado em **Domain management** no Netlify, **antes** de imprimir.

### Observações importantes
- A câmera para escanear o QR do cliente só funciona em HTTPS (o Netlify já fornece).
- O limite de tentativas de login vale por instância do servidor. A senha forte é a principal proteção.
- Para trocar a senha de administrador, altere `ADMIN_PASSWORD` no Netlify e faça um novo deploy.

### Alternativa: Render
Também funciona no Render (**New > Web Service**, Build `npm install`, Start `npm start`), com as mesmas variáveis mais `NODE_ENV=production`.

## Rodar no seu computador (opcional)

```
npm install
ADMIN_PASSWORD=uma-senha-forte npm start
```
Abre em http://localhost:3000 (usa um banco local em `data/`, apenas para testes).

## Testes automáticos

```
npm test
```
Cobrem cadastro, duplicidade, acesso, QR oficial, QR individual, carimbo pelo administrador, bloqueio do cliente, segunda tela, 10 carimbos, resgate, histórico, CSRF, limite de login e persistência após reiniciar.

## WhatsApp: hoje e depois

Hoje as mensagens abrem o WhatsApp oficial (+55 99 98436-5952 para os clientes, e o número do cliente para o barbeiro) com o texto pronto. O envio é feito por você, com um toque. Nada é enviado sozinho.

Para automação real no futuro, use a **WhatsApp Business Cloud API** (Meta). Os textos ficam todos na função `msgTemplates` em `src/app.js`, e os pontos onde enviar são os que já devolvem o link `whatsapp` (carimbo, 10 carimbos, recompensa utilizada). A API exige conta Meta Business, número verificado e modelos de mensagem aprovados.

## Estrutura

- `netlify/functions/app.mjs` e `netlify.toml`: servidor no Netlify.
- `server.js` e `src/app.js`: servidor, regras e API (também roda local ou no Render).
- `src/db.js`: banco (PostgreSQL online ou PGlite local).
- `public/`: telas do cliente e do administrador.
- `test/`: testes automáticos.
