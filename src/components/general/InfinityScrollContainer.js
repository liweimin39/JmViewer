export class InfinityScrollContainer {
  isLoading = false
  pageIndex = 0
  maxPageIndex = 10000
  container
  threshold
  loadContent
  coolingTime
  prevLoadedTime = 0
  // 最近一次加载失败的错误，页面可据此展示重试入口
  lastError = null

  // ★ 保存 scroll handler 引用，便于 destroy 时移除
  _scrollHandler = null
  // 当前在途请求的取消控制器
  _abortController = null

  constructor({
    container = null,
    threshold = 100,
    loadContent = () => {},
    coolingTime = 1000,
  }) {
    this.container = container
    this.threshold = threshold
    this.loadContent = loadContent
    this.coolingTime = coolingTime
  }

  init() {
    this.addEvent()
    this.#onScroll()
  }

  addEvent() {
    // ★ 用保存引用的方式绑定，destroy 时才能精确移除
    this._scrollHandler = () => this.#onScroll()
    window.addEventListener('scroll', this._scrollHandler)
  }

  // ★ 组件卸载或重新搜索时调用，取消在途请求并移除监听
  destroy() {
    this.#abort()
    if (this._scrollHandler) {
      window.removeEventListener('scroll', this._scrollHandler)
      this._scrollHandler = null
    }
  }

  /** 加载第一页（重置页码）；失败后页码保持 0，重试仍会请求第一页 */
  loadFirst() {
    this.#abort()
    this.pageIndex = 0
    this.prevLoadedTime = 0
    return this.#onScroll(true)
  }

  /** 失败后重试当前页（不推进页码） */
  retry() {
    if (this.isLoading) return
    this.prevLoadedTime = 0
    return this.#onScroll(true)
  }

  #abort() {
    if (this._abortController) {
      this._abortController.abort()
      this._abortController = null
    }
    this.isLoading = false
  }

  async #onScroll(force = false) {
    if (this.isLoading || this.pageIndex >= this.maxPageIndex) return
    // 失败后不自动重试，避免用户继续滚动时反复请求坏页
    if (!force && this.lastError) return
    if (!force && Date.now() - this.prevLoadedTime < this.coolingTime) return

    let bottom = Math.floor(
      document.documentElement.offsetHeight -
        document.documentElement.scrollTop -
        window.screen.height,
    )
    if (!force && bottom >= this.threshold) return

    const page = this.pageIndex + 1
    const controller = new AbortController()
    this._abortController = controller
    this.isLoading = true
    this.prevLoadedTime = Date.now()
    this.lastError = null

    // 兼容 loadContent 非 Promise 的返回值
    try {
      const result = this.loadContent(page, controller.signal)
      if (result && typeof result.then === 'function') {
        await result
      }
      if (controller.signal.aborted) return
      // 只有成功才提交页码，失败页会留在原地等待重试
      this.pageIndex = page
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) return
      this.lastError = error
    } finally {
      if (this._abortController === controller) {
        this._abortController = null
        this.isLoading = false
      }
    }
  }
}
