// INÍCIO: lê as configurações e liga o servidor.
import { readFileSync } from "node:fs";
import { abrirBanco } from "./db.ts";
import { criarServidor } from "./app.ts";
import { criarPainel } from "./painel.ts";
import { enviarModelo, enviarTexto } from "./meta.ts";

const porta = Number(process.env.PORT || 3000);
const banco = abrirBanco(process.env.BANCO || "dados.sqlite");
// Mensagens salvas pelo painel têm prioridade sobre o arquivo mensagens.json.
const mensagens = JSON.parse(banco.lerAjuste("mensagens") ?? readFileSync("mensagens.json", "utf8"));

criarServidor({
  banco,
  mensagens,
  verifyToken: process.env.VERIFY_TOKEN ?? "",
  segredos: [process.env.APP_SECRET ?? "", process.env.INSTAGRAM_APP_SECRET ?? ""],
  enviar: enviarTexto,
  painel: criarPainel({ senha: process.env.PAINEL_SENHA ?? "", banco, mensagens, enviarModelo }),
}).listen(porta, () => console.log(`Painel: http://localhost:${porta}  |  Webhook: /webhook`));
