// ROBÔ: escolhe a resposta. Regras de "sair", "voltar" e "atendente" ficam aqui.
import type { Banco } from "./db.ts";

export type Mensagens = {
  horario: { dias: number[]; inicio: number; fim: number };
  saudacao: string; foraDoHorario: string; naoEntendi: string; atendente: string; saiu: string; voltou: string;
  midia?: string; // foto, áudio etc. sem palavra reconhecida
  regras: { palavras: string[]; resposta: string }[];
};

export function dentroDoHorario(h: Mensagens["horario"], agora: Date): boolean {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(agora);
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.find((x) => x.type === "weekday")!.value);
  const hora = Number(p.find((x) => x.type === "hour")!.value);
  return h.dias.includes(dia) && hora >= h.inicio && hora < h.fim;
}

/** Decide a resposta. Retorna null quando o robô deve ficar calado. */
export function responder(banco: Banco, m: Mensagens, canal: string, id: string, texto: string, agora = new Date(), midia = false): string | null {
  const existente = banco.contato(canal, id);
  const c = existente ?? { optout: 0, humano_ate: 0 };
  const t = texto.trim().toLowerCase();
  // Ignora pontuação, aspas e emojis nas pontas: "Sair.", "*SAIR*" e "sair 🙏" também valem.
  const comando = t.normalize("NFC").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  const salvar = () => banco.salvar(canal, id, c);

  // "parar promoções" é o texto do botão de descadastro dos modelos de marketing.
  if (["sair", "parar", "parar promoções", "parar promocoes"].includes(comando)) { c.optout = 1; salvar(); return m.saiu; }
  if (c.optout) {
    if (comando !== "voltar") return null;
    c.optout = 0; c.humano_ate = 0; salvar(); return m.voltou;
  }
  if (c.humano_ate > agora.getTime()) return null;
  if (t.includes("atendente")) { c.humano_ate = agora.getTime() + 24 * 3600_000; salvar(); return m.atendente; }

  salvar();
  const regra = m.regras.find((r) => r.palavras.some((p) => t.includes(p.toLowerCase())));
  const semRegra = (midia && m.midia) || m.naoEntendi;
  let resposta = regra?.resposta ?? (existente ? semRegra : m.saudacao);
  if (!dentroDoHorario(m.horario, agora)) resposta += "\n\n" + m.foraDoHorario;
  return resposta;
}
