import { NextResponse } from "next/server"
import { createPasswordHash, createSession } from "@/lib/auth"
import { consumeAuthToken } from "@/lib/authTokens"
import { query } from "@/lib/db"

export async function POST(request: Request) {
  try {
    const { token, password } = await request.json()
    if (typeof token !== "string" || typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ error: "A valid token and password of at least 8 characters are required" }, { status: 400 })
    }

    const userId = await consumeAuthToken(token, "password_reset")
    if (!userId) return NextResponse.json({ error: "This reset link is invalid or expired" }, { status: 400 })

    const passwordHash = await createPasswordHash(password)
    const result = await query<{ id: string; email: string; role: "user" | "admin"; email_verified_at: string | null }>(
      "UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id, email, role, email_verified_at",
      [passwordHash, userId]
    )
    if (!result.rows[0]) return NextResponse.json({ error: "Account not found" }, { status: 400 })

    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !result.rows[0].email_verified_at) {
      return NextResponse.json({ success: true, verificationRequired: true })
    }

    await createSession(result.rows[0])
    return NextResponse.json({ success: true, verificationRequired: false })
  } catch (error) {
    console.error("Password reset failed", error)
    return NextResponse.json({ error: "Unable to reset password" }, { status: 500 })
  }
}