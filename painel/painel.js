// PAINEL (lado do navegador), na mesma ordem das partes do index.html.
const $ = (s) => document.querySelector(s);
const criar = (tag, props = {}, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
};

// Textos fixos editáveis. Para criar um novo, inclua aqui, em mensagensValidas() (src/painel.ts),
// no tipo Mensagens (src/bot.ts) e em mensagens.json.
const TEXTOS = {
  saudacao: "Primeira mensagem (cliente nova)",
  naoEntendi: "Quando o robô não entende",
  midia: "Quando chega foto, áudio ou arquivo",
  foraDoHorario: "Aviso fora do horário (vai junto da resposta)",
  atendente: "Quando pede ATENDENTE",
  saiu: "Quando pede SAIR",
  voltou: "Quando pede VOLTAR",
};
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const CSV_INICIAL = $("#csv").value;

let senha = "";
let estado = null;
let salvo = ""; // cópia do que está gravado, para saber se há mudanças
let relogio = null;

/* ---- Avisos na tela ---- */
let sumir;
function avisar(texto, erro = false) {
  clearTimeout(sumir);
  if (!texto) return $("#aviso").replaceChildren();
  const fechar = criar("button", { type: "button", textContent: "Fechar", onclick: () => avisar("") });
  $("#aviso").replaceChildren(criar("div", { className: erro ? "erro" : "" }, criar("span", { textContent: texto }), fechar));
  if (!erro) sumir = setTimeout(avisar, 6000, "");
}

async function api(rota, corpo) {
  let r, dados;
  try {
    r = await fetch(`/api/${rota}`, {
      method: corpo ? "POST" : "GET",
      headers: { authorization: `Bearer ${encodeURIComponent(senha)}` },
      body: corpo && JSON.stringify(corpo),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error("Não consegui falar com o servidor. Confira sua internet e tente de novo.");
  }
  try { dados = await r.json(); } catch {
    throw new Error(`O servidor não respondeu direito (código ${r.status}). Tente de novo em instantes.`);
  }
  if (!r.ok) throw new Error(dados.erro ?? `Algo deu errado (código ${r.status}).`);
  return dados;
}

// Liga um evento a uma ação: trava o botão enquanto espera e mostra o erro na tela.
const ao = (seletor, evento, acao, esperando) =>
  $(seletor).addEventListener(evento, async (ev) => {
    ev.preventDefault();
    const botao = ev.submitter ?? ev.currentTarget;
    if (botao.disabled) return;
    const rotulo = botao.textContent;
    if (esperando) { botao.disabled = true; botao.textContent = esperando; }
    avisar("");
    try { await acao(); } catch (e) { avisar(e.message, true); }
    finally {
      if (esperando) { botao.disabled = false; botao.textContent = rotulo; }
    }
  });

/* ---- Ligar / pausar ---- */
function desenharSituacao() {
  const faltam = [!estado.whatsapp && "WhatsApp", !estado.instagram && "Instagram"].filter(Boolean);
  $("#situacao").textContent = (estado.pausado ? "⏸️ Robô pausado" : "✅ Robô ligado") +
    (faltam.length ? ` (falta configurar: ${faltam.join(" e ")})` : "");
  $("#pausa").textContent = estado.pausado ? "Ligar" : "Pausar";
}

/* ---- Palavras-chave, textos e horário ---- */
const campoTexto = (props) => criar("textarea", { rows: 3, maxLength: 1000, required: true, ...props });

function blocoRegra(regra = { palavras: [], resposta: "" }) {
  const bloco = criar("fieldset", { className: "regra" },
    criar("label", {}, "Palavras (separe com vírgula)",
      criar("input", { className: "palavras", value: regra.palavras.join(", "), required: true, placeholder: "preço, preco, valor", autocomplete: "off" })),
    criar("label", {}, "Resposta do robô",
      campoTexto({ className: "resposta", value: regra.resposta })),
    criar("button", {
      type: "button",
      className: "secundario",
      textContent: "Remover",
      onclick: () => {
        const vazio = !bloco.querySelector(".palavras").value && !bloco.querySelector(".resposta").value;
        if (!vazio && !confirm("Remover esta palavra-chave? Ela só some de vez quando você salvar.")) return;
        bloco.remove();
        conferirMudancas();
      },
    }),
  );
  return bloco;
}

// Os campos daqui ficam fora do <form>, mas são salvos e conferidos junto com ele.
const doFormulario = (campo) => {
  campo.setAttribute("form", "mensagens");
  return campo;
};

function desenharMensagens() {
  const m = estado.mensagens;
  const dias = criar("fieldset", { className: "dias" }, criar("legend", { textContent: "Dias de atendimento" }),
    ...DIAS.map((nome, i) =>
      criar("label", {}, doFormulario(criar("input", { type: "checkbox", value: i, checked: m.horario.dias.includes(i) })), nome)));
  const hora = (id, titulo) => criar("label", {}, titulo,
    doFormulario(criar("input", { type: "number", inputMode: "numeric", id, min: 0, max: 24, value: m.horario[id], required: true })));
  $("#campos").replaceChildren(
    dias,
    criar("div", { className: "horas" }, hora("inicio", "Abre às (hora)"), hora("fim", "Fecha às (hora)")),
    ...Object.entries(TEXTOS).map(([chave, titulo]) =>
      criar("label", {}, titulo, doFormulario(campoTexto({ id: chave, value: m[chave] ?? m.naoEntendi })))),
  );
  $("#regras").replaceChildren(...m.regras.map(blocoRegra));
  salvo = JSON.stringify(lerMensagens());
  validarCampos();
  conferirMudancas();
}

function lerMensagens() {
  return {
    horario: {
      dias: [...document.querySelectorAll(".dias input:checked")].map((c) => Number(c.value)),
      inicio: Number($("#inicio").value),
      fim: Number($("#fim").value),
    },
    ...Object.fromEntries(Object.keys(TEXTOS).map((k) => [k, $(`#${k}`).value])),
    regras: [...document.querySelectorAll(".regra")].map((f) => ({
      palavras: f.querySelector(".palavras").value.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean),
      resposta: f.querySelector(".resposta").value,
    })),
  };
}

const temMudancas = () => !!estado && JSON.stringify(lerMensagens()) !== salvo;

function conferirMudancas() {
  const mudou = temMudancas();
  $("#estado-salvo").textContent = mudou ? "Há mudanças não salvas." : "Tudo salvo.";
  $("#estado-salvo").classList.toggle("pendente", mudou);
  $("#teste-alerta").hidden = !mudou;
}

// Regras que o HTML sozinho não confere.
function validarCampos() {
  const inicio = $("#inicio"), fim = $("#fim");
  fim.setCustomValidity(Number(inicio.value) < Number(fim.value) ? "" : "A hora de fechar precisa ser depois da hora de abrir.");
  document.querySelectorAll(".palavras").forEach((c) =>
    c.setCustomValidity(c.value.split(",").some((p) => p.trim()) ? "" : "Escreva pelo menos uma palavra."));
  document.querySelectorAll("#painel textarea[required]").forEach((c) =>
    c.setCustomValidity(c.value.trim() ? "" : "Este texto não pode ficar vazio."));
}

/* ---- Eventos ---- */
$("#mostrar").addEventListener("change", (ev) => ($("#senha").type = ev.target.checked ? "text" : "password"));

ao("#entrar", "submit", async () => {
  senha = $("#senha").value;
  estado = await api("estado");
  $("#entrar").hidden = true;
  $("#painel").hidden = false;
  desenharSituacao();
  desenharMensagens();
  $("#campanha").open = estado.campanha.rodando;
  mostrarCampanha(estado.campanha);
}, "Entrando…");

ao("#pausa", "click", async () => {
  const pausar = !estado.pausado;
  if (pausar && !confirm("Pausar o robô? As clientes não vão receber respostas automáticas.")) return;
  await api("pausa", { pausado: pausar });
  estado.pausado = pausar;
  setTimeout(desenharSituacao); // depois que o botão é destravado
}, "Aguarde…");

ao("#teste", "submit", async () => {
  const { resposta } = await api("simular", { texto: $("#texto").value });
  $("#resposta").textContent = resposta ?? "(o robô fica em silêncio: depois de SAIR, escreva VOLTAR; depois de ATENDENTE, ele volta em 24 horas)";
}, "Testando…");

ao("#nova", "click", () => {
  const bloco = blocoRegra();
  $("#regras").append(bloco);
  validarCampos();
  conferirMudancas();
  bloco.querySelector("input").focus();
});

$("#painel").addEventListener("input", () => { validarCampos(); conferirMudancas(); });

// Campo com erro: abre o <details> onde ele está (senão o erro não aparece) e avisa.
document.addEventListener("invalid", (ev) => {
  if (ev.target.form?.id !== "mensagens") return;
  const recolhido = ev.target.closest("details");
  if (recolhido) recolhido.open = true;
  avisar("Não salvei: confira o campo indicado.", true);
}, true);

ao("#mensagens", "submit", async () => {
  const novas = lerMensagens();
  await api("mensagens", novas);
  salvo = JSON.stringify(novas);
  conferirMudancas();
  avisar("Salvo!");
}, "Salvando…");

/* ---- Campanha ---- */
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const resumo = (r, simulacao) => [
  simulacao ? `${plural(r.enviados, "cliente receberia", "clientes receberiam")}` : plural(r.enviados, "mensagem enviada", "mensagens enviadas"),
  `${plural(r.pulados, "linha pulada", "linhas puladas")} (sem "sim", número errado, repetida, saiu ou já recebeu)`,
  ...(r.falhas ? [plural(r.falhas, "falha", "falhas")] : []),
  ...(r.pendentes ? [`${r.pendentes} para depois (limite de 250 em 24 horas)`] : []),
].join("; ") + ".";

const dizer = (texto) => ($("#andamento").textContent = texto);

function mostrarCampanha(c) {
  clearTimeout(relogio);
  $("#enviar").disabled = $("#simular").disabled = c.rodando;
  if (c.rodando) {
    dizer("Enviando… pode levar alguns minutos.");
    relogio = setTimeout(acompanhar, 3000);
  } else if (c.resultado) {
    dizer(c.resultado.erro ? `O envio parou com erro: ${c.resultado.erro}` : `Envio terminado: ${resumo(c.resultado)}`);
  } else {
    dizer("");
  }
}

async function acompanhar() {
  try { mostrarCampanha((await api("estado")).campanha); }
  catch (e) {
    dizer(`Não consegui ver o andamento, vou tentar de novo. ${e.message}`);
    relogio = setTimeout(acompanhar, 3000);
  }
}

function lerCampanha() {
  const modelo = $("#modelo").value.trim();
  if (!/^[a-z0-9_]+$/.test(modelo)) {
    $("#modelo").focus();
    throw new Error("Escreva o nome do modelo: só letras minúsculas, números e _ (sem espaços).");
  }
  if (!$("#csv").value.split(/\r?\n/).slice(1).some((l) => l.trim())) {
    $("#csv").focus();
    throw new Error("Escreva pelo menos uma cliente abaixo da primeira linha.");
  }
  return { modelo, csv: $("#csv").value };
}
const campanha = (dados, enviar) => api("campanha", { ...dados, enviar });

ao("#simular", "click", async () => {
  dizer("Simulando…");
  try { dizer(`Simulação (nada foi enviado): ${resumo((await campanha(lerCampanha(), false)).resultado, true)}`); }
  catch (e) { dizer(""); throw e; }
}, "Simulando…");

ao("#enviar", "click", async () => {
  const dados = lerCampanha();
  const { resultado } = await campanha(dados, false);
  if (!resultado.enviados) return dizer(`Ninguém para receber: ${resumo(resultado, true)}`);
  const quantas = plural(resultado.enviados, "cliente", "clientes");
  if (!confirm(`Enviar mensagem de verdade para ${quantas}? Pode haver cobrança e não dá para desfazer.`)) return;
  await campanha(dados, true);
  setTimeout(mostrarCampanha, 0, { rodando: true });
}, "Aguarde…");

window.addEventListener("beforeunload", (ev) => {
  if (temMudancas() || $("#csv").value !== CSV_INICIAL) ev.preventDefault();
});
