// INÍCIO: lê as configurações e liga o servidor.
import { readFileSync } from "node:fs";
import { abrirBanco } from "./db.ts";
import { criarServidor } from "./app.ts";
import { criarPainel } from "./painel.ts";
import { enviarModelo, enviarTexto } from "./meta.ts";
import { avisosDeConfiguracao } from "./config.ts";

const porta = Number(process.env.PORT || 3000);
const banco = abrirBanco(process.env.BANCO || "dados.sqlite");
// Mensagens salvas pelo painel têm prioridade sobre o arquivo mensagens.json.
// Campos novos, que ainda não estão no que foi salvo, vêm do arquivo.
const mensagens = {
  ...JSON.parse(readFileSync("mensagens.json", "utf8")),
  ...JSON.parse(banco.lerAjuste("mensagens") ?? "{}"),
};

for (const aviso of avisosDeConfiguracao(process.env)) console.warn(`ATENÇÃO: ${aviso}`);

// Faxina: apaga o registro de mensagens com mais de 30 dias, ao ligar e uma vez por dia.
const faxina = () => banco.limparEventos(Date.now() - 30 * 24 * 3600_000);
faxina();
setInterval(faxina, 24 * 3600_000).unref();

// Rede de segurança: registra o erro sem derrubar o atendimento.
process.on("unhandledRejection", (e) => console.error("Erro não tratado:", e instanceof Error ? e.message : e));

const servidor = criarServidor({
  banco,
  mensagens,
  verifyToken: process.env.VERIFY_TOKEN ?? "",
  segredos: [process.env.APP_SECRET ?? "", process.env.INSTAGRAM_APP_SECRET ?? ""],
  enviar: enviarTexto,
  painel: criarPainel({ senha: process.env.PAINEL_SENHA ?? "", banco, mensagens, enviarModelo }),
});
servidor.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `A porta ${porta} já está em uso. Feche o outro servidor ou mude PORT.` : `Erro no servidor: ${e.message}`);
  process.exit(1);
});
servidor.listen(porta, () => console.log(`Painel: http://localhost:${porta}  |  Webhook: /webhook`));

// Encerramento limpo: para de receber, termina as respostas em andamento e sai.
let encerrando = false;
async function encerrar() {
  if (encerrando) return;
  encerrando = true;
  console.log("Encerrando...");
  setTimeout(() => process.exit(1), 20_000).unref(); // não fica preso para sempre
  servidor.close();
  servidor.closeIdleConnections();
  await servidor.aguardar();
  process.exit(0);
}
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);
