/**
 * Installed client entry: the sidebar grid, live settings subscription, and
 * the Plugins page settings card. `lib/client.js` bundles this module; `src/index.ts`
 * stays layout-only and free of React imports.
 */
import { applyWithLiveControl } from './index.ts'
import type { ClientContext } from './index.ts'
import { mountSettingsCard, observeSettings } from './settings.ts'
import type { SettingsContext } from './settings.ts'
import type { GridPanelConfig } from './config.ts'

export * from './index.ts'
export { mountSettingsCard, observeSettings }

export function apply(ctx: ClientContext & SettingsContext, options?: GridPanelConfig) {
  const { ready, live } = applyWithLiveControl(ctx, options)
  // Explicit options are permanently authoritative: neither HTTP nor configForms
  // nor settings card integration runs.
  if (!live) return ready
  // Subscribe to committed host settings independently of `slots`/card mounting.
  observeSettings(ctx, {
    onConfig: config => live.applyLive(config),
    onUnavailable: () => live.markLiveUnavailable(),
    onTransition: () => live.resetLivePrecedence(),
  })
  // The card needs no settings values; it stages edits over the shared form.
  mountSettingsCard(ctx, ctx.locale.bind('dsh-grid-panel'))
  return ready
}

export const inject = ['locale', 'slots', 'configForms']
