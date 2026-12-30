# Atendimento automático (WhatsApp + Instagram)

Node 22.13+, sem dependências. Projeto **privado**.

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

## Mensagens
Edite `mensagens.json` e reinicie. `dias`: 0 = domingo.

## Campanha para clientes antigas (só WhatsApp)
Crie na Meta um modelo em pt_BR com `{{1}}` (nome) no corpo e a instrução "responda SAIR para não receber".
CSV: `telefone,nome,consentimento` (veja `clientes.exemplo.txt`), telefone com 55 + DDD.

    npm run campanha -- clientes.csv nome_do_modelo            # simula
    npm run campanha -- clientes.csv nome_do_modelo --enviar   # envia

Máximo de 250 destinatários em 24 h; rode de novo depois para os pendentes.
Aceito pela Meta não significa entregue.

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
