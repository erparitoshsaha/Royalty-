import pg from "pg";
import { hydrateRecord, serializeRecord } from "../src/utils/analytics.js";

const { Pool } = pg;

export function getPostgresConnectionString() {
  return String(
    process.env.POSTGRES_URL ||
      process.env.DATABASE_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.NEON_DATABASE_URL ||
      ""
  ).trim();
}

function resolveSslOption(connStr) {
  if (/sslmode=disable/i.test(connStr)) return false;
  if (/localhost|127\.0\.0\.1/i.test(connStr) && !/sslmode=require/i.test(connStr)) {
    return false;
  }
  return { rejectUnauthorized: false };
}

export async function createPostgresPersistence(connectionString) {
  const pool = new Pool({
    connectionString,
    ssl: resolveSslOption(connectionString),
    max: 5,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tkd_kv (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS tkd_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS tkd_records (
      row_idx INTEGER PRIMARY KEY,
      user_id TEXT NOT NULL,
      data JSONB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tkd_records_user_id ON tkd_records(user_id);
    CREATE TABLE IF NOT EXISTS tkd_import_history (
      seq INTEGER PRIMARY KEY,
      entry JSONB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tkd_access_requests (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS tkd_audit_logs (
      id TEXT PRIMARY KEY,
      seq INTEGER NOT NULL,
      data JSONB NOT NULL
    );
  `);

  async function loadAll() {
    const [kvRes, usersRes, recRes, histRes, reqRes, logRes] = await Promise.all([
      pool.query("SELECT key, value FROM tkd_kv"),
      pool.query("SELECT data FROM tkd_users ORDER BY id ASC"),
      pool.query("SELECT data FROM tkd_records ORDER BY row_idx ASC"),
      pool.query("SELECT entry FROM tkd_import_history ORDER BY seq ASC"),
      pool.query("SELECT data FROM tkd_access_requests ORDER BY created_at DESC"),
      pool.query("SELECT data FROM tkd_audit_logs ORDER BY seq ASC"),
    ]);

    const kv = Object.fromEntries(kvRes.rows.map((r) => [r.key, r.value]));
    return {
      sessionSecret: kv.session_secret || null,
      datasetMeta: kv.dataset_meta || null,
      revokedSids: Array.isArray(kv.revoked_sids) ? kv.revoked_sids : [],
      users: usersRes.rows.map((r) => r.data),
      records: recRes.rows.map((r) => hydrateRecord(r.data)),
      importHistory: histRes.rows.map((r) => r.entry),
      accessRequests: reqRes.rows.map((r) => r.data),
      auditLogs: logRes.rows.map((r) => r.data),
    };
  }

  async function saveAuthAndMeta(state) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO tkd_kv (key, value) VALUES
          ('session_secret', $1::jsonb),
          ('revoked_sids', $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [JSON.stringify(state.sessionSecret), JSON.stringify(state.revokedSids.slice(-200))]
      );

      await client.query("DELETE FROM tkd_users");
      if (state.users.length > 0) {
        await client.query(
          `INSERT INTO tkd_users (id, email, data)
           SELECT * FROM UNNEST($1::text[], $2::text[], $3::jsonb[])`,
          [
            state.users.map((u) => u.id),
            state.users.map((u) => u.email.toLowerCase()),
            state.users.map((u) => JSON.stringify(u)),
          ]
        );
      }

      await client.query("DELETE FROM tkd_access_requests");
      const reqSlice = state.accessRequests.slice(0, 100);
      if (reqSlice.length > 0) {
        await client.query(
          `INSERT INTO tkd_access_requests (id, data)
           SELECT * FROM UNNEST($1::text[], $2::jsonb[])`,
          [reqSlice.map((r) => r.id), reqSlice.map((r) => JSON.stringify(r))]
        );
      }

      await client.query("DELETE FROM tkd_audit_logs");
      const logSlice = state.auditLogs.slice(0, 200);
      if (logSlice.length > 0) {
        await client.query(
          `INSERT INTO tkd_audit_logs (id, seq, data)
           SELECT * FROM UNNEST($1::text[], $2::int[], $3::jsonb[])`,
          [
            logSlice.map((l) => l.id),
            logSlice.map((_l, i) => i),
            logSlice.map((l) => JSON.stringify(l)),
          ]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async function saveDataset(state) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO tkd_kv (key, value) VALUES ('dataset_meta', $1::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [JSON.stringify(state.datasetMeta)]
      );

      await client.query("TRUNCATE TABLE tkd_records");
      const serialized = state.records.map(serializeRecord);
      const batchSize = 1000;
      for (let i = 0; i < serialized.length; i += batchSize) {
        const chunk = serialized.slice(i, i + batchSize);
        await client.query(
          `INSERT INTO tkd_records (row_idx, user_id, data)
           SELECT * FROM UNNEST($1::int[], $2::text[], $3::jsonb[])`,
          [
            chunk.map((_r, idx) => i + idx),
            chunk.map((r) => String(r.userId || "")),
            chunk.map((r) => JSON.stringify(r)),
          ]
        );
      }

      await client.query("TRUNCATE TABLE tkd_import_history");
      const histSlice = state.importHistory.slice(0, 50);
      if (histSlice.length > 0) {
        await client.query(
          `INSERT INTO tkd_import_history (seq, entry)
           SELECT * FROM UNNEST($1::int[], $2::jsonb[])`,
          [
            histSlice.map((_h, idx) => idx),
            histSlice.map((h) => JSON.stringify(h)),
          ]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    mode: "postgres",
    loadAll,
    saveAuthAndMeta,
    saveDataset,
    close: () => pool.end(),
  };
}
