"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

type Source = { name: string; lastSeen: string | null } | null
export default function MonitorSource({ source, appUrl }: { source: Source; appUrl: string }) {
  const [name, setName] = useState(source?.name || "My server")
  const [token, setToken] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  async function save() {
    if (source && !window.confirm("Rotate this source key? The current collector will stop until its key is updated.")) return
    setBusy(true); setMessage("")
    try {
      const response = await fetch("/api/monitor/source", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Unable to create source")
      setToken(result.token); router.refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to create source") } finally { setBusy(false) }
  }
  async function remove() {
    if (!window.confirm("Delete this source and its queued monitoring groups? Existing incident reports are kept.")) return
    setBusy(true)
    try {
      const response = await fetch("/api/monitor/source", { method: "DELETE" })
      if (!response.ok) throw new Error("Unable to delete source")
      setToken(""); router.refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to delete source") } finally { setBusy(false) }
  }
  return <section className="rounded-xl border border-gray-800 bg-gray-900 p-6">
    <h2 className="text-lg font-semibold">Monitoring source</h2>
    <p className="text-sm text-gray-400 mt-1">{source ? `Last batch: ${source.lastSeen ? new Date(source.lastSeen).toLocaleString() : "not yet received"}` : "Create a source key to connect your collector."}</p>
    <label className="block text-sm mt-4" htmlFor="source-name">Source name</label>
    <input id="source-name" className="mt-1 w-full rounded bg-gray-950 border border-gray-700 px-3 py-2" value={name} onChange={event => setName(event.target.value)} maxLength={80} />
    <div className="flex gap-3 mt-4"><button disabled={busy} onClick={save} className="bg-blue-600 hover:bg-blue-500 rounded px-4 py-2 text-sm">{source ? "Rotate key" : "Create source"}</button>
      {source && <button disabled={busy} onClick={remove} className="border border-red-800 text-red-300 rounded px-4 py-2 text-sm">Delete source</button>}</div>
    {token && <div className="mt-4 rounded border border-amber-700 p-3"><p className="text-sm text-amber-300">Copy this key now. It will not be shown again.</p><code className="block break-all mt-2 text-xs select-all">{token}</code></div>}
    {message && <p className="text-red-400 text-sm mt-3">{message}</p>}
    <div className="mt-6 border-t border-gray-800 pt-5 text-sm text-gray-300 space-y-5">
      <h3 className="font-semibold text-white">Connect a remote Linux server</h3>
      <p>The server needs Python 3 and outbound HTTPS access. You can monitor one Docker container or the system journal. Your SSH user needs permission to read the chosen logs.</p>
      <div><p className="font-medium text-white">1. Download the collector</p>
        <a href="/api/monitor/collector" className="inline-block mt-2 text-blue-400 hover:text-blue-300 underline">Download log-collector.py</a>
        <p className="mt-2 text-gray-400">From the folder where you downloaded the file, copy it to your server. Replace <code>user</code> and <code>server-address</code> with your SSH details.</p>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded bg-gray-950 p-3"><code>{"ssh user@server-address 'mkdir -p ~/log-analyzer-monitor && chmod 700 ~/log-analyzer-monitor'\nscp log-collector.py user@server-address:~/log-analyzer-monitor/"}</code></pre>
      </div>
      <div><p className="font-medium text-white">2. Connect to your server</p>
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded bg-gray-950 p-3"><code>{"ssh user@server-address\ncd ~/log-analyzer-monitor"}</code></pre>
      </div>
      <div><p className="font-medium text-white">3. Install and start monitoring</p>
        <p className="mt-1 text-gray-400">On the server, run one command below. Enter your sudo password if prompted, then paste the source key created above. The key will not appear on screen. For Docker, replace <code>my-container</code> with the container name from <code>docker ps</code>.</p>
        {/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/i.test(appUrl) && <p className="mt-2 text-amber-300">This app is configured with a local address. A remote server needs a reachable HTTPS app address; ask the app administrator to configure it before using these commands.</p>}
        <p className="mt-3 text-gray-300">System logs:</p>
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-gray-950 p-3"><code>{`sudo python3 log-collector.py --install-service --url '${appUrl.replace(/'/g, "'\\''")}' --journal`}</code></pre>
        <p className="mt-3 text-gray-300">Docker logs:</p>
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-gray-950 p-3"><code>{`sudo python3 log-collector.py --install-service --url '${appUrl.replace(/'/g, "'\\''")}' --container my-container`}</code></pre>
      </div>
      <p className="text-gray-400">The service starts automatically and continues after logout and reboot. For system logs it grants the service journal access; Docker monitoring requires the SSH user to have Docker access. If a collector service is already installed, inspect it before replacing it. Stop any manually running collector to avoid duplicate events.</p>
      <p className="text-gray-400">Once an error is received, check this page for status and the dashboard for the report. Reports use your configured AI provider; provider charges may apply. Emails are optional when SMTP is configured. To view the collector logs, run <code>sudo journalctl -u log-analyzer-collector -f</code>.</p>
      <p className="text-gray-400">The collector attempts to remove common secrets and personal information, but redaction is not exhaustive. Review your logs before connecting. Its local retry queue contains selected log lines; keep the collector directory private.</p>
    </div>
  </section>
}
