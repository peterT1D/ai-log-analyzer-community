import nodemailer from 'nodemailer'

// A relay may omit authentication. Partial credentials are a configuration error.
export function isEmailConfigured() {
  const { SMTP_HOST, SMTP_FROM, SMTP_USER, SMTP_PASSWORD } = process.env
  return Boolean(SMTP_HOST?.trim() && (SMTP_FROM?.trim() || SMTP_USER?.trim()) && Boolean(SMTP_USER) === Boolean(SMTP_PASSWORD))
}

export function createMailTransport() {
  if (!isEmailConfigured()) throw new Error('SMTP is not configured')
  const port = Number(process.env.SMTP_PORT || 587)
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  })
}
