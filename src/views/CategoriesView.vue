<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { jmApi } from '@/api/JmcomicApi.js'
import { InfinityScrollContainer } from '@/components/general/InfinityScrollContainer.js'
import { extractList, extractTotal, PAGE_SIZE } from '@/utils/pagination.js'
import ComicCard from '@/components/latest/ComicCard.vue'
import '@/styles/categories.css'

const loading = ref(true)
const loadingMore = ref(false)
const categories = ref([])
const comics = ref([])
const loadError = ref(null)
// 是否已到最后一页
const noMore = ref(false)

const route = useRoute()

const currentFirstIndex = ref(-1)
const currentSubSlugMap = ref({})
const currentSortMode = ref('mostViews')

const sortModes = [
  { key: 'mostViews', label: '按观看量', value: 'mv'  },
  { key: 'addTime',   label: '按时间',   value: ''    },
  { key: 'mostLikes', label: '按点赞量', value: 'tf'  },
  { key: 'day',       label: '按日排行', value: 'mv_t'},
]

let scrollContainer = null
let requestGen = 0   // 请求代号，用于丢弃过期请求

function buildCategoryParam() {
  const c = categories.value[currentFirstIndex.value]
  if (!c) return ''
  const parentSlug = c.slug || ''
  if (!parentSlug) return ''
  const subSlug = currentSubSlugMap.value[parentSlug]
  if (!subSlug) return parentSlug
  return `${parentSlug}_${subSlug}`
}

async function loadContent(page, gen = requestGen, signal = null) {
  if (comics.value.length === 0) {
    loading.value = true
  } else {
    loadingMore.value = true
  }
  loadError.value = null

  const c = buildCategoryParam()
  const o = sortModes.find((m) => m.key === currentSortMode.value)?.value ?? 'mv'

  try {
    const data = await jmApi.getCategoriesFilter(c, page, o, signal)
    if (gen !== requestGen) return   // ★ 过期请求丢弃
    const list = extractList(data)
    const total = extractTotal(data)
    if (list.length > 0) {
      comics.value = comics.value.concat(list)
    }
    // 有总数按总数算页数，没有则按整页条数兜底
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
    if (e?.name === 'AbortError') throw e
    if (gen !== requestGen) return
    loadError.value = e
    console.error('加载分类内容失败:', e)
    throw e
  } finally {
    if (gen === requestGen) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function research() {
  if (!scrollContainer) return
  requestGen++                       // ★ 让之前飞出去的请求作废
  comics.value = []
  loadError.value = null
  loadingMore.value = false
  loading.value = true
  noMore.value = false
  scrollContainer.maxPageIndex = 10000
  scrollContainer.loadFirst()
}

function retryLoad() {
  scrollContainer?.retry()
}

function selectFirst(index) {
  if (currentFirstIndex.value === index) return
  currentFirstIndex.value = index
  research()
}

function selectSub(parentSlug, subSlug) {
  if (currentSubSlugMap.value[parentSlug] === subSlug) return
  currentSubSlugMap.value = { ...currentSubSlugMap.value, [parentSlug]: subSlug }
  research()
}

function selectSort(key) {
  if (currentSortMode.value === key) return
  currentSortMode.value = key
  research()
}

function isSubVisible(parentSlug) {
  const c = categories.value[currentFirstIndex.value]
  return c && c.slug === parentSlug
}

onMounted(async () => {
  try {
    const data = await jmApi.getCategories()
    categories.value = data.categories || []

    // 从路由预选分类：支持 cid (filter_val) 或 slug 匹配
    let defaultIndex = 0
    // 空字符串视为未提供，避免 not_in_category_id 的 cid="" 抢占匹配分支
    const preCid = route.query.cid != null ? String(route.query.cid).trim() : ''
    const preSlug = route.query.slug != null ? String(route.query.slug).trim() : ''
    if (preCid) {
      const idx = categories.value.findIndex(
        (c) => String(c.id) === preCid || String(c.slug) === preCid,
      )
      if (idx >= 0) defaultIndex = idx
    } else if (preSlug) {
      // 推荐接口的 slug 可能存的是中文显示名，需同时匹配分类名称
      const idx = categories.value.findIndex(
        (c) => c.slug === preSlug || c.name === preSlug,
      )
      if (idx >= 0) defaultIndex = idx
    }
    if (categories.value.length > 0) {
      currentFirstIndex.value = defaultIndex
    }

    scrollContainer = new InfinityScrollContainer({
      threshold: 100,
      coolingTime: 500,
      loadContent: (page, signal) => loadContent(page, requestGen, signal),
    })
    scrollContainer.loadFirst()
    scrollContainer.init()
  } catch (e) {
    console.error('分类初始化失败:', e)
    loading.value = false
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
  <div class="categories-head">
    <div class="tags-section">
      <div class="tags-container-1">
        <div
          v-for="(c, i) in categories"
          :key="'f-' + i"
          class="tag"
          :class="{ active: currentFirstIndex === i }"
          @click="selectFirst(i)"
        >{{ c.name }}</div>
      </div>
      <div class="tags-inner">
        <template v-for="(c, i) in categories" :key="'s-' + i">
          <div
            v-if="c.type === 'slug' && c.sub_categories"
            class="tags-container-2"
            :data-parentslug="c.slug"
            :style="{ display: isSubVisible(c.slug) ? 'flex' : 'none' }"
          >
            <div
              v-for="sub in c.sub_categories"
              :key="sub.CID || sub.slug"
              class="tag"
              :class="{ active: currentSubSlugMap[c.slug] === sub.slug }"
              @click="selectSub(c.slug, sub.slug)"
            >{{ sub.name }}</div>
          </div>
        </template>
      </div>
    </div>

    <div class="sort">
      <div
        v-for="m in sortModes"
        :key="m.key"
        class="sort-item"
        :class="{ active: currentSortMode === m.key }"
        @click="selectSort(m.key)"
      >{{ m.label }}</div>
    </div>
  </div>

  <div class="categories-body">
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
</template>

<style scoped>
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