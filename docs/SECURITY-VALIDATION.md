# Local security-phase validation

Review date: 2026-12-07. Validation for the Community Edition 1.1.0 source release. No prebuilt container images or binaries are distributed.

## Passed checks

- 17 JavaScript tests on the supported Node.js 24 runtime. Local unit tests also pass.
- Seven Python collector tests, including structured credentials, headers, IPv6, timestamp preservation and idempotent redaction.
- ESLint and TypeScript checks.
- Production application and worker Docker builds using pinned Node.js 24 LTS and updated Debian packages.
- Production/development Compose syntax validation using synthetic values without rendering private environment variables.
- Non-root, network-isolated production-container smoke tests: startup checks, HTTP rendering, security headers and CSP.
- Worker startup checks without application session/OAuth/cron/encryption credentials; runtime PostgreSQL/bcrypt/Zod imports remain available without npm.
- Full PostgreSQL integration against a newly created disposable database, with local AI and SMTP protocol mocks. No real provider keys or email recipients were used.
- Lightweight credential scan and independent Gitleaks scans of publishable working-tree files and existing Git history: no findings in those scopes. Ignored local files and dependencies are excluded from the publishable-tree scan; scanning cannot prove absence of all private data.
- npm audit: zero reported vulnerabilities across the dependency tree at the time checked.
- License inventory: 469 locked entries, zero missing license declarations. Zod is now an explicit runtime dependency and declares MIT. The Apache-2.0 project license is unchanged.
- Workflow/Dependabot YAML validation; external action references and scanner images are pinned to immutable revisions.

## Integration coverage

The harness exercises upgrade from the original CE schema, transactional DDL rollback when credential conversion cannot run, repeatable migration application, encrypted credential conversion and rotation, sharing-token hash conversion, logout replay prevention, password-reset session revocation and token replay prevention, active sessions and all-device logout, closed/open/invite registration, concurrent single-use invitation redemption, administrator account creation and initial bootstrap, cross-user access denial, atomic rate-limit counters across independent limiter instances, shared analysis admissions, authentication concurrency limits, canonical origin rejection, malformed/oversized request handling at the unit boundary, UUID validation, nonced SSR scripts, shared-report expiry/revocation/privacy headers, both AI adapters, six manual reports after prior usage, dashboards/reports/exports/admin, removed billing-route 404s, collector token rotation, idempotent ingestion, provider-failure retry, monitoring reports, optional email, verification and reset flows.

The host's direct Turbopack build could not open its internal worker port in this execution environment. The supported production build and HTTP/database integration were executed successfully inside Docker instead. This is a local execution limitation, not a bypassed application build failure.

## Container findings that remain

After OS security updates and removing production npm/Yarn tooling, both production images reported:

| Severity | Findings | Findings with a fixed version reported |
| --- | ---: | ---: |
| Critical | 1 | 0 |
| High | 16 | 0 |
| Medium | 110 | 0 |
| Low | 99 | 0 |
| Unknown | 10 | 0 |
| **Total** | **236** | **0** |

Scanner: Trivy 0.77.0. The configured CI gate blocks fixable high/critical findings, so it passes after the available fixes. **This does not mean the images have no critical/high findings.** The remaining upstream/base-image findings require vendor/reachability review and ongoing updates before distributing prebuilt images. No determination of application exploitability or blanket exception is made here.

The critical flag is `CVE-2023-45853` against Debian's `zlib1g`. [Debian's advisory](https://security-tracker.debian.org/tracker/CVE-2023-45853) explains that the affected MiniZip component is not built into Bookworm's zlib binary packages. Inspection of the installed `zlib1g` file list showed the shared zlib library and documentation, not MiniZip. This supports treating that specific package flag as a source-package attribution issue; it does not clear unrelated bundled/native libraries.

The high flags include `CVE-2026-53613` in util-linux-related packages, `CVE-2026-41992` in gzip, `CVE-2026-54369` in libacl1, `CVE-2026-16742` in systemd/udev libraries, `CVE-2025-69720` in ncurses packages and `CVE-2026-9538` in perl-base. [Debian describes the util-linux issue](https://security-tracker.debian.org/tracker/CVE-2026-53613) as a local mount privilege-escalation scenario; the supplied non-root, dropped-capability, no-new-privileges settings reduce exposure, but are not a vendor patch. [Debian classifies the ncurses issue](https://security-tracker.debian.org/tracker/CVE-2025-69720) as a minor CLI-tool problem. Other high findings still require individual assessment; no blanket ignore file or vulnerability suppression was added.

Local SBOMs and scan summaries are under ignored `test-results/`. They are review artifacts, not published release assets. Scan counts change as advisory databases and images change; rerun before a release. Native/OS license review also remains necessary before image redistribution.

## Not validated or implemented

Local results below are independent of GitHub-hosted CI and CodeQL; check the release commit's Actions runs for their results. The repository already uses GitHub's successful CodeQL default setup, so this release retains it and does not add a conflicting advanced CodeQL workflow. Dependency updates require regenerating and reviewing the committed license inventory before merge.

Live OpenAI/Claude accounts, public TLS, real OAuth, remote systemd installation, real SMTP delivery and comprehensive browser automation were not exercised. The operator tested the temporary local browser preview; authenticated dashboard/account/admin/session HTTP checks also passed. Its isolated database, account, containers, networks and generated credentials were removed after review. Provider costs were not measured. MFA, explicit account linking/PKCE, monetary budgets, full AI-response validation, durable manual jobs, notification outboxes, comprehensive retention and the later roadmap remain separate work. See [SECURITY-HARDENING.md](SECURITY-HARDENING.md) for the phase's design, upgrade requirements and operational limitations.
