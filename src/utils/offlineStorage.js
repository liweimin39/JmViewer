import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem'

const APP_ROOT = 'JmViewer' // Android 用，iOS 不用
const TMP_DIR = 'Tmp'
const COMICS_DIR = 'Comics'
const RAW_IMAGES_DIR = 'ComicImages'
const LOGS_DIR = 'logs'
const TASK_FILE = 'download-tasks.json'

function isAndroid() {
  return Capacitor.getPlatform() === 'android'
}
function isNative() {
  return Capacitor.isNativePlatform()
}

/** 主目录 */
function mainDirectory() {
  return isAndroid() ? Directory.ExternalStorage : Directory.Documents
}

/** 原图临时目录 */
function rawDirectory() {
  return isAndroid() ? Directory.ExternalCache : Directory.Documents
}

function joinPath(...parts) {
  return parts.filter(Boolean).join('/').replace(/\/+/g, '/')
}

// ==================== 路径 ====================

/**
 * App 根目录
 * - Android：JmViewer/
 * - iOS：''（直接用 Documents 根）
 */
function appRootPath() {
  return isAndroid() ? APP_ROOT : ''
}

function mainRootPath() {
  return appRootPath()
}

function tmpRootPath() {
  return joinPath(appRootPath(), TMP_DIR)
}

function logsPath() {
  return joinPath(appRootPath(), TMP_DIR, LOGS_DIR)
}

function comicsPath() {
  return joinPath(appRootPath(), COMICS_DIR)
}

/** 解密图片章节目录 */
function decodedChapterPath(albumId, chapterId) {
  return joinPath(appRootPath(), COMICS_DIR, String(albumId), 'chapters', String(chapterId))
}

function decodedAlbumPath(albumId) {
  return joinPath(appRootPath(), COMICS_DIR, String(albumId))
}

/** 原图章节目录 */
function rawChapterPath(albumId, chapterId) {
  const base = isAndroid()
    ? joinPath(TMP_DIR, RAW_IMAGES_DIR)
    : joinPath(appRootPath(), TMP_DIR, RAW_IMAGES_DIR)
  return joinPath(base, String(albumId), 'chapters', String(chapterId))
}

function taskFilePath() {
  return joinPath(appRootPath(), TASK_FILE)
}

// ==================== 通用操作 ====================

async function mkdirSafe(path, directory) {
  if (!path) return
  const dir = directory || mainDirectory()
  // Capacitor 8 对已存在的目录会报 OS-PLUG-FILE-0010，先判断避免无意义的报错
  if (await exists(path, dir)) return
  try {
    await Filesystem.mkdir({ path, directory: dir, recursive: true })
  } catch {
    // 并发创建时仍可能报已存在，忽略
  }
}

async function writeFileInternal(path, data, directory, encoding) {
  const parent = path.substring(0, path.lastIndexOf('/'))
  if (parent) await mkdirSafe(parent, directory)

  // 父目录已由 mkdirSafe 创建；不再传 recursive，避免 Capacitor 8 对已存在目录报 0010
  const options = { path, data, directory }
  if (encoding) options.encoding = encoding

  await Filesystem.writeFile(options)
}

async function readFileInternal(path, directory, encoding) {
  const options = { path, directory }
  if (encoding) options.encoding = encoding
  const result = await Filesystem.readFile(options)
  return result.data
}

// ==================== 主目录 ====================

async function ensureDir(path) {
  await mkdirSafe(path, mainDirectory())
}

async function ensureRawDir(path) {
  await mkdirSafe(path, rawDirectory())
}

async function writeText(path, text) {
  await writeFileInternal(path, text, mainDirectory(), Encoding.UTF8)
}

/**
 * 原子写文本：先写 .tmp，成功后把旧文件备份为 .bak，再重命名覆盖。
 * 写入中途被杀进程时最多丢本次内容，原文件仍可从 .bak 恢复。
 */
async function writeTextAtomic(path, text) {
  const dir = mainDirectory()
  const tmpPath = `${path}.tmp`
  const bakPath = `${path}.bak`

  await writeText(tmpPath, text)

  try {
    const old = await readText(path)
    if (old != null) {
      await writeText(bakPath, old)
    }
    // Android rename 不允许目标已存在，先删旧文件再改名
    await remove(path, dir)
    await Filesystem.rename({ from: tmpPath, to: path, directory: dir })
  } catch (e) {
    await remove(tmpPath, dir)
    throw e
  }
}

async function readText(path) {
  try {
    const data = await readFileInternal(path, mainDirectory(), Encoding.UTF8)
    return typeof data === 'string' ? data : null
  } catch {
    return null
  }
}

async function writeBase64(path, base64) {
  await writeFileInternal(path, base64, mainDirectory())
}

/**
 * 原子写入 base64 文件：先写 .tmp，成功后再替换目标
 * 避免应用被杀/中断时留下半截文件，被断点续传误判为「已下载」
 */
async function writeBase64Atomic(path, base64) {
  const dir = mainDirectory()
  const tmp = `${path}.tmp`
  await writeFileInternal(tmp, base64, dir)

  try {
    if (await exists(path, dir)) {
      await Filesystem.deleteFile({ path, directory: dir })
    }
    await Filesystem.rename({ from: tmp, to: path, directory: dir, toDirectory: dir })
  } catch {
    // 不支持 rename 时退回直接写入，并清理临时文件
    try {
      await writeFileInternal(path, base64, dir)
    } finally {
      try {
        await Filesystem.deleteFile({ path: tmp, directory: dir })
      } catch {}
    }
  }
}

async function readBase64(path) {
  try {
    let data = await readFileInternal(path, mainDirectory())
    if (typeof data !== 'string') data = String(data)
    return data
  } catch {
    return null
  }
}

// ==================== 原图目录 ====================

async function writeRawBase64(path, base64) {
  await writeFileInternal(path, base64, rawDirectory())
}

async function readRawBase64(path) {
  try {
    let data = await readFileInternal(path, rawDirectory())
    if (typeof data !== 'string') data = String(data)
    return data
  } catch {
    return null
  }
}

// ==================== 通用 ====================

/**
 * 删除文件或目录
 * 注意：Filesystem.deleteFile 只删单个文件——Android 原生侧写死 recursive=false，
 * Web 侧遇到非空目录直接抛 "Folder is not empty."，所以目录必须走 rmdir(recursive)
 * @returns {Promise<boolean>} 是否删除成功（原本就不存在时视为成功）
 */
async function remove(path, directory) {
  const dir = directory || mainDirectory()

  let stat = null
  try {
    stat = await Filesystem.stat({ path, directory: dir })
  } catch {
    return true // 不存在，无需删除
  }

  try {
    if (stat.type === 'directory') {
      await Filesystem.rmdir({ path, directory: dir, recursive: true })
    } else {
      await Filesystem.deleteFile({ path, directory: dir })
    }
    return true
  } catch (e) {
    console.warn(`删除失败: ${path} - ${e?.message || e}`)
    return false
  }
}

async function removeRaw(path) {
  return remove(path, rawDirectory())
}

async function exists(path, directory) {
  const dir = directory || mainDirectory()
  try {
    await Filesystem.stat({ path, directory: dir })
    return true
  } catch {
    return false
  }
}

async function existsRaw(path) {
  return exists(path, rawDirectory())
}

async function getSize(path, directory) {
  const dir = directory || mainDirectory()
  try {
    const stat = await Filesystem.stat({ path, directory: dir })
    return stat.size || 0
  } catch {
    return 0
  }
}

async function getSizeRaw(path) {
  return getSize(path, rawDirectory())
}

async function getUri(path, directory) {
  const dir = directory || mainDirectory()
  const result = await Filesystem.getUri({ path, directory: dir })
  return result.uri
}

async function getUriRaw(path) {
  return getUri(path, rawDirectory())
}

async function listDir(path, directory) {
  const dir = directory || mainDirectory()
  try {
    const result = await Filesystem.readdir({ path, directory: dir })
    return result.files || []
  } catch {
    return []
  }
}

async function listDirRaw(path) {
  return listDir(path, rawDirectory())
}

/** 递归统计目录占用（字节） */
async function dirSize(path, directory) {
  const dir = directory || mainDirectory()
  let total = 0
  const items = await listDir(path, dir)
  for (const item of items) {
    const child = joinPath(path, item.name)
    if (item.type === 'directory') {
      total += await dirSize(child, dir)
    } else {
      total += item.size || (await getSize(child, dir))
    }
  }
  return total
}

/** 缓存文件总占用（临时文件，不含 Tmp/logs） */
async function getTmpSize() {
  let total = 0
  const tmp = tmpRootPath()
  const items = await listDir(tmp)
  for (const item of items) {
    if (item.name === LOGS_DIR) continue
    const child = joinPath(tmp, item.name)
    if (item.type === 'directory') total += await dirSize(child)
    else total += item.size || (await getSize(child))
  }

  // Android 原图缓存存放在 ExternalCache，需单独累加
  if (isAndroid()) {
    total += await dirSize(joinPath(TMP_DIR, RAW_IMAGES_DIR), rawDirectory())
  }

  return total
}

/**
 * 网页缓存占用（WebView 加载图片/资源产生的缓存）
 * - Android / iOS：原生统计（WebView 缓存目录 + URLCache）
 * - Web：无法查询，返回 0（由浏览器管理）
 */
async function getWebCacheSize() {
  if (!isNative()) return 0
  try {
    const { registerPlugin } = await import('@capacitor/core')
    const StoragePermission = registerPlugin('StoragePermission')
    const { bytes } = await StoragePermission.getWebCacheSize()
    return Number(bytes) || 0
  } catch (e) {
    // 旧安装包没有该方法时会走到这里，提示需重新打包原生应用
    console.warn('[Storage] 获取网页缓存大小失败:', e?.message || e)
    return 0
  }
}

// ==================== 初始化 ====================

async function initDirs() {
  // 主目录
  if (appRootPath()) {
    await ensureDir(appRootPath())
  }
  await ensureDir(tmpRootPath())
  await ensureDir(logsPath())
  await ensureDir(comicsPath())

  // 原图目录
  const rawBase = isAndroid()
    ? joinPath(TMP_DIR, RAW_IMAGES_DIR)
    : joinPath(appRootPath(), TMP_DIR, RAW_IMAGES_DIR)
  await ensureRawDir(rawBase)
}

/**
 * 清理 Tmp 目录下的临时产物（原图缓存 + 下载中间产物）
 * 刻意保留 Tmp/logs（开发者日志）
 * @returns {Promise<{removed:number, failed:number}>}
 */
async function clearTmp() {
  let removed = 0
  let failed = 0

  const tmp = tmpRootPath()
  const items = await listDir(tmp)
  for (const item of items) {
    if (item.name === LOGS_DIR) continue
    if (await remove(joinPath(tmp, item.name))) removed++
    else failed++
  }

  // Android 原图缓存存在 ExternalCache，需单独清理
  if (isAndroid()) {
    const rawBase = joinPath(TMP_DIR, RAW_IMAGES_DIR)
    const rawItems = await listDirRaw(rawBase)
    for (const item of rawItems) {
      if (await removeRaw(joinPath(rawBase, item.name))) removed++
      else failed++
    }
  }

  return { removed, failed }
}

/**
 * 清理网页缓存的图片（WebView 加载过的图片 / 资源）
 * - Android：StoragePermission.clearWebCache → WebView.clearCache(true)
 * - iOS：同一插件的 clearWebCache → WKWebsiteDataStore.removeData（仅缓存类数据）
 * - Web：浏览器 HTTP 缓存无法由 JS 清理，返回 supported:false
 * @returns {Promise<{supported:boolean, cleared:boolean}>}
 */
async function clearImageCache() {
  if (!isNative()) {
    return { supported: false, cleared: false }
  }

  try {
    const { registerPlugin } = await import('@capacitor/core')
    const StoragePermission = registerPlugin('StoragePermission')
    await StoragePermission.clearWebCache()
    return { supported: true, cleared: true }
  } catch (e) {
    console.warn('清理 WebView 缓存失败:', e)
    return { supported: true, cleared: false }
  }
}

// ==================== 任务持久化 ====================

async function saveTasks(tasks) {
  await writeTextAtomic(taskFilePath(), JSON.stringify(tasks, null, 2))
}

function parseTasks(text) {
  if (!text) return null
  try {
    const data = JSON.parse(text)
    return Array.isArray(data) ? data : null
  } catch {
    return null
  }
}

async function loadTasks() {
  const file = taskFilePath()
  const parsed = parseTasks(await readText(file))
  if (parsed) return parsed

  // 主文件缺失或损坏时退回最近一次备份
  const backup = parseTasks(await readText(`${file}.bak`))
  if (backup) {
    console.warn('[offlineStorage] 任务文件读取失败，已从 .bak 备份恢复')
    return backup
  }
  return []
}

export const offlineStorage = {
  APP_ROOT,
  TMP_DIR,
  COMICS_DIR,
  LOGS_DIR,

  isNative,
  isAndroid,
  mainDirectory,
  rawDirectory,

  appRootPath,
  mainRootPath,
  tmpRootPath,
  logsPath,
  comicsPath,
  decodedChapterPath,
  decodedAlbumPath,
  rawChapterPath,
  taskFilePath,

  initDirs,
  clearTmp,
  clearImageCache,

  ensureDir,
  ensureRawDir,

  writeText,
  readText,
  writeBase64,
  writeBase64Atomic,
  readBase64,

  writeRawBase64,
  readRawBase64,

  remove,
  removeRaw,
  exists,
  existsRaw,
  getSize,
  getSizeRaw,
  getUri,
  getUriRaw,
  listDir,
  listDirRaw,
  dirSize,
  getTmpSize,
  getWebCacheSize,

  saveTasks,
  loadTasks,
}
