export const metadata = { title: "Privacy on this installation" }

export default function PrivacyPage() {
  return <article className="max-w-3xl mx-auto px-6 py-12 space-y-6 text-gray-300">
    <h1 className="text-3xl font-bold text-white">Community Edition privacy</h1>
    <p>This is a self-hosted installation. Its administrator operates the database, backups, network, and optional integrations. Contact that administrator for access, retention, export, or deletion requests.</p>
    <p>Accounts store email addresses, password hashes, and an optional GitHub identifier. Incident reports, analysis history, audit events, feedback, monitoring source metadata, and queued monitoring logs are stored in the installation’s PostgreSQL database.</p>
    <p>Sanitized log data and prompts are sent to the OpenAI or Anthropic account configured by the administrator. Redaction attempts to remove common secrets and personal information but is not exhaustive. Review logs before submitting them and check the selected provider’s data handling terms.</p>
    <p>Optional SMTP delivers account links, monitoring reports, and digests. Enabled webhooks, Slack, or Teams integrations receive incident information. GitHub OAuth contacts GitHub when used. Public report links expose the linked report to anyone with the link until it expires or is revoked.</p>
    <p>An HTTP-only session cookie keeps you signed in. This edition includes no advertising or analytics tags. Incident reports remain until deleted; monitoring text is cleared after successful analysis. Failed or pending monitoring groups and backups require the administrator’s retention policy.</p>
  </article>
}
