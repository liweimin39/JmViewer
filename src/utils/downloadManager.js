import { Capacitor } from '@capacitor/core'
import { jmApi } from '@/api/JmcomicApi.js'
import { offlineStorage } from './offlineStorage.js'
import { offlineDB } from './offlineDB.js'
import { logger } from './logger.js'
import { ImageCutter } from '@/components/chapter/ImageCutter.js'

const MAX_CONCURRENT = 2
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 2000
const NOTIFY_THROTTLE_MS = 200
const SAVE_THROTTLE_MS = 2000

// 单张图片的请求超时与换源重试次数
const IMAGE_TIMEOUT_MS = 20000
const IMAGE_ATTEMPTS = 3

// 章节接口重试（拿到空图片列表时重试，避免静默跳过导致任务假完成）
const CHAPTER_API_ATTEMPTS = 3
const CHAPTER_API_DELAY_MS = 1500

const SIGNAL_CANCEL = '__CANCEL__'
const SIGNAL_PAUSE = '__PAUSE__'

const imageCutter = new ImageCutter()

export const DownloadStatus = {
  PENDING: 'pending',
  DOWNLOADING: 'downloading',
  PACKAGING: 'packaging',
  COMPLETED: 'completed',
  FAILED: 'failed',
  PAUSED: 'paused',
  CANCELLED: 'cancelled',
}

/**
 * ★ 判断某张图是否需要解密
 * ★★★ 必须传 chapterId，不是 albumId ★★★
 * ImageCutter 内部用 (id + path) 算 MD5 决定切片层数，
 * 传 albumId 会导致切片错误 → 解密乱码
 */
function needsDecrypt(chapterId, imageName) {
  const id = Number(chapterId)
  return id >= 220980 && !imageName.endsWith('.gif')
}

/**
 * 生成解密后的文件名（扩展名换成 .png）
 * ★★★ 必须传 chapterId ★★★
 */
function getDecodedName(originalName, chapterId) {
  if (needsDecrypt(chapterId, originalName)) {
    return originalName.replace(/\.[^.]+$/, '.png')
  }
  return originalName
}

class DownloadManager {
  constructor() {
    this.tasks = []
    this.running = new Set()
    this.listeners = new Set()
    this._initialized = false
    this._notifyTimer = null
    this._notifyPending = false
    this._saveTimer = null
    // 各任务在途图片请求的取消控制器
    this.imageAborts = new Map()
  }

  async init() {
    if (this._initialized) return
    this._initialized = true

    try {
      await offlineStorage.initDirs()
      await offlineStorage.clearTmp()

      const saved = await this._loadPersistedTasks()

      this.tasks = saved.map((t) => {
        const hasChapters = Array.isArray(t._chapters) && t._chapters.length > 0

        if (
          !hasChapters &&
          (t.status === DownloadStatus.DOWNLOADING ||
            t.status === DownloadStatus.PACKAGING ||
            t.status === DownloadStatus.PENDING ||
            t.status === DownloadStatus.PAUSED)
        ) {
          return {
            ...t,
            status: DownloadStatus.FAILED,
            message: '数据丢失，请删除后重新下载',
            error: '章节数据丢失',
          }
        }

        return {
          ...t,
          status:
            t.status === DownloadStatus.DOWNLOADING || t.status === DownloadStatus.PACKAGING
              ? DownloadStatus.PAUSED
              : t.status,
        }
      })

      logger.info('[Download] 已加载', this.tasks.length, '个任务')
    } catch (e) {
      logger.warn('[Download] 初始化失败:', e)
      this.tasks = []
    }

    this._pump()
    // 后台补存历史下载缺失的封面，不阻塞启动
    this.backfillCovers()
    // 后台校验已完成任务，发现图片不全时降级为暂停，允许继续补全
    this.verifyCompletedTasks()
  }

  /**
   * 校验已完成任务的本地图片是否完整
   * 旧版本中断/半截文件可能被误判为完成，这里在启动后台修正
   */
  async verifyCompletedTasks() {
    if (!Capacitor.isNativePlatform()) return

    let changed = false
    for (const task of this.tasks) {
      if (task.status !== DownloadStatus.COMPLETED) continue
      if (task.integrityChecked) continue
      const chapters = task._chapters || []
      if (chapters.length === 0) continue

      let incomplete = false
      let verifiable = false
      for (const ch of chapters) {
        const state = await this._chapterFileState(task.albumId, ch.id)
        if (state.state !== 'unknown') verifiable = true
        if (state.state === 'missing') {
          incomplete = true
          break
        }
      }

      // 数据库不可用 / 无记录时无法判断，下次启动再校验
      if (!verifiable && !incomplete) continue

      task.integrityChecked = true
      changed = true

      if (incomplete) {
        task.status = DownloadStatus.PAUSED
        task.message = '本地图片不完整，请点击继续补全'
        task.error = '本地图片不完整'
        logger.warn('[Download] 已完成任务图片不完整，已标记为暂停:', task.id)
      }
    }

    if (changed) {
      this._notifyImmediate()
      await this._saveImmediate()
    }
  }

  /** 为已完成的下载补齐本地封面（旧版本下载的数据没有封面） */
  backfillCovers() {
    if (!this._backfillPromise) {
      this._backfillPromise = this._doBackfillCovers().finally(() => {
        this._backfillPromise = null
      })
    }
    return this._backfillPromise
  }

  async _doBackfillCovers() {
    if (!Capacitor.isNativePlatform()) return

    const albumIds = [
      ...new Set(
        this.tasks
          .filter((t) => t.status === DownloadStatus.COMPLETED && t.albumId)
          .map((t) => String(t.albumId)),
      ),
    ]

    for (const albumId of albumIds) {
      try {
        await this._saveCover(albumId)
      } catch (e) {
        logger.warn('[Download] 补存封面失败:', albumId, e?.message || e)
      }
    }
  }

  addListener(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  _notify() {
    this._notifyPending = true
    if (this._notifyTimer) return
    this._notifyTimer = setTimeout(() => {
      this._notifyTimer = null
      if (!this._notifyPending) return
      this._notifyPending = false
      this.listeners.forEach((fn) => {
        try {
          fn(this.tasks)
        } catch {}
      })
    }, NOTIFY_THROTTLE_MS)
  }

  _notifyImmediate() {
    if (this._notifyTimer) {
      clearTimeout(this._notifyTimer)
      this._notifyTimer = null
    }
    this._notifyPending = false
    this.listeners.forEach((fn) => {
      try {
        fn(this.tasks)
      } catch {}
    })
  }

  async _save() {
    if (this._saveTimer) return
    this._saveTimer = setTimeout(async () => {
      this._saveTimer = null
      await this._persistTasks()
    }, SAVE_THROTTLE_MS)
  }

  async _saveImmediate() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer)
      this._saveTimer = null
    }
    await this._persistTasks()
  }

  /** 原生端写入 SQLite；不可用时回退 download-tasks.json */
  async _persistTasks() {
    const tasks = this._cleanTasksForSave()
    try {
      const saved = await offlineDB.saveTasks(tasks)
      if (saved) return
    } catch (e) {
      logger.warn('[Download] SQLite 保存任务失败:', e)
    }
    try {
      await offlineStorage.saveTasks(tasks)
    } catch (e) {
      logger.warn('[Download] 保存任务文件失败:', e)
    }
  }

  /** 读取任务：优先 SQLite，空库时迁移旧的 download-tasks.json */
  async _loadPersistedTasks() {
    let saved = null
    try {
      saved = await offlineDB.loadTasks()
    } catch (e) {
      logger.warn('[Download] SQLite 读取任务失败:', e)
    }

    if (saved === null) return await offlineStorage.loadTasks()

    if (saved.length === 0) {
      const legacy = await offlineStorage.loadTasks()
      if (legacy.length > 0) {
        await offlineDB.saveTasks(legacy)
        return legacy
      }
    }

    return saved
  }

  _cleanTasksForSave() {
    return this.tasks.map((t) => {
      const { _zipBlob, ...rest } = t
      return rest
    })
  }

  /**
   * 添加下载任务
   * @param {Object} album 漫画 { id, name, author }
   * @param {Array} chapters 章节列表 [{ id, name }]（不含 images）
   */
  async addTask(album, chapters) {
    const taskId = `dl_${album.id}_${Date.now()}`

    const existing = this.tasks.find(
      (t) =>
        String(t.albumId) === String(album.id) &&
        (t.status === DownloadStatus.DOWNLOADING || t.status === DownloadStatus.PENDING),
    )
    if (existing) throw new Error('该漫画已在下载中')

    const task = {
      id: taskId,
      albumId: album.id,
      albumName: album.name,
      albumAuthor: Array.isArray(album.author) ? album.author.join(' & ') : album.author || '',
      chapterIds: chapters.map((c) => c.id),
      chapterNames: chapters.map((c) => c.name || ''),
      totalImages: 0,
      downloadedImages: 0,
      status: DownloadStatus.PENDING,
      message: '等待下载',
      error: null,
      retries: 0,
      createdAt: new Date().toISOString(),
      completedAt: null,
      outputPath: null,
      zipFileName: null,
      fileSize: 0,
      currentChapterIndex: 0,
      totalChapters: chapters.length,
      currentChapterName: '',
      currentChapterImageIndex: 0,
      currentChapterImageTotal: 0,
      _chapters: chapters,
    }

    this.tasks.unshift(task)

    // 记录专辑元数据，供离线阅读构造 album 信息
    try {
      await offlineDB.saveAlbum(album, chapters)
    } catch (e) {
      logger.warn('[Download] 写入离线专辑失败:', e)
    }

    // 封面本地化：断网时阅读页仍能显示封面
    try {
      await this._saveCover(album.id)
    } catch (e) {
      logger.warn('[Download] 保存封面失败:', e)
    }

    await this._saveImmediate()
    this._notifyImmediate()
    this._pump()

    return taskId
  }

  /** 保存专辑封面到本地（已存在则跳过） */
  async _saveCover(albumId) {
    const albumDir = offlineStorage.decodedAlbumPath(albumId)
    const coverPath = `${albumDir}/cover.jpg`
    if (await offlineStorage.exists(coverPath)) return

    // ★ 只有 imgServers[0] 返回 Access-Control-Allow-Origin: *
    //   其余封面域名在 WebView 里 fetch 会被 CORS 拦截，所以优先走第一个域名
    const urls = this._coverUrlCandidates(albumId)

    let lastError = null
    for (const url of urls) {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const buffer = await res.arrayBuffer()
        if (!buffer || buffer.byteLength === 0) throw new Error('封面响应为空')

        await offlineStorage.ensureDir(albumDir)
        await offlineStorage.writeBase64(coverPath, arrayBufferToBase64(buffer))
        return
      } catch (e) {
        lastError = e
      }
    }
    throw lastError || new Error('封面下载失败')
  }

  /** 封面候选地址（代理开启时优先走代理，再回退直连域名） */
  _coverUrlCandidates(albumId) {
    const urls = []
    // ★ 代理会返回 Access-Control-Allow-Origin，封面 fetch 不会被 CORS 拦截
    if (jmApi.proxyEnabled) {
      urls.push(jmApi.getCoverImageURL(albumId))
    }

    const hosts = jmApi.imgServers || []
    const primary = hosts[0]
    const mapped = hosts[Number(albumId) % 5]
    urls.push(
      ...[...new Set([primary, mapped].filter(Boolean))].map(
        (host) => `https://${host}/media/albums/${albumId}_3x4.jpg`,
      ),
    )
    return [...new Set(urls)]
  }

  async _pump() {
    if (this.running.size >= MAX_CONCURRENT) return
    const pending = this.tasks.filter((t) => t.status === DownloadStatus.PENDING)
    for (const task of pending) {
      if (this.running.size >= MAX_CONCURRENT) break
      this._runTask(task)
    }
  }

  async _runTask(task) {
    if (this.running.has(task.id)) return
    this.running.add(task.id)
    // 已安排延迟重试时，finally 不再立即重新调度，避免绕过退避
    let retryScheduled = false

    try {
      const chapters = task._chapters || []
      if (chapters.length === 0) {
        throw new Error('章节数据丢失，请删除任务后重新下载')
      }

      task.status = DownloadStatus.DOWNLOADING
      task.message = '准备下载...'
      task.downloadedImages = 0
      task.totalImages = 0
      task.error = null
      task.currentChapterIndex = 0
      task.totalChapters = chapters.length
      task.currentChapterName = ''
      task.currentChapterImageIndex = 0
      task.currentChapterImageTotal = 0
      this._notifyImmediate()
      await this._saveImmediate()

      // 补存封面：旧任务或建任务时失败的情况在这里重试
      try {
        await this._saveCover(task.albumId)
      } catch (e) {
        logger.warn('[Download] 保存封面失败:', e?.message || e)
      }

      // ========== 按章节顺序：请求 API → 下载图片 ==========
      // 记录本次运行期望落盘的图片，完成后逐张核对
      const expectedFiles = new Map()

      for (let ci = 0; ci < chapters.length; ci++) {
        if (task.status === DownloadStatus.CANCELLED) throw new Error(SIGNAL_CANCEL)
        if (task.status === DownloadStatus.PAUSED) throw new Error(SIGNAL_PAUSE)

        const chapterMeta = chapters[ci]
        const chapterId = chapterMeta.id

        // ① 该章节已完整下载（SQLite 有记录且文件齐全）→ 跳过接口请求
        const state = await this._chapterFileState(task.albumId, chapterId)
        if (state.state === 'ok') {
          task.currentChapterIndex = ci + 1
          task.currentChapterName = chapterMeta.name || `第${ci + 1}章`
          task.downloadedImages += state.files.length
          task.totalImages += state.files.length
          task.progress = Math.round(((ci + 1) / chapters.length) * 90)
          task.message = `第 ${ci + 1}/${chapters.length} 章 已下载，跳过`
          this._notify()
          continue
        }

        // ② 请求该章节 API（空图片列表会重试，避免静默跳过）
        task.currentChapterIndex = ci + 1
        task.currentChapterName = chapterMeta.name || `第${ci + 1}章`
        task.currentChapterImageIndex = 0
        task.currentChapterImageTotal = 0
        task.message = `获取第 ${ci + 1}/${chapters.length} 章数据...`
        this._notifyImmediate()

        const chapterData = await this._fetchChapterWithRetry(task, chapterId)
        const images = chapterData.images

        if (chapterData.name) {
          task.currentChapterName = chapterData.name
        }
        task.currentChapterImageTotal = images.length
        task.totalImages += images.length
        expectedFiles.set(String(chapterId), images.map((n) => getDecodedName(n, chapterId)))
        this._notifyImmediate()

        // ③ 下载该章节所有图片
        const chapterFull = {
          id: chapterId,
          name: task.currentChapterName,
          images,
        }
        await this._downloadChapter(task, chapterFull, ci, chapters.length)
      }

      // ④ 完成前核对：所有期望的图片都存在且不是半截文件
      await this._verifyExpectedFiles(task, expectedFiles)

      // ========== 完成 ==========
      if (Capacitor.isNativePlatform()) {
        // 原生：不打包，直接完成
        const decodedDir = offlineStorage.decodedAlbumPath(task.albumId)

        let totalSize = 0
        for (const ch of chapters) {
          const chapterDir = offlineStorage.decodedChapterPath(task.albumId, ch.id)
          const files = await offlineStorage.listDir(chapterDir)
          for (const f of files) {
            totalSize += f.size || 0
          }
        }

        task.status = DownloadStatus.COMPLETED
        task.progress = 100
        task.message = '下载完成'
        task.outputPath = decodedDir
        task.fileSize = totalSize
        task.completedAt = new Date().toISOString()
        task.integrityChecked = false

        logger.info('[Download] 原生任务完成:', task.id, '→', decodedDir)
      } else {
        // Web：打包 ZIP
        task.status = DownloadStatus.PACKAGING
        task.message = '正在打包 ZIP...'
        task.progress = 95
        this._notifyImmediate()
        await this._saveImmediate()

        const { zipChapters, getZipFileName } = await import('./zipHelper.js')

        // 从磁盘读章节图片列表
        const zipChaptersData = []
        for (const ch of chapters) {
          const chapterDir = offlineStorage.decodedChapterPath(task.albumId, ch.id)
          const files = await offlineStorage.listDir(chapterDir)
          zipChaptersData.push({
            id: ch.id,
            name: ch.name,
            images: files.map((f) => f.name).filter((n) => !n.startsWith('.')),
          })
        }

        const blob = await zipChapters(
          { id: task.albumId, name: task.albumName, author: task.albumAuthor },
          zipChaptersData,
          (percent, msg) => {
            task.progress = 95 + Math.round(percent * 0.05)
            task.message = msg
            this._notify()
          },
        )

        const zipFileName = getZipFileName({ name: task.albumName })

        task.status = DownloadStatus.COMPLETED
        task.progress = 100
        task.message = '下载完成'
        task.zipFileName = zipFileName
        task.fileSize = blob.size
        task.completedAt = new Date().toISOString()
        task.integrityChecked = false

        task._zipBlob = blob

        try {
          const dataUrl = await blobToBase64(blob)
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
          const zipPath = `${offlineStorage.tmpRootPath()}/${zipFileName}`
          await offlineStorage.writeBase64(zipPath, base64)
          task.outputPath = zipPath
        } catch (e) {
          logger.warn('[Download] Web ZIP 落盘失败（内存仍可用）:', e)
        }

        logger.info('[Download] Web 任务完成:', task.id, task.zipFileName)
      }
    } catch (e) {
      if (e.message === SIGNAL_CANCEL) {
        task.status = DownloadStatus.CANCELLED
        task.message = '已取消'
        this.running.delete(task.id)
        this._notifyImmediate()
        await this._saveImmediate()
        this._pump()
        return
      }

      if (e.message === SIGNAL_PAUSE) {
        task.status = DownloadStatus.PAUSED
        task.message = '已暂停'
        this.running.delete(task.id)
        this._notifyImmediate()
        await this._saveImmediate()
        this._pump()
        return
      }

      logger.error('[Download] 任务失败:', task.id, e)

      task.retries = (task.retries || 0) + 1
      if (task.retries < MAX_RETRIES && task.status !== DownloadStatus.CANCELLED) {
        task.status = DownloadStatus.PENDING
        task.message = `重试中 (${task.retries}/${MAX_RETRIES})...`
        this._notifyImmediate()
        await this._saveImmediate()
        retryScheduled = true
        setTimeout(() => {
          this.running.delete(task.id)
          this._pump()
        }, RETRY_DELAY_MS * task.retries)
        return
      }

      task.status = DownloadStatus.FAILED
      task.message = e.message || '下载失败'
      task.error = e.message
    } finally {
      if (!retryScheduled) {
        this.running.delete(task.id)
        this._notifyImmediate()
        await this._saveImmediate()
        this._pump()
      }
    }
  }

  /** 中断任务在途的图片请求（暂停/取消/删除时调用） */
  _abortImage(taskId) {
    const controller = this.imageAborts.get(taskId)
    if (controller) {
      controller.abort()
      this.imageAborts.delete(taskId)
    }
  }

  /**
   * 下载单张图片：20s 超时，失败按图源顺延重试
   * 暂停/取消会立即中断在途请求
   */
  async _fetchChapterImage(task, chapterId, originalName) {
    let lastError = null

    for (let attempt = 0; attempt < IMAGE_ATTEMPTS; attempt++) {
      if (task.status === DownloadStatus.CANCELLED) throw new Error(SIGNAL_CANCEL)
      if (task.status === DownloadStatus.PAUSED) throw new Error(SIGNAL_PAUSE)

      const controller = new AbortController()
      this.imageAborts.set(task.id, controller)
      const timeoutId = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS)

      try {
        const res = await fetch(jmApi.getChapterImageURL(chapterId, originalName, attempt), {
          signal: controller.signal,
        })
        if (!res.ok) {
          const error = new Error(`HTTP ${res.status}`)
          error.status = res.status
          throw error
        }
        const buffer = await res.arrayBuffer()
        if (!buffer || buffer.byteLength === 0) throw new Error('响应为空')
        // 重试成功后恢复章节进度提示
        task.message = `第 ${task.currentChapterIndex}/${task.totalChapters} 章 · ${task.currentChapterName}`
        return buffer
      } catch (error) {
        lastError = error
        // 暂停/取消优先于网络错误
        if (task.status === DownloadStatus.CANCELLED) throw new Error(SIGNAL_CANCEL)
        if (task.status === DownloadStatus.PAUSED) throw new Error(SIGNAL_PAUSE)
        // 网络错误/超时/5xx/403 换源重试，404 等直接失败
        const retryable =
          error?.status === undefined || error.status >= 500 || error.status === 403
        if (!retryable || attempt >= IMAGE_ATTEMPTS - 1) break
        task.message = `第 ${task.currentChapterIndex}/${task.totalChapters} 章 · 图片重试 ${attempt + 1}/${IMAGE_ATTEMPTS}`
        this._notify()
      } finally {
        clearTimeout(timeoutId)
        if (this.imageAborts.get(task.id) === controller) {
          this.imageAborts.delete(task.id)
        }
      }
    }

    throw lastError || new Error('图片下载失败')
  }

  /**
   * 请求章节数据；图片列表为空时重试，仍为空则报错
   * 避免把接口异常当成「空章节」静默跳过，导致任务假完成
   */
  async _fetchChapterWithRetry(task, chapterId) {
    let lastError = null

    for (let attempt = 0; attempt < CHAPTER_API_ATTEMPTS; attempt++) {
      if (task.status === DownloadStatus.CANCELLED) throw new Error(SIGNAL_CANCEL)
      if (task.status === DownloadStatus.PAUSED) throw new Error(SIGNAL_PAUSE)

      try {
        const data = await jmApi.getComicChapter(chapterId)
        const images = Array.isArray(data?.images) ? data.images : []
        if (images.length === 0) throw new Error('章节图片列表为空')
        return { ...data, images }
      } catch (e) {
        lastError = e
        logger.warn(
          `[Download] 获取章节 ${chapterId} 失败（${attempt + 1}/${CHAPTER_API_ATTEMPTS}）:`,
          e?.message || e,
        )
        if (attempt < CHAPTER_API_ATTEMPTS - 1) {
          await new Promise((resolve) => setTimeout(resolve, CHAPTER_API_DELAY_MS))
        }
      }
    }

    throw new Error(`获取章节 ${chapterId} 失败：${lastError?.message || '无图片数据'}`)
  }

  /**
   * 判断章节是否已完整落盘
   * @returns {Promise<{state:'ok'|'missing'|'unknown', files:string[]}>}
   *   ok=SQLite 有记录且文件齐全；missing=有记录但文件缺失/半截；unknown=无法判断（无记录或数据库不可用）
   */
  async _chapterFileState(albumId, chapterId) {
    try {
      const files = await offlineDB.getChapterFiles(albumId, chapterId)
      if (files === null || files.length === 0) {
        return { state: 'unknown', files: [] }
      }
      const missing = await this._findMissingFiles(albumId, chapterId, files)
      return { state: missing.length === 0 ? 'ok' : 'missing', files }
    } catch {
      return { state: 'unknown', files: [] }
    }
  }

  /** 返回章节目录中缺失或小于 100 字节的文件名 */
  async _findMissingFiles(albumId, chapterId, files) {
    const dir = offlineStorage.decodedChapterPath(albumId, chapterId)
    const list = await offlineStorage.listDir(dir)
    const sizeMap = new Map(
      list.filter((f) => f.type !== 'directory').map((f) => [f.name, f.size || 0]),
    )

    const missing = []
    for (const name of files) {
      let size = sizeMap.get(name) || 0
      if (!size) size = await offlineStorage.getSize(`${dir}/${name}`)
      if (size <= 100) missing.push(name)
    }
    return missing
  }

  /** 完成前逐张核对本次运行期望的图片，缺失则抛错，避免任务假完成 */
  async _verifyExpectedFiles(task, expectedFiles) {
    const missing = []
    for (const [chapterId, files] of expectedFiles) {
      const absent = await this._findMissingFiles(task.albumId, chapterId, files)
      missing.push(...absent.map((name) => `${chapterId}/${name}`))
    }

    if (missing.length > 0) {
      throw new Error(`有 ${missing.length} 张图片未完整落盘（${missing[0]}），请重试`)
    }
  }

  /**
   * 下载单个章节的所有图片
   * ★★★ 关键：解密必须用 chapterId，不是 albumId ★★★
   */
  async _downloadChapter(task, chapter, chapterIndex, totalChapters) {
    const albumId = task.albumId
    const chapterId = chapter.id // ★ 解密用这个
    const images = chapter.images || []

    const decodedDir = offlineStorage.decodedChapterPath(albumId, chapterId)
    await offlineStorage.ensureDir(decodedDir)

    task.currentChapterIndex = chapterIndex + 1
    task.totalChapters = totalChapters
    task.currentChapterName = chapter.name || `第${chapterIndex + 1}章`
    task.currentChapterImageIndex = 0
    task.currentChapterImageTotal = images.length
    task.message = `第 ${task.currentChapterIndex}/${totalChapters} 章 · ${task.currentChapterName}`
    this._notifyImmediate()

    const chapterBase = (chapterIndex / totalChapters) * 90
    const chapterContribution = 90 / totalChapters

    for (let i = 0; i < images.length; i++) {
      if (task.status === DownloadStatus.CANCELLED) throw new Error(SIGNAL_CANCEL)
      if (task.status === DownloadStatus.PAUSED) throw new Error(SIGNAL_PAUSE)

      const originalName = images[i]
      // ★ 用 chapterId 生成解密文件名
      const decodedName = getDecodedName(originalName, chapterId)
      const decodedPath = `${decodedDir}/${decodedName}`
      const imageUrl = jmApi.getChapterImageURL(chapterId, originalName)

      task.currentChapterImageIndex = i + 1

      const inChapter = (i + 1) / images.length
      task.progress = Math.round(chapterBase + inChapter * chapterContribution)

      // 断点续传（> 100 字节）
      const decodedExists = await offlineStorage.exists(decodedPath)
      if (decodedExists) {
        const size = await offlineStorage.getSize(decodedPath)
        if (size > 100) {
          task.downloadedImages++
          this._notify()
          continue
        }
      }

      try {
        const buffer = await this._fetchChapterImage(task, chapterId, originalName)

        // ★ 原图先落盘到 Tmp（临时中间产物）：解密结果写盘成功后立即删除，
        //   中断/失败时残留，交由 clearTmp() 清理
        const rawPath = `${offlineStorage.rawChapterPath(albumId, chapterId)}/${originalName}`
        try {
          await offlineStorage.writeRawBase64(rawPath, arrayBufferToBase64(buffer))
        } catch (err) {
          logger.warn(`[Download] 原图落盘失败（不影响下载）: ${originalName}`, err)
        }

        let decodedBase64
        // ★ 用 chapterId 判断是否需要解密
        if (needsDecrypt(chapterId, originalName)) {
          try {
            const blob = new Blob([buffer])
            const img = await blobToImage(blob)
            // ★★★ 关键修复：传 chapterId 给 cutImage ★★★
            // ImageCutter 内部用 (id + path) 算 MD5 决定切片层数
            // 传 albumId 会导致切片错误 → 解密乱码
            const canvas = imageCutter.cutImage(img, chapterId, originalName)
            const dataUrl = canvas.toDataURL('image/png')
            decodedBase64 = dataUrl.split(',')[1]
          } catch (err) {
            logger.warn(`[Download] 解密失败，用原图: ${originalName}`, err)
            decodedBase64 = arrayBufferToBase64(buffer)
          }
        } else {
          decodedBase64 = arrayBufferToBase64(buffer)
        }

        if (!decodedBase64 || decodedBase64.length < 100) {
          throw new Error('图片数据无效')
        }

        // 原子写入：避免中断留下半截文件，被下次断点续传误判为已完成
        await offlineStorage.writeBase64Atomic(decodedPath, decodedBase64)

        // 解密结果已落盘，原图作为中间产物删除
        await offlineStorage.removeRaw(rawPath)

        task.downloadedImages++
        this._notify()
      } catch (e) {
        if (e.message === SIGNAL_CANCEL || e.message === SIGNAL_PAUSE) throw e

        logger.error(`[Download] 图片下载失败: ${originalName}`, {
          url: imageUrl,
          error: e?.message,
        })
        throw new Error(`图片下载失败: ${originalName}`)
      }
    }

    // 章节完成：把图片顺序与元数据写入 SQLite（文件大小以磁盘为准）
    try {
      const files = await offlineStorage.listDir(decodedDir)
      const sizeMap = new Map(
        files.filter((f) => f.type !== 'directory').map((f) => [f.name, f.size || 0]),
      )
      const imageRows = images.map((originalName, idx) => {
        const file = getDecodedName(originalName, chapterId)
        return { idx, source: originalName, file, bytes: sizeMap.get(file) || 0 }
      })

      const { images: _ignored, ...chapterMeta } = chapter
      await offlineDB.saveChapter({
        albumId,
        id: chapterId,
        idx: chapterIndex,
        name: chapter.name || `第${chapterIndex + 1}章`,
        payload: chapterMeta,
        images: imageRows,
      })
    } catch (e) {
      logger.warn('[Download] 写入离线章节失败:', e)
    }

    task.progress = Math.round(((chapterIndex + 1) / totalChapters) * 90)
    task.message = `第 ${task.currentChapterIndex}/${totalChapters} 章 完成`
    this._notifyImmediate()
  }

  async pause(taskId) {
    const task = this.tasks.find((t) => t.id === taskId)
    if (!task) return
    if (task.status === DownloadStatus.DOWNLOADING || task.status === DownloadStatus.PACKAGING) {
      this._abortImage(taskId)
      task.status = DownloadStatus.PAUSED
      task.message = '已暂停'
      this.running.delete(taskId)
      this._notifyImmediate()
      await this._saveImmediate()
    }
  }

  async resume(taskId) {
    const task = this.tasks.find((t) => t.id === taskId)
    if (!task) return
    if (task.status === DownloadStatus.PAUSED || task.status === DownloadStatus.FAILED) {
      if (!Array.isArray(task._chapters) || task._chapters.length === 0) {
        throw new Error('章节数据丢失，请删除任务后重新下载')
      }
      task.status = DownloadStatus.PENDING
      task.message = '等待下载'
      task.error = null
      task.retries = 0
      task.integrityChecked = false
      this.running.delete(taskId)
      this._notifyImmediate()
      await this._saveImmediate()
      this._pump()
    }
  }

  async cancel(taskId) {
    const task = this.tasks.find((t) => t.id === taskId)
    if (!task) return
    this._abortImage(taskId)
    task.status = DownloadStatus.CANCELLED
    task.message = '已取消'
    this.running.delete(taskId)
    this._notifyImmediate()
    await this._saveImmediate()
    this._pump()
  }

  /**
   * 删除下载任务
   * @param {string} taskId 任务 id
   * @param {{deleteFiles?: boolean}} options deleteFiles=true 时同时删除本地图片与离线数据
   *   - 原生端：默认删除记录 + 本地文件 + 离线数据
   *   - Web 端：ZIP 由浏览器管理，始终只删除记录
   */
  async remove(taskId, { deleteFiles = true } = {}) {
    const idx = this.tasks.findIndex((t) => t.id === taskId)
    if (idx === -1) return
    const task = this.tasks[idx]
    this._abortImage(taskId)

    const failed = []
    const native = Capacitor.isNativePlatform()
    const cleanFiles = native && deleteFiles && task.albumId

    if (cleanFiles) {
      try {
        const ok = await offlineStorage.remove(offlineStorage.decodedAlbumPath(task.albumId))
        if (ok === false) failed.push('漫画文件')
      } catch (e) {
        logger.warn('[Download] 删除本地文件失败:', e)
        failed.push('漫画文件')
      }

      try {
        await offlineDB.deleteAlbum(task.albumId)
      } catch (e) {
        logger.warn('[Download] 清理离线数据失败:', e)
        failed.push('离线数据')
      }

      if (task.outputPath && task.outputPath !== offlineStorage.decodedAlbumPath(task.albumId)) {
        try {
          await offlineStorage.remove(task.outputPath)
        } catch (e) {
          logger.warn('[Download] 删除输出目录失败:', e)
        }
      }
    }

    // 释放 Web 端内存中的 ZIP 引用
    if (task._zipBlob) task._zipBlob = null

    this.tasks.splice(idx, 1)
    this.running.delete(taskId)
    this._notifyImmediate()
    await this._saveImmediate()

    if (failed.length) {
      throw new Error(`${failed.join('、')}删除失败，记录已移除`)
    }
  }

  /**
   * 打开输出：原生打开文件夹，Web 下载 ZIP
   */
  async openOutput(taskId) {
    const task = this.tasks.find((t) => t.id === taskId)
    if (!task) throw new Error('任务不存在')
    if (task.status !== DownloadStatus.COMPLETED) throw new Error('任务尚未完成')

    // Web：触发 ZIP 下载
    if (!Capacitor.isNativePlatform()) {
      let blob = task._zipBlob

      if (!blob && task.outputPath) {
        try {
          const base64 = await offlineStorage.readBase64(task.outputPath)
          if (base64) {
            const clean = base64.replace(/^data:[^;]+;base64,/, '')
            blob = base64ToBlob(clean, 'application/zip')
            task._zipBlob = blob
          }
        } catch {}
      }

      if (!blob || !(blob instanceof Blob) || blob.size === 0) {
        throw new Error('ZIP 已丢失，请删除后重新下载')
      }

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = task.zipFileName || `comic_${task.albumId}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 5000)

      return { type: 'download', filename: a.download }
    }

    // 原生：打开文件夹
    if (!task.outputPath) throw new Error('输出路径丢失')

    const fullUri = await offlineStorage.getUri(task.outputPath)
    const { registerPlugin } = await import('@capacitor/core')
    const StoragePermission = registerPlugin('StoragePermission')
    await StoragePermission.openFolder({ path: fullUri })
    return { type: 'folder' }
  }

  /** 清空已完成：逐条删除本地文件与离线数据，Web 端仅删记录 */
  async clearCompleted() {
    const completedIds = this.tasks
      .filter((t) => t.status === DownloadStatus.COMPLETED)
      .map((t) => t.id)

    for (const id of completedIds) {
      try {
        await this.remove(id)
      } catch (e) {
        logger.warn('[Download] 清空已完成失败:', id, e?.message || e)
      }
    }
  }

  getTasks() {
    return this.tasks.map((t) => ({ ...t }))
  }

  getActiveTasks() {
    return this.tasks
      .filter((t) =>
        [DownloadStatus.DOWNLOADING, DownloadStatus.PENDING, DownloadStatus.PACKAGING].includes(
          t.status,
        ),
      )
      .map((t) => ({ ...t }))
  }
}

function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片加载失败'))
    }
    img.src = url
  })
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(base64, mimeType = 'application/octet-stream') {
  const clean = base64.replace(/^data:[^;]+;base64,/, '')
  const byteChars = atob(clean)
  const byteNumbers = new Array(byteChars.length)
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i)
  }
  const byteArray = new Uint8Array(byteNumbers)
  return new Blob([byteArray], { type: mimeType })
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode.apply(null, chunk)
  }
  return btoa(binary)
}

export const downloadManager = new DownloadManager()
