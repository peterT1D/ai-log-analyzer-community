// src/app/(protected)/incidents/[id]/page.tsx
import { getCurrentUser } from "@/lib/auth"
import { query } from "@/lib/db"
import { notFound } from "next/navigation"
import { IncidentDeleteButton } from "@/components/IncidentDeleteButton"
import IncidentActions from "@/components/IncidentActions"
import IncidentEditPanel from "@/components/IncidentEditPanel"

interface IncidentPageProps {
  params: Promise<{ id: string }>
}

export const dynamic = "force-dynamic"

export default async function IncidentDetailPage({ params }: IncidentPageProps) {
  const { id } = await params
  const user = await getCurrentUser()
  const { rows } = user ? await query("SELECT id, title, status, service_name, environment, release, resolution_notes, confidence, summary, severity, root_cause, remediation, timeline, evidence, uncertainties, status_history, created_at FROM incidents WHERE id = $1 AND user_id = $2", [id, user.id]) : { rows: [] }
  const incident = rows[0]

  // If someone manual types a fake ID string, render the native Next.js 404 block
  if (!incident) {
    notFound()
  }

  // Parse JSON data arrays cleanly on the server
  const remediation = incident.remediation
    ? typeof incident.remediation === "string"
      ? JSON.parse(incident.remediation)
      : incident.remediation
    : []
  const evidence = Array.isArray(incident.evidence)
    ? incident.evidence
    : typeof incident.evidence === "string"
      ? JSON.parse(incident.evidence)
      : []
  const uncertainties = Array.isArray(incident.uncertainties)
    ? incident.uncertainties
    : typeof incident.uncertainties === "string"
      ? JSON.parse(incident.uncertainties)
      : []
  const statusHistory = Array.isArray(incident.status_history) ? incident.status_history : []
  const timeline = Array.isArray(incident.timeline)
    ? incident.timeline
    : typeof incident.timeline === "string"
      ? JSON.parse(incident.timeline)
      : []
  const remediationSteps = remediation.map((step: unknown, index: number) => {
    if (typeof step === "string") {
      return { order: index + 1, action: step, purpose: "", verify: "", rollback: "" }
    }
    const structured = step as { order?: number; action?: string; purpose?: string; verify?: string; rollback?: string }
    return {
      order: structured.order || index + 1,
      action: structured.action || "Review the evidence and investigate further.",
      purpose: structured.purpose || "",
      verify: structured.verify || "",
      rollback: structured.rollback || ""
    }
  })

  const severityColor =
    incident.severity === "critical"
      ? "bg-red-500"
      : incident.severity === "high"
      ? "bg-orange-500"
      : incident.severity === "medium"
      ? "bg-yellow-500"
      : "bg-green-500"

  const confidencePercent = incident.confidence !== null && incident.confidence !== undefined
    ? Math.round((Number(incident.confidence) > 1 ? Number(incident.confidence) / 100 : Number(incident.confidence)) * 100)
    : null

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-6xl mx-auto px-6 py-10">

        {/* Header containing Server title and our Client-Side Delete button */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-bold tracking-tight text-gray-100">{incident.title}</h1>
          <div className="flex flex-wrap justify-end gap-3">
            <IncidentActions
              incidentId={id}
              status={incident.status || "new"}
              report={`# Incident report: ${incident.title}\n\n- Status: ${incident.status || "new"}\n- Severity: ${incident.severity}\n- Service: ${incident.service_name || "Not specified"}\n- Environment: ${incident.environment || "Not specified"}\n- Confidence: ${incident.confidence !== null && incident.confidence !== undefined ? `${Math.round((Number(incident.confidence) > 1 ? Number(incident.confidence) / 100 : Number(incident.confidence)) * 100)}%` : "Not available"}\n\n## Summary\n${incident.summary}\n\n## Root cause\n${incident.root_cause}\n\n## What still needs confirmation\n${uncertainties.length ? uncertainties.map((item: string) => `- ${item}`).join("\n") : "No unresolved uncertainties were reported."}\n\n## Remediation steps\n${remediationSteps.length ? remediationSteps.map((step: { order: number; action: string; purpose: string; verify: string; rollback: string }) => `${step.order}. ${step.action}${step.purpose ? `\n   - Why: ${step.purpose}` : ""}${step.verify ? `\n   - Verify: ${step.verify}` : ""}${step.rollback ? `\n   - Rollback: ${step.rollback}` : ""}`).join("\n") : "No remediation steps were returned."}\n\n## Evidence\n${evidence.length ? evidence.map((line: string) => `- ${line}`).join("\n") : "No evidence lines were returned."}`}
            />
            <IncidentDeleteButton incidentId={id} />
          </div>
        </div>

        <IncidentEditPanel
          incidentId={id}
          initialTitle={incident.title}
          initialServiceName={incident.service_name || ""}
          initialEnvironment={incident.environment || "production"}
          initialRelease={incident.release || ""}
          initialStatus={incident.status || "new"}
          initialResolutionNotes={incident.resolution_notes || ""}
        />

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 mb-8 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div><span className="block text-xs uppercase text-gray-500">Status</span><span className="text-gray-200 capitalize">{incident.status || "new"}</span></div>
          <div><span className="block text-xs uppercase text-gray-500">Confidence</span><span className="text-gray-200">{confidencePercent !== null ? `${confidencePercent}%` : "Not available"}</span></div>
          <div><span className="block text-xs uppercase text-gray-500">Service</span><span className="text-gray-200">{incident.service_name || "Not specified"}</span></div>
          <div><span className="block text-xs uppercase text-gray-500">Environment</span><span className="text-gray-200 capitalize">{incident.environment || "Not specified"}</span></div>
          <div><span className="block text-xs uppercase text-gray-500">Release</span><span className="text-gray-200">{incident.release || "Not specified"}</span></div>
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-100">Trust & evidence</h2>
            <span className="text-xs uppercase tracking-wide text-gray-400">{evidence.length} evidence lines</span>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm text-gray-300 mb-2">
                <span>Confidence</span>
                <span>{confidencePercent !== null ? `${confidencePercent}%` : "Not available"}</span>
              </div>
              <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-blue-500 via-yellow-400 to-red-500" style={{ width: `${confidencePercent ?? 0}%` }} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-gray-300">
              <div className="bg-gray-950 border border-gray-800 rounded-lg p-3">
                <div className="text-xs uppercase text-gray-500 mb-1">Evidence points</div>
                <div className="text-xl font-semibold text-white">{evidence.length}</div>
              </div>
              <div className="bg-gray-950 border border-gray-800 rounded-lg p-3">
                <div className="text-xs uppercase text-gray-500 mb-1">Uncertainties</div>
                <div className="text-xl font-semibold text-white">{uncertainties.length}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Severity Banner */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
          <span className="font-medium text-gray-400 mr-3 text-sm">Severity Status:</span>
          <span className={`px-2.5 py-0.5 text-xs font-semibold rounded-full uppercase tracking-wider text-white ${severityColor}`}>
            {incident.severity}
          </span>
        </div>

        {incident.resolution_notes && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
            <h2 className="text-base font-semibold mb-3 text-gray-100">Resolution notes</h2>
            <p className="text-sm text-gray-300 whitespace-pre-wrap">{incident.resolution_notes}</p>
          </div>
        )}

        {statusHistory.length > 0 && (
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
            <h2 className="text-base font-semibold mb-4 text-gray-100">Status history</h2>
            <div className="flex flex-wrap gap-3 text-sm">
              {statusHistory.map((entry: { status?: string; changed_at?: string }, index: number) => (
                <div key={index} className="border border-gray-800 rounded-lg px-3 py-2">
                  <span className="capitalize text-gray-200">{entry.status || "unknown"}</span>
                  <span className="block text-xs text-gray-500 mt-1">{entry.changed_at ? new Date(entry.changed_at).toLocaleString() : "Unknown time"}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
          <h2 className="text-base font-semibold mb-4 text-gray-100">Evidence from logs</h2>
          {evidence.length ? (
            <pre className="bg-gray-950 border border-gray-800 rounded-lg p-4 overflow-x-auto text-xs text-gray-300 whitespace-pre-wrap">{evidence.join("\n")}</pre>
          ) : <p className="text-sm text-gray-500">No evidence lines were returned for this analysis.</p>}
        </div>

        {/* Summary & Root Cause */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 space-y-4 shadow-sm">
          <p className="text-sm text-gray-300 leading-relaxed">
            <strong className="text-white block text-base font-semibold mb-1">Summary:</strong>
            {incident.summary}
          </p>
          <div className="h-px bg-gray-800 w-full" />
          <p className="text-sm text-gray-300 leading-relaxed">
            <strong className="text-white block text-base font-semibold mb-1">Root Cause:</strong>
            {incident.root_cause}
          </p>
          {uncertainties.length > 0 && (
            <>
              <div className="h-px bg-gray-800 w-full" />
              <div>
                <strong className="text-white block text-base font-semibold mb-1">What still needs confirmation</strong>
                <ul className="list-disc ml-5 text-sm text-gray-400 space-y-1">
                  {uncertainties.map((item: string, index: number) => <li key={index}>{item}</li>)}
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Remediation Checklist */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 mb-8 shadow-sm">
          <h2 className="text-base font-semibold mb-4 text-gray-100">Remediation Steps</h2>
          {remediationSteps.length === 0 ? (
            <p className="text-sm text-gray-500 italic">No instructions specified for this log signature.</p>
          ) : (
            <ol className="space-y-4">
              {remediationSteps.map((step: { order: number; action: string; purpose: string; verify: string; rollback: string }) => (
                <li key={step.order} className="border-l-2 border-blue-500/60 pl-4 text-sm text-gray-300">
                  <div className="font-semibold text-gray-100">{step.order}. {step.action}</div>
                  {step.purpose && <div className="mt-1 text-gray-400"><span className="text-gray-500">Why:</span> {step.purpose}</div>}
                  {step.verify && <div className="mt-1 text-gray-400"><span className="text-gray-500">Verify:</span> {step.verify}</div>}
                  {step.rollback && <div className="mt-1 text-gray-400"><span className="text-gray-500">Rollback:</span> {step.rollback}</div>}
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Timeline Flow */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 shadow-sm">
          <h2 className="text-base font-semibold mb-6 text-gray-100">Event Timeline</h2>
          <div className="relative border-l border-gray-800 ml-3">
            {timeline.length ? timeline.map((t: { time?: string; event?: string }, i: number) => (
              <div key={i} className="mb-8 ml-6 relative group">
                {/* Visual anchor line dot */}
                <div className={`absolute -left-[30px] top-1 w-3 h-3 rounded-full border-2 border-gray-900 ring-4 ring-gray-950 ${severityColor}`} />
                <div className="text-xs font-mono text-gray-500 mb-1">{t.time || "Unknown timestamp"}</div>
                <div className="bg-gray-800/40 border border-gray-800 rounded-lg p-4 shadow-sm max-w-3xl transition-colors group-hover:border-gray-700">
                  <div className="text-sm text-gray-200 font-mono break-all whitespace-pre-wrap">{t.event}</div>
                </div>
              </div>
            )) : <p className="text-sm text-gray-500">No timeline events were detected in this analysis.</p>}
          </div>
        </div>

      </div>
    </div>
  )
}
