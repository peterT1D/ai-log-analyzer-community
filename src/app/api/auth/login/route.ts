import { NextResponse } from "next/server"
import { createSession, getUserByEmail, verifyPassword } from "@/lib/auth"
import { limitAuthentication, withAuthSlot } from "@/lib/rateLimit"
import { credentialsSchema, readJson, requestErrorResponse } from "@/lib/request"

const DUMMY_PASSWORD_HASH = "$2b$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"

export async function POST(request: Request) {
  try {
    const { email, password } = await readJson(request, credentialsSchema)
    await limitAuthentication(request, "login", email)
    const user = await getUserByEmail(email)
    const passwordMatches = await withAuthSlot(() => verifyPassword(password, user?.password_hash || DUMMY_PASSWORD_HASH))

    if (!user || !passwordMatches) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 })
    }

    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.github_id && !user.email_verified_at) {
      return NextResponse.json({ error: "Please verify your email before signing in" }, { status: 403 })
    }

    await createSession(user)
    return NextResponse.json({ success: true })
  } catch (error) {
    return requestErrorResponse(error)
  }
}
