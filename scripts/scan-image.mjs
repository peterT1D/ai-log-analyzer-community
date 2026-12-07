import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const image = process.argv[2] || 'ai-log-analyzer-ce:ci'
const staging = await mkdtemp(join(tmpdir(), 'ce-image-review-'))
const scanner = 'aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36'
function docker(args) {
  const result = spawnSync('docker', args, { stdio: 'pipe' })
  if (result.status !== 0) throw new Error('Image scan command failed; inspect scanner connectivity and image availability')
}
try {
  docker(['save', '--output', join(staging, 'image.tar'), image])
  docker(['run', '--rm', '--volume', `${staging}:/scan`, scanner, 'image', '--input', '/scan/image.tar', '--scanners', 'vuln', '--format', 'json', '--output', '/scan/report.json'])
  const report = JSON.parse(await readFile(join(staging, 'report.json'), 'utf8'))
  const findings = (report.Results || []).flatMap(result => result.Vulnerabilities || [])
  const blocking = findings.filter(finding => ['HIGH', 'CRITICAL'].includes(finding.Severity) && finding.FixedVersion)
  for (const finding of blocking) console.log(`${finding.VulnerabilityID}: ${finding.PkgName} ${finding.InstalledVersion} -> ${finding.FixedVersion}`)
  const output = resolve('test-results')
  await mkdir(output, { recursive: true })
  const stem = image.replace(/[^a-zA-Z0-9._-]/g, '-')
  const summary = Object.fromEntries(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'].map(severity => [severity, { total: findings.filter(finding => finding.Severity === severity).length, fixable: findings.filter(finding => finding.Severity === severity && finding.FixedVersion).length }]))
  const severe = findings.filter(finding => ['HIGH', 'CRITICAL'].includes(finding.Severity)).map(finding => ({ id: finding.VulnerabilityID, package: finding.PkgName, installed: finding.InstalledVersion, severity: finding.Severity, fixed: finding.FixedVersion || null, status: finding.Status || null, reference: finding.PrimaryURL || null }))
  const { writeFile } = await import('node:fs/promises')
  await writeFile(join(output, `${stem}.scan-summary.json`), JSON.stringify({ image, scanner, summary, severe, total: findings.length, blocking: blocking.length }, null, 2) + '\n')
  docker(['run', '--rm', '--volume', `${staging}:/scan`, '--volume', `${output}:/reports`, scanner, 'image', '--input', '/scan/image.tar', '--format', 'cyclonedx', '--output', `/reports/${stem}.cdx.json`])
  console.log(`Trivy: ${findings.length} reported vulnerabilities; ${blocking.length} fixable high/critical findings.`)
  console.log(JSON.stringify(summary))
  console.log(`SBOM and scan summary: test-results/${stem}.* (not committed).`)
  if (blocking.length) process.exitCode = 1
} catch { console.error('Container vulnerability/SBOM scan failed. No credentials printed.'); process.exitCode = 1 }
finally { await rm(staging, { recursive: true, force: true }) }
