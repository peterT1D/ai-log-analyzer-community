// src/components/AnalyzeClientForm.tsx
"use client"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { detectLogType } from "@/lib/detectLogType"
import { sanitizeLog } from "@/lib/sanitizeLog"
const analysisStages = ["Queued", "Preparing log", "Detecting log format", "Analyzing patterns", "Building incident report"]

export default function AnalyzeClientForm({ redactionPolicy = "full" }: { redactionPolicy?: string }) {
  const [title, setTitle] = useState("")
  const [serviceName, setServiceName] = useState("")
  const [environment, setEnvironment] = useState("production")
  const [release, setRelease] = useState("")
  const [log, setLog] = useState("")
  const [fileName, setFileName] = useState("")
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState("")
  const [jobId, setJobId] = useState<string | null>(null)
  const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20 MB

  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!jobId || !loading) return

    let cancelled = false
    const poll = async () => {
      try {
        const response = await fetch(`/api/analyze?jobId=${encodeURIComponent(jobId)}`)
        const result = await response.json()
        if (cancelled) return

        if (!response.ok) {
          toast.error(result.error || "Processing failed")
          setLoading(false)
          setStage("")
          setJobId(null)
          return
        }

        const stageIndex = Math.max(0, Math.min(analysisStages.length - 1, Math.round(result.progress / 25)))
        setStage(analysisStages[stageIndex] || "Analyzing")

        if (result.status === "completed" && result.incidentId) {
          toast.success("Incident analyzed successfully")
          setLoading(false)
          setStage("Completed")
          setJobId(null)
          router.push(`/incidents/${result.incidentId}`)
          return
        }

        if (result.status === "failed") {
          toast.error(result.error || "Analysis failed")
          setLoading(false)
          setStage("")
          setJobId(null)
          return
        }

        if (result.status === "processing" || result.status === "queued") {
          window.setTimeout(poll, 1500)
        }
      } catch {
        if (!cancelled) {
          toast.error("Analysis status check failed")
          setLoading(false)
          setStage("")
          setJobId(null)
        }
      }
    }

    void poll()

    return () => { cancelled = true }
  }, [jobId, loading, router])

  const loadFile = async (file: File) => {
    const text = await file.text()
    setLog(text)
    setFileName(file.name)
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > MAX_FILE_SIZE) {
      toast.error("File size exceeds 20 MB limit")
      return
    }
    loadFile(file)
  }

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (!file) return

    if (file.size > MAX_FILE_SIZE) {
      toast.error("File size exceeds 20 MB limit")
      return
    }
    loadFile(file)
  }

  const analyze = async () => {
    if (!log) {
      toast.warning("Upload or paste a log first")
      return
    }

    setLoading(true)
    setStage(analysisStages[0])

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, log, serviceName, environment, release })
      })
      const result = await res.json()
      if (!res.ok || result.error) {
        toast.error(result.error || "Analysis request failed")
        setLoading(false)
        setStage("")
        return
      }

      setJobId(result.jobId)
      setStage(analysisStages[0])
    } catch {
      toast.error("Analysis request failed")
      setLoading(false)
      setStage("")
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white flex justify-center">
      <div className="w-full max-w-4xl p-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Analyze Log</h1>
            <p className="text-sm text-gray-400 mt-1">
              Community Edition · Uses the installation’s AI provider key. Provider charges may apply.
            </p>
          </div>

          <button
            onClick={analyze}
            disabled={loading}
            className="px-6 py-2.5 rounded-lg font-semibold flex items-center gap-2 shadow transition-colors text-sm bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
          >
            {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {loading ? "Analyzing..." : "Analyze"}
          </button>
        </div>

        {loading && (
          <div className="bg-gray-900 border border-blue-500/30 rounded-xl p-4 mb-6" role="status" aria-live="polite">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-blue-200">{stage}</span>
              <span className="text-xs text-blue-400">Processing</span>
            </div>
            <div className="h-2 bg-gray-800 rounded-full overflow-hidden mb-3">
              <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${((analysisStages.indexOf(stage) + 1) / analysisStages.length) * 100}%` }} />
            </div>
            <div className="grid grid-cols-4 gap-2 text-[10px] text-gray-500">
              {analysisStages.map((label, index) => <span key={label} className={index <= analysisStages.indexOf(stage) ? "text-blue-300" : ""}>{index + 1}. {label}</span>)}
            </div>
          </div>
        )}


        {/* Form Module */}
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-6 shadow-sm">
          <div>
            <label className="block text-sm text-gray-400 mb-2">Incident title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Example: Nginx 502 upstream error"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-2">Service name <span className="text-gray-600">(optional)</span></label>
              <input value={serviceName} onChange={(e) => setServiceName(e.target.value)} placeholder="Example: payments-api" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 text-sm" />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-2">Environment</label>
              <select value={environment} onChange={(e) => setEnvironment(e.target.value)} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 text-sm">
                <option value="production">Production</option>
                <option value="staging">Staging</option>
                <option value="development">Development</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-2">Release <span className="text-gray-600">(optional)</span></label>
              <input value={release} onChange={(e) => setRelease(e.target.value)} placeholder="Example: v3.0.0" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 focus:outline-none focus:border-blue-500 text-sm" />
            </div>
          </div>

          <div
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            className="border border-dashed border-gray-700 rounded-lg p-8 text-center bg-gray-800/20 hover:border-blue-500 transition-colors cursor-pointer"
          >
            <p className="text-gray-400 text-sm mb-3">Drag & drop a log file here</p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="bg-gray-800 hover:bg-gray-700 border border-gray-700 px-4 py-2 rounded-lg text-sm transition-colors"
            >
              Choose File
            </button>
            <input ref={fileInputRef} type="file" onChange={handleFile} className="hidden" />

            {fileName && <p className="text-green-400 text-sm mt-3 font-medium">Loaded: {fileName}</p>}
          </div>

          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm text-gray-400">Or paste logs</label>
              <span className="text-xs text-gray-500">Maximum file size: 20 MB</span>
            </div>
            <textarea
              value={log}
              onChange={(e) => setLog(e.target.value)}
              placeholder="Paste logs here..."
              className="w-full h-64 bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 focus:outline-none focus:border-blue-500 font-mono text-xs leading-relaxed"
            />
          </div>

          {log && (
            <div className="bg-gray-950 border border-gray-800 rounded-lg p-3 text-xs font-mono max-h-40 overflow-auto text-gray-400">
              <div className="flex flex-wrap gap-4 text-[11px] font-sans mb-2 text-gray-500"><span>Detected format: <strong className="text-blue-300 capitalize">{detectLogType(log)}</strong></span><span>Best-effort redaction preview. Review the complete log before sending.</span></div>
              {sanitizeLog(log, redactionPolicy).slice(0, 1000)}
              {log.length > 1000 && "\n..."}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
