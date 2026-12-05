import { NextResponse } from "next/server"
import { createSession, getUserByEmail, verifyPassword } from "@/lib/auth"
import { clearFailures, isRateLimited, loginRateLimitWindowSeconds, recordFailure } from "@/lib/rateLimit"

const DUMMY_PASSWORD_HASH = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json()
    const normalizedEmail = typeof email === "string" ? email.toLowerCase().trim() : ""
    const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || request.headers.get("x-real-ip")
      || "unknown"
    const keys = [`ip:${clientIp}`, `email:${normalizedEmail || "invalid"}`]

    if (isRateLimited(keys)) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(loginRateLimitWindowSeconds) } }
      )
    }

    const user = normalizedEmail && typeof password === "string"
      ? await getUserByEmail(normalizedEmail)
      : null
    const passwordMatches = await verifyPassword(password || "", user?.password_hash || DUMMY_PASSWORD_HASH)

    if (!user || !passwordMatches) {
      recordFailure(keys)
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 })
    }

    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.github_id && !user.email_verified_at) {
      return NextResponse.json({ error: "Please verify your email before signing in" }, { status: 403 })
    }

    clearFailures(keys)
    await createSession(user)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Password login failed", error)
    return NextResponse.json({ error: "Login service is temporarily unavailable" }, { status: 503 })
  }
}
