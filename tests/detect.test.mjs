import assert from 'node:assert/strict'
import test from 'node:test'
import { launcherButtons, navigationMode, panelNavigationScore, findPanelNavigation } from '../src/detect.ts'
import { button, nav } from './helpers.mjs'

test('recognizes expanded launcher navigation and collapsed rail', () => {
  const wide = nav([button(), button({ active: true })])
  assert.ok(panelNavigationScore(wide) >= 8)
  assert.equal(navigationMode(wide), 'wide')
  assert.equal(navigationMode(nav([button({ titled: false })], 56)), 'rail')
  assert.equal(navigationMode(nav([button({ titled: true })], 56)), 'rail')
  assert.equal(navigationMode(nav([button()], 0)), 'rail')
  assert.equal(navigationMode(nav([button({ titled: false })], 240)), 'wide')
  assert.equal(panelNavigationScore(nav([])), -1)
  assert.equal(panelNavigationScore(null), -1)
  assert.equal(panelNavigationScore(nav([button({ active: true })], 240, 100, 600)), -1)
  assert.equal(panelNavigationScore(nav([button({ active: true })], 800)), -1)
  assert.equal(panelNavigationScore(nav([button()], 240, 700)), -1)
})

test('wrapper cells yield the active launcher or first button, never the pin', () => {
  const row = button({ active: true })
  const pin = button({ titled: false })
  const cell = { querySelector: selector => selector.includes('[aria-current]') ? row : pin }
  assert.deepEqual(launcherButtons(nav([cell])), [row])
  cell.querySelector = selector => selector.includes('[aria-current]') ? null : row
  assert.deepEqual(launcherButtons(nav([cell])), [row])
  assert.deepEqual(launcherButtons(null), [])
})

test('finds the best nav and breaks ties by vertical position', () => {
  const lower = nav([button()], 240, 200)
  const upper = nav([button()], 240, 100)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [lower, upper] }), upper)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [nav([])] }), null)
})

test('rejects ds-bot settings leftbar and non-panel navigations', () => {
  const unlabeled = {
    tagName: 'BUTTON',
    getAttribute: name => name === 'aria-current' ? 'page' : null,
    querySelector: selector => selector === ':scope > span' || selector === 'svg' ? {} : null,
  }
  // ds-bot settings nav has unlabeled buttons and non-launcher span children (thumb, headings, gaps).
  const dsBotNav = nav([{ tagName: 'SPAN', querySelector: () => null }, unlabeled, unlabeled], 220, 60, 0)
  assert.equal(panelNavigationScore(dsBotNav), -1)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [dsBotNav] }), null)

  // Even without extra span children, unlabeled settings nav buttons are rejected.
  assert.equal(panelNavigationScore(nav([unlabeled], 220, 60, 0)), -1)

  // A nav hosting settings.* slots is rejected even if its buttons carry aria-label.
  const settingsSlotNav = nav([button({ active: true })], 220, 60, 0)
  settingsSlotNav.querySelector = selector => selector.includes('settings.') ? {} : null
  assert.equal(panelNavigationScore(settingsSlotNav), -1)

  // A plain nav whose buttons only have aria-label (no span/svg/active/sidebar slot) scores 6 (< 8).
  const plainLabeled = {
    tagName: 'BUTTON',
    getAttribute: name => name === 'aria-label' ? 'Item' : null,
    querySelector: () => null,
  }
  assert.equal(panelNavigationScore(nav([plainLabeled], 220, 60, 0)), 6)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [nav([plainLabeled], 220, 60, 0)] }), null)

  // A sidebar nav with explicit host sidebar slot still matches even with a divider child.
  const slotted = nav([button(), { tagName: 'DIV', querySelector: () => null }], 240, 100, 12)
  slotted.querySelector = selector => selector.includes('sidebar.panellist') ? {} : null
  assert.ok(panelNavigationScore(slotted) >= 8)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [dsBotNav, slotted] }), slotted)

  // DSH 0.4.0 MyPluginsWorkspace nav has a searchbox container, group containers, and buttons
  // without sidebar panel slots; it must never be treated as the global sidebar panel nav.
  const pluginWorkspaceNav = nav([
    { tagName: 'DIV', querySelector: () => null },
    { tagName: 'DIV', querySelector: () => button({ active: true }) },
    { tagName: 'DIV', querySelector: () => null },
  ], 240, 80, 56)
  assert.equal(panelNavigationScore(pluginWorkspaceNav), -1)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [pluginWorkspaceNav] }), null)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [pluginWorkspaceNav, slotted] }), slotted)
})

test('findPanelNavigation reads each candidate bounding rect at most once', () => {
  let reads = 0
  const tracked = (top) => {
    const candidate = nav([button()], 240, top)
    candidate.getBoundingClientRect = () => {
      reads += 1
      return { left: 12, top, width: 240, height: 60 }
    }
    return candidate
  }
  const lower = tracked(200)
  const upper = tracked(100)
  assert.equal(findPanelNavigation({ querySelectorAll: () => [lower, upper] }), upper)
  assert.equal(reads, 2)
})

test('panel detection succeeds with arbitrary class names and queries nav without class selectors', () => {
  for (const [navClass, btnClass] of [['alpha_9f3a1', 'beta__k8p2q0'], ['z7k2q0', 'x1m9w3'], ['foo-bar', 'baz-qux']]) {
    const first = { ...button({ active: true }), className: btnClass }
    const second = { ...button(), className: btnClass }
    const candidate = { ...nav([first, second], 240, 100, 12), className: navClass }
    assert.ok(panelNavigationScore(candidate) >= 8, `should match with arbitrary classes ${navClass}/${btnClass}`)
    const root = {
      querySelectorAll(selector) {
        assert.equal(selector, 'nav', `findPanelNavigation must query bare 'nav', got ${selector}`)
        return [candidate]
      },
    }
    assert.equal(findPanelNavigation(root), candidate)
  }
})
