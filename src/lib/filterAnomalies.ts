export function filterAnomalies(log: string, context = 2) {

const lines = log.split("\n")

const patterns = [
/error/i,
/warn/i,
/fail/i,
/fatal/i,
/exception/i,
/traceback/i,
/segfault/i,
/panic/i,
/ \b5\d\d\b/,
/ \b4\d\d\b/,
/timeout/i,
/refused/i,
/denied/i
]

const keep = new Set<number>()

lines.forEach((line, i) => {

if (patterns.some((p) => p.test(line))) {

for (let j = i - context; j <= i + context; j++) {
if (j >= 0 && j < lines.length) {
keep.add(j)
}
}

}
})

return [...keep]
.sort((a, b) => a - b)
.map((i) => lines[i])
.join("\n")

}