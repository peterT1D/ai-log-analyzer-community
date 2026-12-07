import { NextResponse, type NextRequest } from "next/server"
import { jwtVerify } from "jose"
import { getSessionSecret } from "@/lib/sessionSecret"
import { randomBytes } from "node:crypto"

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  const origin = new URL(process.env.APP_URL || "http://localhost:3000").origin
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(request.method)
  if (path.startsWith("/api/") && unsafe) {
    const supplied = request.headers.get("origin")
    if ((supplied && supplied !== origin) || request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 })
    }
  }
  const resource = path.match(/^\/api\/(?:incidents|admin\/users|admin\/feedback)\/([^/]+)/)?.[1]
  if (resource && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resource)) {
    return NextResponse.json({ error: "Invalid resource identifier" }, { status: 400 })
  }
  const token = request.cookies.get("log_analyzer_session")?.value
  let authenticated = false
  if (token) {
    try { authenticated = Boolean((await jwtVerify(token, getSessionSecret())).payload.sub) }
    catch { /* The database check in auth.ts remains authoritative. */ }
  }
  const protectedPage = /^\/(dashboard|admin|analyze|incidents|account|monitor|logs|feedback)(\/|$)/.test(path)
  if (!authenticated && protectedPage) return NextResponse.redirect(new URL("/login", origin))

  const requestHeaders = new Headers(request.headers)
  const nonce = randomBytes(18).toString("base64")
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'${process.env.NODE_ENV === "development" ? " ws: wss:" : ""}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
  if (!path.startsWith("/api/")) {
    requestHeaders.set("x-nonce", nonce)
    requestHeaders.set("Content-Security-Policy", csp)
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  if (!path.startsWith("/api/")) response.headers.set("Content-Security-Policy", csp)
  response.headers.set("X-Content-Type-Options", "nosniff")
  response.headers.set("X-Frame-Options", "DENY")
  response.headers.set("Referrer-Policy", "no-referrer")
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  response.headers.set("Cache-Control", "private, no-store")
  if (origin.startsWith("https:")) response.headers.set("Strict-Transport-Security", "max-age=31536000")
  if (path.startsWith("/share/")) response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
  return response
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
