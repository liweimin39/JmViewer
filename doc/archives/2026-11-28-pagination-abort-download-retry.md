# 2026-11-28 分页请求取消、接口 signal 透传、下载逐图重试

## 背景

落实稳定性优化第 1~3 项：解决分页失败后页码被跳过、请求无法取消、下载单图失败导致整章/整任务重试的问题。

## 变更文件

- `src/components/general/InfinityScrollContainer.js`
- `src/views/LatestView.vue`
- `src/views/SearchView.vue`
- `src/views/CategoriesView.vue`
- `src/api/JmcomicApi.js`
- `src/utils/downloadManager.js`

## 具体改动

### 1. 分页容器与列表页

- `InfinityScrollContainer` 改为 async/await 语义：
  - 只有 `loadContent` 成功后才提交 `pageIndex`，失败页不再被跳过；
  - 捕获 `AbortError` 时不记为失败；
  - 新增 `lastError`，失败后不再随滚动自动重试，等待用户点击重试；
  - 新增 `loadFirst()`：中止在途请求、重置页码后加载第一页；
  - 新增 `retry()`：强制重试当前失败页；
  - `destroy()` 会 abort 在途请求并移除滚动监听；
  - 兼容 `loadContent` 返回非 Promise 的实现。
- `LatestView` / `SearchView` / `CategoriesView`：
  - 首屏改用 `loadFirst()`，去掉 `pageIndex = 1` + 手动 `loadContent(1)`；
  - `loadContent(page, signal)` 透传取消信号；
  - 请求失败展示错误文案与「重试」按钮，取消请求不展示错误；
  - `SearchView` 切换搜索词、`CategoriesView` 切换分类/排序时通过 `loadFirst()` 自动取消旧请求。

### 2. JmcomicApi 取消信号

- `#directData(pathBuilder, signal)`、`#directOnce(pathBuilder, count, signal)` 支持外部 `AbortSignal`，重试前检查是否已取消。
- `#proxyRequest` / `#proxyRequestOnce` 合并外部取消信号与内部 20s 超时；外部主动取消抛 `AbortError` 且不重试，内部超时仍按网络错误重试一次。
- 代理响应体解析阶段同样检查取消状态，避免取消后被误判为解析失败。
- 新增可选 `signal` 参数：`getLatestContent`、`getSearchResults`、`getComicAlbum`、`getComicChapter`、`getCategoriesFilter`。

### 3. 下载逐图超时与换源

- 新增 `IMAGE_TIMEOUT_MS = 20000`、`IMAGE_ATTEMPTS = 3`。
- 新增 `_fetchChapterImage(task, chapterId, originalName)`：
  - 单次请求 20s 超时；
  - 网络错误、超时、5xx、403 时按 `retryCount` 换图源重试，最多 3 次；
  - 404 等不可恢复状态直接失败；
  - 每次尝试前检查任务状态，暂停/取消优先抛出对应信号；
  - 重试成功后恢复章节进度文案。
- 新增 `imageAborts: Map<taskId, AbortController>`，`pause` / `cancel` / `remove` 会立即中断在途图片请求，不再等待请求自然结束。
- 任务级重试与断点续传逻辑保持不变。

## 验证

- `npm run build` 通过。
- 未做真机/弱网实测，建议验证：
  - 弱网下快速切换搜索词，确认旧结果不会覆盖新结果；
  - 断网加载最新/分类列表，失败后点击「重试」只重试当前页；
  - 下载中暂停/取消，确认在途请求立即终止、状态正确；
  - 单张图片 403 时任务能换源继续，而不是整章重来。

## 备注

- 仓库 `.gitignore` 已忽略 `doc/archives`，本目录仅作本地变更记录。
