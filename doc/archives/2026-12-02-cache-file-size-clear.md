# 设置页「缓存文件」占用与清理

## 背景

设置页原「临时文件」项只统计 `Tmp/` 目录（Android 另含原图缓存），文案为「清理临时文件」。用户希望改名为「缓存文件」，并让大小统计与清理同时覆盖网页缓存图片和临时文件。

## 变更文件

- `src/views/SettingView.vue`
- `src/utils/offlineStorage.js`
- `android/app/src/main/java/com/liweimin/jmviewer/StoragePermissionPlugin.java`

## 具体改动

### 1. 文案与统计合并

- 选项标签「临时文件：」改为「缓存文件：」，按钮「清理临时文件」改为「清理缓存文件」，说明文字改为「包含临时文件与网页缓存的图片」。
- `refreshCacheSize()` 并行调用 `getTmpSize()` 与 `getWebCacheSize()`，展示两者之和；清理完成后重新计算。
- 变量重命名：`tmpSize/tmpSizeReady/tmpSizeText/refreshTmpSize/handleClearTmp` → `cacheSize/cacheSizeReady/cacheSizeText/refreshCacheSize/handleClearCache`。

### 2. 网页缓存大小（原生）

- Android：`StoragePermissionPlugin` 新增 `getWebCacheSize`，递归统计 `getCacheDir()` 与 `dataDir/app_webview` 的字节数，返回 `{ bytes }`。
- iOS：`SceneDelegate.swift` 内插件新增 `getWebCacheSize`，统计 `Library/Caches/WebKit/NetworkCache`、`com.apple.WebKit.Networking`、`com.apple.WebKit.WebContent` 三个目录，加上 `URLCache.shared.currentDiskUsage`；目录不存在或文件不可读时跳过。
- `offlineStorage.getWebCacheSize()`：Android / iOS 通过 `registerPlugin('StoragePermission')` 调用；Web 返回 0，调用失败也回退 0。

### 3. 清理

- 清理仍先 `clearTmp()` 删除临时文件/原图缓存，再 `clearImageCache()` 清理 WebView 缓存；提示语改为「缓存文件」相关措辞。

## 验证

- `npm run build` 通过（968 modules）。
- Android 原生方法需重新打包 APK、iOS 需用 Xcode 重新编译后才生效；未编译前调用失败会回退为 0，不影响临时文件统计与清理。
- Web 端缓存由浏览器管理，只能清理网页数据（清理结果会提示）。

## 补充（2026-12-05）：Android 缓存明细

- 设置页在说明文字中显示占用明细：「临时文件 A · 网页缓存 B」，便于确认网页缓存是否被统计。
- `getWebCacheSize()` 调用失败时写入 `console.warn`（会进入开发者日志），不再静默返回 0；常见原因是安装包未包含新增的原生方法。
- Android 统计范围：`getCacheDir()`（Chromium HTTP 缓存所在的应用缓存目录）+ `dataDir/app_webview`（WebView 配置/缓存目录）。
- 若重新打包后「网页缓存」仍为 0：说明 WebView 未把图片落盘（图源返回 `no-store`/`no-cache` 等响应头，或缓存被系统/WebView 清理），此时清理网页缓存不会释放额外空间，属正常现象。
