# Guia de teste — comece agora

Você pode testar **sem conta da Meta**. O painel tem um simulador.

---

## Opção A — Testar no computador (mais rápido)

### 1. Instale o Node.js 22 ou superior
Confira:
```bash
node -v
```
Se não tiver, baixe em https://nodejs.org

### 2. Clone e entre na pasta
```bash
git clone https://github.com/rogi3/rogi3-whatsapp-api.git
cd rogi3-whatsapp-api
```

### 3. Crie o arquivo `.env`
```bash
cp .env.example .env
```

Abra o `.env` e preencha **só isto** por enquanto:
```
PAINEL_SENHA=minhasenha123
```
(Mínimo 8 caracteres. O resto pode ficar vazio para o teste local.)

### 4. Rode o servidor
```bash
npm start
```

Você deve ver:
```
Painel: http://localhost:3000  |  Webhook: /webhook
```

### 5. Abra o painel
No navegador: **http://localhost:3000**

1. Digite a senha (`minhasenha123`)
2. Vá na seção **Testar respostas**
3. Escreva como se fosse uma cliente:
   - `oi`
   - `qual o preço?`
   - `agendar`
   - `atendente`
   - `sair`
   - `voltar`

Nada é enviado de verdade. É só simulação.

### 6. Edite palavras-chave
1. Role até **Mensagens**
2. Em **Respostas por palavra**, clique **+ Adicionar resposta**
3. Exemplo:
   - Palavras: `promocao, desconto, oferta`
   - Resposta: `Temos promoção neste mês! Quer saber mais?`
4. Clique **Salvar mensagens**
5. Volte em **Testar** e digite `tem promoção?`

---

## Opção B — Testar no GitHub Codespaces (sem instalar nada)

1. Abra https://github.com/rogi3/rogi3-whatsapp-api
2. Clique em **Code → Codespaces → Create codespace on main**
3. No terminal do Codespace:
```bash
cp .env.example .env
```
4. Abra o `.env` e coloque:
```
PAINEL_SENHA=minhasenha123
```
5. Rode:
```bash
npm start
```
6. Na aba **Ports**, deixe a porta 3000 visível e abra no navegador
7. Entre com a senha e use a seção **Testar**

---

## Rodar os testes automatizados

```bash
npm test
```

Isso confere:
- saudação, regras, SAIR, VOLTAR, ATENDENTE
- webhook e assinatura
- campanha (consentimento, limite, repetição)
- painel (senha, salvar, simular)

---

## Quando for testar de verdade com o WhatsApp

1. Preencha no `.env`:
   - `VERIFY_TOKEN` (invente um texto secreto)
   - `APP_SECRET`
   - `WHATSAPP_TOKEN`
   - `WHATSAPP_PHONE_ID`
2. Publique o servidor em HTTPS (Codespaces público, Railway, etc.)
3. Na Meta, cadastre o webhook: `https://seu-dominio/webhook`
4. Cadastre seu celular na lista de destinatários de teste
5. Mande "oi" do celular

Detalhes em `README.md` e `DOCUMENTACAO.md`.
