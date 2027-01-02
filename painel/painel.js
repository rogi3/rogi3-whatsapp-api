// PAINEL (lado do navegador): palavras-chave, teste, outras mensagens e campanha.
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
  foraDoHorario: "Fora do horário",
  atendente: "Quando pede ATENDENTE",
  saiu: "Quando pede SAIR",
  voltou: "Quando pede VOLTAR",
};
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const CSV_INICIAL = $("#csv").value;

let senha = "";    // fica só na memória: ao recarregar a página, entre de novo
let estado = null;
let salvo = "";    // retrato das mensagens salvas, para saber se há mudanças
let relogio = null; // acompanha a campanha em andamento

/* ---- Avisos na tela ---- */
let sumir;
function avisar(texto, erro = false) {
  clearTimeout(sumir);
  if (!texto) return $("#aviso").replaceChildren();
  const fechar = criar("button", { type: "button", textContent: "Fechar", onclick: () => avisar("") });
  $("#aviso").replaceChildren(criar("div", { className: erro ? "erro" : "" }, criar("span", { textContent: texto }), fechar));
  if (!erro) sumir = setTimeout(avisar, 6000, ""); // erros ficam até serem fechados
}

// Toda conversa com o servidor passa por aqui, traduzindo as falhas para português claro.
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

// Liga um evento; enquanto a ação roda, trava o botão e mostra o que está acontecendo.
const ao = (seletor, evento, acao, esperando) =>
  $(seletor).addEventListener(evento, async (ev) => {
    ev.preventDefault();
    const alvo = ev.currentTarget;
    const botao = alvo.tagName === "BUTTON" ? alvo : alvo.querySelector("button:not([type=button])");
    if (botao?.disabled) return;
    const rotulo = botao?.textContent;
    const foco = document.activeElement;
    if (botao && esperando) { botao.disabled = true; botao.textContent = esperando; }
    avisar("");
    try { await acao(); } catch (e) { avisar(e.message, true); }
    finally {
      if (botao && esperando) {
        botao.disabled = false;
        // A ação pode ter trocado o texto do botão (ex.: pausar/ligar).
        if (botao.textContent === esperando) botao.textContent = rotulo;
        if (document.activeElement === document.body) foco?.focus({ preventScroll: true });
      }
    }
  });

/* ---- Situação do robô ---- */
function desenharSituacao() {
  $("#situacao").textContent = estado.pausado ? "⏸️ Robô pausado" : "✅ Robô ligado";
  $("#pausa").textContent = estado.pausado ? "Ligar" : "Pausar";
  const faltam = [!estado.whatsapp && "WhatsApp", !estado.instagram && "Instagram"].filter(Boolean);
  $("#conexoes").hidden = !faltam.length;
  $("#conexoes").textContent = `Falta configurar: ${faltam.join(" e ")}. Peça ajuda a quem instalou.`;
}

/* ---- Palavras-chave e mensagens ---- */
const campoTexto = (props) => criar("textarea", { rows: 3, maxLength: 1000, required: true, ...props });

// Um cartão por palavra-chave.
function blocoRegra(regra = { palavras: [], resposta: "" }) {
  const palavras = criar("input", { className: "palavras", value: regra.palavras.join(", "), required: true, autocapitalize: "none", placeholder: "Ex.: preço, valor" });
  const resposta = campoTexto({ className: "resposta", value: regra.resposta });
  const bloco = criar("fieldset", {},
    criar("label", {}, "Palavra-chave (várias? separe por vírgula)", palavras),
    criar("label", {}, "O robô responde", resposta));
  bloco.append(criar("button", {
    type: "button", className: "remover", textContent: "Remover",
    onclick: () => {
      if ((palavras.value || resposta.value) && !confirm("Remover esta palavra-chave? Ela só sai de vez quando você salvar.")) return;
      bloco.remove();
      conferirMudancas();
      $("#nova").focus({ preventScroll: true });
    },
  }));
  return bloco;
}

// Cria os campos na tela a partir do que está salvo.
function desenharMensagens() {
  const m = estado.mensagens;
  const dias = criar("fieldset", { className: "dias" }, criar("legend", { textContent: "Dias de atendimento" }),
    ...DIAS.map((nome, i) =>
      criar("label", {}, criar("input", { type: "checkbox", value: i, checked: m.horario.dias.includes(i) }), nome)));
  const hora = (id, titulo, valor) => criar("label", {}, titulo,
    criar("input", { type: "number", inputMode: "numeric", id, min: 0, max: 24, value: valor, required: true }));
  $("#campos").replaceChildren(dias,
    criar("div", { className: "horas" }, hora("inicio", "Abre às (hora)", m.horario.inicio), hora("fim", "Fecha às (hora)", m.horario.fim)),
    ...Object.entries(TEXTOS).map(([chave, titulo]) =>
      criar("label", {}, titulo, campoTexto({ id: chave, value: m[chave] ?? m.naoEntendi }))));
  $("#regras").replaceChildren(...m.regras.map(blocoRegra));
  salvo = JSON.stringify(lerMensagens());
  conferirMudancas();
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

const temMudancas = () => !!estado && JSON.stringify(lerMensagens()) !== salvo;

function conferirMudancas() {
  const mudou = temMudancas();
  const texto = mudou ? "Há mudanças não salvas." : "Tudo salvo.";
  if ($("#estado-salvo").textContent !== texto) $("#estado-salvo").textContent = texto;
  $("#estado-salvo").classList.toggle("pendente", mudou);
  $("#desfazer").hidden = !mudou;
  $(".barra").classList.toggle("fixa", mudou);
  $("#teste-alerta").hidden = !mudou;
}

// Mesmas exigências do servidor, mas apontando o campo com problema.
function validarCampos() {
  const inicio = $("#inicio"), fim = $("#fim");
  fim.setCustomValidity(Number(inicio.value) < Number(fim.value) ? "" : "A hora de fechar precisa ser depois da hora de abrir.");
  document.querySelectorAll("#regras .palavras").forEach((c) =>
    c.setCustomValidity(c.value.split(",").some((p) => p.trim()) ? "" : "Escreva pelo menos uma palavra."));
  document.querySelectorAll("#mensagens textarea").forEach((c) =>
    c.setCustomValidity(c.value.trim() ? "" : "Este texto não pode ficar vazio."));
}

/* ---- Eventos ---- */
$("#mostrar").addEventListener("change", (ev) => ($("#senha").type = ev.target.checked ? "text" : "password"));

ao("#entrar", "submit", async () => {
  senha = $("#senha").value;
  estado = await api("estado");
  $("#entrar").hidden = true;
  $("#painel").hidden = $("#topo").hidden = false;
  desenharSituacao();
  desenharMensagens();
  mostrarCampanha(estado.campanha);
  if (estado.campanha.rodando) $("#campanha").open = true;
}, "Entrando…");

ao("#pausa", "click", async () => {
  const pausar = !estado.pausado;
  if (pausar && !confirm("Pausar o robô? As clientes não vão receber respostas automáticas.")) return;
  await api("pausa", { pausado: pausar });
  estado.pausado = pausar;
  desenharSituacao();
}, "Aguarde…");

ao("#teste", "submit", async () => {
  const texto = $("#texto").value;
  const { resposta } = await api("simular", { texto });
  const fala = criar("p", { textContent: resposta ?? "(o robô fica em silêncio: depois de SAIR, escreva VOLTAR; depois de ATENDENTE, ele volta em 24 horas)" });
  $("#conversa").append(criar("p", { className: "eu", textContent: texto }), fala);
  if ($("#texto").value === texto) $("#texto").value = "";
  fala.scrollIntoView({ block: "nearest" });
}, "Testando…");

ao("#nova", "click", () => {
  const bloco = blocoRegra();
  $("#regras").append(bloco);
  conferirMudancas();
  bloco.querySelector("input").focus();
});

$("#mensagens").addEventListener("input", () => { validarCampos(); conferirMudancas(); });

ao("#desfazer", "click", () => {
  if (confirm("Descartar as mudanças e voltar ao que está salvo?")) desenharMensagens();
});

// Campo com erro dentro da parte recolhida: abre para o navegador poder mostrar.
$("#mensagens").addEventListener("invalid", (ev) => {
  const recolhido = ev.target.closest("details");
  if (recolhido) recolhido.open = true;
}, true);

// O navegador só envia o formulário se tudo for válido; confere antes do clique.
$("#salvar").addEventListener("click", validarCampos);

ao("#mensagens", "submit", async () => {
  const novas = lerMensagens();
  await api("mensagens", novas);
  estado.mensagens = novas;
  salvo = JSON.stringify(novas); // o que for digitado durante o envio continua "não salvo"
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

// Mostra a situação do envio real e continua conferindo enquanto ele roda.
function mostrarCampanha(c) {
  clearTimeout(relogio);
  $("#enviar").disabled = c.rodando;
  $("#simular").disabled = c.rodando;
  if (c.rodando) {
    dizer("Enviando… pode levar alguns minutos.");
    relogio = setTimeout(async () => {
      try { mostrarCampanha((await api("estado")).campanha); }
      catch (e) {
        dizer(`Não consegui ver o andamento. ${e.message} Toque em Ver andamento.`);
        $("#enviar").disabled = $("#simular").disabled = false;
      }
    }, 3000);
  } else if (c.resultado) {
    dizer(c.resultado.erro ? `O envio parou com erro: ${c.resultado.erro}` : `Envio terminado: ${resumo(c.resultado)}`);
  }
}

// Confere o preenchimento e devolve o que está escrito agora.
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
  // A mesma lista é simulada e enviada, mesmo que o campo seja editado no meio do caminho.
  const dados = lerCampanha();
  const { resultado } = await campanha(dados, false); // simula antes, para dizer quantas vão receber
  if (!resultado.enviados) return dizer(`Ninguém para receber: ${resumo(resultado, true)}`);
  const quantas = plural(resultado.enviados, "cliente", "clientes");
  if (!confirm(`Enviar mensagem de verdade para ${quantas}? Pode haver cobrança e não dá para desfazer.`)) return;
  await campanha(dados, true);
  // Espera o botão ser liberado por "ao" antes de travá-lo de novo.
  setTimeout(mostrarCampanha, 0, { rodando: true });
}, "Aguarde…");

ao("#atualizar", "click", async () => {
  const { campanha } = await api("estado");
  mostrarCampanha(campanha);
  if (!campanha.rodando && !campanha.resultado) dizer("Nenhum envio desde que o servidor ligou.");
}, "Consultando…");

// Avisa antes de fechar ou recarregar a página com algo não salvo.
window.addEventListener("beforeunload", (ev) => {
  if (temMudancas() || $("#csv").value !== CSV_INICIAL) ev.preventDefault();
});
