# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-12-27

### Added

- Support for DeepSeek Harness `0.3.x` and `0.4.x` (`engines.dsh: >=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0`).
- Live settings card integration on the Plugins detail page backed by DSH `configForms`, applying saved layout changes immediately without a page reload.
- Host integration tests and packed ESM consumer verification on Linux and Windows CI against DSH `0.3.0-rc.5`, `0.4.0-alpha.3`, and `0.4.0-rc.1` (including Cordis `4.3.0` / Schemastery `3.21.0` interop and `remote.settings` -> `remote:settings` normalization).

### Changed

- Decoupled the browser bundle (`lib/client.js`) from `@deepseek-ai/dsh-client-ui-primitives` with self-owned, prefix-scoped settings form controls using DSH theme tokens (`--dsw-alias-*`), so the browser bundle requires only `react`.
- Included `README.de.md` and `CHANGELOG.md` in the published package archive.

### Fixed

- Kept badge overlays from `@deepseek-ai/dsh-experimental-forge-bundle` anchored in the top-right corner of grid tiles instead of dropping to the bottom.
- Tightened the sidebar pin button hit area to the icon bounds to prevent accidental clicks outside the pin icon.
- Excluded the `ds-bot` settings page navigation from panel gridification so its left sidebar stays intact.
- Always wired live `configForms` subscriptions and the settings card even when DSH supplies populated volatile boot config via `__DSH_BOOT__.entries`.
- Reduced sidebar observer layout thrash by filtering unrelated DOM mutations, batching geometry reads ahead of attribute writes, and preserving resize failover when sidebars exceed the wide threshold or start hidden.

## [0.3.0] - 2026-11-18

### Added

- Configurable `gap` and `labelAlign` (`middle` / `top`) layout options with live host configuration route and localized descriptions (`en`, `zh`, `de`).
- Build provenance attestation and package release assets on GitHub Releases.

## [0.2.1] - 2026-11-16

### Added

- Responsive grid layout for DeepSeek Harness global sidebar panels with automatic collapse back to rail mode and overlay control containment.

[0.4.0]: https://github.com/SpecterShell/dsh-grid-panel/releases/tag/v0.4.0
[0.3.0]: https://github.com/SpecterShell/dsh-grid-panel/releases/tag/v0.3.0
[0.2.1]: https://github.com/SpecterShell/dsh-grid-panel/releases/tag/v0.2.1
