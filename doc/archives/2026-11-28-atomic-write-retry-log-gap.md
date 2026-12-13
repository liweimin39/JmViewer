# 2026-11-28 任务文件原子写、图片错误重试、日志精简、flex gap 兼容

## 背景

落实稳定性/兼容性优化第 4、5、8、9 项：

- 4）JSON 任务文件直接覆盖写，写入中途被杀进程会留下半截文件，导致任务列表丢失；
- 5）图片加载失败只显示文字，无法单张重试；启动链路异常没有兜底；
- 8）所有 console 日志全量落盘，大对象/超长堆栈会快速撑爆日志文件；
- 9）Android 9 WebView（Chrome 66~70）不支持 flex 的 `gap`，多处布局会没有间距。

## 变更文件

- `src/utils/offlineStorage.js`
- `src/components/chapter/ComicImageLoader.js`
- `src/styles/chapter.css`
- `src/utils/logger.js`
- `src/main.js`
- `src/styles/categories.css`、`search.css`、`latest.css`、`index.css`
- `src/styles/user.css`、`download.css`、`setting.css`、`offline.css`
- `src/components/setting/DisclaimerOverlay.vue`、`ApiProxySettings.vue`、`AboutView.vue`

## 具体改动

### 4. 任务 JSON 原子写与备份回退

- 新增内部 `writeTextAtomic(path, text)`：
  1. 先写 `download-tasks.json.tmp`；
  2. 把现有正式文件内容备份到 `download-tasks.json.bak`；
  3. 删除旧正式文件后 `Filesystem.rename` 覆盖；
  4. 任一步失败时清理 `.tmp` 并抛出，由上层 `_persistTasks` 的 try/catch 记录告警。
- `saveTasks` 改用原子写；仍由 downloadManager 的内存 + 防抖负责调用频率。
- `loadTasks` 解析失败/文件缺失时读取 `.bak` 恢复，并输出一次 `console.warn`；两者都不可用才返回 `[]`。
- 仅影响 SQLite 不可用时的 JSON 回退路径，SQLite 主路径不变。

### 5. 图片错误态可重试 + 启动兜底

- `ComicImageLoader.#handleLoadError` 改为「加载失败」文案 + 「重试」按钮，错误信息放在 `title` 上便于排查。
- 新增 `#retryLoad(container)`：
  - 已销毁或容器已脱离 DOM 时直接返回；
  - 将失败块此前计入的 `loadedCount` 回退 1，避免重试成功后进度虚高；
  - 清除 `loadingMap` 状态、重置 `dataset.loaded`、清空错误块，重新交给 `IntersectionObserver` 加载。
- 新增 `_destroyed` 标记，`destroy()` 时置位，防止卸载后点击重试再触发加载。
- `main.js` 给 `bootstrap()` 增加 `.catch` 记录启动失败。
  - 说明：`logger` 在模块加载时已通过 `logger.patch()` 注册全局 `error` / `unhandledrejection`，因此不再重复监听，避免同一条异常写两遍。

### 8. 日志分级与截断

- 新增常量：单条日志上限 4KB；序列化限深 3 层、字符串 512 字符、数组 30 项、对象 30 字段。
- `_log` 对拼接后的消息做长度截断（追加 `…(已截断)`）。
- 新增 `_serialize`：循环引用输出 `[循环引用]`，超深层级输出 `[Array]` / `[Object]`，避免大对象拖慢日志与撑大文件。
- 新增 `_shouldPersist`：生产环境 `debug` 级别不落盘（内存中仍保留，日志面板可见），`info/warn/error` 与开发环境保持不变。
- `_flushSave` 先过滤再写；过滤后为空时仅推进 `_lastSavedIndex`，不产生空写入。

### 9. flex gap 兼容回退（已回退）

> 2026-11-28 追加：改动后实测布局异常，已整体撤回（main.js 探测 + 各样式表回退规则 + 三个组件样式），后续需重新设计再实施。以下为当时方案记录。

- 关键列表容器 `.comics-cr`（分类 / 搜索 / 最新 / 用户收藏）在旧内核下改为 `display: grid` + `grid-gap`（Chrome 57+ 支持 grid gap），并保留 `justify-content: space-around` 与 722px / 460px 断点。
- 其余 flex 行/列容器用子元素 `margin` 补齐间距：横向 `> * + * { margin-left }`，纵向 `margin-top`，自动换行容器用 `margin-right + margin-bottom`。
- 兼容开关：`main.js` 新增一次性布局探测 `markFlexGapSupport()`——创建带 `gap: 1px` 的纵向 flex 容器测量高度，不支持时给 `<html>` 挂 `.no-flex-gap`。
  - 未采用 `@supports not (gap: 1px)`：Chrome 66 起 `gap` 属性已对 grid 生效，`@supports` 无法区分 flex gap，探测会误判为「支持」。
  - 这是一次性能力检测，不是布局 polyfill；现代浏览器不会加载任何回退规则，样式零影响。

## 验证

- `npm run build` 通过（Vite 964 modules，1.21s）。
- 未做真机验证，建议重点回归：
  - 下载任务运行中强杀 App，重启后任务列表不丢失（必要时从 `.bak` 恢复）；
  - 断网进入章节，单张图片显示「重试」按钮，点击后仅该图重新加载且进度不重复计数；
  - 设置页打开日志，确认 debug 日志仍可见、日志文件体积增速下降。
