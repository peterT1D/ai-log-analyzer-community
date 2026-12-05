import { createHash, randomBytes } from "node:crypto"
import { query } from "@/lib/db"

export type AuthTokenType = "email_verification" | "password_reset"

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

export async function createAuthToken(userId: string, tokenType: AuthTokenType) {
  const token = randomBytes(32).toString("hex")
  await query("DELETE FROM auth_tokens WHERE user_id = $1 AND token_type = $2 AND used_at IS NULL", [userId, tokenType])
  await query(
    "INSERT INTO auth_tokens (user_id, token_hash, token_type, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour')",
    [userId, hashToken(token), tokenType]
  )
  return token
}

export async function consumeAuthToken(token: string, tokenType: AuthTokenType) {
  const result = await query<{ user_id: string }>(
    `UPDATE auth_tokens
     SET used_at = NOW()
     WHERE token_hash = $1 AND token_type = $2 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [hashToken(token), tokenType]
  )
  return result.rows[0]?.user_id || null
}