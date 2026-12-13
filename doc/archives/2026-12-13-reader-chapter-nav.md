# 2026-12-13 阅读页新增章节导航与全屏连续阅读

## 背景

阅读页缺少上/下一章与返回顶部入口，只能回到章节列表切换；
且切换章节时页面会卸载内容导致全屏阅读退出，连续阅读被打断。

## 变更文件

- `src/components/chapter/ComicContent.vue`
- `src/views/ChapterView.vue`
- `src/views/OfflineChapterView.vue`
- `src/styles/chapter.css`

## 具体改动

1. 章节导航数据：由 `chapter.series` 取当前章节的相邻项，提供 `prevChapter` / `nextChapter`；
   路由前缀由新增 prop `routePrefix` 决定（在线默认 `/chapter/`，离线传 `/offline/chapter/`）。
2. 全屏阅读底栏左侧新增「上一章 / 返回顶部 / 下一章」：无相邻章节置灰禁用；
   「返回顶部」纵向模式滚容器到第一张图、横向模式回到第 1 页，并同步进度条。
3. 普通阅读模式在图片列表末尾新增导航：卡片式底栏、文字链接 + 方向箭头，左中右分布；
   文字使用标题级对比度，`返回顶部` 滚动页面回到第一张图；样式全部走主题变量，≤600px 适配。
4. 全屏连续阅读：
   - `teardown(keepReader)` 在章节切换时保留全屏状态、Esc 监听与滚动锁定；
   - 章节 watch 重建加载器后重置滚动位置，图片节点 `key` 改为 `章节id-序号`，避免旧图残留；
   - 两个阅读页加载期间不再清空 `album` / `chapter`，仅首次进入显示全屏 loading；
   - `switching` 属性驱动全屏中的半透明「加载中…」提示（`pointer-events: none`）。

## 验证

- `npm run build` 通过。
- 全屏与普通模式三按钮均可用，首/末章对应按钮置灰。
- 全屏中切换章节不再退出阅读，新章节从第一张图开始；离线页切换留在离线路由。
