import "server-only"
import { lookup as dnsLookup } from "node:dns/promises"
import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import { isIP, type LookupFunction } from "node:net"
import ipaddr from "ipaddr.js"

const DNS_TIMEOUT_MS = 5000
const REQUEST_TIMEOUT_MS = 5000

type Address = { address: string; family: number }
type Resolver = (hostname: string) => Promise<Address[]>

export function isPublicAddress(value: string) {
  if (!isIP(value) || !ipaddr.isValid(value)) return false
  const address = ipaddr.parse(value)
  if (address.range() !== "unicast") return false
  if (address.kind() === "ipv6") {
    // Reject unallocated, translation, documentation and transition ranges.
    const ip = address as ipaddr.IPv6
    if (!ip.match(ipaddr.IPv6.parse("2000::"), 3) || ip.match(ipaddr.IPv6.parse("3fff::"), 20)) return false
  }
  return true
}

export function parseOutboundUrl(value: unknown, httpsOnly = false) {
  if (typeof value !== "string" || value.length > 2048) return null
  try {
    const url = new URL(value)
    if ((url.protocol !== "https:" && (httpsOnly || url.protocol !== "http:")) || url.username || url.password || url.hash) return null
    const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "")
    if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || hostname.endsWith(".internal")) return null
    if (isIP(hostname) && !isPublicAddress(hostname)) return null
    return url
  } catch {
    return null
  }
}

export async function resolvePublicAddress(hostname: string, resolver: Resolver = async host => dnsLookup(host, { all: true, verbatim: true })) {
  const host = hostname.replace(/^\[|\]$/g, "")
  const literalFamily = isIP(host)
  let addresses: Address[]
  if (literalFamily) {
    addresses = [{ address: host, family: literalFamily }]
  } else {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      addresses = await Promise.race([
        resolver(host),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("DNS lookup timed out")), DNS_TIMEOUT_MS) }),
      ])
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
  // Refuse mixed public/private answers; never allow a second unchecked DNS lookup.
  if (!addresses.length || addresses.some(entry => !isPublicAddress(entry.address) || isIP(entry.address) !== entry.family)) {
    throw new Error("Webhook destination must resolve only to public IP addresses")
  }
  return addresses[0]
}

export async function postPublicWebhook(value: string, headers: Record<string, string>, body: string) {
  const url = parseOutboundUrl(value)
  if (!url) throw new Error("Invalid webhook destination")
  const destination = await resolvePublicAddress(url.hostname)
  const pinnedLookup: LookupFunction = (_hostname, _options, callback) => {
    callback(null, destination.address, destination.family)
  }
  return new Promise<number>((resolve, reject) => {
    // The original hostname remains in the URL for Host and TLS verification;
    // the lookup pins the socket to the address checked above. Node's HTTP
    // client does not follow redirects.
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      method: "POST", headers, lookup: pinnedLookup, family: destination.family,
      agent: false, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }, response => {
      const status = response.statusCode || 0
      response.resume()
      response.on("end", () => resolve(status))
      response.on("error", reject)
    })
    request.on("error", reject)
    request.end(body)
  })
}
