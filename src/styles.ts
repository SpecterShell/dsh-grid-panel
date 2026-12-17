/**
 * Scoped grid styles.
 *
 * Every selector hangs off `nav[data-dsh-grid-panel="wide"]`, so the
 * collapsed rail and all other host navigations keep their own layout.
 * Declarations use `!important` to win over the host's generated-class and
 * inline launcher styles without raising selector specificity.
 */
import { resolveConfig } from './config.ts'
import type { GridPanelConfig } from './config.ts'

const WIDE = 'nav[data-dsh-grid-panel="wide"]'
const TRAILING_SLOTS = '[data-slot="sidebar.panellist.trailing"], [data-slot-factory="sidebar.panel.trailing"]'
const TRAILING_SPAN = `span:is(${TRAILING_SLOTS}, :has(${TRAILING_SLOTS}))`
const LABEL_SPAN = 'span:not(:first-child):not([data-slot="sidebar.panellist.trailing"]):not([data-slot-factory="sidebar.panel.trailing"]):not(:has([data-slot="sidebar.panellist.trailing"], [data-slot-factory="sidebar.panel.trailing"]))'
const LAUNCHER_SELECTORS = `${WIDE} > button,\n${WIDE} > * > button[data-dsh-grid-panel-launcher]`
const LABEL_SELECTORS = `${WIDE} > button > ${LABEL_SPAN},\n${WIDE} > * > button[data-dsh-grid-panel-launcher] > ${LABEL_SPAN}`

/** Render validated tile sizes as expanded-only styles. */
export function buildCss(options: GridPanelConfig = {}) {
  const config = resolveConfig(options)
  return `${WIDE} {
  --dsh-grid-panel-min-tile: ${config.minTileSize}px;
  display: grid !important;
  grid-template-columns: repeat(auto-fit, minmax(var(--dsh-grid-panel-min-tile, 76px), 1fr));
  /* Tiles share one row height; labels use the alignment option to decide
     how they sit inside it. */
  align-items: stretch;
  gap: ${config.gap}px !important;
}
${WIDE} > * {
  position: relative;
  min-width: 0;
}
/* Wrapped rows stretch with the grid; their launcher fills the cell so its
   icon and label lay out like a direct tile. */
${WIDE} > *:not(button) {
  display: flex;
  flex-direction: column;
}
${WIDE} > * > button[data-dsh-grid-panel-launcher] {
  flex: 1 1 auto;
}
${LAUNCHER_SELECTORS} {
  position: relative;
  width: 100% !important;
  min-width: 0 !important;
  height: auto !important;
  padding: 7px 6px !important;
  flex-direction: column !important;
  /* Top-align content so icons share one line even when a label wraps to
     two lines. Vertical centering would lift the icon of a long label. */
  justify-content: flex-start !important;
  gap: 5px !important;
  text-align: center;
  line-height: 1.2;
}
${WIDE} > button > span:first-child,
${WIDE} > * > button[data-dsh-grid-panel-launcher] > span:first-child {
  position: relative;
  flex: 0 0 auto;
  overflow: visible;
}
/* Re-anchor extra slot children to the glyph (supports both direct 0.2.x
   outlets and 0.3.x factory-wrapped outlets). Nested SVG paths and
   single-root icons retain their host layout. */
${WIDE} > button > span:first-child [data-slot="sidebar.panellist"] > :not(:first-child),
${WIDE} > * > button[data-dsh-grid-panel-launcher] > span:first-child [data-slot="sidebar.panellist"] > :not(:first-child) {
  position: absolute !important;
  top: -7px !important;
  right: auto !important;
  left: 12px !important;
  z-index: 1;
  margin: 0 !important;
  transform: none !important;
}
/* Anchor trailing panel badges (e.g. forge review count in
   sidebar.panellist.trailing) to the top-right corner of the tile instead of
   letting them flow at the bottom of the column. Matches both direct
   slot-bearing spans and wrapper spans containing a trailing slot. */
${WIDE} > button > ${TRAILING_SPAN},
${WIDE} > * > button[data-dsh-grid-panel-launcher] > ${TRAILING_SPAN} {
  position: absolute !important;
  top: 4px !important;
  right: 4px !important;
  left: auto !important;
  z-index: 1;
  min-width: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  justify-content: flex-end !important;
}
/* Wide-mode trailing count badges (like forge's [data-wide] count) render as
   compact corner pills in the grid when non-empty, matching the collapsed rail
   badge style without affecting unrelated hidden or empty trailing slots. */
${WIDE} [data-slot="sidebar.panellist.trailing"] [data-wide]:not(:empty),
${WIDE} [data-slot-factory="sidebar.panel.trailing"] [data-wide]:not(:empty) {
  display: inline-block !important;
  min-width: 14px !important;
  padding: 0 3px !important;
  border-radius: 999px !important;
  background: var(--dsw-alias-state-business-primary) !important;
  color: var(--dsw-alias-label-primary-foreground) !important;
  font-size: 10px !important;
  line-height: 14px !important;
  text-align: center !important;
}
/* Labels wrap to two lines and break anywhere, so long panel names cannot
   stretch the column. Exclude trailing badge containers so they stay anchored
   at the corner. In middle alignment the label centers in the space below the
   icon, keeping text middles on one line. */
${LABEL_SELECTORS} {
  display: -webkit-box !important;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 11px;
  line-height: 1.25;
  white-space: normal !important;
  overflow-wrap: anywhere;
}${config.labelAlign === 'middle' ? `
${LABEL_SELECTORS} {
  margin-block: auto;
}` : ''}
@media (max-width: 720px) {
  ${WIDE} {
    --dsh-grid-panel-min-tile: ${config.compactTileSize}px;
  }
}
@media (prefers-reduced-motion: reduce) {
  ${LAUNCHER_SELECTORS} {
    transition: none !important;
  }
}
/* Extra row buttons (such as the unpin control) and guarded overlays share a
   tight 16 x 16 px corner box pinned top-left around the 14 px icon so users
   do not accidentally click the pin button outside the icon, and it never
   collides with badges at the top right. */
${WIDE} > * > button:not([data-dsh-grid-panel-launcher]),
${WIDE} [data-dsh-grid-panel-overlay="corner"] {
  position: absolute !important;
  top: 3px !important;
  right: auto !important;
  left: 3px !important;
  width: 16px !important;
  height: 16px !important;
  min-width: 0 !important;
  min-height: 0 !important;
  padding: 0 !important;
  margin: 0 !important;
  border: 0 !important;
  line-height: 1 !important;
  z-index: 2;
}
${WIDE} > * > button:not([data-dsh-grid-panel-launcher]) > svg,
${WIDE} [data-dsh-grid-panel-overlay="corner"] > svg {
  display: block;
  flex: none;
}
`
}
