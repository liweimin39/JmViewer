# 2026-12-12 原生 alert/confirm 统一替换为应用内弹窗与 Toast

## 背景

项目里多处使用原生 `alert` / `confirm`，在 Capacitor WebView 中样式跟随系统、无法适配主题，移动端体验不一致。

## 变更文件

新增：
- `src/utils/feedback.js`
- `src/components/general/FeedbackHost.vue`

修改：
- `src/App.vue`（挂载 FeedbackHost）
- `src/views/SettingView.vue`
- `src/views/DownloadDetailView.vue`
- `src/views/OfflineView.vue`
- `src/views/DownloadsView.vue`
- `src/components/download/ChapterSelector.vue`
- `src/components/setting/LogsPanel.vue`
- `src/components/setting/DisclaimerOverlay.vue`
- `src/components/setting/ApiProxySettings.vue`
- `src/components/user/LocalProfile.vue`
- `src/components/user/LocalUserManager.vue`
- `src/components/user/NotificationList.vue`
- `src/components/user/UserProfile.vue`

## 具体改动

1. `feedback.js` 提供全局状态与 API：
   - `toast(message, type, duration)`：`info / success / error`，支持换行，默认 2.4s 自动关闭，点击可提前关闭。
   - `confirmDialog(options|string)`：返回 `Promise<boolean>`，支持标题、内容、按钮文案、危险色。
2. `FeedbackHost.vue` 用 `Teleport` 渲染到 body：底部居中 Toast 队列（带过渡动画）与居中确认弹窗，全部使用主题变量。
3. `App.vue` 在根节点挂载 `<FeedbackHost />`。
4. 12 个文件中的原生调用全部替换：
   - 删除类确认框改为 `await confirmDialog(...)`，所在函数按需改为 `async`。
   - 提示类 `alert` 改为 `toast(..., 'error' | 'success')`。
   - `DownloadsView` 的 `window.confirm` 一并替换。

## 验证

- `npm run build` 通过。
- 全项目检索 `alert(` / `confirm(` / `prompt(` 已无原生调用。
- 确认框未确认时不执行删除；Toast 不阻塞操作。

## 补充：现有组件内 Toast 样式修复

背景：`LocalDataSettings`（user / setting 两份）、`LogsPanel`、`ActionButtons`、`ApiProxySettings` 各自实现了一套 Toast，使用内联样式与硬编码颜色（`#dc3545` / `#28a745`），与主题不一致。

改动：
- `src/styles/basic.css` 新增全局 `.inline-toast` 样式，使用主题变量（背景 `--theme-menu-bg`、文字 `--theme-text-option`、成功 `--theme-accent-main`、失败 `--theme-danger`），并加入 0.18s 进场动画；样式与全局 Toast 保持一致。
- 五个组件删除内联 style 对象，改为 `class="inline-toast" :class="`is-${toast.type}`"`。
- 仅修样式，未合并各自的 Toast 逻辑。

验证：`npm run build` 通过，无残留硬编码颜色。
