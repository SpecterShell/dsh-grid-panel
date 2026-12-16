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

test('navigation replacement moves markers and disconnects the old resize observer', async t => {
  const first = nav([button()])
  first.setAttribute('aria-description', 'First')
  const second = nav([button()])
  const env = environment(first)
  const client = await loadClient(t, env.globals)
  await client.apply(env.ctx)
  const firstResize = env.observers[1]
  env.setCandidate(second)
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(first.getAttribute(marker), null)
  assert.equal(first.getAttribute('aria-description'), 'First')
  assert.ok(firstResize.disconnected)
  assert.equal(second.getAttribute(marker), 'wide')
  env.setCandidate(null)
  env.observers[0].callback()
  await Promise.resolve()
  assert.equal(second.getAttribute(marker), null)
  env.dispose()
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
