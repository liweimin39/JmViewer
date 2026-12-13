# 2026-12-12 修复阅读页「重试」按钮被「加载失败」遮挡

## 背景

漫画图片加载失败时，错误块里的「加载失败」文字浮在容器中央并压住「重试」按钮，导致无法点击重试，
部分分辨率下更明显。

## 变更文件

- `src/components/chapter/ComicImageLoader.js`
- `src/styles/chapter.css`

## 具体改动

1. `ComicImageLoader.#handleLoadError`：错误文字节点由 `span` 改为 `div.reader-error-text`。
   原因是 `chapter.css` 中的 `.comic-img span` 会给任意 span 加上绝对定位
   （`top: calc(50% - 20px)`、`height: 40px`、`font-size: 30px`），使文字浮到容器中央盖住按钮。
2. `chapter.css`：删除已无使用者的 `.comic-img span` 规则，避免同类问题再次出现。

## 验证

- `npm run build` 通过。
- 错误块改为常规文档流：文字在上、按钮在下，按钮可正常点击并触发重试。
