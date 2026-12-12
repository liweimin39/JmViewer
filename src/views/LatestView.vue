<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { jmApi } from '@/api/JmcomicApi.js'
import { InfinityScrollContainer } from '@/components/general/InfinityScrollContainer.js'
import { extractList, extractTotal, PAGE_SIZE } from '@/utils/pagination.js'
import ComicCard from '@/components/latest/ComicCard.vue'
import '@/styles/latest.css'

const comics = ref([])
const loading = ref(true)        // 首次加载
const loadingMore = ref(false)   // 翻页加载
const loadError = ref(null)
// 是否已到最后一页
const noMore = ref(false)

let scrollContainer = null

async function loadContent(page, signal = null) {
  // ★ 区分首次加载和翻页加载，避免翻页时大 loading 闪烁
  if (comics.value.length === 0) {
    loading.value = true
  } else {
    loadingMore.value = true
  }
  loadError.value = null

  try {
    const data = await jmApi.getLatestContent(page, signal)
    const list = extractList(data)
    const total = extractTotal(data)
    if (list.length > 0) {
      comics.value = comics.value.concat(list)
    }
    // 最新接口多为纯数组：有总数按总数算页数，没有则按整页条数兜底
    if (total !== null) {
      const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
      if (scrollContainer) {
        scrollContainer.maxPageIndex = maxPage
      }
      noMore.value = page >= maxPage
    } else {
      noMore.value = list.length < PAGE_SIZE
      if (noMore.value && scrollContainer) {
        scrollContainer.maxPageIndex = page
      }
    }
  } catch (e) {
    // 取消的请求不算失败
    if (e?.name === 'AbortError') throw e
    loadError.value = e
    console.error('加载最新内容失败:', e)
    throw e
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function retryLoad() {
  scrollContainer?.retry()
}

onMounted(() => {
  scrollContainer = new InfinityScrollContainer({
    threshold: 100,
    coolingTime: 500,
    loadContent: (page, signal) => loadContent(page, signal),
  })
  scrollContainer.loadFirst()
  scrollContainer.init()
})

onBeforeUnmount(() => {
  if (scrollContainer) {
    scrollContainer.destroy()
    scrollContainer = null
  }
})
</script>

<template>
  <div class="body">
    <h1 class="b-title">查看最新的作品</h1>
    <div class="latest-cr">
      <!-- 首次加载：居中 loading -->
      <div v-if="loading && comics.length === 0" class="comics-loading">
        <div class="loading-icon"></div>
      </div>

      <!-- 列表 -->
      <div v-else-if="comics.length > 0" class="comics-cr">
        <ComicCard v-for="c in comics" :key="c.id" :comic="c" />
      </div>

      <!-- 加载失败：提供重试入口 -->
      <div v-if="loadError" class="comics-error">
        <p>{{ loadError.message || '加载失败，请检查网络' }}</p>
        <button @click="retryLoad">重试</button>
      </div>

      <!-- 已到最后一页 -->
      <div
        v-if="noMore && !loading && !loadingMore && !loadError && comics.length > 0"
        class="comics-end-tip"
      >
        — 没有更多了 —
      </div>

      <!-- 翻页加载：底部 loading -->
      <div v-if="loadingMore" class="comics-loading more">
        <div class="loading-icon"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 给 .loading-icon (position: absolute) 提供定位容器 */
.comics-loading {
  position: relative;
  min-height: 320px;
}
.comics-loading.more {
  min-height: 100px;
}
.comics-error {
  padding: 24px 16px;
  text-align: center;
  color: var(--theme-text-weak);
}
.comics-error button {
  margin-top: 12px;
  padding: 6px 20px;
  border: 1px solid currentColor;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
</style>