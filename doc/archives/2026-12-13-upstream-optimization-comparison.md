# 2026-12-13 与上游 Jmcomic-webUI 的优化对比及差距补齐

## 背景

以 `Jmcomic-webUI`（原生 HTML/CSS/JS 多页应用）为基线，从「性能优化」「前端 / 客户端优化」「可靠性与稳定性优化」三个维度对比当前 Vue + Vite + Capacitor 实现，找出上游仍有、本项目缺失的优化点并补齐。

结论：本项目在离线能力、任务可靠性、构建架构上明显领先；上游值得保留的优化点为 3 项，已全部回补。

## 对比摘要

### 性能

- 页面形态：上游多页整页重载、源码不打包不压缩；本项目 SPA + 路由级代码分割 + Vite 压缩与 tree-shaking。
- 图片加载：双方都是 IntersectionObserver + 并发队列；本项目队列分活跃 / 待加载并在空位时自动补位，并发数按设备与时段自适应（2~10），上游固定 10 且 pending 超限直接丢弃。
- 失败重试：上游重试 5 次但始终同一 URL；本项目重试时轮换图源。
- 内存：本项目额外提供 Blob 加载模式并在销毁时统一 revoke objectURL。
- 布局稳定性：上游用 ResizeObserver 记录图片高度做高度过渡；本项目原先只有 `min-height` 占位（已补齐，见下）。
- 列表分页：本项目在请求成功后才提交页码、失败保留页码并提供重试、支持 AbortSignal；上游页码先自增、失败回滚。
- 服务器检索：上游有全图源并行测速 + 手动切换；本项目原先只有自动轮换（已补齐，见下）。

### 前端 / 客户端

- 上游仅浏览器 + localStorage；本项目为 Web + Capacitor，具备离线库（SQLite + 磁盘）、独立离线阅读页（零网络请求）、四层存储分层。
- 阅读器：本项目支持章节连续阅读、底栏章节导航；主题为 CSS 变量驱动并支持自定义主题。
- 原生能力：图标切换、缓存清理、iOS 缓存体积统计、退出应用等。

### 可靠性与稳定性

- 接口：双方均为 3 次重试；本项目每轮重试前刷新时间戳密钥 + token + 服务器列表，覆盖 HTTP / JSON / 解密失败，服务器列表按天缓存且失败回退旧缓存，解密兼容原文与非常规 `data` 类型。
- 全局异常：上游无；本项目由 logger 接管 `error` / `unhandledrejection`，日志有截断、深度限制与写失败退避。
- 下载：上游为内存态、可取消、无持久化与断点续传；本项目用 SQLite 持久化（失败回退 JSON），支持暂停 / 继续、在途请求即时中断、单图 20s 超时、多图源重试、原子写、完成后逐张完整性校验、启动后台校验（缺失自动转暂停）、已下载章节双校验跳过。
- 空图集章节：上游重试 6 次；本项目原为 3 次（已补齐，见下）。

## 本次补齐的三项

### 1. 图片加载高度占位过渡

- 变更文件：`src/components/chapter/ComicImageLoader.js`
- 新增 `#animateHeight()`：图片加载完成、插入容器后，按 `naturalWidth / naturalHeight` 与容器宽度算出目标高度并设为内联 `height`，借助 `.comic-img` 已有 `transition: height 0.3s ease` 平滑展开；`transitionend` 后清除内联高度交还自适应，并设 400ms 兜底（高度无变化时不会触发 transitionend）。
- 覆盖全部加载路径：在线直链、canvas 解密结果、解密失败降级原图、Blob 渲染、离线本地文件。

### 2. 空图集章节重试对齐上游

- 变更文件：`src/utils/downloadManager.js`
- `CHAPTER_API_ATTEMPTS` 由 3 提升到 6，与上游 `RETRY_CHAPTER_COUNT` 一致，降低偶发空列表导致章节判失败的概率。

### 3. 图源快捷测速与自动切换

- 变更文件：
  - `src/components/general/ServerSpeedTester.js`（新增）
  - `src/components/general/SwitchServerBtn.vue`
  - `src/api/JmcomicApi.js`
  - `src/styles/basic.css`
- `ServerSpeedTester`：并行请求全部图源上的同一张测试图（`1479091 / 00001.webp`），用 `<img>` 而非 `fetch` 以绕开 CORS 干扰，单源 8s 超时并换空图放弃请求，URL 挂时间戳避免 CDN 缓存。
- `JmcomicApi.getChapterImageURLByServer()`：按指定图源拼图片地址，兼容代理模式的 `/media` 与 `s` 参数。
- 图源浮窗顶部新增「快捷测速」，逐源实时显示耗时（失败显示「失败」），自动切换到最快图源并写入 `using_imgserver_index`，封面与章节图片即时生效。
- 菜单高度 300→350px 适配测速行，样式全部使用主题变量。

## 验证

- `npm run build` 通过，零错误。
- 三项改动已提交并推送 `main`。
