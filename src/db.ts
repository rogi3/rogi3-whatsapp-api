// BANCO (SQLite): contatos, mensagens já tratadas, envios e ajustes.
import { DatabaseSync } from "node:sqlite";

export type Contato = { optout: number; humano_ate: number };

// Celulares brasileiros podem chegar da Meta sem o nono dígito: compara sem ele.
export function chave(id: string): string {
  return id.replace(/^55(\d{2})9(\d{8})$/, "55$1$2");
}

// Tabelas: contatos (quem saiu ou está com atendente), ajustes (o que o painel salvou),
// eventos (mensagens já tratadas, pois a Meta repete avisos) e envios (campanhas).
export function abrirBanco(arquivo: string) {
  const db = new DatabaseSync(arquivo);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL; -- leitura e escrita ao mesmo tempo, sem travar
    CREATE TABLE IF NOT EXISTS contatos (canal TEXT, id TEXT, optout INTEGER DEFAULT 0, humano_ate INTEGER DEFAULT 0, PRIMARY KEY (canal, id));
    CREATE TABLE IF NOT EXISTS ajustes (chave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE IF NOT EXISTS eventos (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS envios (campanha TEXT, id TEXT, quando INTEGER, PRIMARY KEY (campanha, id));
  `);
  // Bancos criados por versões antigas não têm a data dos eventos.
  const colunas = db.prepare("PRAGMA table_info(eventos)").all() as { name: string }[];
  if (!colunas.some((c) => c.name === "quando")) db.exec("ALTER TABLE eventos ADD COLUMN quando INTEGER DEFAULT 0");

  // Cada consulta é preparada uma única vez (mais rápido que preparar a cada mensagem).
  const q = {
    lerAjuste: db.prepare("SELECT valor FROM ajustes WHERE chave = ?"),
    gravarAjuste: db.prepare("INSERT INTO ajustes VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor"),
    novoEvento: db.prepare("INSERT OR IGNORE INTO eventos (id, quando) VALUES (?, ?)"),
    limparEventos: db.prepare("DELETE FROM eventos WHERE quando < ?"),
    contato: db.prepare("SELECT optout, humano_ate FROM contatos WHERE canal = ? AND id = ?"),
    salvarContato: db.prepare(`INSERT INTO contatos VALUES (?, ?, ?, ?)
      ON CONFLICT (canal, id) DO UPDATE SET optout = excluded.optout, humano_ate = excluded.humano_ate`),
    jaEnviado: db.prepare("SELECT 1 FROM envios WHERE campanha = ? AND id = ?"),
    enviadoDesde: db.prepare("SELECT 1 FROM envios WHERE id = ? AND quando > ?"),
    destinatarios: db.prepare("SELECT COUNT(DISTINCT id) AS n FROM envios WHERE quando > ?"),
    outrosDestinatarios: db.prepare("SELECT COUNT(DISTINCT id) AS n FROM envios WHERE quando > ? AND id <> ?"),
    inserirEnvio: db.prepare("INSERT INTO envios VALUES (?, ?, ?)"),
    apagarEnvio: db.prepare("DELETE FROM envios WHERE campanha = ? AND id = ?"),
  };
  const total = (linha: unknown) => (linha as { n: number }).n;
  const jaEnviado = (campanha: string, id: string) => !!q.jaEnviado.get(campanha, chave(id));

  return {
    // Configurações feitas pelo painel (mensagens editadas, robô pausado).
    lerAjuste: (k: string) => (q.lerAjuste.get(k) as { valor: string } | undefined)?.valor,
    gravarAjuste: (k: string, v: string) => void q.gravarAjuste.run(k, v),

    // false = a Meta repetiu um aviso que já foi tratado.
    eventoNovo: (id: string) => q.novoEvento.run(id, Date.now()).changes === 1,
    // A Meta só repete avisos por alguns dias; depois disso o registro pode ser apagado.
    limparEventos: (antesDe: number) => Number(q.limparEventos.run(antesDe).changes),

    contato: (canal: string, id: string) => q.contato.get(canal, chave(id)) as Contato | undefined,
    salvar: (canal: string, id: string, c: Contato) => void q.salvarContato.run(canal, chave(id), c.optout, c.humano_ate),

    jaEnviado,
    // O cliente já conta no limite desde "desde"? (não ocupa uma segunda vaga)
    enviadoDesde: (id: string, desde: number) => !!q.enviadoDesde.get(chave(id), desde),
    destinatariosDesde: (desde: number) => total(q.destinatarios.get(desde)),
    // Reserva a vaga ANTES de enviar. É uma transação só: o painel e o comando de campanha
    // rodando juntos não repetem o envio nem passam do limite de 24 h.
    reservarEnvio(campanha: string, id: string, quando: number, limite: number): "ok" | "repetido" | "limite" {
      const k = chave(id);
      db.exec("BEGIN IMMEDIATE");
      try {
        if (jaEnviado(campanha, id)) return "repetido";
        if (total(q.outrosDestinatarios.get(quando - 24 * 3600_000, k)) >= limite) return "limite";
        q.inserirEnvio.run(campanha, k, quando);
        return "ok";
      } finally {
        db.exec("COMMIT");
      }
    },
    // Só quando há certeza de que nada saiu: devolve a vaga para tentar de novo depois.
    liberarEnvio: (campanha: string, id: string) => void q.apagarEnvio.run(campanha, chave(id)),
  };
}
export type Banco = ReturnType<typeof abrirBanco>;
