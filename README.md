# Atendimento automático (WhatsApp + Instagram)

Node 22.13+, sem dependências. Projeto **privado**.

## Estrutura dos arquivos
    src/server.ts    início: lê .env e mensagens.json, liga e desliga o servidor
    src/config.ts    avisa o que falta no .env
    src/app.ts       servidor: recebe o webhook e envia a resposta
    src/webhook.ts   lê o aviso da Meta e confere a assinatura
    src/bot.ts       escolhe a resposta (SAIR, VOLTAR, ATENDENTE, palavras, horário)
    src/meta.ts      chamadas às APIs do WhatsApp e Instagram
    src/envio.ts     campanha: consentimento, saída, repetição e limite de 24 h
    src/campanha.ts  campanha pelo terminal
    src/painel.ts    rotas /api do painel
    src/db.ts        banco SQLite
    painel/          telas do painel (index.html, painel.css, painel.js)
    test/            testes (npm test)
    mensagens.json   textos, horário e respostas por palavra

## Testar no computador
    npm test
    cp .env.example .env   # preencha
    npm start

## Configurar na Meta
1. Em developers.facebook.com, crie um app com os produtos WhatsApp e Instagram.
2. Copie tokens, ID do número e chaves secretas para o `.env`.
3. Publique o servidor em um endereço HTTPS com disco persistente (o banco é um arquivo).
4. Cadastre `https://seu-dominio/webhook` e o VERIFY_TOKEN; assine o campo `messages`.
5. Instagram: permissões `instagram_business_basic` e `instagram_business_manage_messages`.
6. WhatsApp: cadastre um meio de pagamento e troque o token temporário por um permanente.

## Primeiro teste real do WhatsApp
1. No `.env`, preencha `VERIFY_TOKEN`, `APP_SECRET`, `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_ID`. Ao ligar, o log avisa o que falta.
2. Com o número de teste da Meta, cadastre o seu celular na lista de destinatários.
3. A URL do webhook precisa ser HTTPS e pública (no Codespaces, a porta 3000 precisa estar como *Public* durante o teste; o painel continua pedindo senha). Volte para privada depois.
4. Cadastre o webhook, assine `messages` e mande "oi" do celular. O log deve mostrar "resposta aceita pela Meta".

Se nada aparecer no log, o aviso não chegou: confira a URL, a assinatura do campo `messages` e se o app está inscrito na conta do WhatsApp.
Falhas de entrega aparecem como "Entrega falhou", com o código da Meta.

## Mensagens
Edite `mensagens.json` e reinicie. `dias`: 0 = domingo.
`midia` é a resposta para foto, áudio etc. (no máximo um aviso a cada 10 minutos).

## Campanha para clientes antigas (só WhatsApp)
Crie na Meta um modelo em pt_BR com `{{1}}` (nome) no corpo e a instrução "responda SAIR para não receber".
CSV: `telefone,nome,consentimento` (veja `clientes.exemplo.txt`), telefone com 55 + DDD.

    npm run campanha -- clientes.csv nome_do_modelo            # simula
    npm run campanha -- clientes.csv nome_do_modelo --enviar   # envia

Máximo de 250 destinatários em 24 h; rode de novo depois para os pendentes.
Aceito pela Meta não significa entregue.
Se a Meta não responder (demora ou erro 5xx), o número não é tentado de novo nessa campanha, para não enviar duas vezes; confira no log.

## Limites
- Instagram só responde quem escreveu primeiro (janela de 24 h). Sem disparo para seguidores.
- O robô não percebe quando você responde manualmente; a cliente escreve ATENDENTE para pausá-lo.
- Se um envio de resposta falhar, ele aparece no log e não é repetido.

## Painel
Abra o endereço do servidor no navegador e entre com `PAINEL_SENHA`.
Telas em `painel/`, rotas em `src/painel.ts`. O que é salvo no painel fica no banco e tem prioridade sobre `mensagens.json`.

## Testar no GitHub Codespaces (sem instalar nada)
No repositório: **Code > Codespaces > Create codespace on main**. No terminal:

    # (na raiz do repositório)
    cp .env.example .env    # abra o .env e preencha PAINEL_SENHA
    npm start

Abra a porta 3000 na aba **Ports**. Mantenha a porta privada.
