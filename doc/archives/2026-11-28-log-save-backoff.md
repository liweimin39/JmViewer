# 2026-11-28 日志落盘失败指数退避

## 背景

`logger._flushSave` 失败时只输出一条 warn，等下一次日志触发（约 3s 防抖）再次尝试。存储空间不足或权限异常时会持续反复写盘，既无意义又可能加剧错误循环。

## 变更文件

- `src/utils/logger.js`

## 具体改动

- 新增常量 `MAX_SAVE_BACKOFF_MS = 60s`。
- 构造函数新增 `_saveFailCount`、`_saveBlockedUntil`、`_saveRetryTimer` 三个状态。
- `_flushSave` 开始时若当前时间早于 `_saveBlockedUntil` 直接返回，避免退避期间被日志防抖反复唤醒。
- 写入失败时：
  - 失败计数 +1；
  - 按 `3s × 2^(n-1)` 计算退避，上限 60s；
  - 设置阻塞时间并用 `setTimeout` 安排一次重试（重试前清掉旧定时器）；
  - 通过原始 console 输出告警，不写入 logger 自身，避免告警再次触发落盘。
- 写入成功或 `clear()` 时重置失败计数与阻塞时间。
- 退避期间新日志仍进入内存（最多 500 条），到期重试时统一补写。

## 验证

- `npm run build` 通过（Vite 964 modules，1.23s）。
- 建议真机验证：填满存储或临时移除写权限，确认告警间隔按 3s→6s→12s 递增、恢复后一次补写成功且间隔恢复正常。
