import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Lookup digests for random bearer tokens and rate-limit keys, never passwords.
// User passwords use bcrypt with a work factor of 12 in auth.ts.
export const hashToken = value => createHash('sha256').update(value).digest('hex')

export function secretValue(name, env = process.env) {
  if (env[name] && env[`${name}_FILE`]) throw new Error(`${name}: use a value or a secret file, not both`)
  return env[`${name}_FILE`] ? readFileSync(env[`${name}_FILE`], 'utf8').trim() : env[name] || ''
}

export function encryptionKey(previous = false) {
  const key = secretValue(previous ? 'ENCRYPTION_KEY_PREVIOUS' : 'ENCRYPTION_KEY')
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('Encryption requires a 32-byte hexadecimal key')
  return Buffer.from(key, 'hex')
}

export function encryptCredential(value) {
  if (!value) return null
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce)
  cipher.setAAD(Buffer.from('log-analyzer-ce:credential:v1'))
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return ['enc', 'v1', nonce.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join(':')
}

export function decryptCredential(value) {
  if (!value) return null
  if (!value.startsWith('enc:v1:')) throw new Error('Credential migration is required')
  const parts = value.split(':')
  if (parts.length !== 5) throw new Error('Invalid encrypted credential')
  for (const previous of [false, true]) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey(previous), Buffer.from(parts[2], 'base64url'))
      decipher.setAAD(Buffer.from('log-analyzer-ce:credential:v1'))
      decipher.setAuthTag(Buffer.from(parts[3], 'base64url'))
      return Buffer.concat([decipher.update(Buffer.from(parts[4], 'base64url')), decipher.final()]).toString('utf8')
    } catch { /* Try the previous key during an explicitly configured rotation. */ }
  }
  throw new Error('Unable to decrypt credential; verify encryption keys')
}

export function passwordError(password) {
  if (typeof password !== 'string' || [...password].length < 15) return 'Use a password of at least 15 characters'
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Passwords must not exceed 72 UTF-8 bytes'
  return null
}

export function positiveInteger(name, fallback, max = 1000000) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error(`Invalid ${name}`)
  return value
}

export const htmlEscape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
