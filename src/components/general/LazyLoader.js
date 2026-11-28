import { jmApi } from '@/api/JmcomicApi.js'

const DEFAULT_COVER = '/image/cover_default.jpg'
// 封面加载失败时最多切换几次图源
const MAX_RETRIES = 5

/** 取封面对应的漫画 ID：优先 data-id，其次从封面地址里解析 */
function resolveCoverId(cover) {
    if (cover.dataset.id) return cover.dataset.id
    const match = String(cover.dataset.src || '').match(/\/media\/albums\/(\d+)_3x4\.jpg/)
    return match ? match[1] : null
}

class LazyLoader {
  observer

  constructor() {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (let entry of entries) {
          if (!entry.isIntersecting) continue
          this.observer.unobserve(entry.target)
          const cover = entry.target
          const coverImg = cover.children[0]
          if (!coverImg || !cover.dataset.src) continue
          coverImg.src = cover.dataset.src
        }
      },
      { rootMargin: '50px' },
    )
  }

  addCover(coverEle) {
    if (!coverEle) return
    const img = coverEle.children[0]
    if (!img) return

    let retryCount = 0
    img.onerror = () => {
      const id = resolveCoverId(coverEle)
      // 失败时换下一个图源重试，全部试完再落默认图
      if (id && retryCount < MAX_RETRIES) {
        retryCount++
        img.src = jmApi.getCoverImageURL(id, retryCount)
        return
      }
      img.onerror = null
      img.onload = null
      if (!String(img.currentSrc || img.src).includes('cover_default')) {
        img.src = DEFAULT_COVER
      }
    }
    img.onload = () => {
      img.onerror = null
      img.onload = null
    }

    this.observer.observe(coverEle)
  }

  clear() {
    this.observer.disconnect()
  }
}

export const lazyLoader = new LazyLoader()
