import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { connect } from "node:net";
import { abrirBanco } from "../src/db.ts";
import { responder } from "../src/bot.ts";
import { criarServidor, extrair, extrairAvisos } from "../src/app.ts";
import { enviarTexto } from "../src/meta.ts";
import { avisosDeConfiguracao } from "../src/config.ts";

const m = JSON.parse(readFileSync(new URL("../mensagens.json", import.meta.url), "utf8"));
const util = new Date("2026-12-29T15:00:00Z");
const wa = (value: unknown) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value }] }] });

test("tipos de mensagem, BSUID e itens ignorados", () => {
  const r = extrair(wa({ messages: [
    { id: "1", from: "55", type: "image", image: { caption: "quanto?" } },
    { id: "2", from: "55", type: "audio", audio: {} },
    { id: "3", from: "55", type: "button", button: { text: "SAIR" } },
    { id: "4", from: "55", type: "interactive", interactive: { list_reply: { title: "Preço" } } },
    { id: "5", from: "55", type: "reaction" },
    { id: "6", from: "55", type: "system" },
    { id: "7", from_user_id: "BR.123", type: "text", text: { body: "oi" } },
  ] }));
  assert.deepEqual(r.map((x) => [x.eventoId, x.texto, !!x.midia]), [["1", "quanto?", true], ["2", "", true], ["3", "SAIR", false], ["4", "Preço", false], ["7", "oi", false]]);
  assert.equal(r[4].de, "BR.123");
});

test("resposta a foto ou áudio", () => {
  const b = abrirBanco(":memory:");
  const r = (t: string, midia = false) => responder(b, m, "whatsapp", "5513", t, util, midia);
  assert.equal(r("", true), m.saudacao);
  assert.equal(r("", true), m.midia);
  assert.equal(r("quanto?", true), m.regras[0].resposta);
  assert.equal(r("Sair."), m.saiu);
  assert.equal(r("", true), null);
});

test("falha de entrega vira linha de log sem o número inteiro", () => {
  const [linha] = extrairAvisos(wa({ statuses: [
    { status: "delivered", recipient_id: "5513999990001" },
    { status: "failed", recipient_id: "5513999990001", errors: [{ code: 131047, title: "Re-engagement", error_data: { details: "24h" } }] },
  ] }));
  assert.equal(linha, "Entrega falhou para o final 0001: 131047 Re-engagement (24h)");
});

test("servidor: fotos seguidas, erro de envio, conteúdo estranho e URL inválida", async () => {
  let tentativas = 0;
  const s = criarServidor({ banco: abrirBanco(":memory:"), mensagens: m, verifyToken: "v", segredos: ["s"],
    enviar: async (_c, para) => { tentativas++; if (para === "erro") throw new Error("falhou"); },
    painel: async () => { throw new Error("quebrou"); } });
  await new Promise<void>((ok) => s.listen(0, ok));
  const porta = (s.address() as any).port;
  const post = async (dados: unknown) => {
    const body = JSON.stringify(dados);
    const r = await fetch(`http://127.0.0.1:${porta}/webhook`, { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", "s").update(body).digest("hex") } });
    await s.aguardar();
    return r.status;
  };
  const foto = (id: string, from: string) => ({ id, from, type: "image", image: {} });
  assert.equal(await post(wa({ messages: [foto("1", "erro"), foto("2", "ok"), foto("3", "ok")] })), 200);
  assert.equal(tentativas, 2);
  assert.equal(await post({ object: "whatsapp_business_account", entry: 5 }), 200);
  assert.equal((await fetch(`http://127.0.0.1:${porta}/`)).status, 500);
  const linha = await new Promise<string>((ok) => {
    const c = connect(porta, "127.0.0.1", () => c.write("GET //[ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"));
    c.once("data", (d) => ok(String(d).split("\r\n")[0]));
  });
  assert.match(linha, / 400 /);
  s.close();
});

test("envio: telefone em 'to', BSUID em 'recipient' e dica de erro", async (t) => {
  process.env.WHATSAPP_TOKEN = "t"; process.env.WHATSAPP_PHONE_ID = "1";
  const corpos: any[] = [];
  let status = 200;
  t.mock.method(globalThis, "fetch", async (_u: string, o: RequestInit) => {
    corpos.push(JSON.parse(String(o.body)));
    return new Response(JSON.stringify({ error: { code: 190 } }), { status });
  });
  await enviarTexto("whatsapp", "5513", "a");
  await enviarTexto("whatsapp", "BR.123", "a");
  assert.equal(corpos[0].to, "5513");
  assert.equal(corpos[1].recipient, "BR.123");
  assert.equal(corpos[1].to, undefined);
  status = 401;
  await assert.rejects(enviarTexto("whatsapp", "5513", "a"), /token vencido/);
});

test("avisos de configuração citam só o nome", () => {
  const avisos = avisosDeConfiguracao({ VERIFY_TOKEN: "valor-secreto", PAINEL_SENHA: "12345678" }).join(" ");
  assert.match(avisos, /Falta APP_SECRET/);
  assert.doesNotMatch(avisos, /valor-secreto|VERIFY_TOKEN|PAINEL_SENHA/);
});
