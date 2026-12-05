export const metadata = { title: "Using Community Edition" }

export default function TermsPage() {
  return <article className="max-w-3xl mx-auto px-6 py-12 space-y-6 text-gray-300">
    <h1 className="text-3xl font-bold text-white">Using Community Edition</h1>
    <p>This application is operated by the administrator of this self-hosted installation. Contact that administrator for local usage policies and support.</p>
    <p>The installation uses an administrator-supplied OpenAI or Anthropic API key. The provider may charge for every request, including requests made during monitoring or retried processing. Application usage has no monthly analysis quota. Provider rate limits and resource safeguards still apply.</p>
    <p>Submit only data you are authorized to process. Review logs for secrets and personal information before analysis. AI reports may be incomplete or incorrect; validate evidence and commands before changing a system.</p>
    <p>The Community Edition source is licensed under the <a href="https://github.com/peterT1D/ai-log-analyzer-community/blob/main/LICENSE" className="text-blue-400 underline">Apache License 2.0</a>. Third-party components retain their own licenses.</p>
  </article>
}
