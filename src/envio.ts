// CAMPANHA: só envia a quem consentiu, sem repetir e até o limite diário.
import { chave, type Banco } from "./db.ts";
import { EnvioIncerto } from "./meta.ts";

export type Cliente = { telefone: string; nome: string; consentimento: boolean };

/** CSV simples: telefone,nome,consentimento (sim/nao). A primeira linha é o título e é ignorada. */
export function lerCsv(texto: string): Cliente[] {
  return texto.split(/\r?\n/).slice(1).filter((l) => l.trim()).map((linha) => {
    const [telefone = "", nome = "", consentimento = ""] = linha.split(/[,;]/).map((x) => x.trim().replace(/^"(.*)"$/, "$1").trim()); // planilhas põem aspas
    return { telefone: telefone.replace(/\D/g, ""), nome, consentimento: consentimento.toLowerCase() === "sim" };
  });
}

export async function disparar(banco: Banco, clientes: Cliente[], o: {
  campanha: string; limite: number; simular: boolean;
  enviar: (c: Cliente) => Promise<void>; pausaMs?: number;
}) {
  const desde = Date.now() - 24 * 3600_000;
  let usados = banco.destinatariosDesde(desde); // só para a simulação; no envio real quem decide é o banco
  const r = { enviados: 0, pulados: 0, falhas: 0, pendentes: 0 };
  const vistos = new Set<string>();
  for (const c of clientes) {
    const numero = chave(c.telefone); // com e sem o nono dígito é a mesma pessoa
    const valido = c.consentimento && c.nome && /^55\d{10,11}$/.test(c.telefone);
    // O "SAIR" é conferido aqui, logo antes de cada envio.
    if (!valido || vistos.has(numero) || banco.contato("whatsapp", c.telefone)?.optout || banco.jaEnviado(o.campanha, c.telefone)) { r.pulados++; continue; }
    vistos.add(numero);
    if (o.simular) {
      if (!banco.enviadoDesde(c.telefone, desde)) {
        if (usados >= o.limite) { r.pendentes++; continue; }
        usados++;
      }
      r.enviados++;
      continue;
    }
    const reserva = banco.reservarEnvio(o.campanha, c.telefone, Date.now(), o.limite);
    if (reserva === "repetido") { r.pulados++; continue; }
    if (reserva === "limite") { r.pendentes++; continue; }
    try {
      await o.enviar(c);
      r.enviados++;
    } catch (e) {
      r.falhas++;
      // Na dúvida (a Meta pode ter aceitado) a reserva fica: melhor não receber do que receber duas vezes.
      const incerto = e instanceof EnvioIncerto;
      if (!incerto) banco.liberarEnvio(o.campanha, c.telefone);
      console.error(`Falha no final ${c.telefone.slice(-4)}${incerto ? " (pode ter sido enviada; não será repetida)" : ""}:`, (e as Error).message);
    }
    await new Promise((ok) => setTimeout(ok, o.pausaMs ?? 1000));
  }
  return r;
}
