# 2026-11-28 稳定性修复：接口容错与图片加载

## 背景

对比 `Jmcomic-webUI` 参考实现后，修复 JmViewer 中网络容错、图片重试与日志体量方面的回退问题。

## 变更文件

- `src/api/JmcomicApi.js`
- `src/components/chapter/ComicImageLoader.js`
- `src/components/general/LazyLoader.js`
- `src/components/latest/ComicCard.vue`
- `src/components/index/BannerCarousel.vue`
- `src/components/index/RecommendationsSection.vue`

## 具体改动

### 1. 接口层（JmcomicApi.js）

- 服务器列表地址抽为 `SERVER_LIST_URL`，拉取重试 5 次；结果按天缓存到 localStorage（`jmviewer.apiServers`），刷新失败退回旧缓存。
- 移除构造函数内的 `this.init()`，统一由 `main.js` 调用一次，消除并发重复初始化。
- 直连请求拆分为 `#directData`（外层重试）+ `#directOnce`（单次请求）：
  - 外层最多 3 次尝试，重试前刷新时间戳密钥、令牌与服务器列表，按 400ms × 次数退避。
  - 校验 `resp.ok`，非 2xx 抛出带 `status` 的错误；仅 5xx、401、403、429 重试，其余立即失败。
  - JSON 解析失败、缺少 `data` 字段视为可重试错误。
  - 服务器列表为空时先重新初始化，避免启动网络抖动导致必须重启应用。
- `retryFetch`：`count <= 0` 修正为 `count <= 1`，去掉会拼接 `servers[5]/undefined` 的多余请求；`AbortError` 原样抛出，不再被 `new Error(error)` 包装。
- 图源索引统一：新增 `#baseServerIndex()` / `#imageServerIndex(retryCount)`；封面、章节图、头像均使用设置中选中的图源，重试时依次顺延。
- `getCoverImageURL(id, retryCount = 0)`：不再固定 `id % 5`，切换图源立即生效。
- `getChapterImageURL(id, pathName, retryCount = 0)`：支持按重试次数轮换图源。
- `getPromotionContent`：删除整包 `console.log(data)`；推广缓存读取与写入增加异常兜底。

### 2. 阅读器图片加载（ComicImageLoader.js）

- 新增 `pendingContainers`：队列满载时暂存容器，`#finalizeLoad` 释放名额后由 `#drainPending()` 自动补位，修复快速滚动时图片可能永久空白。
- 直链模式失败按图源重试，最多 6 个图源，全失败展示错误块；超时后清理回调避免重复触发。
- Blob 模式在取图失败（网络/HTTP/CORS）时同样换源重试，`AbortError`（超时）不重试。
- `destroy()` 额外清理 `pendingContainers`。

### 3. 封面（LazyLoader.js 等）

- `LazyLoader.addCover` 接管封面失败处理：从 `data-id` 或封面地址解析漫画 ID，失败换图源重试最多 5 次，再落默认图。
- `ComicCard` 移除模板中的 `@error` 与 `onImgError`，避免抢先显示默认图；补充 `data-id`。
- `BannerCarousel`、`RecommendationsSection` 的封面节点补充 `data-id`。

## 验证

- `npm run build` 通过（Vite 构建无报错）。

## 未处理（需产品决策）

- Android 存储目录从 `Directory.ExternalStorage` 迁移到 `Directory.Documents`：涉及既有漫画/日志路径与数据迁移，暂未改动。
- SPA `createWebHistory` 在 Capacitor 内子路由刷新可能 404：改 hash 路由会影响所有 URL，暂未改动。
- 下载任务的逐图换源重试：当前依赖任务级重试与断点续传，未纳入本次改动。
