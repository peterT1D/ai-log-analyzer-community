type Bucket = { attempts: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 5

function getBucket(key: string, now: number) {
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    const fresh = { attempts: 0, resetAt: now + WINDOW_MS }
    buckets.set(key, fresh)
    return fresh
  }
  return bucket
}

export function isRateLimited(keys: string[]) {
  const now = Date.now()
  return keys.some((key) => getBucket(key, now).attempts >= MAX_ATTEMPTS)
}

export function recordFailure(keys: string[]) {
  const now = Date.now()
  for (const key of keys) {
    const bucket = getBucket(key, now)
    bucket.attempts += 1
  }

  if (buckets.size > 10_000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key)
    }
  }
}

export function clearFailures(keys: string[]) {
  for (const key of keys) buckets.delete(key)
}

export const loginRateLimitWindowSeconds = WINDOW_MS / 1000
