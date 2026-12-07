> This file records the initial release review. For subsequent unreleased security changes and upgrade requirements, see [SECURITY-HARDENING.md](SECURITY-HARDENING.md).

# Community Edition review

Review for the initial Community Edition 1.0.0 source release, dated 2026-12-05. The owner selected Apache-2.0; see [LICENSE](../LICENSE) and [NOTICE](../NOTICE). The hosted application was not modified or redeployed.

## Implementation

- Removed the payment API, checkout/invoice handling, purchase/pricing/refund pages, payment components and utilities, reconciliation script, environment values, account plan fields, and payment tables from the CE schema.
- Removed monthly allowances and transactional balance checks from both manual analysis and the monitoring worker. Usage history now records `analyze` for operational statistics. Authentication, ownership checks, file-size checks, and monitoring resource safeguards remain.
- Simplified dashboard/account/admin pages and navigation. Added CE identity and provider-cost information. Removed hosted support/privacy promises, hosted-domain routes, advertising tags, build-time remote fonts, search sitemap, and private development/deployment assumptions.
- Password accounts work without SMTP by default. Email verification is explicit and requires configured SMTP. Password reset reports that email is unavailable when disabled. Monitoring records skipped email rather than retrying indefinitely without SMTP. Authenticated SMTP and trusted relays are supported with certificate verification enabled.
- Session tokens contain only the intended identity fields. Passing a full database account to session creation can no longer expose a password hash in signed claims.
- Development also requires explicit database credentials and a valid session secret. The inherited default database password and development session-key fallback have been removed.
- Docker Compose has a dedicated CE identity and volume, local app binding, no published production database port, and no dependency on a specific reverse proxy. Container startup validates configuration without printing values. Public deployment instructions use Docker Compose directly; the optional local deployment helper is excluded from Git and Docker build context.
- The clean CE schema can be reapplied idempotently. It does not destructively convert or clean an existing hosted database. A separate empty database is required.

## Validation

- Production Next.js/Turbopack build and TypeScript checks passed inside Docker. Direct host builds encountered sandbox process restrictions; no framework workaround is required in the Docker deployment.
- ESLint passes with no warnings; all 11 JavaScript tests pass and cover configuration, production session-secret validation, outbound request restrictions, and credential/error boundaries.
- Six Python collector tests cover service installation/protection, systemd escaping, Docker logs, journal priority/cursor handling, redaction, redirects, and remote plain-HTTP rejection.
- Full integration tests use real PostgreSQL, the built production HTTP server, the monitoring worker, and local AI/SMTP test servers. They cover clean/idempotent schema without payment columns/tables; registration/login without SMTP; identity-only session claims; six manual analyses across both AI providers after prior usage; report rendering/editing; dashboard, account, log and monitor pages; dashboard statistics; exports; removed-route 404s; collector download/ingest/deduplication/key rotation; failed-provider retry; monitoring without SMTP; three further reports with email; admin pages; optional verification emails and password resets.
- Compatible lockfile updates resolved the initial npm advisory findings in transitive development dependencies. The post-update audit reports zero vulnerabilities; direct runtime dependencies were not changed. The refreshed license inventory covers 469 locked package entries with no missing declarations.
- Final non-root web and worker images pass startup/module checks. The web image serves HTML, CSS, logo, and robots with external networking disabled; worker development dependencies are pruned.
- Both production and development Compose files validate with placeholder environment values.
- No real AI keys or provider spend were used. No live OAuth, real email delivery, public TLS/DNS, or remote systemd host was exercised.

## Sensitive-data review

The publishable working tree (tracked and untracked, respecting ignore rules) was checked for private keys, common provider/access-token formats, credentials in URLs, assigned credentials, database/log artifacts, customer data, and infrastructure references. The current credential scan reports zero potential findings. Environment examples contain placeholders only. No customer datasets, database dumps, account exports, or real credentials were found in the candidate source files during this review.

Hosted routing, advertising account identifiers, private development addresses, private tenant provisioning instructions, server sizing details, and hosted support email references were removed. Test identities use reserved example domains or `.invalid`; test credentials are synthetic and guarded by a disposable database name/loopback check.

`.env.example` is now included in Git candidates; real environment files, private key files, database exports, Python caches, editor settings, and local cloud/agent directories are excluded from Git or Docker build context as appropriate. Do not copy deployment logs or backups into the repository. The scanner only reports paths/categories, never matched values. It is heuristic and cannot prove that all secrets or personal data are absent.

This checkout began as an untracked snapshot without local commit history. The source review covers the files prepared for the initial CE commit. It does not cover GitHub Actions secrets, releases, independently shared copies, or other repositories. If this source was previously shared elsewhere, scan those copies and their history and rotate any credentials found there.

## Remaining limitations and release decisions

1. The source release uses Apache-2.0 as selected by the owner. The [dependency inventory](dependency-licenses.md) documents third-party licenses separately; the project license does not relicense dependencies.
2. Before distributing prebuilt images, complete the artifact-level native/OS license review, especially libvips/other native components' LGPL notices, corresponding source, and rebuild/replacement requirements. The npm inventory includes development and optional-platform packages but does not unpack every binary or container layer.
3. All accounts share the installation's AI credentials and provider spend. Provider availability, model permissions, prices, and rate limits still apply. Application analysis counts are unrestricted. Registration is open to users who can reach the app; administrators should choose network access accordingly.
4. Manual work is scheduled using Next.js `after` in the app process. Abrupt termination can leave a job queued/processing with no automatic recovery; resubmission may incur additional provider requests. Monitoring uses database leases and retries, but a crash after a provider call can repeat it. Provider usage and email delivery are not exactly-once.
5. Manual analysis accepts up to 20 MiB, but analyzes at most five chunks. Monitoring retains one source per account, bounded ingestion/backlog/group text, and a bounded collector queue. Extended outage recovery depends on source log retention. Docker timestamp resume can duplicate a boundary line.
6. Redaction and PII detection are incomplete. Review source logs before transmitting them. Reports, queued logs, collector spools, audit events, and backups need an administrator's access/retention policy. Failed/pending monitoring data is not automatically purged; incident reports persist until deleted. Account deletion does not erase backups or all historical audit metadata.
7. Optional digest and delayed account deletion need an external scheduler and `CRON_SECRET`. No scheduler, automatic certificate provisioning, backup scheduler, hosted-data importer, or destructive legacy billing-data purge is bundled.
8. The collector installer targets Linux/systemd and expects appropriate journal/Docker privileges. Actual installation on a remote host and browser interaction were not exercised. HTTP rendering and API behavior were tested; UI event behavior was inspected in code.
9. API integration tests use local protocol mocks; provider/model access, external GitHub OAuth, and real SMTP authentication/TLS must be checked with the owner's self-hosted credentials after deployment. Skipped monitoring emails are not automatically backfilled when SMTP is enabled later.
