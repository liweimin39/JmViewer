# 修复断点续传任务「已完成但图片不全」

## 背景

用户反馈：断点续传的下载任务显示「已完成」，但漫画图片没有下载完全。

排查发现四处会共同造成该现象：

1. 章节接口返回空图片列表时直接 `continue`，任务继续走完成流程 → 章节被静默跳过。
2. 任务失败重试时，`finally` 立即重新调度，绕过了延迟退避 → 短时间重复请求接口，更容易触发限流/空数据。
3. 续传时从第 1 章重新请求全部章节接口，已下载章节也被重复请求，进一步放大接口压力。
4. 图片直接写目标文件，应用被杀/中断会留下 > 100 字节的半截文件；下次续传按「存在且 > 100 字节」跳过 → 永久损坏。

## 变更文件

- `src/utils/downloadManager.js`
- `src/utils/offlineStorage.js`
- `src/utils/offlineDB.js`
- `doc/DEVELOPMENT.md`

## 具体改动

### 1. 章节接口空数据不再静默跳过

- 新增 `_fetchChapterWithRetry()`：最多请求 3 次（间隔 1.5s），图片列表为空视为失败；全部失败抛出错误，任务进入失败/重试，而不是标记完成。

### 2. 续传跳过已完整章节

- `offlineDB.getChapterFiles(albumId, chapterId)`：读取该章节 SQLite 中记录的图片文件名。
- `_chapterFileState()`：结合记录与磁盘文件（存在且 > 100 字节）返回 `ok / missing / unknown`。
- `_runTask()` 遇到 `ok` 的章节直接跳过接口请求，计入已下载数量与进度；`missing` 则重新请求并补齐。

### 3. 完成前强制核对

- `_runTask()` 记录本次运行的每章期望文件名，下载结束后调用 `_verifyExpectedFiles()` 逐张检查磁盘；缺失则抛错重试，杜绝「假完成」。
- `init()` 后台执行 `verifyCompletedTasks()`：对已完成的旧任务校验章节文件，发现缺失则改为 `PAUSED`，提示「本地图片不完整，请点击继续补全」，用户点继续即可补齐。校验结果写入 `integrityChecked`，避免每次启动重复扫描。

### 4. 原子写入图片

- `offlineStorage.writeBase64Atomic()`：先写 `xxx.tmp`，成功后再删除目标并 `rename` 覆盖；不支持 rename 时回退直接写入并清理临时文件。
- `_downloadChapter()` 改用原子写入，避免中断产生半截文件被断点续传误判。

### 5. 修正重试调度

- `_runTask()` 增加 `retryScheduled` 标记：安排延迟重试后 `finally` 不再立即删除 running / `_pump()`，保证退避真正生效，也避免同一任务并发执行。

## 验证

- `npm run build` 通过（968 modules）。
- 断点续传场景：暂停后继续，已完整章节不再请求接口；缺失/半截图片会重新下载；完成后再次逐张核对。
- 旧数据：启动后后台校验，发现图片缺失的已完成任务会转为「已暂停」，点击继续自动补齐，完成后恢复「已完成」。
- Android / iOS 需重新打包后生效。
