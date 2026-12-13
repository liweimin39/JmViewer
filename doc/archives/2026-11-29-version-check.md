# 2026-11-29 关于页新增版本检查

## 背景

应用没有更新检测入口，用户无法得知是否有新版本。约定方案：以 GitHub Releases 为版本源，检测到新版本后提示并打开下载页。

## 变更文件

- `src/utils/versionCheck.js`（新增）
- `src/components/setting/AboutView.vue`

## 具体改动

### versionCheck.js

- `compareVersions(a, b)`：忽略前缀 `v`，按 `.`/`-`/`+` 分段取整数比较，缺失段按 0 处理。
- `fetchLatestRelease()`：请求 `https://api.github.com/repos/liweimin39/JmViewer/releases/latest`，10 秒超时（AbortController），返回 `{ version, url, notes, publishedAt }`；非 2xx 抛出错误。
- `checkForUpdate(currentVersion)`：组合比较，返回 `{ hasUpdate, latestVersion, url, notes }`。

### AboutView.vue

- 版本仍取自 `App.getInfo().version`（原生），Web 端回退 `package.json`。
- 结构：标题下新增「版本检查」操作行（复用 `.option-action` 布局），左侧显示检查结果，右侧「检查更新」按钮，检查中禁用并显示「检查中…」。
- 进入页面时静默检查一次：有新版本时只显示「发现新版本 x.y.z」，失败仅写 console，不打扰用户。
- 手动点击：有新版本弹出对话框，展示「当前 → 最新」、Release 说明（`<pre>` 保留换行、可滚动），提供「稍后」与「前往下载」；已最新则提示「已是最新版本（x.y.z）」；失败提示「检查失败，请检查网络后重试」。
- 下载按钮使用 `<a target="_blank">` 打开 Release 页面，与页面既有外链方式一致，不新增权限或插件。
- 弹窗样式均使用主题变量（`--theme-surface`、`--theme-border`、`--theme-accent-main` 等），适配深色与自定义主题。

## 发版注意事项

- 版本号需同时更新 `package.json` 的 `version` 与 Android `versionName`（原生以 `versionName` 为准）。
- 版本检查读取 GitHub「latest release」（非预发布），发版时需创建 Release 并上传 APK 等附件；tag 建议保持 `vX.Y.Z`（代码会自动去掉 `v`）。
- 未认证调用 GitHub API 有频率限制（每 IP 每小时 60 次），正常手动/进页检查足够。

## 验证

- `npm run build` 通过（968 modules，1.29s）。
- 实测 API：当前最新 Release 为 `v1.0.2`，本地 `package.json` 为 `1.0.3`，检查结果为「已是最新版本」，不会误提示。
