import { NextResponse } from "next/server"
import { createPasswordHash } from "@/lib/auth"
import { withTransaction } from "@/lib/db"
import { createAuthToken } from "@/lib/authTokens"
import { isEmailConfigured, sendVerificationEmail } from "@/lib/email"

export async function POST(request: Request) {
  try {
    const { email, password } = await request.json()
    const normalizedEmail = typeof email === "string" ? email.toLowerCase().trim() : ""
    if (!normalizedEmail || typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ error: "A valid email and password of at least 8 characters are required" }, { status: 400 })
    }

    const verificationRequired = process.env.REQUIRE_EMAIL_VERIFICATION === "true"
    if (verificationRequired && !isEmailConfigured()) {
      return NextResponse.json({ error: "Email verification requires SMTP. Contact this installation’s administrator." }, { status: 503 })
    }

    const passwordHash = await createPasswordHash(password)
    const user = await withTransaction(async (client) => {
      const result = await client.query<{ id: string }>(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", [normalizedEmail, passwordHash]
      )
      await client.query("INSERT INTO profiles (id) VALUES ($1)", [result.rows[0].id])
      return result.rows[0]
    })
    if (verificationRequired) {
      try {
        const token = await createAuthToken(user.id, "email_verification")
        await sendVerificationEmail(normalizedEmail, token)
      } catch {
        // The account exists; allow the user to retry delivery without re-registering.
        return NextResponse.json({ success: true, verificationRequired: true, emailDeliveryFailed: true })
      }
    }
    return NextResponse.json({ success: true, verificationRequired })
  } catch (error: unknown) {
    const message = error instanceof Error && "code" in error && error.code === "23505"
      ? "An account with that email already exists"
      : "Unable to create account"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
