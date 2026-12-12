<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { jmApi } from '@/api/JmcomicApi.js'
import { InfinityScrollContainer } from '@/components/general/InfinityScrollContainer.js'
import { extractList, extractTotal } from '@/utils/pagination.js'
import ComicCard from '@/components/latest/ComicCard.vue'
import '@/styles/latest.css'

const route = useRoute()
const router = useRouter()
const comics = ref([])
const title = ref('')
const loading = ref(true)
const loadingMore = ref(false)
const loadError = ref(null)
const noMore = ref(false)

let scrollContainer = null
const sectionId = route.params.id

async function loadContent(apiPage, signal = null) {
  if (comics.value.length === 0) {
    loading.value = true
  } else {
    loadingMore.value = true
  }
  loadError.value = null

  try {
    const data = await jmApi.getPromoteList(sectionId, apiPage, signal)
    const list = extractList(data)
    const total = extractTotal(data)
    if (list.length > 0) {
      comics.value = comics.value.concat(list)
    }
    // 有总数按累计条数判断结束，没有则按本页是否为空兜底
    if (total !== null) {
      noMore.value = comics.value.length >= total
    } else {
      noMore.value = list.length === 0
    }
    if (noMore.value && scrollContainer) {
      // 当前页（1 基）已是最后一页，阻止容器继续请求
      scrollContainer.maxPageIndex = apiPage + 1
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    loadError.value = e
    console.error('加载推荐板块失败:', e)
    throw e
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function retryLoad() {
  scrollContainer?.retry()
}

/** 返回上一页；直接打开链接无历史时回主页 */
function goBack() {
  if (window.history.state?.back) {
    router.back()
  } else {
    router.push({ name: 'home' })
  }
}

onMounted(async () => {
  try {
    // 先取板块信息拿标题，再用 promote_list 分页加载内容
    const sections = await jmApi.getPromotionContent()
    const section = Array.isArray(sections)
      ? sections.find((s) => String(s.id) === String(sectionId))
      : null
    if (!section) {
      loadError.value = new Error('未找到对应的推荐板块')
      loading.value = false
      return
    }
    title.value = section.title

    scrollContainer = new InfinityScrollContainer({
      threshold: 100,
      coolingTime: 500,
      // 容器页码从 1 开始，接口从 0 开始
      loadContent: (page, signal) => loadContent(page - 1, signal),
    })
    scrollContainer.loadFirst()
    scrollContainer.init()
  } catch (e) {
    loadError.value = e
    loading.value = false
    console.error('加载推荐板块失败:', e)
  }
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
    <div class="promote-back-bar">
      <button class="promote-back-btn" @click="goBack" aria-label="返回">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
        <span>返回</span>
      </button>
    </div>
    <h1 class="b-title" v-if="title">{{ title }}</h1>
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
/* 与登录页 .auth-back-bar / .auth-back-btn 保持一致的返回键样式 */
.promote-back-bar {
  margin: 0 0 8px;
}
.promote-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 8px 12px 8px 6px;
  background: transparent;
  border: none;
  color: var(--theme-accent-main);
  font-size: 15px;
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.15s;
  -webkit-tap-highlight-color: transparent;
}
.promote-back-btn:hover {
  background: var(--theme-accent-wash);
}
.promote-back-btn:active {
  background: var(--theme-accent-wash-strong);
}
.promote-back-btn svg {
  flex-shrink: 0;
}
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
