// SERVIDOR: recebe os avisos da Meta em /webhook e repassa o resto ao painel.
import { createServer } from "node:http";
import type { Banco } from "./db.ts";
import { responder, type Mensagens } from "./bot.ts";
import type { Canal } from "./meta.ts";
import type { criarPainel } from "./painel.ts";
import { assinaturaValida, extrair, extrairAvisos } from "./webhook.ts";

export { assinaturaValida, extrair, extrairAvisos, type Recebida } from "./webhook.ts";

const INTERVALO_MIDIA = 10 * 60_000; // várias fotos seguidas recebem um só aviso

type Opcoes = {
  banco: Banco; mensagens: Mensagens; verifyToken: string; segredos: string[];
  enviar: (canal: Canal, para: string, texto: string) => Promise<void>;
  painel?: ReturnType<typeof criarPainel>;
};

export function criarServidor({ banco, mensagens, verifyToken, segredos, enviar, painel }: Opcoes) {
  const emAndamento = new Set<Promise<void>>(); // respostas que ainda estão saindo
  const avisouMidia = new Map<string, number>(); // cliente -> quando recebeu o aviso de foto/áudio

  // Cada mensagem é marcada como tratada antes do envio: se o envio falhar, não é repetido
  // (evita resposta duplicada quando a Meta reenvia o mesmo aviso).
  async function tratar(dados: unknown) {
    for (const aviso of extrairAvisos(dados)) console.error(aviso);
    for (const r of extrair(dados)) {
      // O log nunca leva o texto da cliente nem o número inteiro.
      const quem = `${r.canal}, final ${r.de.slice(-4)}`;
      try {
        if (!banco.eventoNovo(r.eventoId)) continue;
        const resposta = responder(banco, mensagens, r.canal, r.de, r.texto, new Date(), r.midia);
        const chaveMidia = `${r.canal}:${r.de}`;
        const repetida = r.midia && !r.texto && Date.now() - (avisouMidia.get(chaveMidia) ?? 0) < INTERVALO_MIDIA;
        // Pausado pelo painel: o "SAIR" continua sendo registrado, mas nada é enviado.
        if (!resposta || repetida || banco.lerAjuste("pausado") === "1") {
          console.log(`Mensagem recebida (${quem}): sem resposta automática.`);
          continue;
        }
        // Marca ANTES de enviar: fotos que chegam enquanto o aviso está saindo não geram outro.
        if (r.midia) avisouMidia.set(chaveMidia, Date.now());
        try {
          await enviar(r.canal, r.de, resposta);
        } catch (e) {
          if (r.midia) avisouMidia.delete(chaveMidia);
          throw e;
        }
        console.log(`Mensagem recebida (${quem}): resposta aceita pela Meta.`);
      } catch (e) {
        console.error(`Falha ao responder (${quem}):`, (e as Error).message);
      }
    }
  }

  const servidor = createServer((req, res) => {
    const fim = (status: number, texto = "") => { res.writeHead(status); res.end(texto); };
    let url: URL;
    try { url = new URL(req.url ?? "/", "http://local"); } catch { return fim(400); }
    if (url.pathname === "/saude") return fim(200);
    // Tudo que não é o webhook da Meta pertence ao painel.
    if (url.pathname !== "/webhook") {
      if (!painel) return fim(404);
      return void painel(req, res, url.pathname).catch((e) => {
        console.error("Erro no painel:", (e as Error).message);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    }

    if (req.method === "GET") {
      const ok = verifyToken && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === verifyToken;
      console.log(ok ? "Webhook verificado pela Meta." : "Verificação do webhook recusada: confira o VERIFY_TOKEN.");
      return ok ? fim(200, url.searchParams.get("hub.challenge") ?? "") : fim(403);
    }
    if (req.method !== "POST") return fim(405);

    const partes: Buffer[] = [];
    let tamanho = 0;
    req.on("error", (e) => console.error("Conexão interrompida no webhook:", e.message));
    req.on("data", (p: Buffer) => {
      tamanho += p.length;
      if (tamanho > 3_000_000) req.destroy(); // a Meta envia avisos de até 3 MB
      else partes.push(p);
    });
    req.on("end", () => {
      const corpo = Buffer.concat(partes);
      if (!assinaturaValida(corpo, String(req.headers["x-hub-signature-256"] ?? ""), segredos)) {
        console.error("Aviso recusado: assinatura inválida. Confira APP_SECRET (ou INSTAGRAM_APP_SECRET).");
        return fim(401);
      }
      let dados: unknown;
      try { dados = JSON.parse(corpo.toString()); } catch { return fim(400); }
      fim(200); // a Meta espera resposta rápida
      const tarefa = tratar(dados)
        .catch((e) => console.error("Aviso da Meta em formato inesperado:", (e as Error).message))
        .finally(() => emAndamento.delete(tarefa));
      emAndamento.add(tarefa);
    });
  });

  // Usado no encerramento: espera as respostas que ainda estão sendo enviadas.
  return Object.assign(servidor, { aguardar: async () => { await Promise.all(emAndamento); } });
}
