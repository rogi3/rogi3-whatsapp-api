// META: único lugar que chama as APIs do WhatsApp e do Instagram.
export type Canal = "whatsapp" | "instagram";

function env(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta ${nome} no arquivo .env`);
  return v;
}

// Erros mais comuns no primeiro teste.
const DICAS: Record<number, string> = {
  190: "token vencido ou inválido; gere outro e atualize o .env.",
  131030: "número fora da lista de destinatários do número de teste (confira também o nono dígito).",
  131047: "passaram 24 h desde a última mensagem da cliente; só modelo aprovado.",
};

/** Não dá para saber se a Meta recebeu o pedido (demora, conexão caída ou erro 5xx). */
export class EnvioIncerto extends Error {}

// Falhas em que o pedido nem chegou a sair do servidor.
const NAO_SAIU = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"];

async function post(url: string, token: string, corpo: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => {
    if (NAO_SAIU.includes(e?.cause?.code)) throw new Error(`Sem conexão com a Meta (${e.cause.code}).`);
    throw new EnvioIncerto(`A Meta não respondeu: ${e?.message ?? e}`);
  });
  if (r.ok) return;
  const detalhe = await r.text();
  let codigo = 0;
  try { codigo = JSON.parse(detalhe).error?.code; } catch { /* resposta sem JSON */ }
  const dica = DICAS[codigo] ? ` Dica: ${DICAS[codigo]}` : "";
  const Erro = r.status >= 500 ? EnvioIncerto : Error;
  throw new Erro(`Meta respondeu ${r.status}: ${detalhe}${dica}`);
}

const versao = () => process.env.GRAPH_VERSION || "v26.0";
const whatsapp = () => `https://graph.facebook.com/${versao()}/${env("WHATSAPP_PHONE_ID")}/messages`;

export async function enviarTexto(canal: Canal, para: string, texto: string) {
  if (canal === "whatsapp") {
    // ID do tipo "BR.123..." (cliente sem telefone visível) vai em "recipient"; telefone vai em "to".
    const destino = /^[A-Z]{2}\./.test(para) ? { recipient: para } : { to: para };
    await post(whatsapp(), env("WHATSAPP_TOKEN"), { messaging_product: "whatsapp", recipient_type: "individual", ...destino, type: "text", text: { body: texto } });
  } else {
    await post(`https://graph.instagram.com/${versao()}/me/messages`, env("INSTAGRAM_TOKEN"), { recipient: { id: para }, message: { text: texto } });
  }
}

/** Modelo aprovado pela Meta, com {{1}} = nome da cliente. */
export async function enviarModelo(para: string, modelo: string, nome: string) {
  await post(whatsapp(), env("WHATSAPP_TOKEN"), {
    messaging_product: "whatsapp", to: para, type: "template",
    template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: nome }] }] },
  });
}
