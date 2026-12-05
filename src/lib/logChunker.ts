export function chunkLog(log: string, maxChars = 8000) {

const lines = log.split("\n")

const chunks: string[] = []

let current = ""

for (const line of lines) {

if ((current + line).length > maxChars) {
chunks.push(current)
current = line
} else {
current += "\n" + line
}
}

if (current.trim().length > 0) {
chunks.push(current)
}

return chunks

}