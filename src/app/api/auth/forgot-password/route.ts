import { NextResponse } from "next/server"
import { createAuthToken } from "@/lib/authTokens"
import { isEmailConfigured, sendPasswordResetEmail } from "@/lib/email"
import { query } from "@/lib/db"
import { z } from "zod"
import { readJson, emailSchema, RequestError, requestErrorResponse } from "@/lib/request"
import { limitAuthentication } from "@/lib/rateLimit"

export async function POST(request: Request) {
  if (!isEmailConfigured()) {
    return NextResponse.json({ error: "Password reset email is disabled. Contact this installation’s administrator." }, { status: 503 })
  }
  const genericResponse = NextResponse.json({ success: true })
  try {
    const { email } = await readJson(request, z.object({ email: emailSchema }))
    await limitAuthentication(request, "forgot", email)

    const result = await query<{ id: string; email: string }>("SELECT id, email FROM users WHERE email = $1", [email])
    const user = result.rows[0]
    if (user) {
      const token = await createAuthToken(user.id, { tokenType: "password_reset" })
      await sendPasswordResetEmail(user.email, token)
    }
  } catch (error) {
    if (error instanceof RequestError) return requestErrorResponse(error)
    console.error("Password reset email unavailable")
  }
  return genericResponse
}
