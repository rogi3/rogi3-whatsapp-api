# Documentação e Fluxo do Projeto

API de atendimento automático **WhatsApp + Instagram** para a Gabriella.

---

## Fluxograma completo

```
┌─────────────────────────────────────────────────────────────────┐
│                    FLUXO DO SISTEMA                             │
└─────────────────────────────────────────────────────────────────┘

1. CLIENTE ENVIA MENSAGEM
         │
         ▼
2. META (WhatsApp/Instagram) recebe
         │
         ▼
3. META envia aviso para /webhook (sua API)
         │
         ▼
4. API valida assinatura (APP_SECRET)
         │
         ├─ inválida → recusa (401)
         └─ válida → continua
         │
         ▼
5. Extrai texto / mídia / botão
         │
         ▼
6. Verifica se já tratou essa mensagem (SQLite)
         │
         ├─ já tratou → ignora (evita duplicata)
         └─ nova → continua
         │
         ▼
7. ROBÔ decide a resposta (bot.ts)
         │
         ├─ digitou SAIR / PARAR → marca opt-out, responde "saiu"
         ├─ está em opt-out e não digitou VOLTAR → silêncio
         ├─ digitou VOLTAR → reativa, responde "voltou"
         ├─ está com atendente humano (24h) → silêncio
         ├─ digitou ATENDENTE → pausa 24h, responde "atendente"
         ├─ palavra-chave bate com regra → resposta da regra
         ├─ cliente nova → saudação
         ├─ mídia (foto/áudio) → aviso de mídia
         └─ não entendeu → "não entendi"
         │
         + se fora do horário → acrescenta aviso de horário
         │
         ▼
8. Envia resposta pela API da Meta
         │
         ▼
9. Log: "resposta aceita pela Meta" ou erro


┌─────────────────────────────────────────────────────────────────┐
│                    CAMPANHA (envio em massa)                    │
└─────────────────────────────────────────────────────────────────┘

1. Lista CSV: telefone, nome, consentimento (sim/nao)
2. Filtra: só "sim", número válido, não saiu, não repetido
3. Reserva vaga no limite de 250/24h
4. Envia TEMPLATE aprovado pela Meta
5. Registra envio no SQLite
```

---

## O que JÁ ESTÁ PRONTO ✅

| Parte | Status | Onde |
|-------|--------|------|
| Webhook WhatsApp | ✅ | `src/app.ts` |
| Webhook Instagram | ✅ | `src/app.ts` |
| Respostas por palavra-chave | ✅ | `src/bot.ts` + `mensagens.json` |
| Comandos SAIR / VOLTAR / ATENDENTE | ✅ | `src/bot.ts` |
| Horário de atendimento | ✅ | `mensagens.json` |
| Banco SQLite (contatos, eventos) | ✅ | `src/db.ts` |
| Envio de texto e template | ✅ | `src/meta.ts` |
| Campanhas com consentimento | ✅ | `src/envio.ts` + `src/campanha.ts` |
| Painel web (editar textos, testar, pausar) | ✅ | `painel/` + `src/painel.ts` |
| Simulador de conversa (sem Meta) | ✅ | Painel → seção "Testar" |
| Testes automatizados | ✅ | `test/` |
| Validação de assinatura | ✅ | `src/app.ts` |

---

## O que FALTA para o resultado final ⏳

| Passo | Quem faz | Como |
|-------|----------|------|
| 1. Conta Meta for Developers | Você | developers.facebook.com |
| 2. Criar App + produtos WhatsApp e Instagram | Você | Painel Meta |
| 3. Preencher `.env` com tokens | Você | Copiar de `.env.example` |
| 4. Publicar a API em HTTPS | Você | Codespaces, Railway, Render, VPS |
| 5. Cadastrar webhook na Meta | Você | URL + VERIFY_TOKEN |
| 6. Testar com número de teste | Você | Enviar "oi" do celular |
| 7. Trocar token temporário por permanente | Você | Meta → WhatsApp → API Setup |
| 8. (Opcional) Modelo de campanha aprovado | Você | Meta → Message Templates |
| 9. (Opcional) Instagram Business conectado | Você | Permissões no app |

**Resumo:** o código está pronto. Falta só a configuração na Meta e colocar o servidor online.

---

## Como editar palavras-chave

### Pelo painel (recomendado)
1. Abra o endereço do servidor no navegador
2. Entre com a `PAINEL_SENHA`
3. Vá em **Mensagens**
4. Em **Respostas por palavra**, clique em **+ Adicionar resposta**
5. Digite as palavras (separadas por vírgula) e a resposta
6. Clique em **Salvar mensagens**

### Pelo arquivo `mensagens.json`
```json
{
  "regras": [
    {
      "palavras": ["preço", "preco", "valor"],
      "resposta": "O valor depende do serviço..."
    }
  ]
}
```
Depois de editar o arquivo, reinicie o servidor (`npm start`).

> O que você salva no painel **tem prioridade** sobre o `mensagens.json`.

---

## Estrutura de pastas

```
rogi3-whatsapp-api/
├── src/
│   ├── server.ts      ← liga o servidor
│   ├── app.ts         ← webhook
│   ├── bot.ts         ← decide a resposta
│   ├── meta.ts        ← fala com a Meta
│   ├── db.ts          ← SQLite
│   ├── envio.ts       ← lógica de campanha
│   ├── campanha.ts    ← comando de terminal
│   ├── painel.ts      ← rotas do painel
│   └── config.ts      ← avisos de .env
├── painel/            ← interface visual
│   ├── index.html
│   ├── painel.css
│   └── painel.js
├── test/              ← testes automatizados
├── mensagens.json     ← textos e palavras-chave
├── .env.example
└── DOCUMENTACAO.md    ← este arquivo
```
