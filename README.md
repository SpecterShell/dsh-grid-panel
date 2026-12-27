# @spectershell/dsh-grid-panel

[简体中文](<README.zh.md>) · [Deutsch](<README.de.md>)

A DeepSeek Harness plugin that arranges global sidebar panel launchers into a responsive grid.

![Expanded sidebar with logo row in English](<docs/images/sidebar-expanded.en.png>)

## Install

Requires Node.js 22.23.0 or later, pnpm, and DSH `>=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0`.

```bash
dsh plugin --profile web add @spectershell/dsh-grid-panel
```

Replace `web` with the profile name that serves your Web UI if yours differs. Refresh the browser page after installation.

## Configuration

Open the plugin detail page in the Plugins panel to configure the grid layout. Saved changes apply live on DSH 0.3.0-rc.1 and later, and take effect on the next page reload on DSH 0.2.x.

- `minTileSize` (default `76`): minimum tile width in pixels, from 48 to 160.
- `compactTileSize` (default `68`): minimum tile width when the viewport is 720 px wide or narrower.
- `gap` (default `4`): space between tiles in pixels, from 0 to 16.
- `labelAlign` (default `middle`): vertical label placement below the icon. `middle` centers labels in the available vertical space; `top` aligns their first lines.

## Development

Run `pnpm install` once, then run `pnpm run check` to typecheck, build, and test the plugin. Verify layout changes in a live DSH host before releasing.

## License

[MIT](<LICENSE>)
