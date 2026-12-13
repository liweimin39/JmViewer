# 2026-11-29 临时文件清理项显示占用大小

## 背景

设置页「临时文件」只有清理按钮，用户无法在清理前知道当前占用了多少空间。

## 变更文件

- `src/utils/offlineStorage.js`
- `src/views/SettingView.vue`
- `src/styles/setting.css`

## 具体改动

### offlineStorage.js

- 新增 `dirSize(path, directory)`：递归遍历目录，目录继续下钻，文件累加 `size`（缺失时回退 `stat`）。
- 新增 `getTmpSize()`：
  - 统计 `Tmp/` 下除 `logs/` 外的全部文件；
  - Android 额外累加 ExternalCache 中的原图缓存 `Tmp/ComicImages`（iOS/Web 该目录本身位于 `Tmp/` 内，不重复计算）。
- 两者加入导出对象。

### SettingView.vue

- 「临时文件」项标签后新增「占用 x」文字，首次挂载时异步计算，未算完显示「计算中…」。
- 新增本地 `formatSize`（B / KB / MB / GB）。
- 清理完成后自动重新计算并刷新显示。

### setting.css

- 新增 `.tmp-size`：14px、`--theme-text-weak`、不收缩，适配深色与自定义主题。

## 移动端布局优化（同日追加）

窄屏下「临时文件：/ 占用 0 B / 清理按钮」三项各自换行，按钮被挤到单独一行。

- 模板：临时文件与开发者日志两行改为 `option option-action`；标签与占用大小包进 `option-main` 纵向排列，按钮靠右。
- 样式：
  - `.option.option-action` 显式恢复 `flex-direction: row`、`flex-wrap: wrap`、居中与两端对齐（特异性 0,2,0，覆盖 ≤600px 时全局 `.option { flex-direction: column }`）；
  - `.option-action .option-main` 纵向排列标签与占用大小；
  - `.option-action .section-tip` 强制 `flex: 1 0 100%`，说明文字独立成行且上间距收紧至 4px；
  - ≤380px 时按钮内边距与字号降为 `7px 12px / 13px`，保证 320px 宽度下仍不换行。
- 文案：开发者日志按钮由「查看 / 导出日志」缩短为「查看 / 导出」，避免窄屏溢出。

### 二次修正

首版仅写了 `.option-action { justify-content: space-between }`，未改变排列方向；移动端真机仍纵向排列。原因是 `@media (max-width: 600px)` 中 `.option` 设了 `flex-direction: column; align-items: flex-start`，而媒体规则位于文件后部。改用更高特异性的 `.option.option-action` 恢复横向，问题解决。

## 验证

- `npm run build` 通过（967 modules，1.75s；布局调整后 1.28s）。
- 计算失败时回退显示 `0 B`，不影响清理按钮可用性。
- 按 ≤600px 样式（body 90%、option 字号 16px / 内边距 16px）估算：360px 宽下两行均保持单行，说明文字独立成行。

