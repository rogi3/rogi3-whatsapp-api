// PAINEL (lado do servidor): entrega as telas de ../painel e responde às rotas /api/*.
// Todas as rotas /api exigem a senha PAINEL_SENHA, enviada no cabeçalho Authorization.
import { readFileSync } from "node:fs";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { abrirBanco, type Banco } from "./db.ts";
import { responder, type Mensagens } from "./bot.ts";
import { disparar, lerCsv } from "./envio.ts";

export type OpcoesPainel = {
  senha: string;
  banco: Banco;
  mensagens: Mensagens; // o mesmo objeto usado pelo robô: alterar aqui vale na hora
  enviarModelo: (telefone: string, modelo: string, nome: string) => Promise<void>;
};

// Somente estes arquivos podem ser baixados pelo navegador.
const ARQUIVOS: Record<string, [string, string]> = {
  "/": ["index.html", "text/html"],
  "/painel.css": ["painel.css", "text/css"],
  "/painel.js": ["painel.js", "text/javascript"],
};

// Os arquivos do painel são lidos uma vez, ao ligar. Alterou uma tela? Reinicie o servidor.
const TELAS = new Map(Object.entries(ARQUIVOS).map(([rota, [nome, tipo]]) =>
  [rota, { tipo, conteudo: readFileSync(new URL(`../painel/${nome}`, import.meta.url)) }]));

const hash = (t: string) => createHash("sha256").update(t).digest();

function json(res: ServerResponse, status: number, dados: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(dados));
}

async function lerCorpo(req: IncomingMessage): Promise<any> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const p of req) {
    tamanho += p.length;
    if (tamanho > 500_000) throw new Error("Conteúdo grande demais");
    partes.push(p);
  }
  return JSON.parse(Buffer.concat(partes).toString() || "{}");
}

/** Confere o formato antes de salvar, para um erro de digitação não derrubar o robô. */
export function mensagensValidas(m: any): m is Mensagens {
  const texto = (v: unknown) => typeof v === "string" && v.trim() !== "" && v.length <= 1000;
  const h = m?.horario;
  return !!h && Array.isArray(h.dias) && h.dias.every((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6)
    && Number.isInteger(h.inicio) && Number.isInteger(h.fim) && h.inicio >= 0 && h.fim <= 24 && h.inicio < h.fim
    && ["saudacao", "foraDoHorario", "naoEntendi", "atendente", "saiu", "voltou"].every((k) => texto(m[k]))
    && (m.midia === undefined || texto(m.midia))
    && Array.isArray(m.regras) && m.regras.every((r: any) => texto(r?.resposta) && Array.isArray(r.palavras) && r.palavras.length > 0 && r.palavras.every(texto));
}

export function criarPainel({ senha, banco, mensagens, enviarModelo }: OpcoesPainel) {
  const ensaio = abrirBanco(":memory:"); // o simulador não toca nos dados reais
  let campanha = { rodando: false, resultado: null as unknown };
  let erros: number[] = []; // trava simples contra tentativas de senha

  return async function painel(req: IncomingMessage, res: ServerResponse, caminho: string) {
    const tela = TELAS.get(caminho);
    if (req.method === "GET" && tela) {
      res.writeHead(200, {
        "content-type": `${tela.tipo}; charset=utf-8`,
        "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
      });
      return res.end(tela.conteudo);
    }
    if (!caminho.startsWith("/api/")) return json(res, 404, { erro: "Não encontrado" });
    if (senha.length < 8) return json(res, 503, { erro: "Defina PAINEL_SENHA (mínimo 8 caracteres) e reinicie." });

    erros = erros.filter((t) => t > Date.now() - 60_000);
    if (erros.length >= 10) return json(res, 429, { erro: "Muitas tentativas. Espere 1 minuto." });
    const recebida = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
    if (!timingSafeEqual(hash(encodeURIComponent(senha)), hash(recebida))) {
      erros.push(Date.now());
      return json(res, 401, { erro: "Senha incorreta" });
    }

    try {
      const rota = `${req.method} ${caminho}`;

      if (rota === "GET /api/estado") {
        const tem = (n: string) => !!process.env[n];
        return json(res, 200, {
          mensagens,
          pausado: banco.lerAjuste("pausado") === "1",
          whatsapp: tem("WHATSAPP_TOKEN") && tem("WHATSAPP_PHONE_ID") && tem("APP_SECRET"),
          instagram: tem("INSTAGRAM_TOKEN") && (tem("INSTAGRAM_APP_SECRET") || tem("APP_SECRET")),
          campanha,
        });
      }
      const corpo = await lerCorpo(req);

      if (rota === "POST /api/pausa") {
        banco.gravarAjuste("pausado", corpo.pausado ? "1" : "0");
        return json(res, 200, { ok: true });
      }
      if (rota === "POST /api/mensagens") {
        if (!mensagensValidas(corpo)) return json(res, 400, { erro: "Confira os campos: nada pode ficar vazio e o início deve ser antes do fim." });
        Object.assign(mensagens, corpo);
        banco.gravarAjuste("mensagens", JSON.stringify(corpo)); // sobrevive a reinícios
        return json(res, 200, { ok: true });
      }
      // Usa um banco só de teste: nada é enviado nem gravado nos contatos reais.
      if (rota === "POST /api/simular") {
        const resposta = responder(ensaio, mensagens, "whatsapp", "teste", String(corpo.texto ?? ""));
        return json(res, 200, { resposta });
      }
      // Sem "enviar: true" é só simulação. Um envio real por vez.
      if (rota === "POST /api/campanha") {
        const modelo = String(corpo.modelo ?? "").trim();
        if (!/^[a-z0-9_]+$/.test(modelo)) return json(res, 400, { erro: "Nome do modelo: use letras minúsculas, números e _" });
        if (campanha.rodando) return json(res, 409, { erro: "Já existe um envio em andamento." });
        const simular = corpo.enviar !== true;
        const tarefa = disparar(banco, lerCsv(String(corpo.csv ?? "")), {
          campanha: modelo, limite: 250, simular,
          enviar: (c) => enviarModelo(c.telefone, modelo, c.nome),
        });
        if (simular) return json(res, 200, { resultado: await tarefa });
        // O envio real demora (1 por segundo): roda em segundo plano.
        campanha = { rodando: true, resultado: null };
        tarefa.then((r) => (campanha = { rodando: false, resultado: r }))
          .catch((e) => (campanha = { rodando: false, resultado: { erro: e.message } }));
        return json(res, 202, { iniciado: true });
      }
      return json(res, 404, { erro: "Não encontrado" });
    } catch (e) {
      return json(res, 400, { erro: (e as Error).message });
    }
  };
}
