# Contributing

[简体中文](<CONTRIBUTING.zh.md>)

When reporting a bug, include the plugin version, DSH version, browser, reproduction steps, and relevant configuration. Screenshots help with layout issues. Strip private session data and credentials before sharing logs. For vulnerability reports, see [the security policy](<SECURITY.md>).

Open an issue first for larger changes so we can agree on the expected behavior. Keep pull requests focused and explain how you verified the change.

## Development

Use a Node.js version permitted by [package.json](<package.json>) and pnpm 12.18.0 to match CI. Install dependencies with `pnpm install --frozen-lockfile`, then run `pnpm run check` before opening a pull request. This runs typechecking, builds both bundles, and executes the test suite. CI verifies Linux on Node.js 22 and 24, validates the packed archive, and runs the DSH 0.3.0-rc.4 proof on Linux and Windows.

The host entry is [src/host.ts](<src/host.ts>) (built to `lib/index.js`) and the browser entry is [src/client.ts](<src/client.ts>) (built to `lib/client.js`, bundling [src/index.ts](<src/index.ts>), [src/settings.ts](<src/settings.ts>), and [src/ui-primitives.ts](<src/ui-primitives.ts>)). Edit source files and rebuild; leave generated files in `lib/` untouched.

## Layout and locale changes

Host CSS-module class names are generated at build time, so locate panel navigation through DOM structure, accessibility attributes, and geometry. Apply grid styles only in the expanded global sidebar; the collapsed 56 px rail keeps the host layout. Keep `lib/client.js` decoupled from internal DSH Client packages so only `react` is required at runtime.

For layout changes, verify expanded and collapsed states, narrow viewports, active and pinned panels, badge overlays, `ds-bot` settings navigation, keyboard navigation, and focus rings. Include screenshots and the DSH version you tested on, since unit tests cover DOM logic but cannot catch visual regressions in the live host.

Manage local installations through `dsh plugin` as shown in [the README](<README.md#install>). Do not edit a profile's package manifest by hand.

Keep all three READMEs (English, Chinese, and German) and both contributing guides in sync when behavior changes. Locale dictionaries live in `locale/`; add new keys to every language and rebuild so the browser bundle picks them up.

## Release artifacts

The [release workflow](<.github/workflows/release.yml>) reuses [CI](<.github/workflows/ci.yml>) on any `v*` tag or manual run. It uploads the validated package archive as a GitHub Actions artifact (retained for 14 days), generates a build-provenance attestation, and attaches the archive, Sigstore bundle, and DSSE envelope to the GitHub release for offline verification. Tags must match `package.json` exactly, such as `v0.4.0` for version `0.4.0`. On a tag, the workflow also publishes the archive to npm with provenance via trusted publishing once the package is linked to this repository and workflow on npmjs.com. Manual runs validate and attest without publishing. Update `package.json` and `CHANGELOG.md` and verify CI before tagging.
