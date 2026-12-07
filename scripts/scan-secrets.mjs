import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, lstat, copyFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'

const staging = await mkdtemp(join(tmpdir(), 'ce-publishable-scan-'))
try {
  const listing = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' })
  if (listing.status !== 0) throw new Error('Cannot enumerate publishable files')
  const root = join(staging, 'source'), reports = join(staging, 'reports')
  await mkdir(root); await mkdir(reports)
  for (const path of new Set(listing.stdout.split('\0').filter(Boolean))) {
    let stat
    try { stat = await lstat(path) } catch { continue }
    if (!stat.isFile() || !resolve(root, path).startsWith(root + '/')) throw new Error('Unexpected non-file in publishable tree')
    const destination = join(root, path)
    await mkdir(dirname(destination), { recursive: true })
    await copyFile(path, destination)
  }
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '--volume', `${root}:/repo:ro`, '--volume', `${reports}:/reports`, 'ghcr.io/gitleaks/gitleaks:v8.30.0@sha256:691af3c7c5a48b16f187ce3446d5f194838f91238f27270ed36eef6359a574d9', 'dir', '/repo', '--redact', '--no-banner', '--report-format', 'json', '--report-path', '/reports/findings.json'], { encoding: 'utf8' })
  let findings = []
  try { findings = JSON.parse(await readFile(join(reports, 'findings.json'), 'utf8')) || [] } catch { /* No report on invocation failure. */ }
  for (const finding of findings) console.log(`${finding.File}:${finding.StartLine}: ${finding.RuleID} (value withheld)`)
  if (result.status !== 0) { console.error('Gitleaks scan failed or found potential secrets; no credential values printed.'); process.exitCode = 1 }
  else console.log('Gitleaks passed for publishable working-tree files; ignored local files and dependencies were not included.')
} finally { await rm(staging, { recursive: true, force: true }) }
