import { NextResponse } from "next/server"
import { z } from "zod"
import { createPasswordHash, createSession } from "@/lib/auth"
import { consumeAuthToken } from "@/lib/authTokens"
import { readJson, tokenSchema, RequestError, requestErrorResponse } from "@/lib/request"
import { passwordError } from "@/lib/security.mjs"
import { limitAuthentication, withAuthSlot } from "@/lib/rateLimit"

export async function POST(request: Request) {
  try {
    const { token, password } = await readJson(request, z.object({ token: tokenSchema, password: z.string().max(1024) }))
    await limitAuthentication(request, "reset", token)
    const error = passwordError(password)
    if (error) throw new RequestError(error)
    const passwordHash = await withAuthSlot(() => createPasswordHash(password))
    const user = await consumeAuthToken(token, "password_reset", async (client, userId) => {
      const result = await client.query<{ id: string; email: string; role: "user" | "admin"; email_verified_at: string | null }>("UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id, email, role, email_verified_at", [passwordHash, userId])
      await client.query("DELETE FROM sessions WHERE user_id = $1", [userId])
      await client.query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'password_reset')", [userId])
      return result.rows[0]
    })
    if (!user) throw new RequestError("This reset link is invalid or expired")
    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.email_verified_at) return NextResponse.json({ success: true, verificationRequired: true })
    await createSession(user)
    return NextResponse.json({ success: true, verificationRequired: false })
  } catch (error) { return requestErrorResponse(error) }
}
