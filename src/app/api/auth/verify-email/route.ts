import { NextResponse } from "next/server"
import { consumeAuthToken } from "@/lib/authTokens"
import { limitAuthentication } from "@/lib/rateLimit"
import { requestErrorResponse } from "@/lib/request"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = process.env.APP_URL || "http://localhost:3000"
  const token = url.searchParams.get("token")
  if (!token) return NextResponse.redirect(new URL("/login?error=Invalid+verification+link", origin))

  try {
  await limitAuthentication(request, "verify")
  const userId = await consumeAuthToken(token, "email_verification", async (client, id) => {
    await client.query("UPDATE users SET email_verified_at = NOW() WHERE id = $1", [id])
    return id
  })
  if (!userId) return NextResponse.redirect(new URL("/login?error=This+verification+link+is+invalid+or+expired", origin))

  return NextResponse.redirect(new URL("/login?verified=1", origin))
  } catch (error) { return requestErrorResponse(error) }
}
