/**
 * Browser entry for the sidebar grid.
 *
 * DSH discovers this module through the host entry at the package root and
 * loads it through ModuleLoader. All layout code runs in the browser; the
 * host entry only declares the settings schema and serves the resolved
 * configuration.
 */
import { resolveConfig } from './config.ts'
import type { GridPanelConfig, ResolvedGridPanelConfig } from './config.ts'
import { locales } from './locales.ts'
import { buildCss } from './styles.ts'
import { observeNavigation } from './marker.ts'

export * from './config.ts'
export * from './locales.ts'
export * from './detect.ts'
export * from './overlay.ts'
export { buildCss, observeNavigation }
export type Config = GridPanelConfig

/**
 * The subset of the DSH client context this plugin uses. `effect` scopes
 * setup and cleanup to the plugin lifecycle. `locale` registers
 * dictionaries, binds a translator and reports language changes.
 */
export interface ClientContext {
  effect: (setup: () => (() => void) | void, label: string) => unknown
  locale: {
    register: (namespace: string, dictionaries: Record<string, Record<string, string>>) => () => void
    bind: (namespace: string) => (key: string) => string
    subscribe: (listener: () => void) => () => void
  }
}

/**
 * Read the profile settings the host entry serves. The route is missing
 * when the host entry is disabled or the profile has no web server, and the
 * bundled defaults are the designed fallback for both cases.
 */
async function fetchProfileConfig(signal?: AbortSignal): Promise<GridPanelConfig | undefined> {
  try {
    const response = await fetch('/grid-panel/config.json', signal ? { signal } : undefined)
    return response.ok ? await response.json() : undefined
  } catch {
    return undefined
  }
}

export interface LiveConfigController {
  applyLive(config: GridPanelConfig): void
  markLiveUnavailable(): void
  resetLivePrecedence(): void
}

/**
 * Install the layout effects synchronously.
 *
 * Precedence:
 * 1. Explicit `options` supplied to `apply(ctx, options)` (synchronous,
 *    authoritative, never fetches or subscribes to live host settings).
 * 2. Active live `configForms` committed snapshot (wired by `client.ts`).
 * 3. HTTP `/grid-panel/config.json` fallback (aborted/ignored on disposal or
 *    once a live committed snapshot has been applied for the active controller).
 * 4. Bundled defaults.
 *
 * When `options` is omitted, returns a Promise that resolves once the initial
 * HTTP fallback settles (or aborts on disposal), preserving the public
 * `await apply(ctx)` contract while mounting all effects synchronously so
 * disposal before HTTP completion never leaks or calls `ctx.effect` late.
 */
export function apply(ctx: ClientContext, options?: GridPanelConfig): void | Promise<void> {
  return applyWithLiveControl(ctx, options).ready
}

/** Internal entry shared with `client.ts` so live settings can update the owned style element. */
export function applyWithLiveControl(
  ctx: ClientContext,
  options?: GridPanelConfig,
): { ready: void | Promise<void>; live: LiveConfigController | undefined } {
  // Cordis passes `{}` as the default plugin config when mounting a client
  // bundle; only a non-empty options object represents an explicit caller override.
  if (options !== undefined && options !== null && Object.keys(options).length > 0) {
    install(ctx, resolveConfig(options))
    return { ready: undefined, live: undefined }
  }
  const handle = install(ctx, resolveConfig({}))
  return {
    ready: loadFallbackConfig(handle),
    live: handle,
  }
}

interface InstalledHandle extends LiveConfigController {
  isDisposed(): boolean
  hasLiveConfig(): boolean
  applyHttp(config: GridPanelConfig): void
  signal: AbortSignal | undefined
}

async function loadFallbackConfig(handle: InstalledHandle): Promise<void> {
  if (handle.isDisposed() || handle.hasLiveConfig()) return
  const config = await fetchProfileConfig(handle.signal)
  if (config === undefined || handle.isDisposed() || handle.hasLiveConfig()) return
  handle.applyHttp(config)
}

function install(ctx: ClientContext, initial: ResolvedGridPanelConfig): InstalledHandle {
  let disposed = false
  let liveActive = false
  let styleEl: HTMLStyleElement | null = null
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined

  const render = (config: GridPanelConfig) => {
    if (disposed || !styleEl) return
    styleEl.textContent = buildCss(resolveConfig(config))
  }

  // Registration is its own effect so plugin disposal also unregisters the dictionaries.
  ctx.effect(() => ctx.locale.register('dsh-grid-panel', locales), 'dsh-grid-panel: locales')
  ctx.effect(() => {
    // A single owned style element keeps cleanup to one remove() call.
    const style = document.createElement('style')
    style.id = 'dsh-grid-panel-styles'
    style.textContent = buildCss(initial)
    document.head.appendChild(style)
    styleEl = style
    return () => {
      disposed = true
      controller?.abort()
      styleEl = null
      style.remove()
    }
  }, 'dsh-grid-panel: styles')
  // The observer lives inside an effect so disposal disconnects it.
  ctx.effect(() => observeNavigation(), 'dsh-grid-panel: navigation')

  return {
    isDisposed: () => disposed,
    hasLiveConfig: () => liveActive,
    applyHttp(config: GridPanelConfig) {
      if (disposed || liveActive) return
      render(config)
    },
    applyLive(config: GridPanelConfig) {
      if (disposed) return
      liveActive = true
      render(config)
    },
    markLiveUnavailable() {
      // Same-controller unavailable transition retains both the last committed
      // layout and its precedence so defaults/stale HTTP do not flash over it.
    },
    resetLivePrecedence() {
      // Namespace/controller transition drops previous controller precedence
      // while preserving rendered CSS until replacement config arrives.
      liveActive = false
    },
    signal: controller?.signal,
  }
}

export const inject = ['locale']
