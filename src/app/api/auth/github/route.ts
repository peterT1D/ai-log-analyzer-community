import { randomBytes } from "node:crypto"
import { NextResponse } from "next/server"
import { cookies } from "next/headers"

export async function GET(request: Request) {
  const clientId = process.env.GITHUB_CLIENT_ID
  if (!clientId) return NextResponse.redirect(new URL("/login?error=GitHub+login+is+not+configured", request.url))

  const state = randomBytes(32).toString("hex")
  const cookieStore = await cookies()
  cookieStore.set("github_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL ? new URL(process.env.APP_URL).protocol === "https:" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  })

  const callbackUrl = new URL("/api/auth/github/callback", process.env.APP_URL || new URL(request.url).origin).toString()
  const githubUrl = new URL("https://github.com/login/oauth/authorize")
  githubUrl.searchParams.set("client_id", clientId)
  githubUrl.searchParams.set("redirect_uri", callbackUrl)
  githubUrl.searchParams.set("scope", "read:user user:email")
  githubUrl.searchParams.set("state", state)
  return NextResponse.redirect(githubUrl)
}