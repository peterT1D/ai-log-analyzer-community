import "server-only"
import { Pool, type PoolClient, type QueryResultRow } from "pg"
import { positiveInteger, secretValue } from "./security.mjs"

const globalForDb = globalThis as unknown as { pool?: Pool }

export const db = globalForDb.pool ?? new Pool({
  connectionString: secretValue("DATABASE_URL"),
  max: positiveInteger("DATABASE_POOL_MAX", 10, 100),
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  statement_timeout: 30000,
})

if (process.env.NODE_ENV !== "production") globalForDb.pool = db

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []) {
  return db.query<T>(text, values)
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db.connect()
  try {
    await client.query("BEGIN")
    const result = await work(client)
    await client.query("COMMIT")
    return result
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}
