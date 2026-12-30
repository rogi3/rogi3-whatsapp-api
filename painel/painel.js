// PAINEL (lado do navegador). Cada bloco corresponde a uma seção do index.html.
const $ = (s) => document.querySelector(s);
const criar = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};

// Textos fixos editáveis. Para criar um novo, inclua aqui, em mensagensValidas() e no bot.ts.
const TEXTOS = {
  saudacao: "Primeira mensagem (cliente nova)",
  naoEntendi: "Quando o robô não entende",
  foraDoHorario: "Fora do horário",
  atendente: "Quando pede ATENDENTE",
  saiu: "Quando pede SAIR",
  voltou: "Quando pede VOLTAR",
};
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

let senha = "";   // fica só na memória: ao recarregar a página, entre de novo
let estado = null;

const avisar = (texto) => ($("#aviso").textContent = texto);

// Toda conversa com o servidor passa por aqui.
async function api(rota, corpo) {
  const r = await fetch(`/api/${rota}`, {
    method: corpo ? "POST" : "GET",
    headers: { authorization: `Bearer ${encodeURIComponent(senha)}` },
    body: corpo && JSON.stringify(corpo),
  });
  const dados = await r.json();
  if (!r.ok) throw new Error(dados.erro);
  return dados;
}

// Liga um evento e mostra o erro na tela se algo falhar.
const ao = (seletor, evento, acao) =>
  $(seletor).addEventListener(evento, async (ev) => {
    ev.preventDefault();
    try { avisar(""); await acao(); } catch (e) { avisar(e.message); }
  });

/* ---- Situação ---- */
function desenharSituacao() {
  $("#situacao").textContent = estado.pausado ? "Pausado: nenhuma resposta automática é enviada." : "Ativo: respondendo automaticamente.";
  $("#pausa").textContent = estado.pausado ? "Ligar robô" : "Pausar robô";
  const ok = (v) => (v ? "chaves preenchidas" : "faltam chaves");
  $("#conexoes").textContent = `WhatsApp: ${ok(estado.whatsapp)}. Instagram: ${ok(estado.instagram)}.`;
}

/* ---- Mensagens ---- */
function blocoRegra(regra = { palavras: [], resposta: "" }) {
  const bloco = criar("fieldset", {},
    criar("label", {}, "Palavras (separadas por vírgula)", criar("input", { className: "palavras", value: regra.palavras.join(", "), required: true })),
    criar("label", {}, "Resposta", criar("textarea", { className: "resposta", rows: 3, value: regra.resposta, required: true })));
  bloco.append(criar("button", { type: "button", textContent: "Remover", onclick: () => bloco.remove() }));
  return bloco;
}

function desenharMensagens() {
  const m = estado.mensagens;
  const dias = criar("div", { className: "dias" }, ...DIAS.map((nome, i) =>
    criar("label", {}, criar("input", { type: "checkbox", value: i, checked: m.horario.dias.includes(i) }), nome)));
  const hora = (id, titulo, valor) => criar("label", {}, titulo, criar("input", { type: "number", id, min: 0, max: 24, value: valor, required: true }));
  $("#campos").replaceChildren(dias, hora("inicio", "Abre às (hora)", m.horario.inicio), hora("fim", "Fecha às (hora)", m.horario.fim),
    ...Object.entries(TEXTOS).map(([chave, titulo]) =>
      criar("label", {}, titulo, criar("textarea", { id: chave, rows: 3, value: m[chave], required: true }))));
  $("#regras").replaceChildren(...m.regras.map(blocoRegra));
}

// Junta o que está na tela no mesmo formato do mensagens.json.
function lerMensagens() {
  return {
    horario: {
      dias: [...document.querySelectorAll(".dias input:checked")].map((c) => Number(c.value)),
      inicio: Number($("#inicio").value),
      fim: Number($("#fim").value),
    },
    ...Object.fromEntries(Object.keys(TEXTOS).map((k) => [k, $(`#${k}`).value])),
    regras: [...document.querySelectorAll("#regras fieldset")].map((f) => ({
      palavras: f.querySelector(".palavras").value.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean),
      resposta: f.querySelector(".resposta").value,
    })),
  };
}

/* ---- Eventos ---- */
ao("#entrar", "submit", async () => {
  senha = $("#senha").value;
  estado = await api("estado");
  $("#entrar").hidden = true;
  $("#painel").hidden = false;
  desenharSituacao();
  desenharMensagens();
});

ao("#pausa", "click", async () => {
  await api("pausa", { pausado: !estado.pausado });
  estado.pausado = !estado.pausado;
  desenharSituacao();
});

ao("#teste", "submit", async () => {
  const texto = $("#texto").value;
  const { resposta } = await api("simular", { texto });
  $("#conversa").append(criar("p", { className: "eu", textContent: texto }),
    criar("p", { textContent: resposta ?? "(o robô fica em silêncio; escreva VOLTAR se pediu SAIR)" }));
  $("#texto").value = "";
});

ao("#nova", "click", () => $("#regras").append(blocoRegra()));

ao("#mensagens", "submit", async () => {
  const novas = lerMensagens();
  await api("mensagens", novas);
  estado.mensagens = novas;
  avisar("Mensagens salvas.");
});

const resumo = (r) => r.erro ?? `${r.enviados} a enviar/enviados, ${r.pulados} pulados, ${r.falhas} falhas, ${r.pendentes} para depois.`;
const campanha = (enviar) => api("campanha", { modelo: $("#modelo").value, csv: $("#csv").value, enviar });

ao("#simular", "click", async () => avisar("Simulação: " + resumo((await campanha(false)).resultado)));
ao("#enviar", "click", async () => {
  if (!confirm("Enviar mensagens reais (podem ser cobradas) para as clientes que consentiram?")) return;
  await campanha(true);
  avisar("Envio iniciado. Toque em Ver andamento.");
});
ao("#atualizar", "click", async () => {
  const { campanha } = await api("estado");
  avisar(campanha.rodando ? "Ainda enviando..." : campanha.resultado ? resumo(campanha.resultado) : "Nenhum envio desde que o servidor ligou.");
});
