// SERVIDOR: recebe os avisos da Meta em /webhook e repassa o resto ao painel.
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Banco } from "./db.ts";
import { responder, type Mensagens } from "./bot.ts";
import type { Canal } from "./meta.ts";
import type { criarPainel } from "./painel.ts";

export type Recebida = { canal: Canal; eventoId: string; de: string; texto: string };

export function extrair(corpo: any): Recebida[] {
  const out: Recebida[] = [];
  for (const entry of corpo?.entry ?? []) {
    if (corpo.object === "whatsapp_business_account") {
      for (const ch of entry.changes ?? []) {
        for (const msg of ch.value?.messages ?? []) {
          if (msg.type === "reaction") continue;
          out.push({ canal: "whatsapp", eventoId: msg.id, de: msg.from, texto: msg.text?.body ?? "" });
        }
      }
    } else if (corpo.object === "instagram") {
      for (const ev of entry.messaging ?? []) {
        if (!ev.message || ev.message.is_echo) continue;
        out.push({ canal: "instagram", eventoId: ev.message.mid, de: ev.sender.id, texto: ev.message.text ?? "" });
      }
    }
  }
  return out;
}

export function assinaturaValida(corpo: Buffer, assinatura: string, segredos: string[]): boolean {
  const recebida = Buffer.from(assinatura);
  return segredos.filter(Boolean).some((s) => {
    const certa = Buffer.from("sha256=" + createHmac("sha256", s).update(corpo).digest("hex"));
    return certa.length === recebida.length && timingSafeEqual(certa, recebida);
  });
}

type Opcoes = {
  banco: Banco; mensagens: Mensagens; verifyToken: string; segredos: string[];
  enviar: (canal: Canal, para: string, texto: string) => Promise<void>;
  painel?: ReturnType<typeof criarPainel>;
};

export function criarServidor({ banco, mensagens, verifyToken, segredos, enviar, painel }: Opcoes) {
  return createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://local");
    const fim = (status: number, texto = "") => { res.writeHead(status); res.end(texto); };
    if (url.pathname === "/saude") return fim(200);
    // Tudo que não é o webhook da Meta pertence ao painel.
    if (url.pathname !== "/webhook") return painel ? void painel(req, res, url.pathname) : fim(404);

    if (req.method === "GET") {
      const ok = verifyToken && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === verifyToken;
      return ok ? fim(200, url.searchParams.get("hub.challenge") ?? "") : fim(403);
    }
    if (req.method !== "POST") return fim(405);

    const partes: Buffer[] = [];
    let tamanho = 0;
    req.on("data", (p: Buffer) => {
      tamanho += p.length;
      if (tamanho > 1_000_000) req.destroy();
      else partes.push(p);
    });
    req.on("end", async () => {
      const corpo = Buffer.concat(partes);
      if (!assinaturaValida(corpo, String(req.headers["x-hub-signature-256"] ?? ""), segredos)) return fim(401);
      let dados: unknown;
      try { dados = JSON.parse(corpo.toString()); } catch { return fim(400); }
      fim(200); // a Meta espera resposta rápida
      for (const r of extrair(dados)) {
        try {
          if (!banco.eventoNovo(r.eventoId)) continue;
          const resposta = responder(banco, mensagens, r.canal, r.de, r.texto);
          // Pausado pelo painel: o "SAIR" continua sendo registrado, mas nada é enviado.
          if (resposta && banco.lerAjuste("pausado") !== "1") await enviar(r.canal, r.de, resposta);
        } catch (e) {
          console.error("Falha ao responder:", (e as Error).message);
        }
      }
    });
  });
}
