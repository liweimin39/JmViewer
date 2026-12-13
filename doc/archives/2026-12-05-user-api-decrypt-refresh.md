# 修复账号接口「数据解密失败」

## 背景

日志出现：

```
获取追踪状态失败: Error: 数据解密失败
  at UserApi._requestOnce (UserApi.js:110)
  at async UserApi._requestWithRetry (UserApi.js:169)
  at async loadInitialStates (ActionButtons.vue:104)
```

账号接口（`UserApi`）的响应由服务端用 `tokenParam` 中的时间戳作为密钥加密。之前虽然增加了「解密失败 → 刷新密钥 → 重试」，但仍会失败，原因有两处：

1. 请求的 `options.headers` 在各接口方法里只构造一次，刷新 `jmApi.accessToken` 后重试仍在发送旧 `token/tokenParam`。服务端按旧时间戳加密响应，客户端却用新 `currentKey` 解密，必然再次失败。
2. 解密使用的是全局可变的 `jmApi.currentKey`。并发请求时，一个请求刷新密钥会让另一个已发出请求的解密密钥错位。
3. 另外，刷新后的 `continue` 会消耗循环次数：服务器列表只有 1 个时（`maxAttempts = 1`），刷新后根本没有再试一次的机会。

## 变更文件

- `src/api/UserApi.js`
- `src/api/JmcomicApi.js`
- `src/api/Crypto.js`

## 具体改动

1. `UserApi._freshRequest(options)`：每次尝试前用当前 `jmApi.accessToken` 重建 `token/tokenParam`，并从 `tokenParam` 中取出时间戳作为本次请求的解密密钥，保证「发什么令牌就用什么密钥解密」。
2. `UserApi._requestOnce(url, options, decryptKey)` / `_decryptData(cipherText, key)`：按本次请求的密钥解密，不再读取全局 `jmApi.currentKey`。
3. `UserApi._requestWithRetry` 改为 `while` 循环：
   - 每轮重新读取服务器列表并重新构造请求头；
   - 解密失败刷新密钥后 `continue`，**不消耗尝试次数**，保证只有 1 个服务器时也会用新令牌再试一次；
   - 其他错误才 `attempt++` 换域名。
4. `JmcomicApi.#directOnce`：同样在发起请求时固定本次的 `accessToken` 和对应解密密钥，避免并发刷新导致内容接口解密错位。
5. 最终定位到本次报错的直接原因：`/album_sertracking` 的 `data` 直接返回布尔值（`true`/`false`），并非密文。原逻辑 `if (json.data)` 在 `true` 时会把它送进 AES 解密并抛出「数据解密失败」，`false` 则被跳过，行为不一致。
   - `Crypto.decryptData`：非字符串（布尔、数字等）直接原样返回，不再尝试解密；
   - `UserApi._requestOnce`：判断改为 `json.data !== undefined && json.data !== null`，布尔 `false` 也能作为有效返回值；
   - `normalizeTrackingStatus` 已兼容 `true`/`false`，无需改动。

## 验证

- `npm run build` 通过（967 modules，1.40s）。
- 解密失败场景：首次失败 → 刷新时间戳密钥/令牌 → 用新令牌重试 → 解密成功。
- 只有 1 个可用服务器时，刷新后仍会执行一次重试，不再直接抛出。
- 并发请求：各请求使用自己发出时的密钥解密，不受其他请求刷新影响。
