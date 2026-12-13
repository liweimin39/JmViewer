# 修复 OS-PLUG-FILE-0010「Directory already exists」

## 背景

用户日志出现：

```
{"message":"Directory at '/storage/emulated/0/JmViewer/Tmp/logs/' already exists, cannot be overwritten.","code":"OS-PLUG-FILE-0010"}
```

Capacitor 8 的 Filesystem 改用 IONFILE 实现后，对已存在的目录执行 `mkdir` 会拒绝并返回 `OS-PLUG-FILE-0010`；而应用在启动和写日志前都会「确保目录存在」，导致重复报错并进入日志。

## 变更文件

- `src/utils/offlineStorage.js`
- `src/utils/logger.js`

## 具体改动

1. `mkdirSafe()` 先 `stat` 判断目录是否已存在，存在直接返回；不存在才 `mkdir`，并忽略并发创建导致的已存在错误。所有 `ensureDir`（含日志目录、漫画目录、临时目录）都复用该函数。
2. `writeFileInternal()` 不再向 `writeFile` 传 `recursive: true`：父目录已由 `mkdirSafe` 创建，避免 Capacitor 8 内部再次创建父目录触发 0010。
3. `logger.init()` / `logger._flushSave()` 的建目录改为调用 `offlineStorage.ensureDir()`，删除重复的 `Filesystem.mkdir`。
4. 日志落盘失败、加载失败只记录 `e.message`，不再序列化整个插件错误对象，避免日志里出现大段 JSON。

## 验证

- `npm run build` 通过（968 modules）。
- 目录已存在时不再调用 `mkdir`，从源头消除 `OS-PLUG-FILE-0010`。
- 写文件仍会先确保父目录存在，不影响下载、缓存、日志写入。
- 需重新打包 Android 应用后生效。
