// CAMPANHA: só envia a quem consentiu, sem repetir e até o limite diário.
import type { Banco } from "./db.ts";

export type Cliente = { telefone: string; nome: string; consentimento: boolean };

/** CSV simples: telefone,nome,consentimento (sim/nao). */
export function lerCsv(texto: string): Cliente[] {
  return texto.split(/\r?\n/).slice(1).filter((l) => l.trim()).map((linha) => {
    const [telefone = "", nome = "", consentimento = ""] = linha.split(/[,;]/).map((x) => x.trim());
    return { telefone: telefone.replace(/\D/g, ""), nome, consentimento: consentimento.toLowerCase() === "sim" };
  });
}

export async function disparar(banco: Banco, clientes: Cliente[], o: {
  campanha: string; limite: number; simular: boolean;
  enviar: (c: Cliente) => Promise<void>; pausaMs?: number;
}) {
  let usados = banco.destinatariosDesde(Date.now() - 24 * 3600_000);
  const r = { enviados: 0, pulados: 0, falhas: 0, pendentes: 0 };
  const vistos = new Set<string>();
  for (const c of clientes) {
    const valido = c.consentimento && c.nome && /^55\d{10,11}$/.test(c.telefone);
    if (!valido || vistos.has(c.telefone) || banco.contato("whatsapp", c.telefone)?.optout || banco.jaEnviado(o.campanha, c.telefone)) { r.pulados++; continue; }
    vistos.add(c.telefone);
    if (usados >= o.limite) { r.pendentes++; continue; }
    usados++;
    if (o.simular) { r.enviados++; continue; }
    try {
      await o.enviar(c);
      banco.marcarEnvio(o.campanha, c.telefone, Date.now());
      r.enviados++;
    } catch (e) {
      r.falhas++;
      console.error(`Falha no final ${c.telefone.slice(-4)}:`, (e as Error).message);
    }
    await new Promise((ok) => setTimeout(ok, o.pausaMs ?? 1000));
  }
  return r;
}
