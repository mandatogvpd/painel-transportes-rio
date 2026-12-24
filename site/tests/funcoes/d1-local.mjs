// Banco D1 de teste: um SQLite de verdade em memória, criado com o mesmo arquivo .sql que vai para a Cloudflare.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function d1Local(arquivoSql) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL(`../../../infra/${arquivoSql}`, import.meta.url), "utf8"));
  return {
    db,
    todos: (sql, ...a) => db.prepare(sql).all(...a),
    prepare: (sql) => ({
      bind: (...a) => ({
        run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...a).changes) } }),
        all: async () => ({ results: db.prepare(sql).all(...a) }),
        first: async () => db.prepare(sql).get(...a) ?? null,
      }),
    }),
  };
}
