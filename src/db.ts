// BANCO (SQLite): contatos, mensagens já tratadas, envios e ajustes.
import { DatabaseSync } from "node:sqlite";

export type Contato = { optout: number; humano_ate: number };

// Celulares brasileiros podem chegar da Meta sem o nono dígito: compara sem ele.
export function chave(id: string): string {
  return id.replace(/^55(\d{2})9(\d{8})$/, "55$1$2");
}

export function abrirBanco(arquivo: string) {
  const db = new DatabaseSync(arquivo);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS contatos (canal TEXT, id TEXT, optout INTEGER DEFAULT 0, humano_ate INTEGER DEFAULT 0, PRIMARY KEY (canal, id));
    CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE IF NOT EXISTS eventos (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS envios (campanha TEXT, id TEXT, quando INTEGER, PRIMARY KEY (campanha, id));
  `);
  return {
    // Configurações feitas pelo painel (mensagens editadas, robô pausado).
    lerAjuste: (k: string) => (db.prepare("SELECT valor FROM ajustes WHERE chave = ?").get(k) as { valor: string } | undefined)?.valor,
    gravarAjuste: (k: string, v: string) =>
      db.prepare("INSERT INTO ajustes VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor").run(k, v),
    eventoNovo: (id: string) => db.prepare("INSERT OR IGNORE INTO eventos VALUES (?)").run(id).changes === 1,
    contato: (canal: string, id: string) =>
      db.prepare("SELECT optout, humano_ate FROM contatos WHERE canal = ? AND id = ?").get(canal, chave(id)) as Contato | undefined,
    salvar(canal: string, id: string, c: Contato) {
      db.prepare(`INSERT INTO contatos VALUES (?, ?, ?, ?)
        ON CONFLICT (canal, id) DO UPDATE SET optout = excluded.optout, humano_ate = excluded.humano_ate`)
        .run(canal, chave(id), c.optout, c.humano_ate);
    },
    jaEnviado: (campanha: string, id: string) => !!db.prepare("SELECT 1 FROM envios WHERE campanha = ? AND id = ?").get(campanha, chave(id)),
    marcarEnvio: (campanha: string, id: string, quando: number) =>
      db.prepare("INSERT OR IGNORE INTO envios VALUES (?, ?, ?)").run(campanha, chave(id), quando),
    destinatariosDesde: (desde: number) =>
      (db.prepare("SELECT COUNT(DISTINCT id) AS n FROM envios WHERE quando > ?").get(desde) as { n: number }).n,
  };
}
export type Banco = ReturnType<typeof abrirBanco>;
