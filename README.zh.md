# @spectershell/dsh-grid-panel

[English](<README.md>) · [Deutsch](<README.de.md>)

把 DeepSeek Harness 全局侧边栏的面板入口排成响应式网格的插件。

![中文界面下展开的侧边栏与徽标行](<docs/images/sidebar-expanded.png>)

## 安装

需要 Node.js 22.23.0 及以上、pnpm，以及 DSH `>=0.2.1-rc.5 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-alpha.3 <0.5.0-0`。

```bash
dsh plugin --profile web add @spectershell/dsh-grid-panel
```

如果提供 Web 界面的配置环境不叫 `web`，把命令里的名称替换成实际使用的环境名。安装完成后刷新页面即可生效。

## 配置

安装后在插件面板打开本插件的详情页即可调整布局。DSH 0.3.0-rc.1 及以上版本保存后立即生效，DSH 0.2.x 会在下次刷新页面时生效。

- `minTileSize`（默认 `76`）：最小单元宽度，范围 48 到 160 px。
- `compactTileSize`（默认 `68`）：视口宽度不超过 720 px 时的最小单元宽度。
- `gap`（默认 `4`）：单元间距，范围 0 到 16 px。
- `labelAlign`（默认 `middle`）：标签在图标下方的垂直对齐方式。`middle` 让标签居中显示，各单元的文字中线对齐；`top` 保持首行对齐。

## 开发

先执行一次 `pnpm install`，之后运行 `pnpm run check` 完成类型检查、构建和测试。涉及布局的改动，还需要在运行中的 DSH 宿主里实测。

## 许可证

[MIT](<LICENSE>)
