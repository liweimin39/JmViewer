<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import LogsPanel from '@/components/setting/LogsPanel.vue'
import CustomThemeEditor from '@/components/setting/CustomThemeEditor.vue'
import { offlineStorage } from '@/utils/offlineStorage.js'
import { setting } from '@/components/general/Setting.js'
import { jmApi } from '@/api/JmcomicApi.js'
import { useDisclaimer } from '@/composables/useDisclaimer.js'
import { toast, confirmDialog } from '@/utils/feedback.js'
import '@/styles/setting.css'

const router = useRouter()
const showLogs = ref(false)
const { open: openDisclaimer } = useDisclaimer()

// 主题配色：取值与色卡照搬原项目 Jmcomic-webUI
const theme = ref(setting.app_theme)
const themeOptions = [
  { value: 'pink', name: '粉色', color: '#f8bbd0' },
  { value: 'blue', name: '蓝色', color: '#bcdcf5' },
  { value: 'green', name: '绿色', color: '#bdebd5' },
  { value: 'purple', name: '紫色', color: '#d9c6f5' },
  { value: 'gray', name: '灰白', color: '#b8b8b8' },
  { value: 'dark', name: '深色', color: '#3a2830' },
  { value: 'orange', name: '橙色', color: '#f0b890' },
  { value: 'deep-orange', name: '深橙', color: '#3a1c10' },
]

const customThemes = ref(setting.customThemes)
const editorOpen = ref(false)
const editingTheme = ref(null)

function pickTheme(value) {
  setting.setTheme(value)
  theme.value = value
}

function openCustomEditor(ct) {
  editingTheme.value = ct ? { id: ct.id, name: ct.name, colors: { ...ct.colors } } : null
  editorOpen.value = true
}

function refreshCustomThemes() {
  customThemes.value = setting.customThemes
  theme.value = setting.app_theme
  editorOpen.value = false
}

function handleSaveCustom(data) {
  setting.saveCustomTheme(data)
  refreshCustomThemes()
}

async function handleDeleteCustom() {
  const current = editingTheme.value
  if (!current) return
  const ok = await confirmDialog({ message: `确定删除自定义主题「${current.name}」吗？` })
  if (!ok) return
  setting.deleteCustomTheme(current.id)
  refreshCustomThemes()
}

// 漫画图片加载方式：direct = 原实现，blob = 先取字节再用 blob 渲染
const loadMode = ref(setting.img_load_mode)
const loadModes = [
  { value: 'direct', name: '原图直链' },
  { value: 'blob', name: 'Blob 加载' },
]

function pickLoadMode(value) {
  setting.setOption('img_load_mode', value)
  loadMode.value = value
}

// 漫画阅读设置已拆到独立页面（参考 LocalDataSettings）
function goReader() {
  router.push({ name: 'setting-reader' })
}

// API 代理设置页
const proxyModeText = computed(() => (jmApi.proxyEnabled ? '已启用' : '直连'))

function goApiProxy() {
  router.push({ name: 'setting-api-proxy' })
}

// 缓存文件占用（临时文件 + 网页缓存）
const cacheSize = ref(0)
const tmpSize = ref(0)
const webCacheSize = ref(0)
const cacheSizeReady = ref(false)

function formatSize(bytes) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB'
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB'
}

const cacheSizeText = computed(() =>
  cacheSizeReady.value ? formatSize(cacheSize.value) : '计算中…',
)

const cacheSizeDetail = computed(() =>
  cacheSizeReady.value
    ? `临时文件 ${formatSize(tmpSize.value)} · 网页缓存 ${formatSize(webCacheSize.value)}`
    : '正在统计临时文件与网页缓存…',
)

async function refreshCacheSize() {
  try {
    const [tmp, web] = await Promise.all([
      offlineStorage.getTmpSize(),
      offlineStorage.getWebCacheSize(),
    ])
    tmpSize.value = tmp
    webCacheSize.value = web
    cacheSize.value = tmp + web
  } catch {
    tmpSize.value = 0
    webCacheSize.value = 0
    cacheSize.value = 0
  } finally {
    cacheSizeReady.value = true
  }
}

onMounted(refreshCacheSize)

async function handleClearCache() {
  const ok = await confirmDialog({
    message: '确定清理缓存文件吗？将同时清理临时文件与网页缓存的图片',
  })
  if (!ok) return
  try {
    const { failed } = await offlineStorage.clearTmp()
    const { supported, cleared } = await offlineStorage.clearImageCache()

    const notes = [
      failed > 0 ? `临时文件清理完成，但有 ${failed} 项删除失败` : '临时文件已清理',
    ]
    if (cleared) notes.push('网页图片缓存已清理')
    else if (supported) notes.push('网页图片缓存清理失败')
    else notes.push('当前平台无法清理浏览器图片缓存')
    toast(notes.join('\n'), failed > 0 ? 'error' : 'success')
    refreshCacheSize()
  } catch (e) {
    toast('清理失败：' + (e?.message || '未知错误'), 'error')
  }
}

function goLocalData() {
  router.push({ name: 'setting-local-data' })
}

function goAbout() {
  router.push({ name: 'about' })
}
</script>

<template>
  <div class="setting-body">
    <h1 class="title">设置</h1>

    <div class="options">
      <h2 class="setting-group-title">阅读与显示</h2>

      <!-- ★ 漫画阅读（可点击，进入独立页面） -->
      <div class="option option-clickable" @click="goReader">
        <span class="option-label">漫画阅读</span>
        <svg
          class="option-arrow"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </div>

      <!-- 图片加载方式 -->
      <div class="option">
        <span class="option-label">图片加载方式：</span>
        <div class="theme-list">
          <button
            v-for="m in loadModes"
            :key="m.value"
            class="theme-item"
            :class="{ active: loadMode === m.value }"
            @click="pickLoadMode(m.value)"
          >
            <span>{{ m.name }}</span>
          </button>
        </div>
        <p class="section-tip">
          Blob 加载：先取图片字节再渲染，可避免解密失败与 base64 内存膨胀；切换后重新进入章节生效
        </p>
      </div>

      <!-- 主题配色 -->
      <div class="option">
        <span class="option-label">主题配色：</span>
        <div class="theme-list">
          <button
            v-for="t in themeOptions"
            :key="t.value"
            class="theme-item"
            :class="{ active: theme === t.value }"
            @click="pickTheme(t.value)"
          >
            <span class="theme-dot" :style="{ background: t.color }"></span>
            <span>{{ t.name }}</span>
          </button>
          <div
            v-for="ct in customThemes"
            :key="ct.id"
            class="theme-item theme-item-custom"
            :class="{ active: theme === `custom:${ct.id}` }"
            @click="pickTheme(`custom:${ct.id}`)"
          >
            <span
              class="theme-dot"
              :style="{ background: `linear-gradient(135deg, ${ct.colors.bg} 50%, ${ct.colors.accent} 50%)` }"
            ></span>
            <span>{{ ct.name }}</span>
            <span class="theme-edit" title="编辑" @click.stop="openCustomEditor(ct)">✎</span>
          </div>
          <button class="theme-item theme-item-add" @click="openCustomEditor(null)">
            ＋ 自定义
          </button>
        </div>
        <p class="section-tip">可保存多套自定义主题，点击「✎」修改配色，保存后立即应用</p>
      </div>

      <h2 class="setting-group-title">网络与数据</h2>

      <!-- ★ API 代理（可点击，进入独立页面） -->
      <div class="option option-clickable" @click="goApiProxy">
        <span class="option-label">API 代理</span>
        <span class="option-value">{{ proxyModeText }}</span>
        <svg
          class="option-arrow"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </div>

      <!-- ★ 本地数据管理（可点击，进入独立页面） -->
      <div class="option option-clickable" @click="goLocalData">
        <span class="option-label">本地数据管理</span>
        <svg
          class="option-arrow"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </div>

      <!-- 缓存文件（临时文件 + 网页图片缓存） -->
      <div class="option option-action">
        <div class="option-main">
          <span class="option-label">缓存文件：</span>
          <span class="tmp-size">占用 {{ cacheSizeText }}</span>
        </div>
        <button class="setting-action-btn" @click="handleClearCache">清理缓存文件</button>
        <p class="section-tip">
          {{ cacheSizeDetail }}；清理会同时删除临时文件与网页缓存的图片（Android / iOS 清理 WebView 缓存，Web 端由浏览器管理）
        </p>
      </div>

      <h2 class="setting-group-title">其他</h2>

      <!-- 开发者日志 -->
      <div class="option option-action">
        <span class="option-label">开发者日志：</span>
        <button class="setting-action-btn" @click="showLogs = true">查看 / 导出</button>
      </div>

      <!-- 免责声明 -->
      <div class="option option-clickable" @click="openDisclaimer">
        <span class="option-label">免责声明</span>
        <svg
          class="option-arrow"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </div>

      <!-- 关于 -->
      <div class="option option-clickable" @click="goAbout">
        <span class="option-label">关于</span>
        <svg
          class="option-arrow"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </div>
    </div>
  </div>

  <LogsPanel v-if="showLogs" @close="showLogs = false" />
  <CustomThemeEditor
    :open="editorOpen"
    :theme="editingTheme"
    @close="editorOpen = false"
    @save="handleSaveCustom"
    @delete="handleDeleteCustom"
  />
</template>
