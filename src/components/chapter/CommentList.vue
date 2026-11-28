<script setup>
import { ref, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { jmApi } from '@/api/JmcomicApi.js'

const props = defineProps({ album: { type: Object, required: true } })

const comments = ref([])
const expanded = ref(false)
const loading = ref(false)
const finished = ref(false)
const innerRef = ref(null)

let page = 0
// 请求序号，卸载/切换漫画时作废尚未返回的请求
let requestId = 0
// 展开后自动补页的次数，避免接口异常时无限递归
let fillCount = 0
const MAX_FILL_PER_EXPAND = 20

async function loadMore() {
  if (loading.value || finished.value) return

  loading.value = true
  const current = ++requestId
  try {
    const data = await jmApi.getComicComments(props.album.id, page)
    if (current !== requestId) return

    const list = Array.isArray(data) ? data : []
    if (list.length === 0) {
      finished.value = true
      return
    }

    comments.value = comments.value.concat(list)
    page++

    // 已加载数量达到评论总数时直接结束，避免多余请求
    const total = Number(props.album.comment_total) || 0
    if (total > 0 && comments.value.length >= total) {
      finished.value = true
    }
  } catch (e) {
    if (current === requestId) console.warn('加载评论失败:', e)
  } finally {
    if (current === requestId) loading.value = false
  }

  // 展开且内容不足一屏时继续补页，保证可以持续滚动
  if (expanded.value && !finished.value) {
    await nextTick()
    fillIfNeeded()
  }
}

function fillIfNeeded() {
  const el = innerRef.value
  if (!el || loading.value || finished.value) return
  if (fillCount >= MAX_FILL_PER_EXPAND) return
  if (el.scrollHeight <= el.clientHeight + 80) {
    fillCount++
    loadMore()
  }
}

function expand() {
  if (expanded.value) return
  expanded.value = true
  fillCount = 0
  // 展开后先补一页，再由滚动触发后续分页
  nextTick(() => fillIfNeeded())
}

function onScroll() {
  if (!expanded.value) return
  const el = innerRef.value
  if (!el) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
    loadMore()
  }
}

onMounted(loadMore)

// 同路由切换漫画时组件会复用，需要重置评论状态
watch(
  () => props.album.id,
  () => {
    requestId++
    comments.value = []
    page = 0
    finished.value = false
    expanded.value = false
    loading.value = false
    fillCount = 0
    loadMore()
  },
)

onBeforeUnmount(() => {
  requestId++
})
</script>

<template>
  <div class="comment">
    <h1>评论({{ album.comment_total || 0 }})：</h1>
    <div
      ref="innerRef"
      class="comment-inner"
      :class="{ 'is-expanded': expanded }"
      @scroll="onScroll"
    >
      <div v-for="(c, i) in comments" :key="i" class="comment-item">
        <div class="user-head">
          <img :src="jmApi.getUserPhotoURL(c.photo)" alt="head" />
        </div>
        <div class="user-info">
          <h2>{{ c.username }}</h2>
          <p class="comment-text" v-html="c.content"></p>
        </div>
      </div>
      <div v-if="loading" class="comment-loading">加载中…</div>
      <div v-else-if="finished" class="comment-empty">
        {{ comments.length === 0 ? '暂无评论' : '没有更多了' }}
      </div>
    </div>
    <div v-if="!expanded" class="comment-lock" @click="expand">已锁定</div>
  </div>
</template>
