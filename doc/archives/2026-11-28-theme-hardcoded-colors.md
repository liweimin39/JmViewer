# 2026-11-28 清理未跟随主题的硬编码颜色

## 背景

自定义主题通过 `<html>` 内联 `--theme-*` 变量全局生效，但部分样式仍写死了颜色，切换深色/自定义配色后这些位置保持原色（粉色阴影、浅灰悬停、灰色空状态、固定红字等）。

## 变更文件

- `src/styles/chapter.css`
- `src/styles/download.css`
- `src/views/SearchView.vue`
- `src/views/LatestView.vue`
- `src/views/CategoriesView.vue`
- `src/views/ChapterView.vue`
- `src/views/OfflineChapterView.vue`
- `src/views/Placeholder.vue`
- `src/components/user/AuthForms.vue`

## 具体改动

| 位置 | 原值 | 改为 |
|---|---|---|
| 移动端封面阴影（chapter.css） | `#ffa8c2` 固定粉色 | `var(--theme-shadow)` |
| 权限按钮悬停（download.css） | `#eee` | `var(--theme-accent-wash)` |
| 下载弹窗记录按钮悬停（download.css） | `#eee` | `var(--theme-accent-wash)` |
| 搜索页空状态（SearchView） | `#aaa` | `var(--theme-text-weak)` |
| 最新页空状态（LatestView） | `#aaa` | `var(--theme-text-weak)` |
| 分类页空状态（CategoriesView） | `#aaa` | `var(--theme-text-weak)` |
| 章节页错误提示（ChapterView） | `#d9534f` | `var(--theme-danger)` |
| 离线章节错误提示（OfflineChapterView） | `#d9534f` | `var(--theme-danger)` |
| 占位页文字（Placeholder） | `#888` | `var(--theme-text-muted)` |
| 登录/注册/找回密码状态文字（AuthForms，7 处） | `#d9534f` | `var(--theme-danger)` |

## 保留的固定颜色（有意为之）

- 阅读器浮层（章节内工具栏、设置面板、开关滑块）：固定在图片之上，需保持深色半透明底 + 白色图文，不随主题变化。
- 开发者日志面板：模拟终端配色（`#1e1e1e`/`#ddd` 等），刻意固定。
- Toast 成功/失败色（`#28a745`/`#dc3545`）：状态语义色，固定可保证辨识度。
- 图片上的 SVG 图标白色填充、各类 `rgba(0,0,0,x)` 阴影/遮罩：与主题无关的透明叠加层。

## 验证

- `npm run build` 通过（967 modules，1.38s）。
- 全局检索 `src/styles` 与 `.vue`，主题相关的硬编码前景/背景色已改为主题变量；剩余固定色均有上述明确用途。
