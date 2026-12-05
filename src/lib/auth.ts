import "server-only"
import { compare, hash } from "bcryptjs"
import { jwtVerify, SignJWT } from "jose"
import { cookies } from "next/headers"
import { query } from "@/lib/db"
import { getSessionSecret } from "@/lib/sessionSecret"

export const SESSION_COOKIE = "log_analyzer_session"

type SessionUser = { id: string; email: string; role: "user" | "admin" }

export async function createPasswordHash(password: string) {
  return hash(password, 12)
}

export async function verifyPassword(password: string, passwordHash: string) {
  return compare(password, passwordHash)
}

export async function createSession(user: SessionUser) {
  const token = await new SignJWT({ id: user.id, email: user.email, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getSessionSecret())

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL ? new URL(process.env.APP_URL).protocol === "https:" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  })
}

export async function clearSession() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!token) return null

  try {
    const { payload } = await jwtVerify(token, getSessionSecret())
    if (!payload.sub) return null
    const result = await query<{ id: string; email: string; role: "user" | "admin" }>(
      "SELECT id, email, role FROM users WHERE id = $1",
      [payload.sub]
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
