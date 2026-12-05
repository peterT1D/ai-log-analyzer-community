import Link from "next/link"
import { BarChart3, Bell, FileDown, FileText, Search, ShieldCheck, Share2, WandSparkles } from "lucide-react"
import BrandLogo from "@/components/BrandLogo"

const capabilities = [
	{
		icon: Search,
		title: "Find the root cause",
		description: "Turn noisy application logs into a focused explanation of what failed and why.",
	},
	{
		icon: BarChart3,
		title: "Track incident patterns",
		description: "Explore severity, status, and daily activity trends from one interactive dashboard.",
	},
	{
		icon: FileText,
		title: "See the incident timeline",
		description: "Follow the sequence of events across your logs to understand when the problem started.",
	},
	{
		icon: WandSparkles,
		title: "Act on clear next steps",
		description: "Get practical remediation suggestions that help your team move from diagnosis to resolution.",
	},
	{
		icon: Share2,
		title: "Share useful reports",
		description: "Export Markdown or HTML, print to PDF, or create a read-only link with an expiration date.",
	},
	{
		icon: Bell,
		title: "Notify your team",
		description: "Send critical incident summaries to Slack or Microsoft Teams with configurable severity thresholds.",
	},
	{
		icon: ShieldCheck,
		title: "Keep sensitive data safer",
		description: "Preview masked logs before analysis and work in an account-isolated incident workspace.",
	},
	{
		icon: FileDown,
		title: "Keep your data portable",
		description: "Download your incident data whenever you need a local copy for review or retention.",
	},
]

export const metadata = {
	title: "AI-Powered Log Analysis",
	description:
		"Log Analyzer helps DevOps teams find root causes, incident timelines, anomalies, and actionable fixes from application logs.",
}

export default function Home() {
	return (
		<main className="min-h-screen overflow-hidden bg-gray-950 text-white">
			<div className="mx-auto max-w-6xl px-6 pb-20 pt-8 sm:px-10 sm:pt-10">
				<header className="flex items-center justify-between border-b border-gray-800 pb-6">
					<BrandLogo />
					<Link
						href="/login"
						className="rounded border border-gray-600 px-4 py-2 text-sm font-semibold text-gray-200 transition hover:border-blue-400 hover:text-white"
					>
						Sign in
					</Link>
				</header>

				<section className="relative py-20 sm:py-28">
					<div className="relative max-w-3xl">
						<p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-blue-400">
							Self-hosted Community Edition
						</p>
						<h1 className="text-5xl font-bold leading-tight tracking-tight sm:text-7xl">
							Understand your logs before the next alert arrives.
						</h1>
						<p className="mt-7 max-w-2xl text-lg leading-8 text-gray-300 sm:text-xl">
							Run AI log analysis on your own server with your own OpenAI or Claude API key. Investigate incidents and monitor Docker or journal logs without application usage quotas. Your AI provider may charge for requests; sanitized log data is sent to that provider.
						</p>
						<div className="mt-9 flex flex-wrap items-center gap-4">
							<Link
								href="/login"
								className="rounded bg-blue-600 px-6 py-3 text-sm font-semibold transition hover:bg-blue-500"
							>
								Start analyzing
							</Link>
							<Link href="https://github.com/peterT1D/ai-log-analyzer-community" className="text-sm font-semibold text-gray-300 transition hover:text-white">
								Self-hosting guide
							</Link>
						</div>
					</div>
				</section>

				<section className="border-t border-gray-800 pt-10" aria-labelledby="capabilities-heading">
					<div className="mb-7 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
						<h2 id="capabilities-heading" className="text-2xl font-semibold tracking-tight">
							From raw logs to a useful answer
						</h2>
						<p className="text-sm text-gray-500">Built for DevOps and engineering teams</p>
					</div>
					<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						{capabilities.map((capability, index) => {
							const Icon = capability.icon
							return (
							<article key={capability.title} className="border border-gray-800 bg-gray-900/70 p-6">
								<div className="flex items-center justify-between">
									<Icon size={20} className="text-blue-400" aria-hidden="true" />
									<p className="text-sm font-semibold text-gray-600">{String(index + 1).padStart(2, "0")}</p>
								</div>
								<h3 className="mt-8 text-lg font-semibold">{capability.title}</h3>
								<p className="mt-3 text-sm leading-6 text-gray-400">{capability.description}</p>
							</article>
							)
						})}
					</div>
				</section>
			</div>
		</main>
	)
}
