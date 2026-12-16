// Banco de dados.
// Produção: PostgreSQL online (variável DATABASE_URL).
// Desenvolvimento/testes: PGlite (Postgres local em arquivo), sem instalar nada.

const SCHEMA = `
CREATE TABLE IF NOT EXISTS clients (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL UNIQUE,
  instagram   TEXT NOT NULL,
  public_code TEXT NOT NULL UNIQUE,
  stamps      INTEGER NOT NULL DEFAULT 0 CHECK (stamps >= 0 AND stamps <= 10),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS client_sessions (
  token_hash TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS magic_links (
  token_hash TEXT PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS rewards (
  id         SERIAL PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'pendente',
  earned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at    TIMESTAMPTZ,
  service    TEXT,
  admin_user TEXT
);
CREATE INDEX IF NOT EXISTS rewards_status_idx ON rewards(status);
CREATE TABLE IF NOT EXISTS history (
  id         SERIAL PRIMARY KEY,
  client_id  TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  delta      INTEGER NOT NULL DEFAULT 0,
  qty_before INTEGER,
  qty_after  INTEGER,
  reason     TEXT,
  value      NUMERIC(10,2),
  admin_user TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS history_client_idx ON history(client_id, id);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_user TEXT NOT NULL,
  csrf       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
`;

let impl = null;

export async function initDb() {
  if (impl) return impl;
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX) || 5 });
    await pool.query(SCHEMA);
    impl = {
      kind: 'postgres',
      query: (sql, params) => pool.query(sql, params),
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query('BEGIN');
          const r = await fn({ query: (s, p) => c.query(s, p) });
          await c.query('COMMIT');
          return r;
        } catch (e) {
          await c.query('ROLLBACK').catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      close: () => pool.end(),
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = process.env.DATA_DIR || './data/pg';
    const db = new PGlite(dir);
    await db.waitReady;
    await db.exec(SCHEMA);
    impl = {
      kind: 'pglite',
      query: (sql, params) => db.query(sql, params),
      tx: (fn) => db.transaction((t) => fn({ query: (s, p) => t.query(s, p) })),
      close: () => db.close(),
    };
  }
  return impl;
}

export async function closeDb() {
  if (impl) {
    await impl.close();
    impl = null;
  }
}

export const db = {
  query: (s, p) => impl.query(s, p),
  tx: (fn) => impl.tx(fn),
  get kind() {
    return impl?.kind;
  },
};
