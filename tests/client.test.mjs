import assert from 'node:assert/strict'
import test from 'node:test'
import { button, nav, environment, loadClient } from './helpers.mjs'

const marker = 'data-dsh-grid-panel'
const overlay = 'data-dsh-grid-panel-overlay'

function overlayFixture() {
  const row = button()
  const attributes = new Map()
  const control = {
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: attributes.size ? 24 : 100, height: attributes.size ? 24 : 60 }),
  }
  const cell = {
    querySelector: () => row,
    querySelectorAll: () => [row, control],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 60 }),
  }
  const candidate = nav([cell])
  row.parentElement = cell
  candidate.contains = element => element === control
  return { candidate, attributes, control }
}

test('factory exposes the browser plugin and reusable API', async t => {
  const client = await loadClient(t)
  assert.deepEqual(Array.from(client.inject), ['locale', 'slots', 'configForms'])
  for (const key of ['apply', 'resolveConfig', 'buildCss', 'findPanelNavigation', 'findOverlayControls', 'observeNavigation', 'runtimeLocales']) {
    assert.equal(typeof client[key], 'function', key)
  }
  assert.equal(client.GridPanelService, undefined)
  assert.equal(client.createRouteHandler, undefined)
})

test('applies synchronously with options and leaves host attributes alone', async t => {
  const candidate = nav([button()])
  candidate.setAttribute('aria-description', 'Existing')
  const env = environment(candidate)
  const client = await loadClient(t, { ...env.globals, fetch: () => assert.fail('Client must not fetch') })
  assert.equal(client.apply(env.ctx, { minTileSize: 90 }), undefined)
  await Promise.resolve()
  assert.equal(candidate.getAttribute(marker), 'wide')
  assert.match(env.styles[0].textContent, /min-tile: 90px/)
  const dictionaries = env.registrations.get('dsh-grid-panel')
  assert.equal(dictionaries.en.meta, undefined)
  assert.equal(dictionaries.zh.meta, undefined)
  env.dispose()
  assert.equal(candidate.getAttribute(marker), null)
  // The plugin never touches the host's own aria attributes.
  assert.equal(candidate.getAttribute('aria-description'), 'Existing')
  assert.ok(env.styles[0].removed)
  assert.ok(env.observers.every(observer => observer.disconnected))
  assert.equal(env.registrations.size, 0)
})

test('reapply after disposal installs fresh owned effects', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const client = await loadClient(t, env.globals)
  for (let index = 0; index < 2; index++) {
    await client.apply(env.ctx)
    assert.equal(candidate.getAttribute(marker), 'wide')
    env.dispose()
    assert.equal(candidate.getAttribute(marker), null)
  }
  assert.equal(env.styles.length, 2)
  assert.ok(env.styles.every(style => style.removed))
  assert.ok(env.observers.every(observer => observer.disconnected))
})

test('installed client reads profile settings from the host route', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const fetch = async path => {
    assert.equal(path, '/grid-panel/config.json')
    return { ok: true, json: async () => ({ minTileSize: 90 }) }
  }
  const client = await loadClient(t, { ...env.globals, fetch })
  await client.apply(env.ctx)
  assert.match(env.styles[0].textContent, /min-tile: 90px/)
  assert.equal(candidate.getAttribute(marker), 'wide')
  env.dispose()
})

test('an unavailable config route falls back to the bundled defaults', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const fetch = async () => ({ ok: false })
  const client = await loadClient(t, { ...env.globals, fetch })
  await client.apply(env.ctx)
  assert.match(env.styles[0].textContent, /min-tile: 76px/)
  assert.equal(candidate.getAttribute(marker), 'wide')
  env.dispose()
})

test('disposed marker ignores queued mutation passes', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const queued = []
  const client = await loadClient(t, { ...env.globals, queueMicrotask: callback => queued.push(callback) })
  await client.apply(env.ctx)
  env.dispose()
  for (const callback of queued) callback()
  assert.equal(candidate.getAttribute(marker), null)
})

test('invalid caller config cannot inject CSS', async t => {
  const env = environment(nav([button()]))
  const client = await loadClient(t, env.globals)
  client.apply(env.ctx, { minTileSize: '1px; color:red', compactTileSize: Infinity })
  assert.match(env.styles[0].textContent, /min-tile: 76px/)
  assert.match(env.styles[0].textContent, /min-tile: 68px/)
  assert.ok(!env.styles[0].textContent.includes('color:red'))
  env.dispose()
})

test('navigation replacement moves markers and diffs the shared resize observer', async t => {
  const first = nav([button()])
  first.setAttribute('aria-description', 'First')
  const second = nav([button()])
  const env = environment(first)
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  const sharedResize = env.observers[1]
  assert.ok(sharedResize.observed.has(first))
  env.setCandidate(second)
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(first.getAttribute(marker), null)
  assert.equal(first.getAttribute('aria-description'), 'First')
  assert.equal(env.observers.length, 2, 'reuses a single ResizeObserver across target switches')
  assert.ok(!sharedResize.observed.has(first), 'unobserves old nav target')
  assert.ok(sharedResize.observed.has(second), 'observes replacement nav target')
  assert.equal(second.getAttribute(marker), 'wide')
  env.setCandidate(null)
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(second.getAttribute(marker), null)
  assert.equal(sharedResize.observed.size, 0)
  env.dispose()
  assert.ok(sharedResize.disconnected)
})

test('overlay markers persist after containment, clear in rail mode, and restore on expansion', async t => {
  const { candidate, attributes } = overlayFixture()
  const env = environment(candidate)
  const client = await loadClient(t, { ...env.globals, getComputedStyle: () => ({ position: 'absolute' }) })
  await client.apply(env.ctx)
  assert.equal(attributes.get(overlay), 'corner')
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(attributes.get(overlay), 'corner')
  candidate.getBoundingClientRect = () => ({ left: 12, top: 180, width: 56 })
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(candidate.getAttribute(marker), 'rail')
  assert.equal(attributes.size, 0)
  candidate.getBoundingClientRect = () => ({ left: 12, top: 180, width: 240 })
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(attributes.get(overlay), 'corner')
  env.dispose()
  assert.equal(attributes.size, 0)
})

test('detached overlay controls lose their markers', async t => {
  const { candidate, attributes } = overlayFixture()
  const env = environment(candidate)
  const client = await loadClient(t, { ...env.globals, getComputedStyle: () => ({ position: 'absolute' }) })
  await client.apply(env.ctx)
  assert.equal(attributes.get(overlay), 'corner')
  candidate.contains = () => false
  candidate.children[0].querySelectorAll = () => []
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(attributes.size, 0)
  env.dispose()
})

test('unrelated body mutations skip rescanning and layout reads', async t => {
  const candidate = nav([button()])
  candidate.isConnected = true
  const env = environment(candidate)
  let scans = 0
  const baseQuery = env.globals.document.querySelectorAll
  env.globals.document.querySelectorAll = selector => {
    scans += 1
    return baseQuery(selector)
  }
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  assert.equal(scans, 1)

  const chatNode = { tagName: 'DIV', querySelector: () => null }
  env.observers[0].callback([{ target: chatNode, addedNodes: [chatNode], removedNodes: [] }])
  await Promise.resolve()
  assert.equal(scans, 1, 'chat DOM updates outside nav must not rescan document navs')
  env.dispose()
})

test('pure resize beyond 420px keeps ResizeObserver attached and restores on shrink', async t => {
  let width = 300
  const candidate = nav([button()], width)
  candidate.isConnected = true
  candidate.getBoundingClientRect = () => ({ left: 12, top: 180, width, height: 60 })
  const env = environment(candidate)
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  assert.equal(candidate.getAttribute(marker), 'wide')
  const resize = env.observers[1]

  width = 450
  resize.callback()
  await Promise.resolve()
  assert.equal(candidate.getAttribute(marker), null)
  assert.ok(!resize.disconnected, 'ResizeObserver stays connected while sidebar is temporarily oversized')

  width = 300
  resize.callback()
  await Promise.resolve()
  assert.equal(candidate.getAttribute(marker), 'wide')
  env.dispose()
  assert.ok(resize.disconnected)
})

test('batches overlay geometry reads ahead of attribute writes and stamps launcher markers', async t => {
  const events = []
  const makeCell = (id) => {
    const rowAttrs = new Map()
    const row = {
      ...button(),
      getAttribute: name => rowAttrs.get(name) ?? (name === 'aria-label' ? 'Panel' : null),
      setAttribute: (name, value) => rowAttrs.set(name, value),
      removeAttribute: name => rowAttrs.delete(name),
    }
    const ctrlAttrs = new Map()
    const control = {
      setAttribute: (name, value) => {
        events.push(`write:${id}`)
        ctrlAttrs.set(name, value)
      },
      removeAttribute: name => ctrlAttrs.delete(name),
      getBoundingClientRect: () => {
        events.push(`read:${id}`)
        return { left: 0, top: 0, width: ctrlAttrs.size ? 16 : 100, height: ctrlAttrs.size ? 16 : 60 }
      },
    }
    const cell = {
      querySelector: () => row,
      querySelectorAll: () => [row, control],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 60 }),
    }
    row.parentElement = cell
    return { cell, row, rowAttrs, control, ctrlAttrs }
  }
  const a = makeCell('a')
  const b = makeCell('b')
  const candidate = nav([a.cell, b.cell])
  candidate.contains = el => el === a.control || el === b.control
  const env = environment(candidate)
  const client = await loadClient(t, { ...env.globals, getComputedStyle: () => ({ position: 'absolute' }) })
  await client.apply(env.ctx)

  const firstWrite = events.findIndex(e => e.startsWith('write:'))
  const lastRead = events.findLastIndex(e => e.startsWith('read:'))
  assert.ok(firstWrite > lastRead, `all reads must complete before writes: ${JSON.stringify(events)}`)
  assert.equal(a.rowAttrs.get('data-dsh-grid-panel-launcher'), '')
  assert.equal(b.rowAttrs.get('data-dsh-grid-panel-launcher'), '')

  // Subsequent pass skips already-marked controls with zero extra reads.
  events.length = 0
  env.observers[1].callback()
  await Promise.resolve()
  assert.deepEqual(events, [])

  env.dispose()
  assert.equal(a.rowAttrs.size, 0)
  assert.equal(b.rowAttrs.size, 0)
  assert.equal(a.ctrlAttrs.size, 0)
  assert.equal(b.ctrlAttrs.size, 0)
})

test('uses requestAnimationFrame when available and cancels pending frames on disposal', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  let nextId = 1
  const frames = new Map()
  const cancelled = []
  const client = await loadClient(t, {
    ...env.globals,
    requestAnimationFrame: cb => {
      const id = nextId++
      frames.set(id, cb)
      return id
    },
    cancelAnimationFrame: id => {
      cancelled.push(id)
      frames.delete(id)
    },
  })
  client.apply(env.ctx, { minTileSize: 80 })
  assert.equal(frames.size, 1)
  env.dispose()
  assert.deepEqual(cancelled, [1])
  assert.equal(candidate.getAttribute(marker), null)
})

test('mutation inside another nav and failover when current nav loses structure reselects the sidebar', async t => {
  const navA = nav([button()], 280)
  navA.isConnected = true
  const navB = nav([], 280)
  navB.isConnected = true
  const navs = [navA, navB]
  const env = environment(navA)
  env.globals.document.querySelectorAll = () => navs
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  assert.equal(navA.getAttribute(marker), 'wide')
  assert.equal(navB.getAttribute(marker), null)

  // Later populate pre-existing navB with explicit sidebar slots; mutation inside navB must trigger rescan.
  const bBtn = button()
  navB.children = [bBtn]
  navB.querySelector = sel => (sel.includes('sidebar.panellist') ? {} : null)
  env.observers[0].callback([{ target: navB, addedNodes: [bBtn], removedNodes: [] }])
  await Promise.resolve()
  assert.equal(navB.getAttribute(marker), 'wide')
  assert.equal(navA.getAttribute(marker), null)

  // If the current nav loses its buttons, it immediately fails over to navA in the same pass.
  navB.children = []
  navB.querySelector = () => null
  env.observers[0].callback([{ target: navB, addedNodes: [], removedNodes: [bBtn] }])
  await Promise.resolve()
  assert.equal(navA.getAttribute(marker), 'wide')
  assert.equal(navB.getAttribute(marker), null)
  env.dispose()
})

test('initially oversized (450px) or hidden (0px) sidebar activates on pure resize without DOM mutations', async t => {
  for (const initialWidth of [450, 0]) {
    let width = initialWidth
    const sidebar = nav([button()], width)
    sidebar.isConnected = true
    sidebar.querySelector = sel => (sel.includes('sidebar.panellist') ? {} : null)
    sidebar.getBoundingClientRect = () => ({ left: 12, top: 180, width, height: 60 })
    const env = environment(sidebar)
    const client = await loadClient(t, env.globals)
    await client.apply(env.ctx)
    assert.equal(sidebar.getAttribute(marker), null, `width=${initialWidth} must not mark initially`)
    assert.equal(env.observers.length, 2, `width=${initialWidth} must still attach ResizeObserver`)

    width = 300
    env.observers[1].callback()
    await Promise.resolve()
    assert.equal(sidebar.getAttribute(marker), 'wide', `width=${initialWidth} -> 300 must activate grid`)
    env.dispose()
  }
})

test('defers overlay geometry reads when a new wrapped launcher is stamped in wide mode', async t => {
  const events = []
  const makeCell = (id) => {
    const rowAttrs = new Map()
    const row = {
      ...button(),
      getAttribute: name => rowAttrs.get(name) ?? (name === 'aria-label' ? 'Panel' : null),
      setAttribute: (name, value) => {
        events.push(`launcher:${id}`)
        rowAttrs.set(name, value)
      },
      removeAttribute: name => rowAttrs.delete(name),
    }
    const ctrlAttrs = new Map()
    const control = {
      setAttribute: (name, value) => {
        events.push(`overlay:${id}`)
        ctrlAttrs.set(name, value)
      },
      removeAttribute: name => ctrlAttrs.delete(name),
      getBoundingClientRect: () => {
        events.push(`read:${id}`)
        return { left: 0, top: 0, width: ctrlAttrs.size ? 16 : 100, height: ctrlAttrs.size ? 16 : 60 }
      },
    }
    const cell = {
      querySelector: () => row,
      querySelectorAll: () => [row, control],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 60 }),
    }
    row.parentElement = cell
    return { cell, row, control }
  }
  const a = makeCell('a')
  const candidate = nav([a.cell])
  candidate.isConnected = true
  candidate.contains = el => el === a.control || el === b?.control
  let b
  const env = environment(candidate)
  let nextId = 1
  const queue = []
  const flushFrame = () => {
    const cb = queue.shift()
    if (cb) cb()
  }
  const client = await loadClient(t, {
    ...env.globals,
    getComputedStyle: () => ({ position: 'absolute' }),
    requestAnimationFrame: cb => { queue.push(cb); return nextId++ },
    cancelAnimationFrame: () => {},
  })
  client.apply(env.ctx, { minTileSize: 80 })
  flushFrame() // frame 1: mode + launcher a -> defers overlay reads
  flushFrame() // frame 2: overlay a reads + writes
  events.length = 0

  // Add cell b while already in wide mode; frame 3 stamps launcher b and defers reads to frame 4.
  b = makeCell('b')
  candidate.children = [a.cell, b.cell]
  env.observers[0].callback([{ target: candidate, addedNodes: [b.cell], removedNodes: [] }])
  flushFrame()
  assert.deepEqual(events, ['launcher:b'], 'must not read layout in the same frame after stamping a new launcher')
  flushFrame()
  assert.deepEqual(events, ['launcher:b', 'read:b', 'overlay:b'])
  env.dispose()
})

test('unrelated body mutations do not rescan when no sidebar nav exists after initial scan', async t => {
  const env = environment(null)
  let scans = 0
  env.globals.document.querySelectorAll = () => {
    scans += 1
    return []
  }
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  assert.equal(scans, 1, 'initial scan queries navs once')

  const chatNode = { tagName: 'DIV', querySelector: () => null, closest: () => null }
  env.observers[0].callback([{ target: chatNode, addedNodes: [chatNode], removedNodes: [] }])
  await Promise.resolve()
  assert.equal(scans, 1, 'unrelated mutations while current is null must not rescan')
  env.dispose()
})

test('pure resize across multiple navs switches to higher-scoring sidebar and fails over on hide', async t => {
  let widthA = 280
  let widthB = 0
  const navA = nav([button()], widthA)
  navA.isConnected = true
  navA.getBoundingClientRect = () => ({ left: 12, top: 180, width: widthA, height: 60 })
  const navB = nav([button()], widthB)
  navB.isConnected = true
  navB.querySelector = sel => (sel.includes('sidebar.panellist') ? {} : null)
  navB.getBoundingClientRect = () => ({ left: 12, top: 180, width: widthB, height: 60 })
  const env = environment(navA)
  env.globals.document.querySelectorAll = () => [navA, navB]
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  assert.equal(navA.getAttribute(marker), 'wide')
  assert.equal(navB.getAttribute(marker), null)

  // B expands from 0 -> 300 with no DOM mutations: must switch from A to higher-scoring B.
  widthB = 300
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(navB.getAttribute(marker), 'wide')
  assert.equal(navA.getAttribute(marker), null)

  // B collapses back to 0 with no DOM mutations: must fail over back to A.
  widthB = 0
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(navA.getAttribute(marker), 'wide')
  assert.equal(navB.getAttribute(marker), null)

  // Non-explicit higher-scoring navA (score 11) temporarily grows past 420 -> switches to B (score 10),
  // then navA shrinks back to 280 without DOM mutations -> must switch back to A.
  const pageBtn = { ...button(), getAttribute: name => (name === 'aria-label' ? 'Panel' : name === 'aria-current' ? 'page' : null) }
  navA.children = [pageBtn]
  const plainBBtn = { tagName: 'BUTTON', getAttribute: () => null, querySelector: () => null }
  navB.children = [plainBBtn]
  widthA = 280
  widthB = 300
  env.observers[0].callback([{ target: navA, addedNodes: [pageBtn], removedNodes: [] }])
  await Promise.resolve()
  assert.equal(navA.getAttribute(marker), 'wide')

  widthA = 450
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(navB.getAttribute(marker), 'wide')
  assert.equal(navA.getAttribute(marker), null)

  widthA = 280
  env.observers[1].callback()
  await Promise.resolve()
  assert.equal(navA.getAttribute(marker), 'wide')
  assert.equal(navB.getAttribute(marker), null)
  env.dispose()
})

function createConfigFormsFixture(initialServed, initialSnapshots) {
  let served = new Set(initialServed)
  const servedListeners = new Set()
  const scopes = new Map()
  const ensureScope = ns => {
    if (!scopes.has(ns)) {
      let snapshot = initialSnapshots[ns] ?? { status: 'loading', value: undefined, base: undefined, user: undefined, writable: true, revision: 0 }
      const listeners = new Set()
      scopes.set(ns, {
        getSnapshot: () => snapshot,
        subscribe: listener => {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        setSnapshot(next) {
          snapshot = next
          for (const listener of [...listeners]) listener()
        },
        listenerCount: () => listeners.size,
      })
    }
    return scopes.get(ns)
  }
  const configForms = {
    get: ns => ensureScope(ns),
    whileServed(namespaces, register) {
      let off
      const sync = () => {
        const matched = namespaces.some(ns => served.has(ns))
        if (matched && off === undefined) off = register(new Set(served))
        else if (!matched && off !== undefined) {
          off()
          off = undefined
        }
      }
      servedListeners.add(sync)
      sync()
      return () => {
        servedListeners.delete(sync)
        off?.()
        off = undefined
      }
    },
  }
  return {
    configForms,
    scope: ensureScope,
    setServed(next) {
      served = new Set(next)
      for (const listener of [...servedListeners]) listener()
    },
  }
}

test('disposing before HTTP config completes aborts fetch, ignores late response, and cleanly reinstalls', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  let resolveFetch
  let aborted = false
  const fetch = (_path, init) => new Promise(resolve => {
    init?.signal?.addEventListener('abort', () => { aborted = true })
    resolveFetch = resolve
  })
  const client = await loadClient(t, { ...env.globals, fetch, AbortController })
  const pending = client.apply(env.ctx)
  // Effects mount synchronously before HTTP finishes.
  assert.equal(env.styles.length, 1)
  assert.match(env.styles[0].textContent, /min-tile: 76px/)
  env.dispose()
  assert.ok(aborted, 'disposal aborts in-flight HTTP fetch')
  resolveFetch({ ok: true, json: async () => ({ minTileSize: 120 }) })
  await pending
  assert.ok(env.styles[0].removed)
  assert.ok(!env.styles[0].textContent.includes('120px'), 'late HTTP response must not mutate disposed style')

  // Reinstalling after early disposal works cleanly.
  const client2 = await loadClient(t, { ...env.globals, fetch: async () => ({ ok: true, json: async () => ({ minTileSize: 96 }) }), AbortController })
  await client2.apply(env.ctx)
  assert.equal(env.styles.length, 2)
  assert.match(env.styles[1].textContent, /min-tile: 96px/)
  env.dispose()
})

test('live configForms updates apply without reload, beat delayed HTTP, ignore drafts, and handle namespace transitions', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const forms = createConfigFormsFixture(['include:dsh-grid-panel'], {
    'include:dsh-grid-panel': {
      status: 'ready',
      value: { minTileSize: 104, compactTileSize: 72, gap: 6, labelAlign: 'top' },
      writable: true,
      revision: 1,
    },
  })
  // Note: no `slots` on ctx — proves live settings work outside the Plugins page!
  env.ctx.configForms = forms.configForms
  let resolveHttp
  const fetch = () => new Promise(resolve => { resolveHttp = resolve })
  const client = await loadClient(t, { ...env.globals, fetch, AbortController })
  const pending = client.apply(env.ctx)

  // Already-ready committed snapshot applies immediately without waiting for HTTP.
  assert.match(env.styles[0].textContent, /min-tile: 104px/)
  assert.match(env.styles[0].textContent, /gap: 6px/)
  assert.ok(!env.styles[0].textContent.includes('margin-block'))

  // A delayed stale HTTP response must NOT overwrite live committed config.
  resolveHttp?.({ ok: true, json: async () => ({ minTileSize: 88, gap: 2 }) })
  await pending
  assert.match(env.styles[0].textContent, /min-tile: 104px/)

  // Committed save updates CSS immediately.
  forms.scope('include:dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 112, compactTileSize: 70, gap: 10, labelAlign: 'middle' },
    writable: true,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 112px/)
  assert.match(env.styles[0].textContent, /gap: 10px/)
  assert.match(env.styles[0].textContent, /margin-block: auto/)

  // Previously ready controller becoming unavailable retains last-known-good layout.
  forms.scope('include:dsh-grid-panel').setSnapshot({
    status: 'unavailable',
    value: undefined,
    writable: false,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 112px/)

  // Direct namespace transition (no empty gap!) disposes old subscription and subscribes to new namespace.
  forms.scope('dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 92, compactTileSize: 64, gap: 4, labelAlign: 'top' },
    writable: true,
    revision: 3,
  })
  forms.setServed(['dsh-grid-panel'])
  assert.equal(forms.scope('include:dsh-grid-panel').listenerCount(), 0)
  assert.match(env.styles[0].textContent, /min-tile: 92px/)

  env.dispose()
  assert.equal(forms.scope('dsh-grid-panel').listenerCount(), 0)
})

test('namespace transition to loading controller resets HTTP suppression while keeping last CSS until HTTP settles', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  const forms = createConfigFormsFixture(['include:dsh-grid-panel'], {
    'include:dsh-grid-panel': {
      status: 'ready',
      value: { minTileSize: 108, compactTileSize: 72, gap: 6, labelAlign: 'top' },
      writable: true,
      revision: 1,
    },
    'dsh-grid-panel': {
      status: 'loading',
      value: undefined,
      writable: true,
      revision: 0,
    },
  })
  env.ctx.configForms = forms.configForms
  let resolveHttp
  const fetch = () => new Promise(resolve => { resolveHttp = resolve })
  const client = await loadClient(t, { ...env.globals, fetch, AbortController })
  const pending = client.apply(env.ctx)

  // Controller A is ready and rendered.
  assert.match(env.styles[0].textContent, /min-tile: 108px/)

  // Direct transition to loading Controller B keeps A's rendered CSS for now
  // (no flash back to defaults), but releases HTTP suppression for B.
  forms.setServed(['dsh-grid-panel'])
  assert.match(env.styles[0].textContent, /min-tile: 108px/)

  // Delayed HTTP now completes while B is still loading -> HTTP config applies!
  resolveHttp?.({ ok: true, json: async () => ({ minTileSize: 88, gap: 3 }) })
  await pending
  assert.match(env.styles[0].textContent, /min-tile: 88px/)
  assert.match(env.styles[0].textContent, /gap: 3px/)

  // When B later becomes ready, B's committed value supersedes HTTP.
  forms.scope('dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 120, compactTileSize: 76, gap: 8, labelAlign: 'middle' },
    writable: true,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 120px/)
  env.dispose()
})

test('namespace disappearance during pending HTTP preserves committed layout against stale HTTP response', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  let resolveFetch
  const fetchPromise = new Promise(resolve => { resolveFetch = resolve })
  const forms = createConfigFormsFixture(['include:dsh-grid-panel'], {
    'include:dsh-grid-panel': {
      status: 'ready',
      value: { minTileSize: 104, compactTileSize: 70, gap: 6, labelAlign: 'middle' },
      writable: true,
      revision: 1,
    },
  })
  env.ctx.configForms = forms.configForms

  const client = await loadClient(t, {
    ...env.globals,
    fetch: () => fetchPromise,
    AbortController,
  })
  const ready = client.apply(env.ctx)
  assert.match(env.styles[0].textContent, /min-tile: 104px/)

  // User saves committed setting 112px while HTTP is still in flight.
  forms.scope('include:dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 112, compactTileSize: 70, gap: 6, labelAlign: 'middle' },
    writable: true,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 112px/)

  // Host stops serving namespace A (empty served set) before delayed HTTP settles.
  forms.setServed([])
  await Promise.resolve()
  assert.match(env.styles[0].textContent, /min-tile: 112px/, 'committed CSS survives namespace disappearance')

  // Delayed stale HTTP (88px) finally arrives: MUST NOT overwrite committed 112px!
  resolveFetch({ ok: true, json: async () => ({ minTileSize: 88 }) })
  await ready
  assert.match(env.styles[0].textContent, /min-tile: 112px/, 'stale HTTP must not clobber committed settings after namespace disappears')
  env.dispose()
})

test('simultaneous removal of multiple served namespaces preserves committed layout while single-namespace fallback still works', async t => {
  // Case 1: Both aliases served (A ready=112, B loading), then BOTH removed simultaneously -> 112px survives delayed HTTP 88px!
  {
    const candidate = nav([button()])
    const env = environment(candidate)
    let resolveFetch
    const fetchPromise = new Promise(resolve => { resolveFetch = resolve })
    const forms = createConfigFormsFixture(['include:dsh-grid-panel', 'dsh-grid-panel'], {
      'include:dsh-grid-panel': { status: 'ready', value: { minTileSize: 112 }, writable: true, revision: 1 },
      'dsh-grid-panel': { status: 'loading', value: undefined, writable: true, revision: 0 },
    })
    env.ctx.configForms = forms.configForms
    const client = await loadClient(t, { ...env.globals, fetch: () => fetchPromise, AbortController })
    const ready = client.apply(env.ctx)
    assert.match(env.styles[0].textContent, /min-tile: 112px/)

    forms.setServed([])
    await Promise.resolve()
    resolveFetch({ ok: true, json: async () => ({ minTileSize: 88 }) })
    await ready
    assert.match(env.styles[0].textContent, /min-tile: 112px/, 'simultaneous removal must not transiently attach loading fallback B')
    env.dispose()
  }

  // Case 2: Both aliases served (A ready=112, B ready=96), then ONLY A is removed -> falls back cleanly to B (96px)!
  {
    const candidate = nav([button()])
    const env = environment(candidate)
    const forms = createConfigFormsFixture(['include:dsh-grid-panel', 'dsh-grid-panel'], {
      'include:dsh-grid-panel': { status: 'ready', value: { minTileSize: 112 }, writable: true, revision: 1 },
      'dsh-grid-panel': { status: 'ready', value: { minTileSize: 96 }, writable: true, revision: 1 },
    })
    env.ctx.configForms = forms.configForms
    const client = await loadClient(t, { ...env.globals, fetch: async () => ({ ok: true, json: async () => ({ minTileSize: 80 }) }), AbortController })
    await client.apply(env.ctx)
    assert.match(env.styles[0].textContent, /min-tile: 112px/)

    forms.setServed(['dsh-grid-panel'])
    await Promise.resolve()
    assert.match(env.styles[0].textContent, /min-tile: 96px/, 'removing A while B remains served falls back to B')
    env.dispose()
  }
})

test('populated DSH boot config skips HTTP fallback while still mounting settings card and live configForms', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  let slotRegisterCalls = 0
  let fetchCalls = 0
  const forms = createConfigFormsFixture(['include:dsh-grid-panel'], {
    'include:dsh-grid-panel': {
      status: 'ready',
      value: { minTileSize: 76, compactTileSize: 68, gap: 4, labelAlign: 'middle' },
      writable: true,
      revision: 1,
    },
  })
  env.ctx.configForms = forms.configForms
  env.ctx.slots = {
    inject(_key, cb) {
      return cb()
    },
    register(opts) {
      slotRegisterCalls += 1
      assert.equal(opts.name, 'plugins.bundle.config')
      assert.equal(opts.key, '@spectershell/dsh-grid-panel')
      return () => {}
    },
  }
  const client = await loadClient(t, {
    ...env.globals,
    fetch: () => {
      fetchCalls += 1
      assert.fail('must not fetch when boot config is provided')
    },
  })
  // DSH 0.3.0-rc.2 passes the resolved volatile host config via `__DSH_BOOT__.entries`.
  assert.equal(
    client.apply(env.ctx, { minTileSize: 76, compactTileSize: 68, gap: 4, labelAlign: 'middle' }),
    undefined,
  )
  assert.equal(fetchCalls, 0)
  assert.equal(slotRegisterCalls, 1, 'boot config still mounts plugins.bundle.config settings card')
  assert.match(env.styles[0].textContent, /min-tile: 76px/)

  // Saving new settings updates CSS live without page reload.
  forms.scope('include:dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 118, compactTileSize: 72, gap: 10, labelAlign: 'top' },
    writable: true,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 118px/)
  assert.match(env.styles[0].textContent, /gap: 10px/)
  env.dispose()
})

test('empty Cordis default config {} still mounts settings card, live configForms, and HTTP fallback', async t => {
  const candidate = nav([button()])
  const env = environment(candidate)
  let slotRegisterCalls = 0
  const forms = createConfigFormsFixture(['include:dsh-grid-panel'], {
    'include:dsh-grid-panel': {
      status: 'ready',
      value: { minTileSize: 108, compactTileSize: 70, gap: 6, labelAlign: 'middle' },
      writable: true,
      revision: 1,
    },
  })
  env.ctx.configForms = forms.configForms
  env.ctx.slots = {
    inject(_key, cb) {
      return cb()
    },
    register(opts) {
      slotRegisterCalls += 1
      assert.equal(opts.name, 'plugins.bundle.config')
      assert.equal(opts.key, '@spectershell/dsh-grid-panel')
      return () => {}
    },
  }
  const client = await loadClient(t, {
    ...env.globals,
    fetch: async () => ({ ok: true, json: async () => ({ minTileSize: 88 }) }),
  })
  const ready = client.apply(env.ctx, {})
  assert.equal(typeof ready?.then, 'function', 'empty {} config returns fallback promise instead of treating {} as explicit override')
  await ready
  assert.equal(slotRegisterCalls, 1, 'empty {} config mounts plugins.bundle.config settings card')
  assert.match(env.styles[0].textContent, /min-tile: 108px/, 'empty {} config subscribes to live configForms')

  // Verify live update works after Cordis {} mount.
  forms.scope('include:dsh-grid-panel').setSnapshot({
    status: 'ready',
    value: { minTileSize: 124, compactTileSize: 72, gap: 8, labelAlign: 'top' },
    writable: true,
    revision: 2,
  })
  assert.match(env.styles[0].textContent, /min-tile: 124px/)
  env.dispose()

  // Also verify HTTP fallback runs when configForms is absent and Cordis passes {}.
  let httpFetchCalls = 0
  const envHttp = environment(nav([button()]))
  const clientHttp = await loadClient(t, {
    ...envHttp.globals,
    fetch: async path => {
      httpFetchCalls += 1
      assert.equal(path, '/grid-panel/config.json')
      return { ok: true, json: async () => ({ minTileSize: 94 }) }
    },
  })
  await clientHttp.apply(envHttp.ctx, {})
  assert.equal(httpFetchCalls, 1)
  assert.match(envHttp.styles[0].textContent, /min-tile: 94px/)
  envHttp.dispose()
})

test('real DSH 0.3.x / 0.4.x ConfigForms + SettingsFormModel proof: ready, save, failed save, draft discard, namespace replacement, unavailable', async t => {
  const { existsSync, readFileSync, realpathSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const { createRequire } = await import('node:module')
  const { dirname, join } = await import('node:path')
  const { pathToFileURL } = await import('node:url')
  const vm = await import('node:vm')

  let dshRoot = process.env.DSH_PACKAGE_ROOT
  if (!dshRoot && process.env.APPDATA) {
    const winGlobal = join(process.env.APPDATA, 'npm', 'node_modules', '@deepseek-ai', 'dsh')
    if (existsSync(join(winGlobal, 'package.json'))) dshRoot = winGlobal
  }
  if (!dshRoot) {
    try {
      const npmRoot = process.platform === 'win32'
        ? execFileSync('cmd.exe', ['/d', '/s', '/c', 'npm root -g'], { encoding: 'utf8' }).trim()
        : execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim()
      const candidateRoot = join(npmRoot, '@deepseek-ai', 'dsh')
      if (existsSync(join(candidateRoot, 'package.json'))) dshRoot = candidateRoot
    } catch { /* ignored */ }
  }
  const dshPkgPath = dshRoot && join(dshRoot, 'package.json')
  let hostReq
  let uiSettingsBundle
  let cordisPath
  let semver
  if (dshPkgPath && existsSync(dshPkgPath)) {
    try {
      hostReq = createRequire(realpathSync(dshPkgPath))
      const uiSettingsPkg = realpathSync(hostReq.resolve('@deepseek-ai/dsh-client-ui-settings/package.json'))
      uiSettingsBundle = join(dirname(uiSettingsPkg), 'lib', 'client.js')
      cordisPath = realpathSync(hostReq.resolve('@deepseek-ai/cordis'))
      semver = hostReq('semver')
    } catch { /* handled below */ }
  }
  if (!dshPkgPath || !existsSync(dshPkgPath) || !uiSettingsBundle || !existsSync(uiSettingsBundle) || !cordisPath || !existsSync(cordisPath) || !semver) {
    if (process.env.REQUIRE_DSH_HOST === '1' || process.env.DSH_PACKAGE_ROOT || process.env.EXPECTED_DSH_VERSION) {
      assert.fail(`Required @deepseek-ai/dsh host packages not found under ${dshRoot ?? '(unset)'}`)
    }
    t.skip('Installed @deepseek-ai/dsh 0.3.x / 0.4.x client packages not found')
    return
  }
  const dshManifest = JSON.parse(readFileSync(dshPkgPath, 'utf8'))
  const pluginManifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const liveHostRange = '>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0'
  assert.equal(
    semver.satisfies(String(dshManifest.version), liveHostRange),
    true,
    `Expected @deepseek-ai/dsh matching ${liveHostRange}, found ${dshManifest.version}`,
  )
  assert.equal(
    semver.satisfies(String(dshManifest.version), pluginManifest.engines.dsh),
    true,
    `Expected @deepseek-ai/dsh@${dshManifest.version} to satisfy manifest engines.dsh ${pluginManifest.engines.dsh}`,
  )
  const expectedDshVersion = process.env.EXPECTED_DSH_VERSION
  if (expectedDshVersion) {
    assert.equal(
      dshManifest.version,
      expectedDshVersion,
      `Expected exact @deepseek-ai/dsh@${expectedDshVersion} host, found ${dshManifest.version}`,
    )
  }
  // Verify full declared engines.dsh boundaries, including legacy 0.2.x support and 0.4.x alpha/rc support.
  const declaredRange = pluginManifest.engines.dsh
  for (const admitted of ['0.2.1-rc.5', '0.2.9', '0.3.0-rc.1', '0.3.0-rc.5', '0.3.1', '0.4.0-alpha.3', '0.4.0-rc.1', '0.4.0', '0.4.1']) {
    assert.equal(semver.satisfies(admitted, declaredRange), true, `engines.dsh must admit ${admitted}`)
  }
  for (const rejected of ['0.2.1-rc.4', '0.3.0-alpha.1', '0.4.0-alpha.2', '0.5.0-alpha.1', '0.5.0']) {
    assert.equal(semver.satisfies(rejected, declaredRange), false, `engines.dsh must reject ${rejected}`)
  }
  assert.equal(semver.satisfies('0.5.0-alpha.1', declaredRange, { includePrerelease: true }), false)

  const hostCordisPkg = JSON.parse(readFileSync(realpathSync(hostReq.resolve('@deepseek-ai/cordis/package.json')), 'utf8'))
  const hostSchemasteryPkg = JSON.parse(readFileSync(realpathSync(hostReq.resolve('@deepseek-ai/schemastery/package.json')), 'utf8'))
  const pluginSchemasteryPkg = JSON.parse(readFileSync(createRequire(import.meta.url).resolve('@deepseek-ai/schemastery/package.json'), 'utf8'))
  t.diagnostic(`DSH ${dshManifest.version} (host cordis ${hostCordisPkg.version}, host schemastery ${hostSchemasteryPkg.version}, plugin schemastery ${pluginSchemasteryPkg.version})`)

  const cordis = await import(pathToFileURL(cordisPath).href)
  const schemastery = await import('@deepseek-ai/schemastery')
  const createSnapshotStore = (init) => {
    let state = init
    const listeners = new Set()
    return {
      getSnapshot: () => state,
      subscribe: listener => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      set: next => {
        if (Object.is(state, next)) return
        state = next
        for (const listener of [...listeners]) listener()
      },
      update: fn => {
        const draft = { ...state }
        fn(draft)
        state = draft
        for (const listener of [...listeners]) listener()
      },
    }
  }
  const reactStub = {
    createElement: () => ({}),
    forwardRef: x => x,
    memo: x => x,
    createContext: () => ({ Provider: () => null }),
    useContext: () => ({}),
    useEffect: () => {},
    useState: v => [v, () => {}],
    useRef: v => ({ current: v }),
    useMemo: f => f(),
    useCallback: f => f,
    useSyncExternalStore: () => {},
  }
  let uiSettingsDef
  vm.runInNewContext(readFileSync(uiSettingsBundle, 'utf8'), {
    window: { __ModuleLoader__: { load: value => { uiSettingsDef = value } } },
    globalThis, console, Promise, Set, Map, WeakMap, URL, structuredClone, queueMicrotask, setTimeout, clearTimeout,
  })
  const uiSettings = uiSettingsDef.factory(name => {
    if (name === 'react') return reactStub
    if (name === 'react/jsx-runtime') return { jsx: () => ({}), jsxs: () => ({}), Fragment: Symbol('Fragment') }
    if (name === '@deepseek-ai/cordis') return cordis
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return {}
    if (name === '@deepseek-ai/dsh-client-store') return { createSnapshotStore }
    if (name === '@deepseek-ai/schemastery') return { __esModule: true, ...schemastery, default: schemastery.default }
    throw new Error(`unexpected ui-settings require: ${name}`)
  })

  let revision = 1
  let currentValue = { minTileSize: 100, compactTileSize: 70, gap: 6, labelAlign: 'middle' }
  let activeNs = 'include:dsh-grid-panel'
  let failNextWrite = false
  let serveNamespace = true
  const { Config: HostConfig } = await import('../lib/index.js')
  const wireSchema = HostConfig.toJSON()
  const makeNamespaceView = () => ({
    ns: activeNs,
    revision,
    schema: wireSchema,
    value: { ...currentValue },
    base: { minTileSize: 76, compactTileSize: 62, gap: 8, labelAlign: 'middle' },
    user: { ...currentValue },
  })
  const makeView = () => ({
    writable: true,
    hasDocument: true,
    namespaces: serveNamespace ? [makeNamespaceView()] : [],
  })

  const remoteListeners = new Map()
  const host = new cordis.Context()
  t.after(() => host.fiber.dispose())
  host.provide('locale', {
    register: () => () => {},
    bind: () => key => key,
    subscribe: () => () => {},
  })
  host.provide('slots', {
    register: () => () => {},
  })
  const remoteSettings = {
    describe: async () => ({ ok: true, value: makeView() }),
    mutate: async (ns, ops) => {
      if (failNextWrite || ns !== activeNs) {
        return { ok: false, error: { message: 'Simulated write refusal' } }
      }
      for (const op of ops) {
        if (op.op === 'set' && op.path.length === 1) currentValue = { ...currentValue, [op.path[0]]: op.value }
      }
      revision += 1
      return { ok: true, value: makeNamespaceView() }
    },
  }
  host.provide('remote', {
    $on(event, fn) {
      let set = remoteListeners.get(event)
      if (!set) {
        set = new Set()
        remoteListeners.set(event, set)
      }
      set.add(fn)
      return () => set.delete(fn)
    },
    settings: remoteSettings,
  })
  host.provide('remote.settings', remoteSettings)
  const emitRemote = async (event, ...args) => {
    for (const fn of [...(remoteListeners.get(event) ?? [])]) {
      await fn(...args)
    }
  }

  // Mount the real rc.2 ui-settings client plugin so it provides real `host.configForms`.
  // Hold the initial discovery response until Grid has subscribed. This proves that
  // committed settings reach the client outside the Plugins page even when the mirror
  // starts unready.
  let describeCalls = 0
  let releaseInitialDescribe
  const initialDescribeGate = new Promise(resolve => { releaseInitialDescribe = resolve })
  const origDescribe = remoteSettings.describe
  remoteSettings.describe = async () => {
    describeCalls += 1
    if (describeCalls === 1) await initialDescribeGate
    return origDescribe()
  }
  const settingsFiber = host.plugin(uiSettings)
  await settingsFiber.await()
  const configForms = host.configForms
  assert.ok(configForms, 'real rc.2 ui-settings plugin provides configForms')
  // Cold-start precondition: rc.2 ui-settings initiates discovery on mount, so gating
  // the initial `describe()` response proves the mirror is genuinely NOT yet ready when Grid
  // installs, and transitions to ready after `client.apply()` subscribes via `whileServed()`.
  assert.notEqual(
    configForms.get('include:dsh-grid-panel').getSnapshot().status,
    'ready',
    'real rc.2 mirror must not already be ready before Grid installs',
  )

  const waitFor = async (predicate, label, timeoutMs = 1500) => {
    const deadline = Date.now() + timeoutMs
    while (!predicate()) {
      if (Date.now() >= deadline) assert.fail(`Timed out waiting for: ${label}`)
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }

  const candidate = nav([button()])
  const env = environment(candidate)
  let registeredCard = null
  env.ctx.configForms = configForms
  env.ctx.slots = {
    inject(_key, cb) { return cb() },
    register(opts) {
      registeredCard = opts.inject()
      return () => { registeredCard = null }
    },
  }
  let resolveSlowFetch
  const client = await loadClient(t, {
    ...env.globals,
    fetch: () => new Promise(resolve => { resolveSlowFetch = resolve }),
    AbortController,
  })
  const applyReady = client.apply(env.ctx, {})
  // While initial describe() is still pending, Grid mounted default CSS (76px), not 100px yet.
  assert.match(env.styles[0].textContent, /min-tile: 76px/, 'cold-start mounts default CSS before discovery settles')
  assert.equal(describeCalls, 1, 'initial discovery is in flight while Grid subscribes')
  releaseInitialDescribe()
  // Case 1 (Cold-start): wait via observable condition for real mirror discovery to settle.
  await waitFor(() => env.styles[0].textContent.includes('min-tile: 100px'), 'cold-start committed snapshot')
  // Delayed HTTP (80px) must NOT overwrite the cold-start committed 100px snapshot.
  resolveSlowFetch({ ok: true, json: async () => ({ minTileSize: 80 }) })
  await applyReady
  assert.match(env.styles[0].textContent, /min-tile: 100px/, 'committed snapshot beats delayed HTTP')

  // Case 2 (Already-ready real controller): installing a second client against the now-ready real
  // configForms mirror MUST apply committed 100px CSS synchronously before yielding or awaiting HTTP!
  const envWarm = environment(nav([button()]))
  envWarm.ctx.configForms = configForms
  let resolveWarmFetch
  const clientWarm = await loadClient(t, {
    ...envWarm.globals,
    fetch: () => new Promise(resolve => { resolveWarmFetch = resolve }),
    AbortController,
  })
  const warmReady = clientWarm.apply(envWarm.ctx)
  assert.match(
    envWarm.styles[0].textContent,
    /min-tile: 100px/,
    'second client against already-ready real rc.2 controller applies committed CSS synchronously',
  )
  resolveWarmFetch({ ok: true, json: async () => ({ minTileSize: 82 }) })
  await warmReady
  assert.match(envWarm.styles[0].textContent, /min-tile: 100px/)
  envWarm.dispose()

  // Stage an unsaved draft via the bundled SettingsFormModel: committed CSS must stay at 100px!
  assert.ok(registeredCard, 'bundled settings card mounted on plugins.bundle.config')
  const cardStore = registeredCard.hooks.gridPanelCard
  registeredCard.edit('minTileSize', '132')
  assert.equal(cardStore.getSnapshot().dirty, true, 'draft is staged in bundled SettingsFormModel')
  assert.match(env.styles[0].textContent, /min-tile: 100px/, 'unsaved draft must not alter live CSS')

  // Discard draft -> still 100px.
  registeredCard.discard()
  assert.equal(cardStore.getSnapshot().dirty, false, 'discard clears staged draft')
  assert.match(env.styles[0].textContent, /min-tile: 100px/, 'discarded draft leaves committed CSS intact')

  // Failed save -> committed snapshot and live CSS remain at 100px.
  registeredCard.edit('minTileSize', '136')
  failNextWrite = true
  registeredCard.save()
  await waitFor(() => cardStore.getSnapshot().failed === true, 'failed save status')
  assert.match(env.styles[0].textContent, /min-tile: 100px/, 'failed save leaves committed CSS intact')

  // Successful committed save -> live CSS updates immediately without reload!
  failNextWrite = false
  registeredCard.save()
  await waitFor(() => !cardStore.getSnapshot().saving && !cardStore.getSnapshot().dirty, 'committed save settles')
  assert.equal(cardStore.getSnapshot().failed, false, 'committed save clears failure')
  assert.match(env.styles[0].textContent, /min-tile: 136px/, 'committed save updates live CSS immediately')

  // Direct namespace replacement (`include:dsh-grid-panel` -> `dsh-grid-panel`) without empty gap!
  activeNs = 'dsh-grid-panel'
  currentValue = { ...currentValue, minTileSize: 94 }
  revision += 1
  await emitRemote('settings/document-updated', 'dsh-grid-panel', revision)
  await waitFor(() => env.styles[0].textContent.includes('min-tile: 94px'), 'direct namespace replacement')
  assert.match(env.styles[0].textContent, /min-tile: 94px/, 'direct namespace replacement updates live CSS')

  // Unavailable transition retains last-known-good committed layout.
  serveNamespace = false
  await emitRemote('settings/document-updated', 'dsh-grid-panel', revision + 1)
  await waitFor(() => configForms.get('dsh-grid-panel').getSnapshot().status === 'unavailable', 'unavailable transition')
  assert.match(env.styles[0].textContent, /min-tile: 94px/, 'unavailable transition retains last committed layout')
  env.dispose()
})
