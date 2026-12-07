import { positiveInteger } from './security.mjs'

export class AnalysisLimitError extends Error {}

export async function reserveAnalysis(client, id, userId) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ce-analysis-admission'))")
  const counts = (await client.query(`SELECT
    COUNT(*) FILTER (WHERE expires_at > NOW())::int AS global_active,
    COUNT(*) FILTER (WHERE expires_at > NOW() AND user_id = $1)::int AS user_active,
    COUNT(*) FILTER (WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour')::int AS user_hour,
    COUNT(*) FILTER (WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 day')::int AS user_day,
    COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::int AS global_hour
    FROM analysis_reservations WHERE created_at > NOW() - INTERVAL '1 day' OR expires_at > NOW()`, [userId])).rows[0]
  const constraints = [
    ['ANALYSIS_MAX_CONCURRENT_GLOBAL', 2, counts.global_active],
    ['ANALYSIS_MAX_CONCURRENT_PER_USER', 2, counts.user_active],
    ['ANALYSIS_MAX_PER_USER_PER_HOUR', 0, counts.user_hour],
    ['ANALYSIS_MAX_PER_USER_PER_DAY', 0, counts.user_day],
    ['ANALYSIS_MAX_GLOBAL_PER_HOUR', 0, counts.global_hour],
  ]
  for (const [name, fallback, count] of constraints) {
    const maximum = positiveInteger(name, fallback)
    if (maximum && count >= maximum) throw new AnalysisLimitError('Analysis capacity reached. Please try again later.')
  }
  // Every provider request is bounded to 90s; manual jobs make at most 7 calls.
  await client.query("INSERT INTO analysis_reservations (id, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '15 minutes')", [id, userId])
}

export async function releaseAnalysis(client, id) {
  await client.query('UPDATE analysis_reservations SET expires_at = NOW() WHERE id = $1', [id])
}
