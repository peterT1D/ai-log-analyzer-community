import type { Metadata } from "next"
import { Toaster } from "sonner"
import "./globals.css"
import Link from "next/link"
import packageJson from "../../package.json"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: {
    default: "Log Analyzer CE | AI-Powered Log Analysis",
    template: "%s | Log Analyzer CE",
  },
  description:
    "Analyze application logs with AI to find root causes, timelines, anomalies, and actionable fixes faster.",
  keywords: [
    "log analyzer",
    "AI log analysis",
    "application logs",
    "incident analysis",
    "root cause analysis",
  ],
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    type: "website",
    siteName: "Log Analyzer CE",
    title: "Log Analyzer CE | AI-Powered Log Analysis",
    description:
      "Analyze application logs with AI to find root causes, timelines, anomalies, and actionable fixes faster.",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "Log Analyzer CE | AI-Powered Log Analysis",
    description:
      "Analyze application logs with AI to find root causes, timelines, anomalies, and actionable fixes faster.",
  },
  robots: {
    index: false,
    follow: false,
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {

  return (
    <html
      lang="en"
      className="h-full antialiased"
    >

      <body className="min-h-screen flex flex-col bg-gray-950 text-white">


        <main className="flex-1">
          {children}
        </main>

        <footer className="bg-gray-950 text-gray-400 border-t border-gray-800 text-sm px-6 py-4 flex justify-between items-center">

  <div>
    © {new Date().getFullYear()} Log Analyzer CE
  </div>

  <div className="flex items-center gap-4">

    <Link href="/privacy" className="hover:text-white">
      Privacy
    </Link>

    <Link href="/terms" className="hover:text-white">
      Terms
    </Link>



    <span className="text-gray-500">
      v{packageJson.version}
    </span>

  </div>

</footer>

        <Toaster
          position="top-right"
          richColors
          closeButton
        />

      </body>

    </html>
  )

}
