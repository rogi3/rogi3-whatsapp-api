// LEITURA DO WEBHOOK: transforma o aviso da Meta em mensagens simples e confere a assinatura.
// Não envia nada e não usa o banco, por isso é fácil de testar.
import { createHmac, timingSafeEqual } from "node:crypto";

export type Recebida = { canal: Canal; eventoId: string; de: string; texto: string; midia?: boolean };

// Arquivos, fotos, áudios etc. Reações, avisos de sistema e tipos desconhecidos são ignorados.
const MIDIAS = ["image", "audio", "video", "document", "sticker", "location", "contacts"];

/** Texto de uma mensagem do WhatsApp (inclui toque em botão, item de lista e legenda). */
function lerWhatsapp(msg: any): Pick<Recebida, "texto" | "midia"> | null {
  if (msg.type === "text") return { texto: msg.text?.body ?? "" };
  if (msg.type === "button") return { texto: msg.button?.text ?? "" }; // botão de modelo de campanha
  if (msg.type === "interactive") {
    const escolha = msg.interactive?.button_reply ?? msg.interactive?.list_reply;
    return escolha ? { texto: escolha.title ?? "" } : null;
  }
  if (MIDIAS.includes(msg.type)) return { texto: msg[msg.type]?.caption ?? "", midia: true };
  return null;
}

export function extrair(corpo: any): Recebida[] {
  const out: Recebida[] = [];
  for (const entry of corpo?.entry ?? []) {
    if (corpo.object === "whatsapp_business_account") {
      for (const ch of entry?.changes ?? []) {
        for (const msg of ch?.value?.messages ?? []) {
          const lida = msg && lerWhatsapp(msg);
          // Quem usa nome de usuário pode chegar sem telefone, só com o ID (BSUID).
          const de = msg?.from || msg?.from_user_id;
          if (lida && msg.id && de) out.push({ canal: "whatsapp", eventoId: msg.id, de, ...lida });
        }
      }
    } else if (corpo.object === "instagram") {
      for (const ev of entry?.messaging ?? []) {
        const msg = ev?.message;
        if (!msg?.mid || !ev.sender?.id || msg.is_echo || msg.is_deleted) continue;
        const midia = !!msg.attachments?.length || !!msg.is_unsupported;
        out.push({ canal: "instagram", eventoId: msg.mid, de: ev.sender.id, texto: msg.text ?? "", ...(midia && { midia }) });
      }
    }
  }
  return out;
}

/** Linhas de log para falhas de entrega e erros avisados pela Meta (WhatsApp). */
export function extrairAvisos(corpo: any): string[] {
  if (corpo?.object !== "whatsapp_business_account") return [];
  const avisos: string[] = [];
  const descrever = (erros: any[] | undefined) =>
    (erros ?? []).map((e) => `${e?.code} ${e?.title ?? e?.message ?? ""}${e?.error_data?.details ? ` (${e.error_data.details})` : ""}`).join("; ") || "sem detalhes";
  for (const entry of corpo.entry ?? []) {
    for (const ch of entry?.changes ?? []) {
      const v = ch?.value;
      for (const st of v?.statuses ?? []) {
        if (st?.status !== "failed") continue;
        const quem = String(st.recipient_id || st.recipient_user_id || "").slice(-4);
        avisos.push(`Entrega falhou para o final ${quem}: ${descrever(st.errors)}`);
      }
      if (v?.errors) avisos.push(`Erro avisado pela Meta: ${descrever(v.errors)}`);
      for (const msg of v?.messages ?? []) {
        if (msg?.errors) avisos.push(`Mensagem recebida sem suporte: ${descrever(msg.errors)}`);
      }
    }
  }
  return avisos;
}

export function assinaturaValida(corpo: Buffer, assinatura: string, segredos: string[]): boolean {
  const recebida = Buffer.from(assinatura);
  return segredos.filter(Boolean).some((s) => {
    const certa = Buffer.from("sha256=" + createHmac("sha256", s).update(corpo).digest("hex"));
    return certa.length === recebida.length && timingSafeEqual(certa, recebida);
  });
}
