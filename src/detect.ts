/**
 * Panel-navigation detection.
 *
 * Host CSS-module class names are generated per build, so detection cannot
 * match on them. It scores each `nav` by launcher structure, accessibility
 * attributes and viewport geometry instead.
 */

/**
 * Collect only launch buttons that are direct cells of a navigation list.
 * A wrapped row yields its direct launcher child, preferring the one with
 * `aria-current`, so a separate pin button in the same row is never treated
 * as the launcher.
 */
export function launcherButtons(nav: Element | null) {
  return Array.from(nav?.children ?? []).flatMap((child) => {
    if (child?.tagName === 'BUTTON') return [child]
    const nested = child.querySelector(':scope > button[aria-current]')
      ?? child.querySelector(':scope > button')
    return nested?.tagName === 'BUTTON' ? [nested] : []
  })
}

/** Whether a navigation's viewport rect fits within the host sidebar bounds. */
export function isWithinSidebarBounds(rect: Pick<DOMRect, 'left' | 'top' | 'width'>) {
  // Sidebar bounds: a navigation starting more than 420 px from the left or
  // 520 px from the top belongs to another region of the host.
  return rect.left < 420 && rect.width > 0 && rect.width < 420 && rect.top < 520
}

/** Whether a navigation carries explicit host sidebar launcher slots. */
function hasExplicitSidebarSlot(nav: Element): boolean {
  return Boolean(
    nav.querySelector?.('[data-slot="sidebar.panellist"], [data-slot-factory="sidebar.panel.icon"]'),
  )
}

/**
 * Score launcher structure independent of current viewport geometry, so
 * callers can tell a real sidebar that temporarily resized out of bounds apart
 * from an unrelated navigation.
 */
export function panelNavigationStructureScore(nav: Element | null) {
  if (!nav || nav.tagName !== 'NAV') return -1
  // Reject settings-page navigations (such as ds-bot's leftbar) that host
  // settings-section slots instead of sidebar panel launchers.
  if (nav.querySelector?.('[data-slot^="settings."]')) return -1
  const children = Array.from(nav.children ?? [])
  const buttons = launcherButtons(nav)
  if (buttons.length === 0) return -1
  const hasSidebarSlot = hasExplicitSidebarSlot(nav)
  // Without explicit host sidebar slots, every direct child must be a labeled
  // launcher cell so mixed navs (thumbs, headings, dividers) or plain text
  // settings sidebars cannot match.
  if (!hasSidebarSlot) {
    if (buttons.length !== children.length) return -1
    if (!buttons.every((button) => Boolean(button.getAttribute?.('aria-label')))) return -1
  }
  let score = 6
  if (hasSidebarSlot) score += 4
  if (buttons.every((button) => Boolean(button.querySelector?.(':scope > span')))) score += 2
  if (buttons.some((button) => Boolean(button.querySelector?.('svg')))) score += 1
  if (buttons.some((button) => button.getAttribute?.('aria-current') === 'page')) score += 2
  return score
}

/** Score launcher structure within sidebar geometry, without host class names. */
export function panelNavigationScore(nav: Element | null) {
  const score = panelNavigationStructureScore(nav)
  if (score < 0 || !nav) return -1
  const rect = nav.getBoundingClientRect()
  if (!isWithinSidebarBounds(rect)) return -1
  return score
}

/**
 * Use navigation width so retained labels cannot grid the 56 px rail.
 * The 96 px split sits between the rail width and the expanded navigation.
 */
export function navigationMode(nav: Element) {
  return nav.getBoundingClientRect().width > 96 ? 'wide' : 'rail'
}

/**
 * Single-pass scan over `<nav>` elements returning the best in-bounds panel
 * navigation (`candidate`) alongside structurally trusted explicit-slot
 * sidebars (`observable`, `observableAll`) without redundant DOM queries.
 */
export function scanPanelNavigations(root: ParentNode = document): {
  candidate: HTMLElement | null
  observable: HTMLElement | null
  observableAll: HTMLElement[]
} {
  let bestNav: Element | null = null
  let bestScore = 7
  let bestTop = Infinity
  let bestObservable: Element | null = null
  let bestObservableScore = 7
  const observableAll: HTMLElement[] = []
  for (const nav of root.querySelectorAll?.('nav') ?? []) {
    const score = panelNavigationStructureScore(nav)
    if (score < 8) continue
    if (hasExplicitSidebarSlot(nav)) {
      observableAll.push(nav as HTMLElement)
      if (score > bestObservableScore) {
        bestObservable = nav
        bestObservableScore = score
      }
    }
    const rect = nav.getBoundingClientRect()
    if (!isWithinSidebarBounds(rect)) continue
    const top = rect.top ?? Infinity
    if (score > bestScore || (score === bestScore && top < bestTop)) {
      bestNav = nav
      bestScore = score
      bestTop = top
    }
  }
  return {
    candidate: bestNav as HTMLElement | null,
    observable: bestObservable as HTMLElement | null,
    observableAll,
  }
}

/**
 * Choose one best structural match so unrelated application navs stay
 * untouched. A candidate needs the base score of 6 plus at least one
 * two-point signal, and ties break toward the navigation nearest the top.
 */
export function findPanelNavigation(root: ParentNode = document): HTMLElement | null {
  return scanPanelNavigations(root).candidate
}
