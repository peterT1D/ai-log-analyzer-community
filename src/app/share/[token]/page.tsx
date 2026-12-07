import { query } from "@/lib/db"
import { notFound } from "next/navigation"
import { hashToken } from "@/lib/security.mjs"

export const dynamic = "force-dynamic"

export default async function SharedIncidentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) notFound()
  const result = await query("SELECT title, status, severity, service_name, environment, release, summary, root_cause, confidence, remediation, timeline, evidence, uncertainties, created_at FROM incidents WHERE share_token_hash = $1 AND share_expires_at > NOW()", [hashToken(token)])
  const incident = result.rows[0]
  if (!incident) notFound()

  const list = (value: unknown) => Array.isArray(value) ? value : []
  const remediation = list(incident.remediation)
  const evidence = list(incident.evidence)
  const timeline = list(incident.timeline)
  const uncertainties = list(incident.uncertainties)
  const confidence = incident.confidence === null || incident.confidence === undefined ? "Not available" : `${Math.round(Number(incident.confidence) * 100)}%`

  return (
    <main className="min-h-screen bg-gray-950 text-white px-6 py-10">
      <article className="max-w-4xl mx-auto">
        <div className="border-b border-gray-800 pb-6 mb-8">
          <p className="text-xs uppercase tracking-widest text-blue-400 mb-3">Shared incident report</p>
          <h1 className="text-3xl font-bold mb-4">{incident.title}</h1>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-gray-400">
            <span className="capitalize">Status: {incident.status}</span>
            <span className="capitalize">Severity: {incident.severity}</span>
            <span>Confidence: {confidence}</span>
            {incident.service_name && <span>Service: {incident.service_name}</span>}
            {incident.environment && <span className="capitalize">Environment: {incident.environment}</span>}
            {incident.release && <span>Release: {incident.release}</span>}
          </div>
        </div>
        <Section title="Summary"><p>{incident.summary}</p></Section>
        <Section title="Root cause"><p>{incident.root_cause}</p></Section>
        {uncertainties.length > 0 && <Section title="Needs confirmation"><ul className="list-disc ml-5 space-y-1">{uncertainties.map((item, index) => <li key={index}>{String(item)}</li>)}</ul></Section>}
        <Section title="Remediation"><ol className="list-decimal ml-5 space-y-2">{remediation.map((step, index) => <li key={index}>{typeof step === "string" ? step : String((step as { action?: string }).action || "Review the evidence and investigate further.")}</li>)}</ol></Section>
        <Section title="Evidence"><pre className="whitespace-pre-wrap text-xs font-mono text-gray-300">{evidence.map(String).join("\n") || "No evidence lines were returned."}</pre></Section>
        <Section title="Timeline"><div className="space-y-3">{timeline.map((item, index) => { const event = item as { time?: string; event?: string }; return <div key={index} className="border-l-2 border-blue-500/60 pl-3"><p className="text-xs text-gray-500">{event.time || "Unknown timestamp"}</p><p className="text-sm text-gray-300 whitespace-pre-wrap">{event.event || ""}</p></div> })}</div></Section>
      </article>
    </main>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="border-t border-gray-800 py-6"><h2 className="text-lg font-semibold mb-3">{title}</h2><div className="text-sm text-gray-300 leading-relaxed">{children}</div></section>
}
