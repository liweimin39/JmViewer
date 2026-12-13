# 2026-11-28 新增「深橙」主题

## 背景

原项目 `Jmcomic-webUI` 提供 `deep-orange-theme`（暗色深橙）配色，JmViewer 此前只移植到「橙色」为止，缺少该主题。本次补齐，保持取值与原项目一致，并补充新页面所需的扩展变量。

## 变更文件

- `src/styles/theme.css`
- `src/components/general/Setting.js`
- `src/views/SettingView.vue`

## 具体改动

- `theme.css` 新增 `.deep-orange-theme` 变量块：
  - 前 49 个变量完全照搬原项目 `basic.css` 的 `.deep-orange-theme`；
  - 追加 12 个扩展变量（surface / accent-wash / text-body / placeholder / border-soft / danger / success 等），按暗色深橙基调补齐，供下载、用户、历史、设置等新页面使用；
  - 加 `color-scheme: dark`，让原生表单控件与滚动条跟随暗色。
- `Setting.js`：`THEME_VALUES` 追加 `deep-orange`，`applyTheme` 会自动挂载 `deep-orange-theme` 并同步 `theme-color`。
- `SettingView.vue`：主题列表新增「深橙」选项，色卡取 `#3a1c10`（与原项目 setting.css 的 `[data-value="deep-orange"]` 一致）。
- `theme.css` 顶部注释同步主题清单。

## 验证

- `npm run build` 通过（Vite 964 modules，1.17s）。
- 建议手动回归：设置页选择「深橙」后，首页、分类、搜索、详情、下载、用户、设置页背景与文字对比度正常；状态栏主题色为暗色；切回其他主题无残留。
