import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'

function argValue(flag) {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 ? process.argv[idx + 1] : undefined
}

const rawArchive = argValue('--archive')
const rawDshRoot = argValue('--dsh-root') ?? process.env.DSH_PACKAGE_ROOT
assert.ok(rawArchive && existsSync(rawArchive), `Missing --archive tarball: ${rawArchive}`)
assert.ok(rawDshRoot && existsSync(join(rawDshRoot, 'package.json')), `Missing --dsh-root DSH package: ${rawDshRoot}`)
const archive = resolve(rawArchive)
const dshRoot = resolve(rawDshRoot)
const dshPkgPathReal = realpathSync(join(dshRoot, 'package.json'))
const dshRootReal = dirname(dshPkgPathReal)
const hostReq = createRequire(dshPkgPathReal)
const semver = hostReq('semver')

const dshPkg = JSON.parse(readFileSync(dshPkgPathReal, 'utf8'))
const expectedDshVersion = argValue('--expected-dsh-version') ?? process.env.EXPECTED_DSH_VERSION
const supportedHostRange = '>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0'
assert.equal(
  semver.satisfies(String(dshPkg.version), supportedHostRange),
  true,
  `Expected DSH host matching ${supportedHostRange}, found ${dshPkg.version}`,
)
if (expectedDshVersion) {
  assert.equal(dshPkg.version, expectedDshVersion, `Expected exact DSH ${expectedDshVersion} host, found ${dshPkg.version}`)
}

const isWin = process.platform === 'win32'
const work = mkdtempSync(join(tmpdir(), 'dsh-grid-consumer-'))
try {
  writeFileSync(join(work, 'package.json'), JSON.stringify({
    name: 'grid-panel-consumer-proof',
    private: true,
    type: 'module',
    dependencies: {
      '@spectershell/dsh-grid-panel': `file:${archive.replaceAll('\\', '/')}`,
    },
  }, null, 2))

  // Install the exact packed archive while preserving its own declared direct dependencies
  // (e.g. `@deepseek-ai/schemastery`), omitting peerDependencies so host peers come from DSH.
  if (isWin) {
    execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm install --no-audit --no-fund --ignore-scripts --omit=peer --legacy-peer-deps'], {
      cwd: work,
      stdio: 'inherit',
    })
  } else {
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--omit=peer', '--legacy-peer-deps'], {
      cwd: work,
      stdio: 'inherit',
    })
  }

  // Link ONLY declared `@deepseek-ai/*` peerDependencies from the DSH host so undeclared host
  // packages cannot silently resolve and direct dependencies remain from the consumer install.
  const installedManifestPath = join(work, 'node_modules', '@spectershell', 'dsh-grid-panel', 'package.json')
  const installedManifest = JSON.parse(readFileSync(installedManifestPath, 'utf8'))
  const declaredPeers = Object.keys(installedManifest.peerDependencies ?? {})
  const declaredDeps = new Set(Object.keys(installedManifest.dependencies ?? {}))
  const consumerScope = join(work, 'node_modules', '@deepseek-ai')

  if (declaredPeers.length > 0) {
    mkdirSync(consumerScope, { recursive: true })
    for (const peer of declaredPeers) {
      assert.ok(peer.startsWith('@deepseek-ai/'), `Unexpected non-DSH peer: ${peer}`)
      const name = peer.slice('@deepseek-ai/'.length)
      const source = dirname(realpathSync(hostReq.resolve(`${peer}/package.json`)))
      const dest = join(consumerScope, name)
      assert.ok(existsSync(source), `Missing host peer ${peer} at ${source}`)
      assert.equal(existsSync(dest), false, `Peer ${peer} must be supplied by DSH host, not pre-installed by npm`)
      symlinkSync(source, dest, isWin ? 'junction' : 'dir')
    }
  }

  // Pick a real host-only @deepseek-ai/* package from DSH's own dependencies that is neither a
  // declared dependency nor a peer, and positively verify it resolves from the host first.
  const undeclaredHostPkg = Object.keys(dshPkg.dependencies ?? {})
    .filter(pkgName => pkgName.startsWith('@deepseek-ai/') && !declaredPeers.includes(pkgName) && !declaredDeps.has(pkgName))
    .find(pkgName => {
      try {
        hostReq.resolve(`${pkgName}/package.json`)
        return true
      } catch {
        return false
      }
    })
  assert.ok(undeclaredHostPkg, 'Expected at least one resolvable undeclared @deepseek-ai/* package in DSH host')

  const consumerRootReal = realpathSync(work)

  // Execute a genuine consumer-local ESM module using bare package specifiers (exercising ESM `exports.import`).
  const verifyScript = join(work, 'verify.mjs')
  writeFileSync(verifyScript, `
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { sep } from 'node:path'
import * as grid from '@spectershell/dsh-grid-panel'

assert.equal(typeof grid.apply, 'function', 'ESM default/named apply export must be a function')
assert.ok(grid.Config, 'ESM Config schema export must be present')

const req = createRequire(import.meta.url)
const pkgPath = req.resolve('@spectershell/dsh-grid-panel/package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
assert.equal(pkg.engines.dsh, '>=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0')
assert.equal(pkg.publishConfig?.provenance, true)

// Load semver from the DSH host to validate declared dependency ranges strictly.
const hostReq = createRequire(${JSON.stringify(dshPkgPathReal)})
const semver = hostReq('semver')
assert.equal(
  semver.satisfies(${JSON.stringify(dshPkg.version)}, pkg.engines.dsh),
  true,
  'Installed DSH host must satisfy packed engines.dsh under default semver',
)

// Verify direct dependency @deepseek-ai/schemastery resolved from the fresh consumer tree
// (not from the DSH host tree) and satisfies its exact declared semver range.
const pkgReq = createRequire(pkgPath)
const schemasteryPkgPath = realpathSync(pkgReq.resolve('@deepseek-ai/schemastery/package.json'))
const consumerPrefix = ${JSON.stringify(consumerRootReal + sep)}
const dshPrefix = ${JSON.stringify(dshRootReal + sep)}
assert.ok(
  schemasteryPkgPath.startsWith(consumerPrefix),
  \`Expected @deepseek-ai/schemastery inside consumer install (\${consumerPrefix}), got \${schemasteryPkgPath}\`,
)
assert.ok(
  !schemasteryPkgPath.startsWith(dshPrefix),
  \`@deepseek-ai/schemastery must not resolve into DSH host (\${dshPrefix})\`,
)

const schemasteryRange = pkg.dependencies['@deepseek-ai/schemastery']
assert.equal(schemasteryRange, '^3.20.1')
const schemasteryPkg = JSON.parse(readFileSync(schemasteryPkgPath, 'utf8'))
assert.equal(
  semver.satisfies(schemasteryPkg.version, schemasteryRange),
  true,
  \`Expected schemastery \${schemasteryPkg.version} to satisfy declared range \${schemasteryRange}\`,
)
// Semver boundary checks matching declared ^3.20.1 range.
assert.equal(semver.satisfies('3.20.0', schemasteryRange), false)
assert.equal(semver.satisfies('3.20.1', schemasteryRange), true)
assert.equal(semver.satisfies('3.21.0', schemasteryRange), true)
assert.equal(semver.satisfies('4.0.0', schemasteryRange), false)

// Positive control + negative proof: undeclared host-only package resolves from host,
// and must NOT resolve from the packed consumer.
assert.ok(hostReq.resolve(${JSON.stringify(undeclaredHostPkg + '/package.json')}))
assert.throws(
  () => pkgReq.resolve(${JSON.stringify(undeclaredHostPkg + '/package.json')}),
  { code: 'MODULE_NOT_FOUND' },
  \`Undeclared host package ${undeclaredHostPkg} must not resolve from packed consumer\`,
)

console.log('Packed dsh-grid-panel ESM consumer proof OK (DSH ' + ${JSON.stringify(dshPkg.version)} + ', schemastery ' + schemasteryPkg.version + ', undeclared host pkg blocked: ${undeclaredHostPkg})')
`, 'utf8')

  execFileSync(process.execPath, [verifyScript], { cwd: work, stdio: 'inherit' })
} finally {
  rmSync(work, { recursive: true, force: true })
}
