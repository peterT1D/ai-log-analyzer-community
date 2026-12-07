import { randomUUID } from "node:crypto"
import ipaddr from "ipaddr.js"
import { db, query, withTransaction } from "@/lib/db"
import { hashToken, positiveInteger } from "./security.mjs"
import { cleanupSecurityRecords } from "../../scripts/security-cleanup.mjs"
import { RequestError } from "./request"

export const loginRateLimitWindowSeconds = 15 * 60

export function clientAddress(request: Request) {
  // Next's Request does not expose a trusted TCP peer. Forwarded headers are
  // ignored unless an operator explicitly trusts a proxy that overwrites them.
  if (process.env.TRUST_PROXY_HEADERS !== "true") return "untrusted"
  const hops = positiveInteger("TRUSTED_PROXY_HOPS", 1, 10)
  if (!hops) throw new Error("TRUSTED_PROXY_HOPS must be positive")
  const chain = request.headers.get("x-forwarded-for")?.split(",").map(item => item.trim()) || []
  const candidate = chain[chain.length - hops]
  if (!candidate || !ipaddr.isValid(candidate)) return "untrusted"
  return ipaddr.process(candidate).toString()
}

export async function consumeRateLimit(keys: string[], maximum = 5, seconds = loginRateLimitWindowSeconds) {
  await cleanupSecurityRecords(db)
  const hashes = [...new Set(keys.map(key => hashToken(key)))].sort()
  const result = await query<{ attempts: number }>(`INSERT INTO rate_limits (key, attempts, reset_at)
    SELECT key, 1, NOW() + ($3::int * INTERVAL '1 second') FROM unnest($1::text[]) key
    ON CONFLICT (key) DO UPDATE SET
      attempts = CASE WHEN rate_limits.reset_at <= NOW() THEN 1 ELSE LEAST(rate_limits.attempts + 1, $2::int + 1) END,
      reset_at = CASE WHEN rate_limits.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
    RETURNING attempts`, [hashes, maximum, seconds])
  if (result.rows.some(row => row.attempts > maximum)) throw new RequestError("Too many requests. Please try again later.", 429)
}

export async function limitAuthentication(request: Request, action: string, account = "") {
  await consumeRateLimit([`${action}:address:${clientAddress(request)}`], 100)
  if (account) await consumeRateLimit([`${action}:account:${account}`])
}

export async function withAuthSlot<T>(work: () => Promise<T>): Promise<T> {
  const token = randomUUID()
  await withTransaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ce-auth-slots'))")
    const count = await client.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM auth_attempts WHERE expires_at > NOW()")
    if (count.rows[0].n >= positiveInteger("AUTH_MAX_CONCURRENT", 8, 100)) throw new RequestError("Authentication is busy. Please try again shortly.", 429)
    await client.query("INSERT INTO auth_attempts (token, expires_at) VALUES ($1, NOW() + INTERVAL '2 minutes')", [token])
  })
  try { return await work() }
  finally { await query("DELETE FROM auth_attempts WHERE token = $1", [token]) }
}
