- The host sidebar uses generated CSS-module class names. Locate the panel navigation by DOM structure, accessibility attributes, and geometry.
- Apply the grid only inside the expanded global sidebar. Keep the collapsed 56 px rail untouched, and exclude non-panel navigation lists such as `ds-bot` settings sidebars.
- Keep overlay controls (such as corner count badges from `@deepseek-ai/dsh-experimental-forge-bundle`) anchored to tile corners and keep pin button hit areas tight to the icon bounds.
- Batch DOM geometry reads ahead of attribute writes in mutation and resize handlers, and keep observers attached across wide-threshold transitions so resize failover continues to work.
- Keep `lib/client.js` independent of internal DSH Client packages (`@deepseek-ai/dsh-client-ui-primitives` etc.); only `react` may remain external.
- DSH 0.3.x passes resolved volatile boot config into `client.apply(ctx, config)` through `__DSH_BOOT__.entries`. Always wire live `configForms` subscriptions and the `plugins.bundle.config` settings card regardless of whether `config` is populated.
- Manage local installations through `dsh plugin` and leave profile manifests untouched:

```bash
dsh plugin --profile web remove @spectershell/dsh-grid-panel
dsh plugin --profile web add "file:$(pwd)"
```

- Run `pnpm run check` (or `REQUIRE_DSH_HOST=1 pnpm run check` with a pinned DSH 0.3.0-rc.2 host) before opening a pull request.
