import { randomBytes } from "node:crypto"
import type { PoolClient } from "pg"
import { withTransaction } from "@/lib/db"
import { hashToken } from "./security.mjs"

export type AuthTokenType = "email_verification" | "password_reset"

// Keep the token purpose separate from the returned random bearer credential.
export async function createAuthToken(userId: string, { tokenType }: { tokenType: AuthTokenType }) {
  const token = randomBytes(32).toString("hex")
  await withTransaction(async client => {
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId])
    await client.query("DELETE FROM auth_tokens WHERE user_id = $1 AND token_type = $2", [userId, tokenType])
    await client.query("INSERT INTO auth_tokens (user_id, token_hash, token_type, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour')", [userId, hashToken(token), tokenType])
  })
  return token
}

// The caller's changes and token consumption either commit together or roll back.
export async function consumeAuthToken<T>(token: string, tokenType: AuthTokenType, work: (client: PoolClient, userId: string) => Promise<T>): Promise<T | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null
  return withTransaction(async client => {
    const found = await client.query<{ user_id: string }>("SELECT user_id FROM auth_tokens WHERE token_hash = $1 AND token_type = $2", [hashToken(token), tokenType])
    const userId = found.rows[0]?.user_id
    if (!userId) return null
    // Always lock the user before tokens, matching token creation's lock order.
    await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId])
    const consumed = await client.query("UPDATE auth_tokens SET used_at = NOW() WHERE token_hash = $1 AND token_type = $2 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id", [hashToken(token), tokenType])
    if (!consumed.rowCount) return null
    const result = await work(client, userId)
    await client.query("DELETE FROM auth_tokens WHERE user_id = $1 AND token_type = $2", [userId, tokenType])
    return result
  })
}
