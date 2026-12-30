// Uso: npm run campanha -- clientes.csv nome_do_modelo [--enviar]
import { readFileSync } from "node:fs";
import { abrirBanco } from "./db.ts";
import { disparar, lerCsv } from "./envio.ts";
import { enviarModelo } from "./meta.ts";

const [arquivo, modelo, flag] = process.argv.slice(2);
if (!arquivo || !modelo) {
  console.log("Uso: npm run campanha -- clientes.csv nome_do_modelo [--enviar]");
  process.exit(1);
}
const simular = flag !== "--enviar";
const r = await disparar(abrirBanco(process.env.BANCO || "dados.sqlite"), lerCsv(readFileSync(arquivo, "utf8")), {
  campanha: modelo, limite: 250, simular,
  enviar: (c) => enviarModelo(c.telefone, modelo, c.nome),
});
console.log(simular ? "SIMULAÇÃO (nada foi enviado):" : "Resultado:", r);
