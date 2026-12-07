import { z } from "zod"

export class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

// Enforce a byte bound while reading, including requests without Content-Length.
export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes = 16 * 1024): Promise<T> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new RequestError("Content-Type must be application/json", 415)
  const declared = request.headers.get("content-length")
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) throw new RequestError("Request body too large", 413)
  const reader = request.body?.getReader()
  if (!reader) throw new RequestError("Missing request body")
  const chunks: Uint8Array[] = []
  let bytes = 0
  // Coalesce tiny chunks so the array itself cannot grow without bound.
  let page = Buffer.allocUnsafe(Math.min(maxBytes, 64 * 1024))
  let used = 0
  const expiresAt = Date.now() + 30000
  let timeout: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => { reject(new RequestError("Request body timed out", 408)); void reader.cancel() }, 30000)
  })
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), deadline])
      if (done) break
      if (Date.now() > expiresAt) { await reader.cancel(); throw new RequestError("Request body timed out", 408) }
      bytes += value.byteLength
      if (bytes > maxBytes) { await reader.cancel(); throw new RequestError("Request body too large", 413) }
      let offset = 0
      while (offset < value.length) {
        const length = Math.min(page.length - used, value.length - offset)
        page.set(value.subarray(offset, offset + length), used)
        offset += length; used += length
        if (used === page.length) { chunks.push(page); page = Buffer.allocUnsafe(Math.min(maxBytes, 64 * 1024)); used = 0 }
      }
    }
  } finally { clearTimeout(timeout); reader.releaseLock() }
  if (used) chunks.push(page.subarray(0, used))
  let body: unknown
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) }
  catch { throw new RequestError("Invalid JSON") }
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw new RequestError("Invalid request fields")
  return parsed.data
}

export const emailSchema = z.string().trim().toLowerCase().email().max(254)
export const credentialsSchema = z.object({ email: emailSchema, password: z.string().min(1).max(1024), invitation: z.string().regex(/^[a-f0-9]{64}$/).optional() })
export const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const uuidSchema = z.string().uuid()

export function requestErrorResponse(error: unknown) {
  return Response.json({ error: error instanceof RequestError ? error.message : "Service temporarily unavailable" }, { status: error instanceof RequestError ? error.status : 503, headers: error instanceof RequestError && error.status === 429 ? { "Retry-After": "900" } : undefined })
}
