import { NextResponse } from "next/server"
import { createAuthToken } from "@/lib/authTokens"
import { sendVerificationEmail } from "@/lib/email"
import { query } from "@/lib/db"

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : ""
    if (!email) return NextResponse.json({ success: true })

    const result = await query<{ id: string; email: string; github_id: string | null; email_verified_at: string | null }>(
      "SELECT id, email, github_id, email_verified_at FROM users WHERE email = $1",
      [email]
    )
    const user = result.rows[0]
    if (user && !user.github_id && !user.email_verified_at) {
      const token = await createAuthToken(user.id, "email_verification")
      await sendVerificationEmail(user.email, token)
    }
  } catch (error) {
    console.error("Verification email resend failed", error)
    return NextResponse.json({ error: "Email service is temporarily unavailable" }, { status: 503 })
  }

  return NextResponse.json({ success: true })
}