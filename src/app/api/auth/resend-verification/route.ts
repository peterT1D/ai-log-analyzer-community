import { NextResponse } from "next/server"
import { createAuthToken } from "@/lib/authTokens"
import { sendVerificationEmail } from "@/lib/email"
import { query } from "@/lib/db"
import { z } from "zod"
import { readJson, emailSchema, RequestError, requestErrorResponse } from "@/lib/request"
import { limitAuthentication } from "@/lib/rateLimit"

export async function POST(request: Request) {
  try {
    const { email } = await readJson(request, z.object({ email: emailSchema }))
    await limitAuthentication(request, "resend", email)

    const result = await query<{ id: string; email: string; github_id: string | null; email_verified_at: string | null }>(
      "SELECT id, email, github_id, email_verified_at FROM users WHERE email = $1",
      [email]
    )
    const user = result.rows[0]
    if (user && !user.github_id && !user.email_verified_at) {
      const token = await createAuthToken(user.id, { tokenType: "email_verification" })
      await sendVerificationEmail(user.email, token)
    }
  } catch (error) {
    if (error instanceof RequestError) return requestErrorResponse(error)
    console.error("Verification email unavailable")
  }

  return NextResponse.json({ success: true })
}
