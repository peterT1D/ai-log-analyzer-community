# Security hardening: review and upgrade

Status: security hardening included in Community Edition 1.1.0 following review of the proposed improvement plan.
Scope selected by the owner: security hardening first. The hosted application and its database are outside this work.

## Review of the proposal

The main security findings were confirmed in the v1.0.0 source:

- JWT cookies were validated against a user record but had no server-side session record. Logging out deleted the browser cookie without revoking a copied token; password resets did not invalidate sessions.
- Public password registration and GitHub-created accounts could access the installation's AI credentials indirectly. Registration had no operator policy.
- Login and feedback throttles used process-local maps and trusted client-supplied forwarding headers. Password hashing could start concurrently without a shared bound.
- Manual analysis parsed JSON before checking authentication and only measured the log after allocating it. Invalid UUIDs could reach database casts.
- Webhook secrets and destination URLs, including bearer secrets in notification URLs, were stored in plaintext. Shared report tokens were also stored in plaintext.
- Redaction rules differed between the app and collector. Cookies, structured credentials, database URLs, private keys and some network addresses were missed.
- Digest titles were interpolated directly into HTML. Some error logs included whole error objects or email addresses.
- The repository had a release workflow, but no pull-request validation pipeline. The Node.js 20 container runtime was past end of life.

Some recommendations describe features that already existed: a manual redaction preview, bounded monitoring ingestion, hashed collector/authentication tokens, collector HTTPS enforcement, non-root images, exact-evidence filtering in monitoring, and webhook DNS/IP-pinning protection. These protections are preserved and extended, rather than replaced.

The full roadmap should remain incremental. Default hourly/daily analysis quotas would conflict with CE's unlimited-use goal; this phase makes those controls opt-in. USD budgets need provider usage/pricing data and durable reservations; a request-count limit is not a spending guarantee. Session and registration changes also require upgrade instructions, even if a future release is called a security patch.

## Implemented in this phase

| Plan area | Implemented behavior |
| --- | --- |
| SEC-01 | Randomized signed session tokens with only SHA-256 token hashes in PostgreSQL; immediate logout and password-reset revocation; account session list, individual revocation and logout from all devices; configurable expiry and cleanup. Old stateless sessions require a fresh login. |
| SEC-02 | `closed` (default), `invite`, and `open` registration; single-use, email-bound invitations with expiry; authenticated administrator account creation; operator-only initial administrator command. OAuth respects registration policy and no longer silently links matching password-account emails. |
| SEC-03 | Atomic PostgreSQL rate counters shared across instances; account and address throttles for authentication endpoints; bounded concurrent password work; persistent feedback throttling; expired record cleanup. Forwarded addresses are ignored by default. |
| SEC-04 | Authentication before manual request parsing; bounded UTF-8/JSON streaming, 30-second body deadline, Zod schemas, UUID validation, safe client error messages; bounded account/integration/incident mutations. |
| SEC-08 / DATA-03 | SHA-256 sharing token hashes; AES-256-GCM encryption for signing secrets and webhook destinations; offline key rotation; file-backed runtime secrets; reduced worker credentials; revoked/expired share links stop working. |
| DATA-01 | Shared server/worker redaction, matching default collector policy, idempotence tests, structured credential/cookie/URL/private-key/IP handling, explicit best-effort preview and delivery rechecking. |
| AI-01 | Shared, atomic admission limits for manual and monitoring analysis; default global/per-user concurrency of two; optional rolling hourly/daily count limits, disabled by default; bounded calls and output remain in place. |
| NOT-01 | Escaped digest HTML, redacted outgoing incident content, canonical application links, preserved DNS/IP-pinned delivery and redirect restrictions, safe errors. Severity filtering occurs before digest query limits. |
| CI-01 / CI-02 | Pull-request/main validation, PostgreSQL integration, build, Compose and image smoke checks; dependency audit/inventory, Gitleaks, CodeQL, Dependabot, Trivy and local SBOM generation. Actions and scanner images use immutable revisions. |
| Supporting upgrade work | Checksummed, advisory-locked transactional migrations from the existing CE schema; Node.js 24 LTS images, OS security updates, removal of production npm/Yarn tooling, capability dropping and log rotation. |

New passwords require at least 15 Unicode characters and at most 72 UTF-8 bytes. Existing bcrypt hashes remain usable; no automatic password transformation or rehash changes their meaning. Compromised-password screening, Argon2id and MFA remain future work.

## Upgrade an existing CE installation

1. Back up the **CE** PostgreSQL database and existing environment file. Keep backups private and outside the checkout. Back up the new encryption key separately too: losing it makes encrypted integration credentials unrecoverable.
2. Add `ENCRYPTION_KEY`, generated with `openssl rand -hex 32`, to the private environment file. Do not copy the session key or use the example placeholder. Set `REGISTRATION_MODE` deliberately; omitted means `closed`. Existing user accounts can still sign in.
3. Stop the CE app and worker before migration so an old app cannot write plaintext credentials during conversion:

   ```bash
   docker compose --env-file .env stop app monitor-worker
   docker compose --env-file .env build app monitor-worker
   docker compose --env-file .env up -d postgres
   docker compose --env-file .env --profile tools run --rm migrate
   docker compose --env-file .env up -d app monitor-worker
   ```

4. Sign in again. Existing shared URLs retain their token values and expiry, but only their hashes remain in the database. Existing integration credentials are encrypted transactionally.
5. Check account sessions, analysis, monitoring and optional email. A failed migration rolls back its changes; investigate before restarting an old application against a partially upgraded deployment.

For a local Node installation with a CE-only `DATABASE_URL`, run `npm run db:migrate`. Applied migration files must never be edited; add a new numbered migration. Migrations verify stored checksums and serialize concurrent execution with an advisory lock.

Rollback is a backup-restoration operation: stop the services and restore the matching pre-upgrade database, environment and application version. An old binary cannot read the new encrypted fields. An image rollback alone is insufficient. Backups and prior database WAL/snapshots may still contain older plaintext credentials; conversion does not erase historical copies.

## Initial administrator and account creation

Registration is closed by default. Start PostgreSQL and build the worker image, then create the initial administrator using a password supplied over stdin. In a Bash terminal:

```bash
read -r -s -p 'New administrator password: ' ce_admin_password
printf '\n'
printf '%s' "$ce_admin_password" | docker compose --env-file .env run --rm -T --no-deps \
  --entrypoint node monitor-worker scripts/manage-users.mjs bootstrap-admin \
  --email you@example.com --password-stdin
unset ce_admin_password
```

The command refuses to bootstrap another administrator once one exists. Operator-created accounts are verified by the operator and do not require SMTP. If upgrading an installation that already has an administrator, retain that account and skip bootstrap.

To create an ordinary account, use the same command with `create-user` instead of `bootstrap-admin`. Administrator APIs also support account creation without opening public registration:

- `POST /api/admin/users` with `{ "email": "person@example.com", "password": "a sufficiently long password" }`.
- `POST /api/admin/users` with `{ "email": "person@example.com", "invite": true }` creates a one-time invitation, returned once to the authenticated administrator. It expires in 48 hours and is bound to the exact normalized email. Use `REGISTRATION_MODE=invite` to redeem it in the registration form. Treat the token like a password and share privately.
- An operator can also run `node scripts/manage-users.mjs invite-user --email person@example.com` in the worker container. Its one-time token output is intentional; do not capture it in public logs.

Use the Account page to revoke one session or sign out all devices. `SESSION_TTL_HOURS` defaults to 720 hours; changing it affects newly created sessions. Password resets revoke all old sessions before creating an optional fresh session.

## Proxy and request protection

`APP_URL` is the canonical origin for redirects, shared URLs and outgoing links. Use HTTPS for remote installations. Requests with a different browser Origin or cross-site Fetch Metadata are rejected for API mutations. Server-to-server clients without browser headers must still supply their normal authentication.

By default, the app cannot determine a trustworthy client IP from Next's standard Request object. It ignores forwarding headers and uses a shared address bucket plus independent account buckets. Only set `TRUST_PROXY_HEADERS=true` behind controlled proxies, with `TRUSTED_PROXY_HOPS` matching the number of trusted forwarding entries. Prevent direct access to the app port. The last trusted hop must overwrite or correctly append the actual peer address; never accept an arbitrary first entry from a client.

For a single Nginx proxy, an example location is:

```nginx
location / {
    client_max_body_size 22m;
    client_body_timeout 30s;
    proxy_read_timeout 180s;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_pass http://127.0.0.1:3000;
}
```

The JSON request limit includes escaping/metadata overhead. The decoded log limit remains 20 MiB, and some heavily escaped logs need a smaller file to fit the 22 MiB request cap. Reverse proxies must reject oversized/slow requests before Next buffers their bodies. Next's proxy buffer also has a 24 MiB bound; it does not replace edge limits.

The production CSP uses per-request script nonces, disallows frames and external script origins, and requires dynamic rendering. Inline styles remain allowed for current component compatibility. HSTS is sent only for HTTPS origins, without automatically including every subdomain. Sensitive responses are not cacheable; shared reports also carry no-index headers.

## Encryption key rotation and secret files

1. Stop all CE processes that read/write integration credentials and back up the database plus current key.
2. Set `ENCRYPTION_KEY_PREVIOUS` to the old key and `ENCRYPTION_KEY` to a new independently generated key.
3. Run:

   ```bash
   docker compose --env-file .env --profile tools run --rm migrate --rotate-credentials
   ```

4. Remove the previous key after successful rotation, restart CE, and test integrations. Keep the correct key with each retained backup.

AES-GCM uses a fresh 96-bit nonce for every encryption. Normal application reads reject legacy plaintext; only the migration/rotation tool accepts it. Application secret values are never used as fallback encryption keys.

`DATABASE_URL`, `SESSION_SECRET`, `ENCRYPTION_KEY`, `ENCRYPTION_KEY_PREVIOUS`, provider API keys, `SMTP_PASSWORD`, `GITHUB_CLIENT_SECRET` and `CRON_SECRET` support a corresponding `_FILE` variable. Supply either an inline value or a readable UTF-8 file, never both. Mount files deliberately with a private Compose override or Docker secrets; a path in `.env` does not mount a host file into a container. The standard Compose file still needs its database values for provisioning PostgreSQL. File-based database provisioning requires an appropriate Compose override using PostgreSQL's own secret-file settings.

The worker receives only database, AI, SMTP, redaction and analysis-limit settings. It does not receive session-signing, GitHub OAuth, cron or integration-encryption credentials. Production images run as non-root and omit npm/Yarn; use `node scripts/...` for operator commands.

## Analysis safeguards and privacy

`0` disables an optional analysis limit. Concurrency defaults to two globally and two per user, shared by manual and live monitoring. The following count limits default to zero:

- `ANALYSIS_MAX_PER_USER_PER_HOUR`
- `ANALYSIS_MAX_PER_USER_PER_DAY`
- `ANALYSIS_MAX_GLOBAL_PER_HOUR`

Admission uses one PostgreSQL transaction and a shared lock, so concurrent instances cannot each spend the same available slot. Slots expire after 15 minutes if their process crashes; completed/failed jobs release them immediately. Attempt records are kept for the rolling count window, including provider failures. Lowering a limit does not cancel already running requests. Monitoring defers and retries when admission is refused.

These are request/concurrency safeguards, not credits, commercial tiers or exact token/USD budgets. Provider-side limits remain essential. USD budgeting, usage metering, durable manual jobs and notification outboxes belong to the next reliability phase. A crash can still strand a manual `after()` job until resubmission; its admission reservation expires automatically.

Redaction is best effort. `LOG_IP_REDACTION=full` is the default; `subnet` preserves an IPv4 /24 prefix and `none` preserves network addresses. The collector always uses the conservative full policy before local spooling. Arbitrary administrator regexes are deliberately not accepted in this phase because unsafe patterns can create denial of service; reviewed extensible rules remain future work. The preview shows an excerpt using the installation’s configured network policy. Never assume a preview or a sanitizer proves a report is anonymous.

## Validation and release limitations

See [local test results and outstanding container findings](SECURITY-VALIDATION.md). Unit tests cover encryption/tampering/rotation, file secrets, password byte limits, bounded request streams, redaction/idempotence, session-secret handling and outbound destination protection. PostgreSQL integration uses a dedicated empty loopback test database and local AI/SMTP mocks; never run it against a real installation.

GitHub workflows validate pull requests and main-branch updates. The existing GitHub CodeQL default setup is retained; dependency updates depend on the repository's GitHub settings. Version 1.1.0 distributes source code only; no prebuilt container images or binaries are attached. The existing v1.0.0 release remains unchanged.

Container vulnerability checks block fixable high/critical findings and still report lower-severity or currently unpatched issues. A successful scan is not a penetration test or a guarantee of security. Native/OS redistribution licensing review is still required before publishing prebuilt images.

Not included: MFA/mandatory administrator MFA, explicit OAuth account-linking UI/PKCE, account suspension, provider USD budgets, full retention policies, durable manual jobs, outbox delivery, advanced metrics, additional providers and the rest of the later roadmap. Existing linked GitHub accounts can still sign in; a verified GitHub email alone can no longer link an existing password account. Live external OAuth/provider/SMTP delivery and browser-level testing need separate validation.
