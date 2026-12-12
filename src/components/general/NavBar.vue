<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { jmApi } from '@/api/JmcomicApi.js'
import { useUser } from '@/composables/useUser.js'

const router = useRouter()
const route = useRoute()
const { userInfo } = useUser()

const drawerOpen = ref(false)
const drawerDisplay = ref('none') // 控制 display: none / block
const keyword = ref('')

// 顶部账号区：未登录显示「登录」，已登录显示头像与用户名
const displayName = computed(() => userInfo.value?.username || '登录')
const avatarUrl = computed(() => {
  const photo = userInfo.value?.photo
  return photo ? jmApi.getUserPhotoURL(photo) : ''
})
const avatarFailed = ref(false)
watch(avatarUrl, () => {
  avatarFailed.value = false
})
const showAvatar = computed(() => !!avatarUrl.value && !avatarFailed.value)

const navItems = [
  { name: '主页', to: '/' },
  { name: '最新', to: '/latest' },
  { name: '分类', to: '/categories' },
  { name: '下载', to: '/downloads' },
  { name: '离线', to: '/offline' },
  { name: '设置', to: '/setting' },
]

// ---- 抽屉开合：用两步动画还原原 CSS 过渡 ----
function openDrawer() {
  drawerDisplay.value = 'block'
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      drawerOpen.value = true
    }),
  )
}
function closeDrawer() {
  drawerOpen.value = false
  setTimeout(() => {
    drawerDisplay.value = 'none'
  }, 400) // 与 CSS transition 时间对齐
}

function onSearch() {
  const v = keyword.value.trim()
  if (!v) return
  router.push({ name: 'search', query: { sq: v } })
  keyword.value = ''
  closeDrawer()
}

function isActive(to) {
  return to !== null && route.path === to
}
</script>

<template>
  <nav class="nav">
    <div class="page-list-btn" @click="openDrawer">
      <div class="btn-inner"></div>
      <div class="btn-inner"></div>
      <div class="btn-inner"></div>
    </div>
    <div class="logo">JmViewer</div>
    <div class="search">
      <form @submit.prevent="onSearch">
        <input type="search" placeholder="搜索" v-model="keyword" />
      </form>
    </div>
  </nav>

  <nav
    class="mob-nav"
    :class="{ show: drawerOpen }"
    :style="{ display: drawerDisplay }"
    @click.self="closeDrawer"
  >
    <div class="mn-inner">
      <!-- 侧边栏账号区：头像 + 用户名，点击进入用户页 -->
      <RouterLink
        class="mn-account"
        to="/user"
        :class="{ active: route.path === '/user' }"
        :title="displayName"
        @click="closeDrawer()"
      >
        <img
          v-if="showAvatar"
          class="mn-avatar"
          :src="avatarUrl"
          alt=""
          @error="avatarFailed = true"
        />
        <span v-else class="mn-avatar mn-avatar-fallback" aria-hidden="true">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
          </svg>
        </span>
        <span class="mn-account-text">
          <span class="mn-account-name">{{ displayName }}</span>
          <span class="mn-account-sub">{{ userInfo ? '个人主页' : '登录后同步收藏与追踪' }}</span>
        </span>
      </RouterLink>
      <div class="mn-items-cr">
        <RouterLink
          v-for="(item, i) in navItems"
          :key="i"
          class="mn-item"
          :class="{ active: isActive(item.to) }"
          :to="item.to || route.fullPath"
          @click="item.to && closeDrawer()"
          >{{ item.name }}</RouterLink
        >
      </div>
    </div>
  </nav>
</template>
