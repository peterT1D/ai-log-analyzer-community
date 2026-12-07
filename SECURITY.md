# Reporting security vulnerabilities

Please report security problems privately. Do not post passwords, API keys, raw logs, customer data, database dumps or exploit details in public issues.

Use the repository's **Security → Advisories → Report a vulnerability** option when private vulnerability reporting is enabled:

https://github.com/peterT1D/ai-log-analyzer-community/security/advisories

If the private reporting option is unavailable, open an issue asking only for a private reporting channel, without vulnerability details or sensitive attachments.

Include the affected CE version, deployment method, a minimal reproduction using synthetic data, expected and actual behavior, and the potential impact. Reports concern this Community Edition; the separately operated hosted application has its own deployment and handling.

Please reproduce issues on the latest published release where practical. Unreleased fixes and upgrade requirements are recorded in CHANGELOG.md and docs/SECURITY-HARDENING.md. There is no guaranteed response time or commercial support commitment.

Operators should restrict registration, keep provider-side spending controls, use HTTPS remotely, keep their database and encryption keys private, and review logs before sending them to any external service. Redaction and automated scanning cannot guarantee that all sensitive data or vulnerabilities have been removed.
