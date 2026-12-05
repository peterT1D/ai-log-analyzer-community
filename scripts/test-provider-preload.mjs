// Test process only: intercept both providers; never use real API credentials.
// This module is loaded explicitly by the disposable integration harness.
const originalFetch = globalThis.fetch
const origin = process.env.CE_TEST_PROVIDER_ORIGIN
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || '')) throw new Error('Test provider must be loopback')
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (['api.openai.com', 'api.anthropic.com'].includes(url.hostname)) {
    return originalFetch(`${origin}${url.pathname}`, init)
  }
  return originalFetch(input, init)
}
