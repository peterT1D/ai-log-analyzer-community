import { randomBytes } from "node:crypto"
import { withTransaction } from "@/lib/db"
import { createPasswordHash } from "@/lib/auth"
import { hashToken, passwordError } from "./security.mjs"
import { RequestError } from "./request"

export function registrationMode() {
  const mode = process.env.REGISTRATION_MODE || "closed"
  if (!["closed", "invite", "open"].includes(mode)) throw new Error("Invalid REGISTRATION_MODE")
  return mode
}

export async function registerUser(email: string, password: string, invitation?: string) {
  const mode = registrationMode()
  if (mode === "closed") throw new RequestError("Registration is closed. Contact the administrator.", 403)
  const message = passwordError(password)
  if (message) throw new RequestError(message)
  const passwordHash = await createPasswordHash(password)
  return withTransaction(async client => {
    if (mode === "invite") {
      const invited = invitation && await client.query("UPDATE invitations SET used_at = NOW() WHERE token_hash = $1 AND email = $2 AND used_at IS NULL AND expires_at > NOW() RETURNING id", [hashToken(invitation), email])
      if (!invited || !invited.rowCount) throw new RequestError("A valid invitation for this email is required", 403)
    }
    const result = await client.query<{ id: string }>("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [email, passwordHash])
    await client.query("INSERT INTO profiles (id) VALUES ($1)", [result.rows[0].id])
    return result.rows[0]
  })
}

export async function inviteUser(email: string, adminId: string) {
  const token = randomBytes(32).toString("hex")
  await withTransaction(async client => {
    await client.query("INSERT INTO invitations (email, token_hash, created_by, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '2 days')", [email, hashToken(token), adminId])
    await client.query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'invite_user')", [adminId])
  })
  return token
}
