import { NextResponse } from "next/server"
import { createAuthToken } from "@/lib/authTokens"
import { isEmailConfigured, sendPasswordResetEmail } from "@/lib/email"
import { query } from "@/lib/db"

export async function POST(request: Request) {
  if (!isEmailConfigured()) {
    return NextResponse.json({ error: "Password reset email is disabled. Contact this installation’s administrator." }, { status: 503 })
  }
  const genericResponse = NextResponse.json({ success: true })
  try {
    const body = await request.json()
    const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : ""
    if (!email) return genericResponse

    const result = await query<{ id: string; email: string }>("SELECT id, email FROM users WHERE email = $1", [email])
    const user = result.rows[0]
    if (user) {
      const token = await createAuthToken(user.id, "password_reset")
      await sendPasswordResetEmail(user.email, token)
    }
  } catch (error) {
    console.error("Password reset request failed", error)
  }
  return genericResponse
}