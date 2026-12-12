<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import { jmApi } from '@/api/JmcomicApi.js'
import { InfinityScrollContainer } from '@/components/general/InfinityScrollContainer.js'
import { extractList, extractTotal, PAGE_SIZE } from '@/utils/pagination.js'
import ComicCard from '@/components/latest/ComicCard.vue'
import '@/styles/search.css'

const route = useRoute()

const searchQuery = computed(() => String(route.query.sq || '').trim())

// 顺序和原 HTML 里 sort-item 的顺序一致
const modes = [
  { key: 'mostViews', label: '搜索模式：按观看量', value: 'mv' },
  { key: 'addTime',   label: '搜索模式：按时间',   value: '' },
  { key: 'mostLikes', label: '搜索模式：按点赞量', value: 'tf' },
  { key: 'day',       label: '搜索模式：按日排行', value: 'mv_t' },
]
const currentModeIndex = ref(0)
const comics = ref([])
const loading = ref(false)
const loadError = ref(null)
// 是否已到最后一页（依据接口 total 计算）
const noMore = ref(false)

let scrollContainer = null

async function loadContent(page, signal = null) {
  loading.value = true
  loadError.value = null
  try {
    // 原代码特殊逻辑：如果搜索词是大于 10 的整数，先当漫画 ID 查一次
    if (page === 1 && Number.isInteger(+searchQuery.value) && +searchQuery.value > 10) {
      try {
        const album = await jmApi.getComicAlbum(searchQuery.value, signal)
        if (album && album.name) {
          comics.value = comics.value.concat([album])
        }
      } catch (err) {
        if (err?.name === 'AbortError') throw err
        console.error('通过 ID 获取漫画失败:', err)
      }
    }

    const data = await jmApi.getSearchResults(
      searchQuery.value,
      page,
      modes[currentModeIndex.value].value,
      signal,
    )
    const list = extractList(data)
    const total = extractTotal(data)
    if (list.length > 0) {
      comics.value = comics.value.concat(list)
    }
    // 优先用接口总数判断是否还有下一页，缺少总数时按整页条数兜底
    if (total !== null) {
      const maxPage = Math.max(1, Math.ceil(total / PAGE_SIZE))
      if (scrollContainer) {
        scrollContainer.maxPageIndex = maxPage
      }
      noMore.value = page >= maxPage
    } else {
      noMore.value = list.length < PAGE_SIZE
      // 不足一页说明已到末尾，直接停掉后续请求
      if (noMore.value && scrollContainer) {
        scrollContainer.maxPageIndex = page
      }
    }
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    loadError.value = e
    console.error('搜索失败:', e)
    throw e
  } finally {
    loading.value = false
  }
}

function initPage() {
  if (scrollContainer) {
    scrollContainer.destroy()
    scrollContainer = null
  }
  comics.value = []
  loading.value = false
  loadError.value = null
  noMore.value = false

  if (!searchQuery.value) return

  scrollContainer = new InfinityScrollContainer({
    threshold: 100,
    coolingTime: 500,
    loadContent: (page, signal) => loadContent(page, signal),
  })
  scrollContainer.loadFirst()
  scrollContainer.init()
}

// 切换排序模式：重置列表 + 重新搜索
function research() {
  if (!scrollContainer) return
  comics.value = []
  loadError.value = null
  noMore.value = false
  scrollContainer.maxPageIndex = 10000
  scrollContainer.loadFirst()
}

function retryLoad() {
  scrollContainer?.retry()
}

function nextMode() {
  currentModeIndex.value = (currentModeIndex.value + 1) % modes.length
  research()
}

onMounted(initPage)

onBeforeUnmount(() => {
  if (scrollContainer) {
    scrollContainer.destroy()
    scrollContainer = null
  }
})

// ★ 关键：URL 里的搜索词变化时重新初始化
//   因为用户可能在 search 页里再用顶栏搜索框搜一次
watch(searchQuery, () => {
  currentModeIndex.value = 0
  initPage()
})
</script>

<template>
  <div class="body">
    <h1 class="b-title">搜索“{{ searchQuery }}”结果</h1>
    <div class="sort">
      <div
        class="sort-item"
        :style="{ display: 'block' }"
        @click="nextMode"
      >{{ modes[currentModeIndex].label }}</div>
    </div>
    <div class="search-cr">
      <div class="comics-cr">
        <ComicCard v-for="c in comics" :key="c.id" :comic="c" />
      </div>
      <div v-if="loading && comics.length === 0" class="loading-icon"></div>
      <div
        v-if="noMore && !loading && !loadError && comics.length > 0"
        class="comics-end-tip"
      >
        — 没有更多了 —
      </div>
      <div v-if="loadError" class="comics-error">
        <p>{{ loadError.message || '搜索失败，请检查网络' }}</p>
        <button @click="retryLoad">重试</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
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