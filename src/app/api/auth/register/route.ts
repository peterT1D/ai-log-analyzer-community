import { NextResponse } from "next/server"
import { createAuthToken } from "@/lib/authTokens"
import { isEmailConfigured, sendVerificationEmail } from "@/lib/email"
import { registerUser, registrationMode } from "@/lib/registration"
import { credentialsSchema, readJson, RequestError, requestErrorResponse } from "@/lib/request"
import { limitAuthentication, withAuthSlot } from "@/lib/rateLimit"

export async function GET() {
  return NextResponse.json({ mode: registrationMode(), githubEnabled: Boolean(process.env.GITHUB_CLIENT_ID) }, { headers: { "Cache-Control": "no-store" } })
}

export async function POST(request: Request) {
  try {
    if (registrationMode() === "closed") throw new RequestError("Registration is closed. Contact the administrator.", 403)
    const { email: normalizedEmail, password, invitation } = await readJson(request, credentialsSchema)
    await limitAuthentication(request, "register", normalizedEmail)

    const verificationRequired = process.env.REQUIRE_EMAIL_VERIFICATION === "true"
    if (verificationRequired && !isEmailConfigured()) {
      return NextResponse.json({ error: "Email verification requires SMTP. Contact this installation’s administrator." }, { status: 503 })
    }

    const user = await withAuthSlot(() => registerUser(normalizedEmail, password, invitation))
    if (verificationRequired) {
      try {
        const token = await createAuthToken(user.id, { tokenType: "email_verification" })
        await sendVerificationEmail(normalizedEmail, token)
      } catch {
        // The account exists; allow the user to retry delivery without re-registering.
        return NextResponse.json({ success: true, verificationRequired: true, emailDeliveryFailed: true })
      }
    }
    return NextResponse.json({ success: true, verificationRequired })
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "23505") return NextResponse.json({ success: true, verificationRequired: process.env.REQUIRE_EMAIL_VERIFICATION === "true" })
    return requestErrorResponse(error)
  }
}
