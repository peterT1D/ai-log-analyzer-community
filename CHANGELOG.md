# Changelog

## 1.1.0 — 2026-12-07

### Upgrade requirements

- Back up the dedicated CE database and environment; add a separate `ENCRYPTION_KEY` before migration.
- Stop app/worker processes, build images, run the versioned migration service, and restart. Existing browser sessions require a fresh login.
- Registration now defaults to `closed`. Existing users retain access; initial setup uses an operator-only administrator command. Explicitly enable invitations or open registration if desired.
- Old application images cannot read encrypted integration credentials. Restore a matching database backup and key when rolling back.

### Changes

- Server-side revocable sessions, active-session management, transactional reset/verification tokens and stronger new-password validation.
- Administrator account creation, email-bound one-time invitations, registration restrictions for GitHub OAuth, and disabled automatic email-based account linking.
- Atomic PostgreSQL rate limits and authentication concurrency control with explicit trusted-proxy settings.
- Bounded request parsing and Zod validation, origin checks, UUID validation, non-cacheable responses and nonce-based CSP.
- Encrypted integration destinations/signing credentials, hashed sharing tokens, key rotation and file-backed secrets.
- Shared application/worker redaction, matching conservative collector rules, safe digest HTML and outgoing-content rechecking.
- Shared manual/monitoring admission safeguards; optional rolling count limits remain disabled by default. No commercial billing or credits.
- Checksummed transactional migrations, Node.js 24 LTS images, OS updates, reduced worker secrets and hardened production containers.
- Pull-request validation, security scanning, dependency updates and local SBOM generation.

See [review, configuration, migration instructions and remaining work](docs/SECURITY-HARDENING.md). The existing v1.0.0 tag and release remain unchanged.

## 1.0.0 — 2026-12-05

Initial Apache-2.0 Community Edition: self-hosted Docker/PostgreSQL deployment, OpenAI and Claude analysis, incident reports, dashboard, Docker/journal monitoring and remote collector, with optional email and integrations. Hosted billing, purchases, credits and trial quotas were removed.
