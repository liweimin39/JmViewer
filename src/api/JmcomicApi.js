// 原来：import { setting } from "../components/general/Setting.js";
import { setting } from '@/components/general/Setting.js' // ← 加 @
import { crypto } from './Crypto.js' // 不变

// 代理请求超时（毫秒）
const PROXY_TIMEOUT = 20000

// 服务器列表地址与拉取重试次数
const SERVER_LIST_URL = 'https://rup4a04-c02.tos-cn-hongkong.bytepluses.com/newsvr-2025.txt'
const SERVER_LIST_RETRIES = 5
// 服务器列表按天缓存（localStorage）
const SERVER_CACHE_KEY = 'jmviewer.apiServers'

// 直连请求的外层重试：次数与等待基数
const REQUEST_ATTEMPTS = 3
const RETRY_DELAY = 400

/** 代理地址去掉首尾空白与结尾斜杠 */
function normalizeProxyBase(url) {
  return String(url ?? '')
    .trim()
    .replace(/\/+$/, '')
}

/**
 * 禁漫天堂API类
 * 提供对禁漫天堂API的各种操作接口
 *
 * 两种模式：
 * - 直连（默认）：本地取时间戳生成 token，拿到密文后本地 AES 解密
 * - 代理：设置里开启 API 代理后，请求发到自建反向代理，服务端做完令牌与解密，
 *   客户端只带一个 KEY，直接拿到明文 JSON
 */
class JmcomicApi {
  accessToken // 访问令牌对象，包含token和tokenParam
  currentKey // 当前时间戳作为密钥
  servers // API服务器列表
  // 图片服务器列表，用于获取漫画图片
  imgServers = [
    'cdn-msp-jmimg2.072139.dpdns.org',
    'cdn-msp.jmapiproxy2.cc',
    'cdn-msp2.jmapiproxy2.cc',
    'cdn-msp3.jmapiproxy2.cc',
    'cdn-msp.jmapinodeudzn.net',
    'cdn-msp3.jmapinodeudzn.net',
  ]
  usingImgServerIndex = 0 // 使用中的图片服务器索引

  /**
   * 初始化方法，获取当前密钥、访问令牌和服务器列表
   * 由 main.js 在挂载应用前显式调用一次，避免构造函数里重复发请求
   * 服务器列表失败不影响使用：代理模式不需要它，账号接口会提示无可用服务器
   */
  async init() {
    this.currentKey = this.#getCurrentKey() // 获取当前时间戳作为密钥
    this.accessToken = this.#getAccessToken(this.currentKey) // 根据密钥生成访问令牌
    try {
      this.servers = await this.#getCurrentApi() // 获取当前可用的API服务器列表
    } catch (error) {
      // 拉取失败时退回上一次缓存，避免整个应用不可用
      this.servers = this.#readServerCache()?.data || []
      console.warn('[JmcomicApi] 获取服务器列表失败：', error?.message || error)
    }
  }

  /** 是否走代理（开关打开且地址、密钥都已填写） */
  get proxyEnabled() {
    return setting.api_proxy_ready
  }

  /** 当前配置的代理地址（已去掉结尾斜杠） */
  get proxyBaseURL() {
    return normalizeProxyBase(setting.api_proxy_url)
  }

  /**
   * 获取当前时间戳作为密钥
   * @returns {number} 当前时间戳（秒级）
   */
  #getCurrentKey() {
    return Math.floor(Date.now() / 1000)
  }

  /**
   * 根据密钥生成访问令牌
   * @param {number} key - 时间戳密钥
   * @returns {Object} 包含token和tokenParam的对象
   */
  #getAccessToken(key) {
    return {
      token: crypto.calculateMD5(key + '185Hcomic3PAPP7R'), // 计算MD5哈希值作为token
      tokenParam: `${key},3.2.0`, // 包含时间戳和版本号的参数
    }
  }

  /**
   * 获取当前可用的API服务器列表
   * 当天有缓存直接用；拉取失败时退回上一次缓存
   * @param {boolean} [useCache=true] - 是否允许使用当天缓存
   * @returns {Promise<Array>} 服务器列表
   */
  async #getCurrentApi(useCache = true) {
    const cached = this.#readServerCache()
    if (useCache && cached && cached.date === new Date().toDateString()) {
      return cached.data
    }
    try {
      const resp = await this.retryFetch(SERVER_LIST_URL, SERVER_LIST_RETRIES)
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const text = await resp.text()
      const servers = this.#normalizeServers(crypto.decryptCurrentApi(text)?.Server)
      if (servers.length === 0) throw new Error('服务器列表为空')
      this.#writeServerCache(servers)
      return servers
    } catch (error) {
      if (cached?.data?.length) {
        console.warn('[JmcomicApi] 服务器列表刷新失败，使用缓存：', error?.message || error)
        return cached.data
      }
      throw error
    }
  }

  /** 过滤掉非字符串或空白的服务器域名 */
  #normalizeServers(list) {
    return Array.isArray(list)
      ? list.filter((server) => typeof server === 'string' && server.trim())
      : []
  }

  /** 读取本地服务器列表缓存 */
  #readServerCache() {
    try {
      const raw = localStorage.getItem(SERVER_CACHE_KEY)
      if (!raw) return null
      const cache = JSON.parse(raw)
      if (!cache || !Array.isArray(cache.data)) return null
      const data = this.#normalizeServers(cache.data)
      return data.length > 0 ? { date: cache.date, data } : null
    } catch {
      return null
    }
  }

  /** 写入服务器列表缓存（超出配额时忽略） */
  #writeServerCache(servers) {
    try {
      localStorage.setItem(
        SERVER_CACHE_KEY,
        JSON.stringify({ date: new Date().toDateString(), data: servers }),
      )
    } catch {}
  }

  /**
   * 直连：带时间戳令牌请求上游，再用本地密钥解密
   * 网络错误、HTTP 状态异常、解析/解密失败都会重试，重试前刷新令牌与服务器列表
   * @param {Function} pathBuilder - 返回路径 + 查询串的函数
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<any>} 解密后的 data
   */
  async #directData(pathBuilder, signal = null) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    if (!this.servers || this.servers.length === 0) {
      // 之前启动时可能因网络波动没拉到列表，这里再试一次，避免必须重启应用
      await this.init()
      if (!this.servers || this.servers.length === 0) {
        throw new Error('没有可用的服务器，请检查网络后重试')
      }
    }

    let lastError = null
    for (let attempt = 1; attempt <= REQUEST_ATTEMPTS; attempt++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      try {
        return await this.#directOnce(pathBuilder, 5, signal)
      } catch (error) {
        lastError = error
        if (error?.name === 'AbortError' || signal?.aborted) throw error
        if (attempt >= REQUEST_ATTEMPTS || !this.#isRetryable(error)) break
        await this.#sleep(RETRY_DELAY * attempt)
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        await this.#refreshToken()
      }
    }
    throw lastError
  }

  /** 直连单次请求：发请求、校验状态码、解析并解密 */
  async #directOnce(pathBuilder, count = 5, signal = null) {
    // 固定本次请求的令牌与解密密钥，避免并发刷新时出现“旧令牌配新密钥”
    const accessToken = this.accessToken
    const tokenParamKey = Number(String(accessToken.tokenParam || '').split(',')[0])
    const decryptKey =
      Number.isFinite(tokenParamKey) && tokenParamKey > 0 ? tokenParamKey : this.currentKey

    const resp = await this.retryFetch(
      (i) => `https://${this.servers[i % this.servers.length]}${pathBuilder()}`,
      {
        headers: {
          token: accessToken.token,
          tokenParam: accessToken.tokenParam,
        },
        redirect: 'follow',
        signal: signal || undefined,
      },
      count,
    )
    if (!resp.ok) {
      const error = new Error(`请求失败：HTTP ${resp.status} ${resp.statusText || ''}`.trim())
      error.status = resp.status
      throw error
    }
    let json
    try {
      json = await resp.json()
    } catch {
      throw new Error('响应解析失败')
    }
    if (!json || json.data === undefined) throw new Error('响应缺少 data 字段')
    return crypto.decryptData(decryptKey, json.data)
  }

  /** 判断这次失败值不值得重试：无状态码（网络/解析/解密）或 5xx、鉴权/限流类 4xx */
  #isRetryable(error) {
    if (error?.status === undefined) return true
    return error.status >= 500 || [401, 403, 429].includes(error.status)
  }

  /** 刷新时间戳密钥、令牌与服务器列表（账号接口解密失败时调用） */
  async refreshToken() {
    await this.#refreshToken()
  }

  /** 重试前刷新时间戳密钥、令牌与服务器列表 */
  async #refreshToken() {
    this.currentKey = this.#getCurrentKey()
    this.accessToken = this.#getAccessToken(this.currentKey)
    try {
      this.servers = await this.#getCurrentApi(false)
    } catch (error) {
      console.warn('[JmcomicApi] 刷新服务器列表失败，继续使用旧列表：', error?.message || error)
    }
  }

  /** 等待指定毫秒数 */
  #sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
  }

  /**
   * 走代理请求：服务端已解密，这里只取 body.data
   * 网络类失败自动重试一次（业务错误直接抛出）
   * @param {string} path - 代理路径，如 "/album"
   * @param {Object} [params] - 查询参数
   * @returns {Promise<any>} 明文 data
   */
  async #proxyRequest(path, params = {}, signal = null) {
    let lastError = null
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.#proxyRequestOnce(path, params, signal)
      } catch (error) {
        lastError = error
        if (error?.name === 'AbortError' || !error.__networkError) throw error
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 300))
        }
      }
    }
    throw lastError
  }

  /** 代理请求单次执行 */
  async #proxyRequestOnce(path, params = {}, signal = null) {
    const base = this.proxyBaseURL
    if (!base) throw new Error('未配置 API 代理地址')

    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    let url
    try {
      url = new URL(base + path)
    } catch {
      throw new Error('代理地址格式不正确，需要以 http(s):// 开头')
    }
    for (const name in params) {
      const value = params[name]
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(name, String(value))
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROXY_TIMEOUT)
    // 外部取消与内部超时合并（AbortSignal.any 兼容性不足，手动转发）
    const onAbort = () => controller.abort()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }

    let resp
    try {
      resp = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'X-Api-Key': setting.api_proxy_key,
          accept: 'application/json',
        },
        redirect: 'follow',
        signal: controller.signal,
      })
    } catch (error) {
      // 外部主动取消：原样抛 AbortError，不进入重试
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      const err = new Error(
        error?.name === 'AbortError'
          ? '代理请求超时'
          : `代理网络错误：${error?.message || '未知原因'}`,
      )
      err.__networkError = true
      throw err
    } finally {
      clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }

    let body = null
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      body = await resp.json()
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      throw new Error(`代理响应解析失败 (HTTP ${resp.status})`)
    }
    if (!body || body.ok !== true) {
      throw new Error((body && body.error) || `代理请求失败 (HTTP ${resp.status})`)
    }
    return body.data
  }

  /**
   * 代理图片地址（<img> 无法携带请求头，密钥走查询参数）
   * @param {string} path - 图片路径，如 "/media/albums/123_3x4.jpg"
   * @param {number|string} serverIndex - 图片服务器索引
   */
  #proxyMediaURL(path, serverIndex) {
    const index = Math.max(0, Number(serverIndex) || 0)
    const key = encodeURIComponent(setting.api_proxy_key)
    return `${this.proxyBaseURL}${path}?s=${index}&key=${key}`
  }

  /**
   * 带重试机制的请求方法
   * @param {string|Function} getUrl - 请求URL或返回URL的函数
   * @param {Object} init - 请求配置对象
   * @param {number} count - 重试次数
   * @returns {Promise<Response>} 请求响应对象
   */
  async retryFetch(getUrl, init, count) {
    // 如果getUrl是字符串，则将其转换为返回该字符串的函数
    if (typeof getUrl === 'string') {
      let url = getUrl
      getUrl = () => url
    }
    // 如果init是数字，则表示重试次数，将init设为空对象
    if (typeof init === 'number') {
      count = init
      init = {}
    }
    try {
      const resp = await fetch(getUrl(count - 1), init)
      return resp
    } catch (error) {
      // 取消请求不重试，原样抛出
      if (error?.name === 'AbortError') throw error
      // 尝试次数用完（最后一次 count 为 1），保留原始错误
      if (count <= 1) throw error
      // 否则递归调用retryFetch，减少重试次数
      return this.retryFetch(getUrl, init, count - 1)
    }
  }

  /**
   * 搜索漫画结果
   * @param {string} searchQuery - 搜索关键词
   * @param {number} page - 页码
   * @param {string} mode - 排序模式
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} 搜索结果数据
   */
  async getSearchResults(searchQuery, page, mode, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/search', { search_query: searchQuery, o: mode, page }, signal)
    }
    return this.#directData(
      () => `/search?search_query=${searchQuery}&o=${mode}&page=${page}`,
      signal,
    )
  }

  /**
   * 获取最新内容
   * @param {number} page - 页码
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} 最新内容数据
   */
  async getLatestContent(page, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/latest', { page }, signal)
    }
    return this.#directData(() => `/latest?page=${page}`, signal)
  }

  /**
   * 获取推广内容（带缓存机制）
   * @returns {Promise<Object>} 推广内容数据
   */
  async getPromotionContent() {
    // 尝试从本地存储中获取缓存的推广数据
    let cache = null
    try {
      const raw = localStorage.getItem('promoteCache')
      if (raw) cache = JSON.parse(raw)
    } catch {
      cache = null
    }
    // 如果缓存日期是今天，则直接返回缓存数据
    if (cache && cache.date === new Date().toDateString()) {
      return cache.data
    }
    const data = this.proxyEnabled
      ? await this.#proxyRequest('/promote', { page: 1 })
      : await this.#directData(() => `/promote?page=1`)
    // 将数据保存到本地存储中，以日期为标识进行缓存（超出配额时忽略）
    try {
      localStorage.setItem(
        'promoteCache',
        JSON.stringify({
          date: new Date().toDateString(),
          data,
        }),
      )
    } catch {}

    return data
  }

  /**
   * 获取推荐板块的分页列表
   * @param {string|number} sectionId - 板块 id（即 section.id）
   * @param {number} page - 页码，从 0 开始
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} { total, list }
   */
  async getPromoteList(sectionId, page, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/promote_list', { id: sectionId, page }, signal)
    }
    return this.#directData(() => `/promote_list?id=${sectionId}&page=${page}`, signal)
  }

  /**
   * 获取漫画专辑信息
   * @param {string|number} comicId - 漫画ID
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} 漫画专辑数据
   */
  async getComicAlbum(comicId, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/album', { id: comicId }, signal)
    }
    return this.#directData(() => `/album?id=${comicId}`, signal)
  }

  /**
   * 获取漫画章节信息
   * @param {string|number} comicId - 漫画ID
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} 漫画章节数据
   */
  async getComicChapter(comicId, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/chapter', { id: comicId }, signal)
    }
    return this.#directData(() => `/chapter?id=${comicId}`, signal)
  }

  /**
   * 获取漫画评论
   * @param {string|number} comicId - 漫画ID
   * @param {number} index - 评论页码
   * @returns {Promise<Array>} 漫画评论列表
   */
  async getComicComments(comicId, index) {
    if (this.proxyEnabled) {
      const data = await this.#proxyRequest('/forum', {
        page: index,
        mode: 'manhua',
        aid: comicId,
      })
      return data.list
    }
    const data = await this.#directData(() => `/forum?page=${index}&mode=manhua&aid=${comicId}`)
    return data.list
  }

  /**
   * 获取分类列表
   * @returns {Promise<Object>} 分类数据
   */
  async getCategories() {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/categories')
    }
    return this.#directData(() => `/categories`)
  }

  /**
   * 获取分类筛选结果
   * @param {string} category - 分类ID
   * @param {number} page - 页码
   * @param {string} order - 排序方式
   * @param {AbortSignal} [signal] - 外部取消信号
   * @returns {Promise<Object>} 分类筛选结果
   */
  async getCategoriesFilter(category, page, order, signal = null) {
    if (this.proxyEnabled) {
      return this.#proxyRequest('/categories/filter', { page, c: category, o: order }, signal)
    }
    return this.#directData(
      () => `/categories/filter?page=${page}&c=${category}&o=${order}`,
      signal,
    )
  }

  /** 当前设置选中的图源索引（越界时回落到 0） */
  #baseServerIndex() {
    const index = Number(setting.using_imgserver_index)
    if (!Number.isFinite(index) || index < 0) return 0
    return index % this.imgServers.length
  }

  /** 本次请求使用的图源索引：在选中图源基础上按重试次数顺延 */
  #imageServerIndex(retryCount = 0) {
    const offset = Math.max(0, Number(retryCount) || 0)
    return (this.#baseServerIndex() + offset) % this.imgServers.length
  }

  /**
   * 获取用户头像URL
   * @param {string} path - 用户头像路径
   * @returns {string} 完整的用户头像URL
   */
  getUserPhotoURL(path) {
    if (this.proxyEnabled) {
      return this.#proxyMediaURL(`/media/users/${path}`, this.#baseServerIndex())
    }
    return `https://${this.imgServers[this.#baseServerIndex()]}/media/users/${path}`
  }

  /**
   * 获取漫画封面图片URL
   * @param {string|number} id - 漫画ID
   * @param {number} [retryCount=0] - 已重试次数，用于切换图源
   * @returns {string} 完整的封面图片URL
   */
  getCoverImageURL(id, retryCount = 0) {
    const serverIndex = this.#imageServerIndex(retryCount)
    if (this.proxyEnabled) {
      return this.#proxyMediaURL(`/media/albums/${id}_3x4.jpg`, serverIndex)
    }
    return `https://${this.imgServers[serverIndex]}/media/albums/${id}_3x4.jpg`
  }

  /**
   * 获取漫画章节图片URL
   * @param {string|number} id - 章节ID
   * @param {string} pathName - 图片路径名
   * @param {number} [retryCount=0] - 已重试次数，用于切换图源
   * @returns {string} 完整的章节图片URL
   */
  getChapterImageURL(id, pathName, retryCount = 0) {
    const serverIndex = this.#imageServerIndex(retryCount)
    if (this.proxyEnabled) {
      return this.#proxyMediaURL(`/media/photos/${id}/${pathName}`, serverIndex)
    }
    return `https://${this.imgServers[serverIndex]}/media/photos/${id}/${pathName}`
  }

  /**
   * 指定图源索引获取章节图片URL（测速用，不受当前选中图源影响）
   * @param {number|string} serverIndex - 图源索引
   * @param {string|number} id - 章节ID
   * @param {string} pathName - 图片路径名
   * @returns {string} 完整的章节图片URL
   */
  getChapterImageURLByServer(serverIndex, id, pathName) {
    const total = this.imgServers.length
    let index = Math.floor(Number(serverIndex) || 0) % total
    if (index < 0) index += total
    if (this.proxyEnabled) {
      return this.#proxyMediaURL(`/media/photos/${id}/${pathName}`, index)
    }
    return `https://${this.imgServers[index]}/media/photos/${id}/${pathName}`
  }
}

// 创建并导出jmApi实例
export const jmApi = new JmcomicApi()
export { normalizeProxyBase }
