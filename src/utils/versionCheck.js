// 版本检查：以 GitHub Releases 作为最新版本来源
const REPO = 'liweimin39/JmViewer'
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`
const REQUEST_TIMEOUT = 10000

/**
 * 比较版本号（忽略前缀 v，非数字段按 0 处理）
 * @returns {number} a > b 返回 1，相等 0，小于 -1
 */
export function compareVersions(a, b) {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split(/[.+-]/)
      .map((part) => {
        const n = parseInt(part, 10)
        return Number.isFinite(n) ? n : 0
      })

  const pa = parse(a)
  const pb = parse(b)
  const len = Math.max(pa.length, pb.length)

  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0
    const y = pb[i] || 0
    if (x > y) return 1
    if (x < y) return -1
  }
  return 0
}

/**
 * 获取最新 Release
 * @returns {Promise<{version:string, url:string, notes:string, publishedAt:string}>}
 */
export async function fetchLatestRelease() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

  try {
    const res = await fetch(RELEASE_API, {
      signal: controller.signal,
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const data = await res.json()
    return {
      version: String(data.tag_name || '').replace(/^v/i, ''),
      url: data.html_url || `https://github.com/${REPO}/releases`,
      notes: data.body || '',
      publishedAt: data.published_at || '',
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 检查是否有新版本
 * @param {string} currentVersion 当前安装版本
 * @returns {Promise<{hasUpdate:boolean, latestVersion:string, url:string, notes:string}>}
 */
export async function checkForUpdate(currentVersion) {
  const latest = await fetchLatestRelease()
  if (!latest.version) throw new Error('版本信息为空')

  return {
    hasUpdate: compareVersions(latest.version, currentVersion) > 0,
    latestVersion: latest.version,
    url: latest.url,
    notes: latest.notes,
  }
}
