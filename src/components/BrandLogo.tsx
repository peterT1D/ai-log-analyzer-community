import Image from "next/image"
import Link from "next/link"

export default function BrandLogo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-2 text-white" aria-label="Log Analyzer home">
      <Image src="/logo.svg" alt="" width={compact ? 30 : 36} height={compact ? 30 : 36} priority />
      <span className={compact ? "text-lg font-bold" : "text-xl font-bold tracking-tight"}>Log Analyzer CE</span>
    </Link>
  )
}