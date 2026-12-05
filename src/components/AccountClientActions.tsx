// src/components/AccountClientActions.tsx
"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

interface AccountClientActionsProps {
  userId: string
}

export function AccountClientActions({ userId }: AccountClientActionsProps){
  const router = useRouter()
  const [webhookUrl, setWebhookUrl] = useState("")
  const [webhookEnabled, setWebhookEnabled] = useState(false)
  const [webhookConfigured, setWebhookConfigured] = useState(false)
  const [webhookSecret, setWebhookSecret] = useState("")
  const [webhookLoading, setWebhookLoading] = useState(false)
  const [notificationProvider, setNotificationProvider] = useState<"slack" | "teams">("slack")
  const [notificationUrl, setNotificationUrl] = useState("")
  const [notificationEnabled, setNotificationEnabled] = useState(false)
  const [notificationMinSeverity, setNotificationMinSeverity] = useState("critical")
  const [notificationConfigured, setNotificationConfigured] = useState(false)
  const [notificationLoading, setNotificationLoading] = useState(false)
  const [notificationTesting, setNotificationTesting] = useState(false)
  const [digestTesting, setDigestTesting] = useState(false)
  const [digestEmailEnabled, setDigestEmailEnabled] = useState(false)
  const [digestMinSeverity, setDigestMinSeverity] = useState("high")

  useEffect(() => {
    fetch("/api/integrations/webhook")
      .then((response) => response.json())
      .then((result) => {
        setWebhookEnabled(result.enabled === true)
        setWebhookConfigured(result.configured === true)
      })
      .catch(() => toast.error("Could not load webhook settings"))
  }, [])

  useEffect(() => {
    fetch("/api/integrations/notifications")
      .then((response) => response.json())
      .then((result) => {
        setNotificationProvider(result.provider === "teams" ? "teams" : "slack")
        setNotificationEnabled(result.enabled === true)
        setNotificationMinSeverity(result.minSeverity || "critical")
        setNotificationConfigured(result.configured === true)
        setDigestEmailEnabled(result.digestEnabled === true)
        setDigestMinSeverity(result.digestMinSeverity || "high")
      })
      .catch(() => toast.error("Could not load notification settings"))
  }, [])

  const saveNotifications = async () => {
    setNotificationLoading(true)
    try {
      const response = await fetch("/api/integrations/notifications", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: notificationProvider, url: notificationUrl, enabled: notificationEnabled, minSeverity: notificationMinSeverity, digestEnabled: digestEmailEnabled, digestMinSeverity }) })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Could not save notification settings")
      setNotificationConfigured(true)
      setNotificationUrl("")
      toast.success("Notification settings saved")
    } catch {
      toast.error("Could not save notification settings")
    } finally {
      setNotificationLoading(false)
    }
  }

  const saveDigestSettings = async () => {
    setNotificationLoading(true)
    try {
      const response = await fetch("/api/integrations/notifications?digestTest=1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ digestOnly: true, digestEnabled: digestEmailEnabled, digestMinSeverity }),
      })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Could not save digest settings")
      toast.success("Digest settings saved")
    } catch {
      toast.error("Could not save digest settings")
    } finally {
      setNotificationLoading(false)
    }
  }

  const sendDigestNow = async () => {
    setDigestTesting(true)
    try {
      const response = await fetch("/api/integrations/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ digestTest: true }),
      })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Could not send digest email")
      toast.success("Digest email sent")
    } catch {
      toast.error("Could not send digest email")
    } finally {
      setDigestTesting(false)
    }
  }

  const removeNotifications = async () => {
    setNotificationLoading(true)
    try {
      const response = await fetch("/api/integrations/notifications", { method: "DELETE" })
      if (!response.ok) return toast.error("Could not remove notification integration")
      setNotificationUrl("")
      setNotificationEnabled(false)
      setNotificationConfigured(false)
      setDigestEmailEnabled(false)
      setDigestMinSeverity("high")
      toast.success("Notification integration removed")
    } catch {
      toast.error("Could not remove notification integration")
    } finally {
      setNotificationLoading(false)
    }
  }

  const testNotifications = async () => {
    setNotificationTesting(true)
    try {
      const response = await fetch("/api/integrations/notifications", { method: "POST" })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Notification test failed")
      toast.success("Test notification delivered")
    } catch {
      toast.error("Notification test failed")
    } finally {
      setNotificationTesting(false)
    }
  }

  const saveWebhook = async () => {
    setWebhookLoading(true)
    try {
      const response = await fetch("/api/integrations/webhook", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: webhookUrl, enabled: webhookEnabled }),
      })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Could not save webhook")
      setWebhookConfigured(true)
      setWebhookUrl("")
      if (result.secret) setWebhookSecret(result.secret)
      toast.success("Webhook settings saved")
    } catch {
      toast.error("Could not save webhook settings")
    } finally {
      setWebhookLoading(false)
    }
  }

  const testWebhook = async () => {
    setWebhookLoading(true)
    try {
      const response = await fetch("/api/integrations/webhook", { method: "POST" })
      const result = await response.json()
      if (!response.ok) return toast.error(result.error || "Webhook test failed")
      toast.success("Test webhook delivered")
    } catch {
      toast.error("Webhook test failed")
    } finally {
      setWebhookLoading(false)
    }
  }

  const removeWebhook = async () => {
    setWebhookLoading(true)
    try {
      const response = await fetch("/api/integrations/webhook", { method: "DELETE" })
      if (!response.ok) return toast.error("Could not remove webhook")
      setWebhookUrl("")
      setWebhookEnabled(false)
      setWebhookConfigured(false)
      setWebhookSecret("")
      toast.success("Webhook removed")
    } catch {
      toast.error("Could not remove webhook")
    } finally {
      setWebhookLoading(false)
    }
  }

  const downloadData = async () => {
    if (!userId) return toast.error("User context missing")

    try {
      const res = await fetch("/api/export-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })

      const result = await res.json()

      if (!res.ok) {
        toast.error(result.error || "Failed to export data")
        return
      }

      // Convert server JSON stream to downloadable file buffer block
      const blob = new Blob([JSON.stringify(result, null, 2)], {
        type: "application/json",
      })
      const url = URL.createObjectURL(blob)

      const a = document.createElement("a")
      a.href = url
      a.download = "my-data.json"
      a.click()

      URL.revokeObjectURL(url)
      toast.success("Your data export is downloading")
    } catch {
      toast.error("Export pipeline connection failure")
    }
  }

  const confirmDeleteAccount = () => {
    toast("Delete your account and all data?", {
      action: {
        label: "Delete",
        onClick: async () => {
          await deleteAccount()
        },
      },
    })
  }

  const deleteAccount = async () => {
    if (!userId) return toast.error("User context missing")

    try {
      const res = await fetch("/api/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })

      const result = await res.json()

      if (!res.ok) {
        toast.error(result.error || "Failed to delete account")
        return
      }

      toast.success(
        `Account scheduled for deletion on ${new Date(
          result.delete_after
        ).toLocaleDateString()}`
      )

      // Reload the protected layout so the deletion banner appears immediately.
      router.push("/dashboard")
      router.refresh()
    } catch {
      toast.error("Deletion request execution timed out")
    }
  }

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-lg p-6 shadow-md">
      <h2 className="text-lg font-semibold mb-4 text-gray-200">Data & Privacy</h2>

      <div className="flex flex-col sm:flex-row gap-4">
        <button
          onClick={downloadData}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm font-medium transition-colors"
        >
          Download my data
        </button>

        <button
          onClick={confirmDeleteAccount}
          className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm font-medium transition-colors"
        >
          Delete my account
        </button>
      </div>

      <div className="border-t border-gray-800 mt-6 pt-6">
        <h2 className="text-lg font-semibold mb-1 text-gray-200">Webhook integration</h2>
        <p className="text-sm text-gray-500 mb-4">Receive a signed notification whenever a new incident is created.</p>
        <div className="flex flex-col gap-3 max-w-2xl">
          <input type="password" autoComplete="new-password" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} placeholder={webhookConfigured ? "URL saved; enter a new URL to replace it" : "https://example.com/webhooks/incidents"} className="bg-gray-950 border border-gray-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500" />
          <label className="flex items-center gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={webhookEnabled} onChange={(event) => setWebhookEnabled(event.target.checked)} className="accent-blue-500" />
            Enable incident notifications
          </label>
          <div className="flex flex-wrap gap-3">
            <button onClick={saveWebhook} disabled={webhookLoading} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium transition-colors">Save webhook</button>
            <button onClick={testWebhook} disabled={webhookLoading || !webhookConfigured} className="border border-gray-700 hover:bg-gray-800 disabled:opacity-50 text-gray-300 px-4 py-2 rounded text-sm font-medium transition-colors">Send test</button>
            {webhookConfigured && <button onClick={removeWebhook} disabled={webhookLoading} className="border border-red-900/70 hover:bg-red-950 disabled:opacity-50 text-red-300 px-4 py-2 rounded text-sm font-medium transition-colors">Remove</button>}
          </div>
          {webhookSecret && <p className="text-xs text-yellow-300 bg-yellow-400/10 border border-yellow-400/20 rounded p-3 break-all">Signing secret: {webhookSecret}</p>}
          {webhookConfigured && !webhookSecret && <p className="text-xs text-gray-500">A signing secret is configured. Verify requests using the <span className="text-gray-300">X-Log-Analyzer-Signature</span> header.</p>}
        </div>
      </div>

      <div className="border-t border-gray-800 mt-6 pt-6">
        <h2 className="text-lg font-semibold mb-1 text-gray-200">Chat notifications</h2>
        <p className="text-sm text-gray-500 mb-4">Send important incident summaries to Slack or Microsoft Teams.</p>
        <div className="flex flex-col gap-3 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm text-gray-400">Provider<select value={notificationProvider} onChange={(event) => setNotificationProvider(event.target.value as "slack" | "teams")} className="mt-2 w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-sm text-white"><option value="slack">Slack</option><option value="teams">Microsoft Teams</option></select></label>
            <label className="text-sm text-gray-400">Minimum severity<select value={notificationMinSeverity} onChange={(event) => setNotificationMinSeverity(event.target.value)} className="mt-2 w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-sm text-white"><option value="critical">Critical only</option><option value="high">High and above</option><option value="medium">Medium and above</option><option value="low">All incidents</option></select></label>
          </div>
          <input type="password" autoComplete="new-password" value={notificationUrl} onChange={(event) => setNotificationUrl(event.target.value)} placeholder={notificationConfigured ? "URL saved; enter a new URL to replace it" : notificationProvider === "slack" ? "https://hooks.slack.com/services/..." : "https://...webhook.office.com/..."} className="bg-gray-950 border border-gray-700 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500" />
          <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={notificationEnabled} onChange={(event) => setNotificationEnabled(event.target.checked)} className="accent-blue-500" />Enable chat notifications</label>
          <div className="flex flex-wrap gap-3">
            <button onClick={saveNotifications} disabled={notificationLoading} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium transition-colors">Save notifications</button>
            <button onClick={testNotifications} disabled={notificationLoading || notificationTesting || !notificationConfigured} className="border border-gray-700 hover:bg-gray-800 disabled:opacity-50 text-gray-300 px-4 py-2 rounded text-sm font-medium transition-colors">{notificationTesting ? "Sending..." : "Send test"}</button>
            {notificationConfigured && <button onClick={removeNotifications} disabled={notificationLoading} className="border border-red-900/70 hover:bg-red-950 disabled:opacity-50 text-red-300 px-4 py-2 rounded text-sm font-medium transition-colors">Remove</button>}
          </div>
          <p className="text-xs text-gray-600">Only incidents meeting the selected severity threshold are sent. Webhook URLs must use HTTPS.</p>
        </div>
      </div>

      <div className="border-t border-gray-800 mt-6 pt-6">
        <h2 className="text-lg font-semibold mb-1 text-gray-200">Weekly email digest</h2>
        <p className="text-sm text-gray-500 mb-4">Receive a summary of incidents from the last 7 days by email.</p>
        <div className="flex flex-col gap-3 max-w-2xl">
          <label className="flex items-center gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={digestEmailEnabled} onChange={(event) => setDigestEmailEnabled(event.target.checked)} className="accent-blue-500" />
            Enable weekly email digest
          </label>
          <label className="text-sm text-gray-400">Minimum severity
            <select value={digestMinSeverity} onChange={(event) => setDigestMinSeverity(event.target.value)} className="mt-2 w-full bg-gray-950 border border-gray-700 rounded px-3 py-2 text-sm text-white">
              <option value="low">Low and above</option>
              <option value="medium">Medium and above</option>
              <option value="high">High and above</option>
              <option value="critical">Critical only</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={saveDigestSettings} disabled={notificationLoading || digestTesting} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded text-sm font-medium transition-colors">Save digest settings</button>
            <button type="button" onClick={sendDigestNow} disabled={notificationLoading || digestTesting} className="border border-gray-700 hover:bg-gray-800 disabled:opacity-50 text-gray-300 px-4 py-2 rounded text-sm font-medium transition-colors">{digestTesting ? "Sending..." : "Send now"}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
