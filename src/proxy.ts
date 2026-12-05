// src/proxy.ts
import { NextResponse, type NextRequest } from "next/server"
import { jwtVerify } from "jose"
import { getSessionSecret } from "@/lib/sessionSecret"

const SESSION_COOKIE = "log_analyzer_session"

// 1. Next.js 16 expects the function to be named 'proxy'
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  let user: { id: string; role?: string } | null = null
  if (token) {
    try {
      const { payload } = await jwtVerify(token, getSessionSecret())
      if (payload.sub) user = { id: payload.sub, role: typeof payload.role === "string" ? payload.role : undefined }
    } catch { /* Invalid sessions are treated as anonymous. */ }
  }
  const url = request.nextUrl.clone()

  // Security Gates
  const isProtectedArea =
    url.pathname.startsWith("/dashboard") ||
    url.pathname.startsWith("/admin") ||
    url.pathname.startsWith("/analyze") ||
    url.pathname.startsWith("/incidents")

  if (!user && isProtectedArea) {
    url.pathname = "/login"
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

// 2. The matcher configuration remains exactly the same
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
}
