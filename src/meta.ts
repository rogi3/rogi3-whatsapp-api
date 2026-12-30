// META: único lugar que chama as APIs do WhatsApp e do Instagram.
export type Canal = "whatsapp" | "instagram";

function env(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta ${nome} no arquivo .env`);
  return v;
}

async function post(url: string, token: string, corpo: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Meta respondeu ${r.status}: ${await r.text()}`);
}

const versao = () => process.env.GRAPH_VERSION || "v26.0";
const whatsapp = () => `https://graph.facebook.com/${versao()}/${env("WHATSAPP_PHONE_ID")}/messages`;

export async function enviarTexto(canal: Canal, para: string, texto: string) {
  if (canal === "whatsapp") {
    await post(whatsapp(), env("WHATSAPP_TOKEN"), { messaging_product: "whatsapp", to: para, type: "text", text: { body: texto } });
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
