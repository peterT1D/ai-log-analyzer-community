export function dedupeLogs(log: string) {

const lines = log.split("\n").map(l => l.trim()).filter(Boolean)

const counts = new Map<string, number>()

for (const line of lines) {
counts.set(line, (counts.get(line) || 0) + 1)
}

const result: string[] = []

counts.forEach((count, line) => {

if (count > 1) {
result.push(`${line} (occurred ${count} times)`)
} else {
result.push(line)
}
})

return result.join("\n")
}