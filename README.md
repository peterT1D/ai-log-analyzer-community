# AI Log Analyzer Community Edition

A self-hosted edition of Log Analyzer with manual AI log analysis, incident reports, a dashboard, Docker and systemd journal monitoring, and a remote Python collector. OpenAI and Claude are supported. PostgreSQL stores accounts and reports; SMTP and GitHub OAuth are optional.

This repository is separate from the hosted application. Use a **new checkout, dedicated database, credentials, and Docker volumes**. Never point this edition or its schema at the hosted application's database, reuse its environment file, or deploy it over the hosted service.

There are no application credit balances or purchases. Optional operator-defined request limits are disabled by default; concurrent analyses are bounded to protect the installation. **You supply the installation's AI provider key. Your provider may charge for every request, including monitoring and retries.** Log data leaves your server for the selected provider after attempted redaction. Review logs first; redaction is incomplete. All users on this installation share the configured provider account.

Licensed under the **Apache License 2.0**. See [LICENSE](LICENSE), [NOTICE](NOTICE), and the [dependency license review](docs/dependency-licenses.md). Third-party components retain their own licenses.

## Quick start with Docker

Requirements: Docker Engine and the Docker Compose plugin. The host does not need Node.js or PostgreSQL. These commands start a separate local CE stack; they do not publish anything.

```bash
cp .env.example .env
chmod 600 .env
# Generate separate session/encryption secrets and a database password; copy into .env.
docker run --rm node:24-bookworm-slim node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
docker run --rm node:24-bookworm-slim node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Edit `.env`:

- Set `SESSION_SECRET` to an independently generated session secret.
- Generate another 32-byte hexadecimal value for `ENCRYPTION_KEY`; back it up separately with your database. Do not reuse the session secret.
- Set `POSTGRES_PASSWORD` to the generated database password and put the same password in `DATABASE_URL`. Keep the hostname `postgres`. If you choose a password with URL-special characters, URL-encode it in `DATABASE_URL` only.
- Supply `OPENAI_API_KEY`, or set `AI_PROVIDER=claude` and supply `ANTHROPIC_API_KEY`.
- Keep `APP_URL=http://localhost:3000` for local use. If changing `APP_PORT`, also update `APP_URL`.
- Leave SMTP and GitHub values blank unless using those integrations.

```bash
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Registration is **closed by default**. Create the initial administrator using the [secure setup command](docs/SECURITY-HARDENING.md#initial-administrator-and-account-creation), then open <http://localhost:3000>, sign in, and upload or paste logs. With `REQUIRE_EMAIL_VERIFICATION=false` (the default), no email server is needed. A valid provider key is needed for analysis. Configuration is checked at container startup without printing credentials.

The database schema initializes automatically on a **fresh** volume. The CE schema has no payment tables or account plan fields. Existing CE installations must use the checksummed migration runner; do not reapply the evolving schema file as an upgrade. Neither schema nor migrations are intended for a SaaS database. Importing hosted customer data is outside this setup.

```bash
# Follow logs, or stop while preserving data
docker compose --env-file .env logs -f app monitor-worker
docker compose --env-file .env down
```

The app binds only to `127.0.0.1:3000`; PostgreSQL has no published host port. Use a reverse proxy for remote access. The Compose project is named `ai-log-analyzer-ce`; use `-p another-ce-name` for additional isolated installations and a different `APP_PORT`. Do not reuse the hosted stack's project name or volume.

## AI providers and costs

The provider selection applies to **both** the app and monitoring worker. Keys remain server-side; never use a `NEXT_PUBLIC_` prefix for secrets.

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-4o-mini
```

Or:

```env
AI_PROVIDER=claude
ANTHROPIC_API_KEY=your-key
ANTHROPIC_MODEL=claude-haiku-5-5
```

Choose a model available in your provider account. OpenAI uses Chat Completions with JSON responses; Claude uses the Messages API and `output_config.format` JSON schemas ([Anthropic structured output documentation](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)). Provider access, supported models, pricing, and rate limits may change. Setting a key does not test its validity or model access.

Manual analysis can make several provider requests per submission (classification, up to five chunk summaries, and a report). Each monitoring group requests a report; failures are retried. Set provider-side spend controls and restrict access to your installation according to your intended users.

```bash
# Restart both services after changing credentials or provider settings
docker compose --env-file .env up -d --force-recreate app monitor-worker
```

## Remote access and production

Set `APP_URL` to **your** HTTPS origin, for example `https://logs.example.com`, and terminate TLS with your own reverse proxy. No particular proxy, external network, DNS provider, or private infrastructure is required. For a Caddy instance running on the same host, a minimal site block is:

```caddyfile
logs.example.com {
    request_body {
        max_size 22MB
    }
    reverse_proxy 127.0.0.1:3000
}
```

Use the final HTTPS URL for browsers, OAuth callbacks, email links, and collectors. The proxy should preserve the original host and protocol and allow 20 MiB log uploads plus JSON overhead. Keep the loopback binding when using a host proxy. A containerized proxy needs a deliberately configured shared network; `127.0.0.1` inside a proxy container refers to that container.

For subsequent CE updates, back up your database and encryption key first, read the [security upgrade notes](docs/SECURITY-HARDENING.md#upgrade-an-existing-ce-installation), then run:

```bash
docker compose --env-file .env stop app monitor-worker
docker compose --env-file .env build app monitor-worker
docker compose --env-file .env run --rm --no-deps monitor-worker node scripts/check-config.mjs --worker
docker compose --env-file .env up -d postgres
docker compose --env-file .env --profile tools run --rm migrate
docker compose --env-file .env up -d app monitor-worker
```

These commands build locally, validate configuration without printing credentials, start PostgreSQL, apply transactional CE migrations, and start the app and worker. Integration credentials are encrypted and old sessions require a fresh login. Rollback requires the matching database backup, encryption key and application version; image rollback alone is insufficient.

To apply pending CE migrations manually:

```bash
docker compose --env-file .env --profile tools run --rm migrate
```

Example database backup (contains private application data; store outside the checkout):

```bash
umask 077
docker compose --env-file .env exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > /secure/backup/location/ce-backup.sql
```

Changing `POSTGRES_PASSWORD` in an environment file does not change an existing database role's password. Rotate it in PostgreSQL too. Changing `SESSION_SECRET` invalidates sessions. Never run volume deletion against a database you need to keep.

## Accounts and optional email

Accounts separate reports and monitoring sources. `REGISTRATION_MODE=closed` is the default; administrators create accounts from `/admin/users` or the operator CLI. Set `invite` for one-time, email-bound invitations or deliberately choose `open` for public registration. All users can indirectly spend the installation's AI-provider funds, so expose open registration only when appropriate.

Follow [initial administrator setup and account management](docs/SECURITY-HARDENING.md#initial-administrator-and-account-creation). No public signup can automatically become an administrator. New passwords require 15 characters and cannot exceed bcrypt's 72-byte UTF-8 limit. Existing bcrypt passwords still work. Account settings list active sessions and allow immediate session revocation or logout from all devices; password resets revoke previous sessions.

GitHub sign-in works for existing linked accounts. New GitHub accounts require `REGISTRATION_MODE=open`; matching a password-account email no longer silently links the accounts. Explicit linking is deferred. For private/invite-only installations, use administrator-created password accounts instead.

Configure SMTP to enable monitoring notifications, password-reset links, and optional digest emails:

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-user
SMTP_PASSWORD=your-password
SMTP_FROM="Log Analyzer CE <noreply@example.com>"
REQUIRE_EMAIL_VERIFICATION=true
```

Use port 465 with `SMTP_SECURE=true` for implicit TLS. A trusted unauthenticated relay may leave both SMTP auth values blank, but needs `SMTP_FROM`. TLS verification stays enabled. Setting `REQUIRE_EMAIL_VERIFICATION=true` requires working SMTP and makes existing unverified password accounts verify before login. Failed registration email delivery leaves the account available for **Resend verification email**. With SMTP disabled, password-reset emails are unavailable; account recovery requires an operator with private database access. Never expose database access publicly.

Monitoring reports finish without SMTP; their email status becomes **disabled**. Emails skipped while SMTP was disabled are not backfilled automatically. Failed configured SMTP deliveries retry every five minutes and may duplicate after a process interruption.

GitHub OAuth is optional. Configure an OAuth application with `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and callback `<APP_URL>/api/auth/github/callback`. Do not reuse the hosted service's OAuth credentials.

## Live Docker and journal monitoring

1. Sign in, open **Monitor**, create a source, and copy the one-time source key.
2. Download `log-collector.py` from that page and copy it to the Linux host you want to monitor.
3. Run **one** of these commands on that host, using your CE URL:

```bash
# Systemd journal
sudo python3 log-collector.py --install-service --url https://logs.example.com --journal
# Or a Docker container (replace my-container)
sudo python3 log-collector.py --install-service --url https://logs.example.com --container my-container
```

Paste the source key at the hidden prompt. The installer expects systemd, `/usr/bin/python3`, and a non-root account invoking sudo. Journal mode needs the `systemd-journal` group; Docker mode needs that user's Docker access. It refuses to overwrite an existing service or its files. Inspect an existing collector before replacing it. Stop any manually running collector for that source to avoid duplicate events.

```bash
sudo journalctl -u log-analyzer-collector -f
sudo systemctl status log-analyzer-collector
```

The collector selects errors and up to two context lines, attempts redaction, and queues unsent batches in SQLite. Its root-only token file is under `/etc/log-analyzer-collector`; the service queue is under `/var/lib/log-analyzer-collector`. Protect the monitored host and queue. To run manually, omit `--install-service`, provide `LOG_ANALYZER_TOKEN` securely in the environment, and choose a private `--spool` path. Never put tokens on command lines or in Git.

Remote connections require verified HTTPS, TLS 1.2+, and the final URL; redirects are rejected. For a private CA, use `--ca-file /path/to/ca.pem` with a hostname-matching certificate. HTTP is accepted only for localhost testing. A localhost URL on a remote server refers to that remote server, so it cannot reach your CE installation.

The worker groups events into five-minute windows and creates incident reports without monthly quotas or balance checks. Reports appear on the dashboard and monitoring page. Removing a source revokes its key and deletes queued groups; existing reports remain. Rotating the key preserves the queue and immediately revokes the old key.

Current resource safeguards: one source per account, 60 batches/minute, 100 pending groups, 100 lines/64 KiB per batch, 40,000 analyzed characters per group, and a 10,000-line collector queue. These protect resources and are unrelated to payment or trial allowances. Additional accepted lines are counted but may be omitted from analysis. Batch IDs expire after seven days; completed groups with sent or skipped email are removed after 30 days; incident reports persist until deleted. Pending/failed data needs an administrator retention policy.

## Other notifications and scheduled maintenance

Account settings support incident webhooks, Slack/Teams, and a weekly email digest. Outbound webhooks must resolve entirely to public IP addresses; private addresses and redirects are blocked. Secrets remain server-side. Share links expose one report to anyone with the link until expiry/revocation.

Cron endpoints are inactive without `CRON_SECRET`. An external scheduler must call `POST /api/cron/digest-email` weekly and `POST /api/cron/cleanup-deleted-accounts` daily with `Authorization: Bearer <CRON_SECRET>`. Configure this securely in your scheduler rather than committing a token. The deletion endpoint removes accounts after their requested 30-day waiting period; no scheduler is bundled. Deletion does not erase backups; audit events may outlive an account.

## Development and verification

Use the Node.js version in `.nvmrc` (the container uses Node 24 LTS) and Python 3 for collector tests. For Docker hot reload, copy `.env.example` to `.env.local`, configure it as above, and run:

```bash
docker compose --env-file .env.local -f docker-compose.development.yml up --build
```

This uses the separate `ai-log-analyzer-ce-dev` project. PostgreSQL is exposed on loopback port 5432 only in development; adjust it if already occupied. For host-side development, change the database hostname to `localhost` in your **local** environment only.

Development requires your own database credentials, a `SESSION_SECRET` of at least 32 bytes, and a separate `ENCRYPTION_KEY` too; there are no shared password or session-key defaults.

```bash
npm ci
npm run lint
npm test
npm run test:collector
npm run build
npm run review:secrets
npm run review:licenses
```

The full integration harness requires a production build and an **empty, disposable** PostgreSQL database named `ce_integration_test` on loopback. It initializes/reapplies the schema, uses local fake AI/SMTP servers, exercises both providers through real HTTP routes, and removes its test user. It never uses real provider keys. Supply that disposable `DATABASE_URL` to `npm run test:integration`; the guard refuses other database names/hosts. Do not use any existing application database.

See [review results and remaining limitations](docs/CE-REVIEW.md). Before distributing prebuilt images, complete the native-library and container license review described there. Recheck files for secrets before each source release.

## Security hardening and validation

See [security review, configuration and upgrade instructions](docs/SECURITY-HARDENING.md), [local verification and remaining findings](docs/SECURITY-VALIDATION.md), [security reporting policy](SECURITY.md), and [release changes](CHANGELOG.md). The full roadmap remains separate from the selected security phase.

Pull-request workflows validate lint, TypeScript, unit/collector tests, PostgreSQL integration, production builds, Compose and container startup. Separate workflows configure CodeQL and scan dependencies, publishable files, Git history and production images. These workflows must run successfully on GitHub after review; local verification does not imply hosted CI has run.

`npm run review:secrets` performs a lightweight credential check; `node scripts/scan-secrets.mjs` runs Gitleaks with Docker. `node scripts/scan-image.mjs IMAGE` runs Trivy and writes an ignored local SBOM under `test-results/`. No command publishes images or releases.
