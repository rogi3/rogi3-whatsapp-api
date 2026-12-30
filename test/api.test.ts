import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { abrirBanco } from "../src/db.ts";
import { responder } from "../src/bot.ts";
import { criarServidor } from "../src/app.ts";
import { disparar, lerCsv } from "../src/envio.ts";
import { criarPainel } from "../src/painel.ts";

const m = JSON.parse(readFileSync(new URL("../mensagens.json", import.meta.url), "utf8"));
const util = new Date("2026-12-29T15:00:00Z"); // terça, 12h em São Paulo

test("saudação, regra, atendente e sair", () => {
  const b = abrirBanco(":memory:");
  const r = (t: string) => responder(b, m, "whatsapp", "551399990001", t, util);
  assert.equal(r("oi"), m.saudacao);
  assert.equal(r("qual o valor?"), m.regras[0].resposta);
  assert.equal(r("atendente"), m.atendente);
  assert.equal(r("oi"), null);
  assert.equal(r("sair"), m.saiu);
  assert.equal(r("preço"), null);
  assert.equal(r("voltar"), m.voltou);
});

test("webhook: verificação, assinatura, repetição e eco", async () => {
  const enviados: string[] = [];
  const s = criarServidor({ banco: abrirBanco(":memory:"), mensagens: m, verifyToken: "v", segredos: ["segredo"], enviar: async (c) => { enviados.push(c); } });
  await new Promise<void>((ok) => s.listen(0, ok));
  const url = `http://127.0.0.1:${(s.address() as any).port}/webhook`;
  assert.equal(await (await fetch(`${url}?hub.mode=subscribe&hub.verify_token=v&hub.challenge=123`)).text(), "123");
  const post = (dados: unknown, segredo = "segredo") => {
    const body = JSON.stringify(dados);
    return fetch(url, { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + createHmac("sha256", segredo).update(body).digest("hex") } });
  };
  const wa = { object: "whatsapp_business_account", entry: [{ changes: [{ value: { messages: [{ id: "a", from: "5513", type: "text", text: { body: "oi" } }] } }] }] };
  const ig = (mid: string, is_echo: boolean) => ({ object: "instagram", entry: [{ messaging: [{ sender: { id: "9" }, message: { mid, text: "oi", is_echo } }] }] });
  assert.equal((await post(wa, "errado")).status, 401);
  await post(wa); await post(wa); await post(ig("b", false)); await post(ig("c", true));
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual(enviados, ["whatsapp", "instagram"]);
  s.close();
});

test("campanha: consentimento, opt-out, limite e repetição", async () => {
  const b = abrirBanco(":memory:");
  b.salvar("whatsapp", "551399990003", { optout: 1, humano_ate: 0 }); // sem o 9
  const clientes = lerCsv("telefone,nome,consentimento\n5513999990001,A,sim\n5513999990002,B,nao\n5513999990003,C,sim\n5513999990004,D,sim");
  const o = { campanha: "x", limite: 1, simular: false, enviar: async () => {}, pausaMs: 0 };
  assert.deepEqual(await disparar(b, clientes, o), { enviados: 1, pulados: 2, falhas: 0, pendentes: 1 });
  assert.equal((await disparar(b, clientes, o)).enviados, 0);
});

test("painel: senha, mensagens, pausa e simulador", async () => {
  const banco = abrirBanco(":memory:");
  const mensagens = structuredClone(m);
  const painel = criarPainel({ senha: "senha-forte", banco, mensagens, enviarModelo: async () => {} });
  const s = criarServidor({ banco, mensagens, verifyToken: "v", segredos: [], enviar: async () => {}, painel });
  await new Promise<void>((ok) => s.listen(0, ok));
  const base = `http://127.0.0.1:${(s.address() as any).port}`;
  const chamar = (rota: string, corpo?: unknown, senha = "senha-forte") =>
    fetch(`${base}/api/${rota}`, { method: corpo ? "POST" : "GET", headers: { authorization: `Bearer ${senha}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await chamar("estado", undefined, "errada")).status, 401);
  assert.equal((await chamar("mensagens", { ...m, saudacao: "" })).status, 400);
  assert.equal((await chamar("mensagens", { ...m, saudacao: "Olá!" })).status, 200);
  assert.equal(mensagens.saudacao, "Olá!");
  await chamar("pausa", { pausado: true });
  assert.equal(banco.lerAjuste("pausado"), "1");
  assert.match((await (await chamar("simular", { texto: "oi" })).json()).resposta, /^Olá!/);
  s.close();
});
