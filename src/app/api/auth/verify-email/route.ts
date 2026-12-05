import { NextResponse } from "next/server"
import { query } from "@/lib/db"
import { consumeAuthToken } from "@/lib/authTokens"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const origin = process.env.APP_URL || url.origin
  const token = url.searchParams.get("token")
  if (!token) return NextResponse.redirect(new URL("/login?error=Invalid+verification+link", origin))

  const userId = await consumeAuthToken(token, "email_verification")
  if (!userId) return NextResponse.redirect(new URL("/login?error=This+verification+link+is+invalid+or+expired", origin))

  await query("UPDATE users SET email_verified_at = NOW() WHERE id = $1", [userId])
  return NextResponse.redirect(new URL("/login?verified=1", origin))
}