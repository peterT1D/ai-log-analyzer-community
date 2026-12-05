export function extractTimelineEvents(log: string) {

  if (!log || typeof log !== "string") return []

  const lines = log.split("\n")

  // combined regex supporting multiple timestamp formats
  const timestampRegex =
    /\[(\w{3} \w{3} \d{1,2} \d{2}:\d{2}:\d{2}\.\d+ \d{4})\]|(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)|(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?)|(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})|(\w{3} \d{1,2} \d{2}:\d{2}:\d{2})|(\b\d{2}:\d{2}:\d{2}\b)/

  const events: { time: string; line: string }[] = []

  for (const line of lines) {

    if (!line.trim()) continue

    const match = line.match(timestampRegex)

    if (!match) continue

    const timestamp =
      match[1] ||
      match[2] ||
      match[3] ||
      match[4] ||
      match[5] ||
      match[6]

    if (!timestamp) continue

    events.push({
      time: timestamp,
      line
    })

  }

  if (events.length > 0) return events

  return lines
    .map((line, index) => ({ line: line.trim(), index }))
    .filter(({ line }) => line.length > 0)
    .slice(0, 20)
    .map(({ line, index }) => ({
      time: `Line ${index + 1}`,
      line,
    }))
}