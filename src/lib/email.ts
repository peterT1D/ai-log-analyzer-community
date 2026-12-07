import "server-only"
import { createMailTransport } from "./smtp.mjs"
import { htmlEscape } from "./security.mjs"
export { isEmailConfigured } from "./smtp.mjs"

const appUrl = process.env.APP_URL || "http://localhost:3000"

async function sendLinkEmail(email: string, subject: string, heading: string, message: string, link: string, linkLabel: string) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER
  if (!from) throw new Error("SMTP_FROM is not configured")

  await createMailTransport().sendMail({
    from,
    to: email,
    subject,
    text: `${heading}\n\n${message}\n\n${link}`,
    html: `<h2>${htmlEscape(heading)}</h2><p>${htmlEscape(message)}</p><p><a href="${htmlEscape(link)}">${htmlEscape(linkLabel)}</a></p><p>This link expires in one hour.</p>`,
  })
}

export async function sendMail(email: string, subject: string, html: string, text: string) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER
  if (!from) throw new Error("SMTP_FROM is not configured")

  await createMailTransport().sendMail({
    from,
    to: email,
    subject,
    text,
    html,
  })
}

export function sendVerificationEmail(email: string, token: string) {
  const link = `${appUrl}/api/auth/verify-email?token=${encodeURIComponent(token)}`
  return sendLinkEmail(email, "Verify your Log Analyzer account", "Verify your email address", "Activate your account by clicking the button below.", link, "Verify email")
}

export function sendPasswordResetEmail(email: string, token: string) {
  const link = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`
  return sendLinkEmail(email, "Reset your Log Analyzer password", "Reset your password", "Use the link below to choose a new password.", link, "Reset password")
}
