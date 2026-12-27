import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import * as registration from '@spectershell/dsh-grid-panel'

const root = new URL('../', import.meta.url)

test('package registers a settings-serving host entry and web-only locale-injected bundle', async () => {
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  assert.equal(manifest.engines.dsh, '>=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0')
  assert.equal(manifest.dsh.engines, undefined, 'legacy dsh.engines must not be declared')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.deepEqual(manifest.dsh.client, {
    platform: 'web',
    inject: ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-settings', '@deepseek-ai/dsh-client-ui-plugin-manager'],
  })
  assert.equal(manifest.exports['./client'], './lib/client.js')
  assert.equal(manifest.exports['.'].default, './lib/index.js')
  const patch = await readFile(new URL('cordis.patch.yml', root), 'utf8')
  assert.match(patch, /id: dsh-grid-panel\s+name: '@spectershell\/dsh-grid-panel'/)
  assert.deepEqual(Object.keys(registration).sort(), ['Config', 'apply'])
  // A profile whose webServer never activates never runs the injection callback.
  assert.equal(registration.apply({ inject: () => {} }), undefined)
})

test('host Config materializes defaults and rejects out-of-range sizes', () => {
  const read = value => Object.fromEntries(Object.entries(value).map(([key, field]) => [key, field.get()]))
  assert.deepEqual(read(registration.Config({})), {
    minTileSize: 76,
    compactTileSize: 68,
    gap: 4,
    labelAlign: 'middle',
  })
  assert.deepEqual(read(registration.Config({ minTileSize: 90, gap: 8, labelAlign: 'top' })), {
    minTileSize: 90,
    compactTileSize: 68,
    gap: 8,
    labelAlign: 'top',
  })
  assert.throws(() => registration.Config({ minTileSize: 47 }))
  assert.throws(() => registration.Config({ compactTileSize: 161 }))
  assert.throws(() => registration.Config({ compactTileSize: '68' }))
  assert.throws(() => registration.Config({ gap: 17 }))
  assert.throws(() => registration.Config({ labelAlign: 'left' }))
})

test('host entry serves the live config over the exact route', () => {
  const routes = []
  const webServer = { register: route => (routes.push(route), () => routes.splice(routes.indexOf(route), 1)) }
  const effects = []
  const injected = { webServer, effect: (setup, label) => effects.push([setup, label]) }
  const ctx = { inject: (deps, callback) => (assert.deepEqual(deps, ['webServer']), callback(injected)) }
  // Volatile fields arrive as get() wrappers, and edits apply without a restart.
  const live = { minTileSize: 88, compactTileSize: 68, gap: 4, labelAlign: 'middle' }
  const config = Object.fromEntries(Object.entries(live).map(([key, value]) => [key, { get: () => live[key] }]))
  registration.apply(ctx, config)
  assert.equal(effects.length, 1)
  const dispose = effects[0][0]()
  assert.equal(routes.length, 1)
  assert.equal(routes[0].kind, 'exact')
  assert.equal(routes[0].path, '/grid-panel/config.json')
  const serve = (method = 'GET') => {
    const headers = new Map()
    let body = null
    const res = {
      statusCode: 200,
      setHeader: (name, value) => headers.set(name.toLowerCase(), value),
      end: value => { body = value ?? '' },
    }
    routes[0].handler({ method }, res)
    return { statusCode: res.statusCode, headers, body }
  }
  const get1 = serve('GET')
  assert.equal(get1.statusCode, 200)
  assert.equal(get1.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.deepEqual(JSON.parse(get1.body), live)
  const head = serve('HEAD')
  assert.equal(head.statusCode, 200)
  assert.equal(head.body, '')
  const post = serve('POST')
  assert.equal(post.statusCode, 405)
  assert.equal(post.headers.get('allow'), 'GET, HEAD')
  live.minTileSize = 100
  assert.deepEqual(JSON.parse(serve('GET').body), live)
  dispose()
  assert.equal(routes.length, 0)
})

test('browser artifacts contain no server imports, host machinery, or internal DSH client UI packages, and fetch only the config route', async () => {
  const source = await readFile(new URL('lib/client.js', root), 'utf8')
  assert.doesNotMatch(source, /node:|api\/bootstrap|webServer|createRouteHandler|GridPanelService|dsh-client-ui-primitives/)
  for (const match of source.matchAll(/fetch\(\s*['"`]([^'"`]+)['"`]/g)) {
    assert.equal(match[1], '/grid-panel/config.json')
  }
  const entries = await readdir(new URL('src/', root), { withFileTypes: true })
  assert.ok(entries.every(entry => entry.isFile()))
  assert.ok(!entries.some(entry => entry.name === 'routes.ts'))
})

test('browser client bundle registers its package id and eagerly requires only react at load time', async () => {
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  const source = await readFile(new URL('lib/client.js', root), 'utf8')
  let registered = null
  vm.runInNewContext(source, {
    window: {
      __ModuleLoader__: {
        load(entry) {
          registered = entry
        },
      },
    },
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  })
  assert.ok(registered, 'lib/client.js must call window.__ModuleLoader__.load')
  assert.equal(registered.id, manifest.name, 'ModuleLoader id must match package.json name')

  const required = new Set()
  const reactStub = {
    createElement: () => null,
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useRef: init => ({ current: init }),
  }
  const exported = registered.factory(name => {
    required.add(name)
    if (name === 'react') return reactStub
    throw new Error(`unexpected external browser dependency: ${name}`)
  })
  assert.deepEqual([...required], ['react'], 'browser client bundle may only require react')
  assert.equal(typeof exported.apply, 'function')
})
