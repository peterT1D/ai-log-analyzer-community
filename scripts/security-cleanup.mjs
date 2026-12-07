// Claim at most once per minute across app instances and workers.
export async function cleanupSecurityRecords(client) {
  const claimed = await client.query(`INSERT INTO maintenance_state (name, last_run_at) VALUES ('security', NOW())
    ON CONFLICT (name) DO UPDATE SET last_run_at = NOW()
    WHERE maintenance_state.last_run_at < NOW() - INTERVAL '1 minute' RETURNING name`)
  if (!claimed.rowCount) return
  await client.query('DELETE FROM sessions WHERE expires_at < NOW()')
  await client.query('DELETE FROM auth_tokens WHERE expires_at < NOW() OR used_at < NOW() - INTERVAL \'1 day\'')
  await client.query('DELETE FROM invitations WHERE expires_at < NOW() OR used_at IS NOT NULL')
  await client.query('DELETE FROM rate_limits WHERE reset_at < NOW()')
  await client.query('DELETE FROM auth_attempts WHERE expires_at < NOW()')
  await client.query("DELETE FROM analysis_reservations WHERE expires_at < NOW() AND created_at < NOW() - INTERVAL '1 day'")
  await client.query('UPDATE incidents SET share_token_hash = NULL, share_expires_at = NULL WHERE share_expires_at < NOW()')
}
