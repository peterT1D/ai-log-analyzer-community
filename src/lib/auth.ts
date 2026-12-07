import "server-only"
import { compare, hash } from "bcryptjs"
import { jwtVerify, SignJWT } from "jose"
import { cookies } from "next/headers"
import { query } from "@/lib/db"
import { getSessionSecret } from "@/lib/sessionSecret"
import { randomBytes } from "node:crypto"
import { hashToken, positiveInteger } from "./security.mjs"
import { withTransaction } from "@/lib/db"

export const SESSION_COOKIE = "log_analyzer_session"

type SessionUser = { id: string; email: string; role: "user" | "admin" }

export async function createPasswordHash(password: string) {
  return hash(password, 12)
}

export async function verifyPassword(password: string, passwordHash: string) {
  return compare(password, passwordHash)
}

export async function createSession(user: SessionUser) {
  const ttl = positiveInteger("SESSION_TTL_HOURS", 24 * 30, 24 * 365)
  if (!ttl) throw new Error("SESSION_TTL_HOURS must be positive")
  const token = await new SignJWT({ id: user.id, email: user.email, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setJti(randomBytes(32).toString("hex"))
    .setExpirationTime(`${ttl}h`)
    .sign(getSessionSecret())

  await withTransaction(async client => {
    const locked = await client.query("SELECT id, password_hash FROM users WHERE id = $1 FOR UPDATE", [user.id])
    if (!locked.rowCount) throw new Error("Account no longer exists")
    // Login may have verified a password just before a simultaneous reset.
    const verifiedHash = (user as SessionUser & { password_hash?: string }).password_hash
    if (verifiedHash && verifiedHash !== locked.rows[0].password_hash) throw new Error("Credentials changed; sign in again")
    await client.query("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + ($3::int * INTERVAL '1 hour'))", [user.id, hashToken(token), ttl])
  })

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL ? new URL(process.env.APP_URL).protocol === "https:" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * ttl,
  })
}

export async function clearSession() {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)])
  cookieStore.delete(SESSION_COOKIE)
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, getSessionSecret())
    if (!payload.sub) return null
    const result = await query<{ id: string; email: string; role: "user" | "admin" }>(
      "SELECT u.id, u.email, u.role FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = $1 AND s.token_hash = $2 AND s.expires_at > NOW()",
      [payload.sub, hashToken(token)]
    )
    const databaseUser = result.rows[0]
    if (!databaseUser) return null
    return {
      id: databaseUser.id,
      email: databaseUser.email,
      role: databaseUser.role,
    }
  } catch {
    return null
  }
}

export async function getUserByEmail(email: string) {
    const result = await query<{ id: string; email: string; password_hash: string; github_id: string | null; email_verified_at: string | null; role: "user" | "admin" }>(
      "SELECT id, email, password_hash, github_id, email_verified_at, role FROM users WHERE email = $1",
    [email.toLowerCase().trim()]
  )
  return result.rows[0] ?? null
}

export async function requireUser() {
  const user = await getCurrentUser()
  if (!user) throw new Error("Unauthorized")
  return user
}

export async function requireAdmin() {
  const user = await requireUser()
  if (user.role !== "admin") throw new Error("Forbidden")
  return user
}
