import OpenAI from 'openai'
import { secretValue } from './security.mjs'

const string = { type: 'string' }
const stringArray = { type: 'array', items: string }
const step = { type: 'object', properties: { action: string, purpose: string, verify: string, rollback: string }, required: ['action', 'purpose', 'verify', 'rollback'], additionalProperties: false }
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const schemas = {
  classification: object({ type: string }),
  summary: object({ summary: string, important_events: stringArray, severity: string }),
  report: object({ summary: string, severity: string, root_cause: string, remediation_steps: { type: 'array', items: step }, confidence: { type: 'number' }, uncertainties: stringArray, evidence: stringArray }),
}

/** @param {{system: string, user: string, kind: 'classification' | 'summary' | 'report', maxTokens?: number}} options */
export async function generateJson({ system, user, kind, maxTokens = 2048 }) {
  const provider = (process.env.AI_PROVIDER || 'openai').trim().toLowerCase()
  let text
  if (provider === 'openai') {
    const key = secretValue('OPENAI_API_KEY')
    if (!key.trim()) throw new Error('OPENAI_API_KEY is not configured')
    const client = new OpenAI({ apiKey: key, timeout: 90000, maxRetries: 0 })
    const result = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      response_format: { type: 'json_object' }, max_completion_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    })
    if (result.choices[0]?.finish_reason === 'length') throw new Error('AI response was truncated')
    text = result.choices[0]?.message?.content
  } else if (provider === 'claude') {
    const key = secretValue('ANTHROPIC_API_KEY')
    if (!key.trim()) throw new Error('ANTHROPIC_API_KEY is not configured')
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL?.trim() || 'claude-haiku-5-5', max_tokens: maxTokens,
        system, messages: [{ role: 'user', content: user }], output_config: { format: { type: 'json_schema', schema: schemas[kind] } } }),
      signal: AbortSignal.timeout(90000),
    })
    if (!response.ok) throw new Error(`Claude request failed (HTTP ${response.status})`)
    const result = await response.json()
    if (result.stop_reason === 'max_tokens') throw new Error('AI response was truncated')
    text = result.content?.filter((block) => block.type === 'text').map((block) => block.text).join('')
  } else {
    throw new Error('AI_PROVIDER must be openai or claude')
  }
  if (typeof text !== 'string' || !text.trim()) throw new Error('AI provider returned an empty response')
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Expected an object')
    return parsed
  } catch {
    throw new Error('AI provider returned invalid JSON')
  }
}
