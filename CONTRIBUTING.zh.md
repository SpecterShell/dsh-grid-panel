# 参与开发

[English](<CONTRIBUTING.md>)

报告问题时，请附上插件版本、DSH 版本、浏览器、复现步骤和相关配置。涉及布局的问题最好附上截图。分享日志前先删掉私人会话内容和凭据。安全漏洞请按[安全政策](<SECURITY.zh.md>)报告。

较大的改动请先开 issue 讨论预期行为。每个 pull request 尽量只解决一件事，并写清验证方式。

## 开发

使用 [package.json](<package.json>) 允许的 Node.js 版本以及与 CI 一致的 pnpm 12.18.0。先运行 `pnpm install --frozen-lockfile` 安装依赖，提交 pull request 前执行 `pnpm run check` 完成类型检查、构建和测试。CI 会在 Linux 上测试 Node.js 22 和 24、校验打包归档，并在 Linux 和 Windows 的实际 DSH 0.3.0-rc.4 环境中完成验证。

宿主入口是 [src/host.ts](<src/host.ts>)（构建到 `lib/index.js`），浏览器入口是 [src/client.ts](<src/client.ts>)（构建到 `lib/client.js`，包含 [src/index.ts](<src/index.ts>)、[src/settings.ts](<src/settings.ts>) 和 [src/ui-primitives.ts](<src/ui-primitives.ts>)）。请修改源文件后重新构建，不要直接编辑 `lib/` 下的产物。

## 布局与翻译

宿主的 CSS-module 类名在构建时生成，定位面板导航要依据 DOM 结构、无障碍属性和几何位置。网格样式只应用于展开的全局侧边栏，收起后的 56 px 图标栏保留宿主原有布局。`lib/client.js` 保持与 DSH 内部客户端 UI 包解耦，运行时只依赖 `react`。

修改布局后，请实测展开和收起状态、窄视口、活动面板与固定面板、角标叠层、`ds-bot` 设置页侧边栏，以及键盘导航和焦点样式，并附上截图和测试用的 DSH 版本。单元测试跑通后，仍要在运行中的 DSH 里看实际显示效果。

按 [README 的安装说明](<README.zh.md#安装>) 通过 `dsh plugin` 管理本地安装，不要手动改 profile 的包配置。

行为有变化时，请同步更新中、英、德三语 README 以及中英文贡献指南。语言词典在 `locale/` 目录，新增的键要补齐到每种语言并重新构建，浏览器产物会直接打包这些词典。

## 发布产物

推送 `v*` 标签或手动触发[发布工作流](<.github/workflows/release.yml>)时，工作流会复用 [CI](<.github/workflows/ci.yml>)，把校验过的打包归档上传为 GitHub Actions 产物（保留 14 天），生成构建来源证明，并将归档、Sigstore 包和 DSSE 信封附到 GitHub release 供离线验证。标签名必须与 `package.json` 的版本严格一致，例如版本 `0.4.0` 对应 `v0.4.0`。推送标签时，若 npmjs.com 上已将包关联到本仓库和该工作流，工作流还会通过可信发布（OIDC）连同来源证明一起发布到 npm。手动运行只做校验和证明，不会发布。打标签前先更新版本号和 `CHANGELOG.md` 并确认 CI 全绿。
