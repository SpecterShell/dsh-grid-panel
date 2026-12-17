/**
 * Navigation and overlay markers.
 *
 * A MutationObserver and a ResizeObserver keep `data-dsh-grid-panel` on the
 * best navigation candidate through host rerenders. Mutations outside the
 * active navigation that do not add or remove a `<nav>` are ignored, and DOM
 * reads are batched ahead of attribute writes to avoid forced synchronous
 * layouts. Disposal removes every attribute the markers added.
 */
import {
  isWithinSidebarBounds,
  launcherButtons,
  panelNavigationStructureScore,
  scanPanelNavigations,
} from './detect.ts'
import { findOverlayControls } from './overlay.ts'

const ATTRIBUTE = 'data-dsh-grid-panel'
const OVERLAY = 'data-dsh-grid-panel-overlay'
const LAUNCHER = 'data-dsh-grid-panel-launcher'

function containsNav(nodes: ArrayLike<Node> | undefined): boolean {
  if (!nodes) return false
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index] as Element | undefined
    if (!node) continue
    if (node.tagName === 'NAV' || Boolean(node.querySelector?.('nav'))) return true
  }
  return false
}

function isConnectedElement(element: Element | null): element is Element {
  return element !== null && element.isConnected !== false
}

function closestNav(node: Node | null | undefined): Element | null {
  let cursor = node as (Element & { parentElement?: Element | null }) | null | undefined
  while (cursor) {
    if (cursor.tagName === 'NAV') return cursor
    if (typeof cursor.closest === 'function') return cursor.closest('nav')
    cursor = cursor.parentElement
  }
  return null
}

/** Keep the best navigation marked and restore all owned changes on disposal. */
export function observeNavigation() {
  let current: Element | null = null
  let resizeObserver: ResizeObserver | null = null
  const observedNavs = new Set<Element>()
  let scheduled = false
  let pendingFrame: number | null = null
  let needsFullScan = true
  let hasScanned = false
  let disposed = false
  const overlays = new Set<Element>()
  const launchers = new Set<Element>()

  const clearOverlays = () => {
    for (const control of overlays) control.removeAttribute(OVERLAY)
    overlays.clear()
  }
  const clearLaunchers = () => {
    for (const launcher of launchers) launcher.removeAttribute?.(LAUNCHER)
    launchers.clear()
  }
  const deactivate = () => {
    clearOverlays()
    clearLaunchers()
    if (current && current.getAttribute?.(ATTRIBUTE) !== null) {
      current.removeAttribute(ATTRIBUTE)
    }
  }
  const syncResizeTargets = (extra: readonly Element[] = []) => {
    const desired = new Set<Element>(extra)
    if (current !== null) desired.add(current)
    const unchanged = desired.size === observedNavs.size
      && [...desired].every(nav => observedNavs.has(nav))
    if (unchanged) return
    if (resizeObserver !== null && typeof resizeObserver.unobserve === 'function') {
      for (const nav of [...observedNavs]) {
        if (!desired.has(nav)) {
          resizeObserver.unobserve(nav)
          observedNavs.delete(nav)
        }
      }
      for (const nav of desired) {
        if (!observedNavs.has(nav)) {
          resizeObserver.observe(nav)
          observedNavs.add(nav)
        }
      }
      return
    }
    resizeObserver?.disconnect()
    resizeObserver = null
    observedNavs.clear()
    if (desired.size === 0) return
    resizeObserver = new ResizeObserver(() => schedule(true))
    for (const nav of desired) {
      resizeObserver.observe(nav)
      observedNavs.add(nav)
    }
  }
  const unmark = () => {
    deactivate()
    if (resizeObserver !== null && typeof resizeObserver.unobserve === 'function') {
      for (const nav of observedNavs) resizeObserver.unobserve(nav)
      observedNavs.clear()
    } else {
      resizeObserver?.disconnect()
      resizeObserver = null
      observedNavs.clear()
    }
    current = null
  }
  const mark = () => {
    scheduled = false
    pendingFrame = null
    // A queued callback can outlive effect disposal.
    if (disposed) return
    const fullScan = needsFullScan
    needsFullScan = false
    hasScanned = true

    const currentInvalid = !isConnectedElement(current) || panelNavigationStructureScore(current) < 8
    if (fullScan || currentInvalid) {
      const { candidate, observable, observableAll } = scanPanelNavigations()
      if (candidate !== null) {
        if (candidate !== current) {
          deactivate()
          current = candidate
        }
        syncResizeTargets(observableAll)
      } else if (observable !== null) {
        if (observable !== current) {
          deactivate()
          current = observable
        }
        syncResizeTargets(observableAll)
        // Keep observing structurally trusted sidebars that are temporarily
        // hidden (0 px) or oversized (>= 420 px) without applying grid styles.
        deactivate()
        return
      } else if (
        !currentInvalid
        && current !== null
        && (typeof document.contains === 'function' ? document.contains(current) : true)
      ) {
        // Keep observing a previously matched sidebar that resized out of bounds
        // so resizing back below 420 px restores grid layout without a DOM mutation.
        syncResizeTargets(observableAll)
        deactivate()
        return
      } else {
        unmark()
        return
      }
    }

    if (!current) return
    const rect = current.getBoundingClientRect()
    if (!isWithinSidebarBounds(rect)) {
      deactivate()
      return
    }
    const mode = rect.width > 96 ? 'wide' : 'rail'
    const modeChanged = current.getAttribute?.(ATTRIBUTE) !== mode
    if (modeChanged) current.setAttribute(ATTRIBUTE, mode)
    if (mode !== 'wide') {
      clearOverlays()
      clearLaunchers()
      return
    }

    const tiles = launcherButtons(current)
    const nextLaunchers = new Set<Element>(tiles)
    let launcherChanged = false
    for (const launcher of launchers) {
      if (!nextLaunchers.has(launcher)) {
        launcher.removeAttribute?.(LAUNCHER)
        launchers.delete(launcher)
        launcherChanged = true
      }
    }
    for (const tile of tiles) {
      if (!launchers.has(tile)) {
        tile.setAttribute?.(LAUNCHER, '')
        launchers.add(tile)
        launcherChanged = true
      }
    }

    // Wait one animation frame after enabling grid styles or updating launcher
    // attributes before reading tile/control geometry so browser layout settles
    // without a forced reflow.
    if ((modeChanged || launcherChanged) && typeof requestAnimationFrame === 'function') {
      schedule(false)
      return
    }

    // Keep existing corner markers across passes, since their corrected boxes no longer qualify.
    for (const control of overlays) {
      if (!current.contains(control)) {
        control.removeAttribute(OVERLAY)
        overlays.delete(control)
      }
    }

    // Batch all geometry/style reads before applying any overlay attribute writes.
    const toMark: Element[] = []
    const deps = {
      getComputedStyle: (element: Element) => getComputedStyle(element),
      getBoundingClientRect: (element: Element) => element.getBoundingClientRect(),
    }
    for (const tile of tiles) {
      const cell = tile.parentElement === current ? tile : tile.parentElement
      if (!cell) continue
      for (const control of findOverlayControls(cell, tile, deps, overlays)) {
        toMark.push(control)
      }
    }
    for (const control of toMark) {
      control.setAttribute(OVERLAY, 'corner')
      overlays.add(control)
    }
  }
  const schedule = (fullScan = true) => {
    if (fullScan) needsFullScan = true
    // Host rerenders arrive as mutation bursts, so marking runs once per
    // animation frame (or microtask in non-DOM test runtimes).
    if (scheduled || disposed) return
    scheduled = true
    if (typeof requestAnimationFrame === 'function') {
      pendingFrame = requestAnimationFrame(mark)
    } else {
      queueMicrotask(mark)
    }
  }
  const onMutation = (records?: MutationRecord[]) => {
    if (!Array.isArray(records) || records.length === 0 || !hasScanned) {
      schedule(true)
      return
    }
    let localChange = false
    for (const record of records) {
      if (containsNav(record.addedNodes) || containsNav(record.removedNodes)) {
        schedule(true)
        return
      }
      const targetNav = closestNav(record.target)
      if (targetNav !== null) {
        if (targetNav !== current) {
          schedule(true)
          return
        }
        localChange = true
      } else if (isConnectedElement(current) && (record.target === current || current.contains?.(record.target as Node))) {
        localChange = true
      }
    }
    if (localChange) schedule(false)
  }
  const observer = new MutationObserver(onMutation)
  observer.observe(document.body, { childList: true, subtree: true })
  schedule(true)
  return () => {
    disposed = true
    if (pendingFrame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(pendingFrame)
      pendingFrame = null
    }
    observer.disconnect()
    unmark()
    resizeObserver?.disconnect()
    resizeObserver = null
  }
}
