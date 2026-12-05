import { jmApi } from './JmcomicApi.js'
import { crypto } from './Crypto.js'

// 单次请求超时（毫秒），超时会自动换域名重试
const REQUEST_TIMEOUT = 15000
// 每次重试之间的等待（毫秒）
const RETRY_DELAY = 300

class UserApi {
  // 构建请求头，可选携带 Authorization
  _getHeaders(includeAuth = false) {
    const headers = {
      'Content-Type': 'application/x-www-form-urlencoded',
      token: jmApi.accessToken.token,
      tokenParam: jmApi.accessToken.tokenParam,
    }
    if (includeAuth) {
      const jwt = localStorage.getItem('jwttoken')
      if (jwt) headers['Authorization'] = `Bearer ${jwt}`
    }
    return headers
  }

  // 解密数据（key 必须与本次请求 tokenParam 中的时间戳一致）
  _decryptData(cipherText, key) {
    return crypto.decryptData(key ?? jmApi.currentKey, cipherText)
  }

  /**
   * 用当前令牌构造本次请求的请求头和对应的解密密钥
   * 服务端用 tokenParam 里的时间戳加密响应，因此请求头和解密密钥必须同时取值，
   * 否则其他请求刷新密钥后，本次请求会出现"发旧令牌、用新密钥解密"的错位
   */
  _freshRequest(options) {
    const accessToken = jmApi.accessToken || {}
    const headers = { ...(options.headers || {}) }
    headers.token = accessToken.token
    headers.tokenParam = accessToken.tokenParam

    const tokenParamKey = Number(String(accessToken.tokenParam || '').split(',')[0])
    const key =
      Number.isFinite(tokenParamKey) && tokenParamKey > 0 ? tokenParamKey : jmApi.currentKey

    return { options: { ...options, headers }, key }
  }

  /**
   * 判断一个错误是否值得"换域名重试"
   * - 业务错误（参数错误、密码错误、权限不足）→ 不重试
   * - 网络错误、超时、服务器 5xx → 重试
   */
  _shouldRetry(error) {
    if (!error) return true
    if (error.__businessError) return false
    if (error.name === 'AbortError') return false
    return true
  }

  /**
   * 单次请求（一个域名一次）
   * 内部处理：超时、JSON 解析、解密、错误分类
   */
  async _requestOnce(url, options = {}, decryptKey) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

    // 如果外部传了 signal（主动取消），优先用外部的
    const finalOptions = {
      ...options,
      signal: options.signal || controller.signal,
    }

    let resp
    try {
      resp = await fetch(url, finalOptions)
    } catch (e) {
      clearTimeout(timer)
      // 外部主动取消，直接抛
      if (e.name === 'AbortError' && options.signal?.aborted) {
        throw e
      }
      // 超时或网络错误
      const err = new Error(e.name === 'AbortError' ? '请求超时' : '网络错误')
      err.__networkError = true
      throw err
    }
    clearTimeout(timer)

    const text = await resp.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      // 非 JSON 响应（可能是 WAF 拦截页 / 404 HTML）
      const err = new Error(`请求失败 (${resp.status})`)
      // 400-499 里除了 404，其他都当业务错误；404 可能是这个域名路由不对，换域名重试
      if (resp.status >= 400 && resp.status < 500 && resp.status !== 404) {
        err.__businessError = true
      }
      throw err
    }

    // 检查 errorMsg（业务错误）
    if (json.errorMsg && json.errorMsg.trim() !== '') {
      const msg = Array.isArray(json.errorMsg) ? json.errorMsg.join('; ') : json.errorMsg
      const err = new Error(msg)
      err.__businessError = true
      throw err
    }

    if (!resp.ok) {
      const msg = json.msg || json.message || `HTTP ${resp.status}`
      const err = new Error(Array.isArray(msg) ? msg.join('; ') : msg)
      // 4xx 一般是业务错误；5xx 是服务器错误，可换域名重试
      if (resp.status >= 400 && resp.status < 500) {
        err.__businessError = true
      }
      throw err
    }

    // 有 data 字段 → 解密或直接使用
    // 注意：追踪状态等接口会直接返回布尔值（true/false），不能当作密文解密
    if (json.data !== undefined && json.data !== null) {
      let decrypted
      try {
        decrypted = this._decryptData(json.data, decryptKey)
      } catch (e) {
        // 时间戳密钥过期或与服务器不一致，交给上层刷新密钥后重试
        const err = new Error('数据解密失败')
        err.__decryptError = true
        err.cause = e
        throw err
      }
      // 接口返回原文提示文本时，由 code 表示业务结果
      if (typeof decrypted === 'string' && Number(json.code) >= 400) {
        const err = new Error(decrypted || `请求失败 (code ${json.code})`)
        err.__businessError = true
        throw err
      }
      if (decrypted && typeof decrypted === 'object') {
        if (decrypted.errorMsg && decrypted.errorMsg.trim() !== '') {
          const msg = Array.isArray(decrypted.errorMsg)
            ? decrypted.errorMsg.join('; ')
            : decrypted.errorMsg
          const err = new Error(msg)
          err.__businessError = true
          throw err
        }
        if (decrypted.msg && decrypted.msg.trim() !== '') {
          return decrypted
        }
      }
      return decrypted
    }

    return json
  }

  /**
   * 带重试的请求（遍历服务器，失败就换下一个域名）
   * @param {function|string} getUrl - (serverIndex) => url，或直接 url 字符串
   * @param {object} options - fetch options
   * @param {number} [retries] - 最大尝试次数，默认 = servers.length
   */
  async _requestWithRetry(getUrl, options = {}, retries) {
    if (typeof getUrl === 'string') {
      const url = getUrl
      getUrl = () => url
    }

    if (!jmApi.servers || jmApi.servers.length === 0) {
      throw new Error('没有可用的服务器')
    }

    // 默认尝试次数 = 服务器数量（每个试一次）
    const maxAttempts =
      typeof retries === 'number' && retries > 0 ? retries : jmApi.servers.length

    let lastError = null
    let refreshed = false
    let attempt = 0

    while (attempt < maxAttempts) {
      const servers = jmApi.servers || []
      if (servers.length === 0) {
        throw new Error('没有可用的服务器')
      }

      // 循环使用服务器列表（attempt 超过 servers.length 会绕回来）
      const url = getUrl(attempt % servers.length)

      // 每次请求都用当前令牌重新取请求头和密钥：刷新密钥后不能继续用旧令牌，
      // 否则服务端按旧时间戳加密响应、客户端用新密钥解密，仍然失败
      const { options: freshOptions, key } = this._freshRequest(options)

      try {
        return await this._requestOnce(url, freshOptions, key)
      } catch (error) {
        lastError = error

        // 打印失败请求的完整地址，便于直接用同样地址+请求头复测（不输出令牌）
        console.warn(
          '[UserApi] 请求失败:',
          freshOptions.method || 'GET',
          url,
          error?.message || error,
        )

        // 业务错误立即抛出，不浪费其他域名
        if (!this._shouldRetry(error)) {
          throw error
        }

        // 解密失败通常是时间戳密钥过期：刷新一次后立即重试，且不消耗尝试次数
        if (error.__decryptError && !refreshed) {
          refreshed = true
          await jmApi.refreshToken()
          continue
        }

        attempt++

        // 还有下一次尝试，短暂等待后换域名
        if (attempt < maxAttempts && RETRY_DELAY > 0) {
          await new Promise((r) => setTimeout(r, RETRY_DELAY))
        }
      }
    }

    throw lastError || new Error('所有服务器请求均失败')
  }

  // ==================== 用户 ====================

  // 用户注册
  async register(username, email, password, passwordConfirm, gender = '') {
    const body = new URLSearchParams({
      username,
      email,
      password,
      password_confirm: passwordConfirm,
      gender,
    })
    const options = {
      method: 'POST',
      headers: this._getHeaders(false),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/register`, options)
  }

  // 用户登录
  async login(username, password) {
    const body = new URLSearchParams({
      username,
      password,
      id_remember: 'on',
      login_remember: 'on',
      submit_login: '',
    })
    const options = {
      method: 'POST',
      headers: this._getHeaders(false),
      body: body.toString(),
    }
    const result = await this._requestWithRetry((i) => `https://${jmApi.servers[i]}/login`, options)

    if (result.jwttoken) {
      localStorage.setItem('jwttoken', result.jwttoken)
      localStorage.setItem('userInfo', JSON.stringify(result))
    }
    return result
  }

  // 用户登出
  async logout() {
    const jwt = localStorage.getItem('jwttoken')
    if (!jwt) return
    try {
      const options = {
        method: 'POST',
        headers: this._getHeaders(true),
        body: '',
      }
      await this._requestWithRetry((i) => `https://${jmApi.servers[i]}/logout`, options)
    } finally {
      localStorage.removeItem('jwttoken')
      localStorage.removeItem('userInfo')
    }
  }

  // 忘记密码
  async forgotPassword(email) {
    const body = new URLSearchParams({ email })
    const options = {
      method: 'POST',
      headers: this._getHeaders(false),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/forgot`, options)
  }

  // ==================== 收藏 ====================

  // 获取收藏列表
  async getFavoriteList(page = 1, folderId = '0', order = 'mr') {
    const options = {
      method: 'GET',
      headers: this._getHeaders(true),
    }
    return this._requestWithRetry(
      (i) => `https://${jmApi.servers[i]}/favorite?page=${page}&folder_id=${folderId}&o=${order}`,
      options,
    )
  }

  // 切换收藏（添加或取消）
  async toggleFavorite(albumId) {
    const body = new URLSearchParams({ aid: albumId })
    const options = {
      method: 'POST',
      headers: this._getHeaders(true),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/favorite`, options)
  }

  // ==================== 追踪 ====================

  // 获取连载追踪列表
  async getTrackingList(page = 1) {
    const body = new URLSearchParams({ page })
    const options = {
      method: 'POST',
      headers: this._getHeaders(true),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/album_tracking`, options)
  }

  // POST: 切换追踪状态（添加或取消）
  async toggleTracking(albumId) {
    const body = new URLSearchParams({ id: albumId })
    const options = {
      method: 'POST',
      headers: this._getHeaders(true),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/album_sertracking`, options)
  }

  // GET: 获取单个漫画的追踪状态
  async getTrackingStatus(albumId) {
    const options = {
      method: 'GET',
      headers: this._getHeaders(true),
    }
    return this._requestWithRetry(
      (i) => `https://${jmApi.servers[i]}/album_sertracking?id=${albumId}`,
      options,
    )
  }

  // ==================== 通知 ====================

  // 获取通知列表
  async getNotifications(type = 'all', page = 1) {
    const options = {
      method: 'GET',
      headers: this._getHeaders(true),
    }
    return this._requestWithRetry(
      (i) => `https://${jmApi.servers[i]}/notifications?type=${type}&page=${page}`,
      options,
    )
  }

  // ★ 标记通知已读/未读
  // @param id 通知 ID
  // @param read true = 已读, false = 未读
  async markNotificationRead(id, read) {
    const body = new URLSearchParams({
      id: String(id),
      read: read ? '1' : '0',
    })
    const options = {
      method: 'POST',
      headers: this._getHeaders(true),
      body: body.toString(),
    }
    return this._requestWithRetry((i) => `https://${jmApi.servers[i]}/notifications`, options)
  }
}

export const userApi = new UserApi()
