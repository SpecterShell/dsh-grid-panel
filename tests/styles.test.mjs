import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCss } from '../src/styles.ts'

test('centers labels in middle alignment and top-aligns them otherwise', () => {
  assert.match(buildCss(), /margin-block: auto/)
  assert.ok(!buildCss({ labelAlign: 'top' }).includes('margin-block'))
})

test('uses responsive defaults and resolved configuration overrides', () => {
  const css = buildCss()
  assert.match(css, /--dsh-grid-panel-min-tile: 76px/)
  assert.match(css, /--dsh-grid-panel-min-tile: 68px/)
  assert.ok(css.includes('repeat(auto-fit, minmax(var(--dsh-grid-panel-min-tile, 76px), 1fr))'))
  assert.match(css, /max-width: 720px/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /gap: 4px/)
  assert.match(buildCss({ gap: 0 }), /gap: 0px/)
  assert.match(buildCss({ gap: 12 }), /gap: 12px/)
  assert.match(buildCss({ minTileSize: 88, compactTileSize: 80 }), /min-tile: 88px/)
  assert.match(buildCss({ minTileSize: 88, compactTileSize: 80 }), /min-tile: 80px/)
})

test('scopes wrapped tile styles and keeps extra controls in the corner', () => {
  const css = buildCss()
  assert.ok(css.includes('> * > button[data-dsh-grid-panel-launcher] {'))
  assert.ok(css.includes('> *:not(button)'))
  assert.ok(css.includes('flex: 1 1 auto'))
  assert.ok(!css.includes('> * > button {'))
  assert.ok(css.includes('> * > button[data-dsh-grid-panel-launcher] > span:first-child'))
  // Top-aligned content keeps every icon on one line when a label wraps.
  assert.ok(css.includes('justify-content: flex-start'))
  assert.ok(css.includes('[data-slot="sidebar.panellist"] > :not(:first-child)'))
  // Trailing count badges anchor to the top-right whether the span itself holds the slot or wraps it.
  assert.ok(css.includes('span:is([data-slot="sidebar.panellist.trailing"], [data-slot-factory="sidebar.panel.trailing"], :has([data-slot="sidebar.panellist.trailing"], [data-slot-factory="sidebar.panel.trailing"]))'))
  assert.ok(css.includes('right: 4px !important'))
  assert.ok(!css.includes('opacity: 1 !important'))
  assert.ok(css.includes('[data-slot="sidebar.panellist.trailing"] [data-wide]:not(:empty)'))
  assert.ok(css.includes('[data-slot-factory="sidebar.panel.trailing"] [data-wide]:not(:empty)'))
  assert.ok(css.includes('> * > button:not([data-dsh-grid-panel-launcher]),'))
  assert.ok(css.includes('[data-dsh-grid-panel-overlay="corner"]'))
  // Tight 16 x 16 px hit box around the 14 px pin icon prevents accidental unpin clicks.
  assert.match(css, /width: 16px !important/)
  assert.match(css, /height: 16px !important/)
  assert.ok(!css.includes('pointer-events:'))
  for (const selector of css.matchAll(/nav\[[^\]]+\]/g)) {
    assert.equal(selector[0], 'nav[data-dsh-grid-panel="wide"]')
  }
})
