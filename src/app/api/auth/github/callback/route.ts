import { randomBytes, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createPasswordHash, createSession } from "@/lib/auth"
import { withTransaction } from "@/lib/db"
import { secretValue } from "@/lib/security.mjs"
import { registrationMode } from "@/lib/registration"
import { limitAuthentication } from "@/lib/rateLimit"

type GithubUser = { id: number; email: string | null }
type GithubEmail = { email: string; primary: boolean; verified: boolean }

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = process.env.APP_URL || "http://localhost:3000"
  const cookieStore = await cookies()
  const expectedState = cookieStore.get("github_oauth_state")?.value
  const state = url.searchParams.get("state")
  cookieStore.delete("github_oauth_state")

  if (!expectedState || !state || expectedState.length !== state.length || !timingSafeEqual(Buffer.from(expectedState), Buffer.from(state))) {
    return NextResponse.redirect(new URL("/login?error=Invalid+GitHub+login+state", origin))
  }

  const code = url.searchParams.get("code")
  const clientId = process.env.GITHUB_CLIENT_ID
  const clientSecret = secretValue("GITHUB_CLIENT_SECRET")
  if (!code || !clientId || !clientSecret) return NextResponse.redirect(new URL("/login?error=GitHub+login+failed", origin))

  try {
    await limitAuthentication(request, "oauth-callback")
    const callbackUrl = new URL("/api/auth/github/callback", origin).toString()
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: callbackUrl }),
      signal: AbortSignal.timeout(15000),
    })
    const token = await tokenResponse.json() as { access_token?: string }
    if (!tokenResponse.ok || !token.access_token) throw new Error("GitHub token exchange failed")

    const headers = { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
    const [profileResponse, emailsResponse] = await Promise.all([
      fetch("https://api.github.com/user", { headers, signal: AbortSignal.timeout(15000) }),
      fetch("https://api.github.com/user/emails", { headers, signal: AbortSignal.timeout(15000) }),
    ])
    const profile = await profileResponse.json() as GithubUser
    const emails = await emailsResponse.json() as GithubEmail[]
    if (!profileResponse.ok || !emailsResponse.ok || !Array.isArray(emails)) throw new Error("GitHub profile lookup failed")
    const email = emails.find((item) => item.primary === true && item.verified === true)?.email || emails.find((item) => item.verified === true)?.email
    if (!Number.isSafeInteger(profile.id) || profile.id < 1 || typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("GitHub did not provide a verified email")

    const user = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string; email: string; role: "user" | "admin"; github_id: string | null }>(
        "SELECT id, email, role, github_id FROM users WHERE github_id = $1 OR email = $2 FOR UPDATE",
        [String(profile.id), email.toLowerCase().trim()]
      )
      if (existing.rows[0]) {
        if (existing.rows.length !== 1 || (existing.rows[0].github_id && existing.rows[0].github_id !== String(profile.id))) {
          throw new Error("GitHub account conflicts with an existing account")
        }
        // A matching email alone is never permission to link a password account.
        if (!existing.rows[0].github_id) throw new Error("Sign in with the existing account; automatic linking is disabled")
        await client.query("UPDATE users SET github_id = $1, email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $2", [String(profile.id), existing.rows[0].id])
        return existing.rows[0]
      }

      if (registrationMode() !== "open") throw new Error("Registration is restricted; contact the administrator")
      const passwordHash = await createPasswordHash(randomBytes(32).toString("hex"))
      const inserted = await client.query<{ id: string; email: string; role: "user" | "admin" }>(
        "INSERT INTO users (email, password_hash, github_id, email_verified_at) VALUES ($1, $2, $3, NOW()) RETURNING id, email, role",
        [email.toLowerCase().trim(), passwordHash, String(profile.id)]
      )
      await client.query("INSERT INTO profiles (id) VALUES ($1)", [inserted.rows[0].id])
      return inserted.rows[0]
    })

    await createSession(user)
    return NextResponse.redirect(new URL("/dashboard", origin))
  } catch (error) {
    console.error("GitHub OAuth failed; verify configuration and registration policy")
    const message = error instanceof Error && /column|relation|database/i.test(error.message)
      ? "GitHub login needs the latest database schema"
      : "GitHub login failed"
    const loginUrl = new URL("/login", origin)
    loginUrl.searchParams.set("error", message)
    return NextResponse.redirect(loginUrl)
  }
}
