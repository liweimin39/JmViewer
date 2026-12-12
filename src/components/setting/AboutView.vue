<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import pkg from '../../../package.json'
// 许可文本随包内联，点击后直接弹窗查看，不需要跳转 GitHub
import licenseText from '../../../LICENSE?raw'
import noticeText from '../../../NOTICE?raw'
import { checkForUpdate } from '@/utils/versionCheck.js'
import '@/styles/setting.css'

const router = useRouter()

const appName = ref('JmViewer')
// Web 端没有原生包信息，回退到 package.json 中的版本号
const version = ref(pkg.version)

// 版本检查状态
const checking = ref(false)
const checkTip = ref('')
const latest = ref(null)
const showUpdate = ref(false)

// 许可/授权文本弹窗
const showDoc = ref(false)
const docTitle = ref('')
const docContent = ref('')

function openDoc(type) {
  if (type === 'license') {
    docTitle.value = 'MIT 许可'
    docContent.value = licenseText
  } else {
    docTitle.value = 'NOTICE'
    docContent.value = noticeText
  }
  showDoc.value = true
}

onMounted(async () => {
  if (Capacitor.isNativePlatform()) {
    try {
      const info = await App.getInfo()
      if (info?.name) appName.value = info.name
      if (info?.version) version.value = info.version
    } catch {
      // 获取失败时保留 package.json 版本
    }
  }
  // 进入页面时静默检查一次，失败不打扰用户
  runCheck({ silent: true })
})

async function runCheck({ silent = false } = {}) {
  if (checking.value) return
  checking.value = true
  if (!silent) checkTip.value = ''

  try {
    const result = await checkForUpdate(version.value)
    if (result.hasUpdate) {
      latest.value = result
      checkTip.value = `发现新版本 ${result.latestVersion}`
      if (!silent) showUpdate.value = true
    } else {
      latest.value = null
      checkTip.value = `已是最新版本（${version.value}）`
    }
  } catch (e) {
    console.warn('[版本检查] 失败:', e?.message || e)
    if (!silent) checkTip.value = '检查失败，请检查网络后重试'
  } finally {
    checking.value = false
  }
}

function handleCheckUpdate() {
  runCheck()
}

function goBack() {
  if (window.history.state && window.history.state.position > 0) {
    router.back()
  } else {
    router.push({ name: 'setting' })
  }
}
</script>

<template>
  <div class="setting-body">
    <div class="page-back-bar">
      <button class="page-back-btn" @click="goBack" aria-label="返回">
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

    <h1 class="title">关于</h1>

    <div class="options">
      <div class="about-head">
        <img class="about-logo" src="/icon.png" alt="JmViewer" />
        <div class="about-meta">
          <div class="about-name">{{ appName }}</div>
          <div class="about-version">版本 {{ version }}</div>
        </div>
      </div>

      <!-- 版本检查 -->
      <div class="option option-action">
        <div class="option-main">
          <span class="option-label">版本检查：</span>
          <span v-if="checkTip" class="uv-tip">{{ checkTip }}</span>
        </div>
        <button class="setting-action-btn uv-check" :disabled="checking" @click="handleCheckUpdate">
          {{ checking ? '检查中…' : '检查更新' }}
        </button>
      </div>

      <div class="option">
        <span class="option-label">应用简介：</span>
        <p class="about-text">
          基于 Jmcomic-webUI 重构的跨平台漫画阅读器，支持 Web / Android / iOS，并提供离线下载与本地阅读。
        </p>
      </div>

      <div class="option">
        <span class="option-label">项目地址：</span>
        <a
          class="option-link"
          href="https://github.com/liweimin39/JmViewer/"
          target="_blank"
          rel="noopener"
          >liweimin39/JmViewer</a
        >
      </div>

      <div class="option">
        <span class="option-label">源项目：</span>
        <a
          class="option-link"
          href="https://github.com/zrhcdy/Jmcomic-webUI"
          target="_blank"
          rel="noopener"
          >zrhcdy/Jmcomic-webUI</a
        >
      </div>

      <div class="option">
        <span class="option-label">开源许可：</span>
        <button type="button" class="option-doc-btn" @click="openDoc('license')">
          MIT（本项目与上游）
        </button>
      </div>

      <div class="option">
        <span class="option-label">上游许可：</span>
        <button type="button" class="option-doc-btn" @click="openDoc('notice')">
          查看 NOTICE
        </button>
        <p class="about-text">
          本项目基于 Jmcomic-webUI 修改，上游自 2026-12-13 起采用 MIT
          许可（Copyright (c) 2026 zhangronghua），本项目保留其版权与许可声明。
        </p>
      </div>

      <div class="option">
        <span class="option-label">技术栈：</span>
        <span class="about-inline">Vue 3 · Vite · Capacitor</span>
      </div>
    </div>

    <!-- 新版本提示 -->
    <div v-if="showUpdate && latest" class="uv-overlay" @click.self="showUpdate = false">
      <div class="uv-panel">
        <h3 class="uv-title">发现新版本</h3>
        <p class="uv-desc">当前 {{ version }} → 最新 {{ latest.latestVersion }}</p>
        <pre v-if="latest.notes" class="uv-notes">{{ latest.notes }}</pre>
        <div class="uv-actions">
          <button class="uv-btn" @click="showUpdate = false">稍后</button>
          <a
            class="uv-btn uv-primary"
            :href="latest.url"
            target="_blank"
            rel="noopener"
            @click="showUpdate = false"
            >前往下载</a
          >
        </div>
      </div>
    </div>
    <!-- 许可 / NOTICE 文本 -->
    <div v-if="showDoc" class="uv-overlay" @click.self="showDoc = false">
      <div class="uv-panel">
        <h3 class="uv-title">{{ docTitle }}</h3>
        <pre class="uv-notes">{{ docContent }}</pre>
        <div class="uv-actions">
          <button class="uv-btn" @click="showDoc = false">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.about-head {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px 20px;
}
.about-logo {
  width: 64px;
  height: 64px;
  border-radius: 14px;
  flex-shrink: 0;
}
.about-name {
  font-size: 22px;
  color: var(--theme-text-title);
}
.about-version {
  margin-top: 6px;
  font-size: 14px;
  color: var(--theme-text-weak);
}
.about-text {
  flex-basis: 100%;
  margin: 0;
  font-size: 15px;
  line-height: 1.7;
  color: var(--theme-text-option);
}
.about-inline {
  font-size: 15px;
  color: var(--theme-text-option);
}
/* 许可文本按钮：外观与链接一致，但改为应用内弹窗 */
.option-doc-btn {
  padding: 0;
  border: none;
  background: none;
  color: var(--theme-text-option);
  font-family: inherit;
  font-size: inherit;
  text-decoration: underline;
  cursor: pointer;
  text-align: left;
  line-height: 1.4;
}

/* 版本检查 */
.uv-tip {
  font-size: 13px;
  color: var(--theme-text-weak);
}
.uv-check:disabled {
  opacity: 0.6;
  cursor: default;
}
.uv-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.5);
}
.uv-panel {
  width: 100%;
  max-width: 420px;
  max-height: 90vh;
  overflow-y: auto;
  padding: 18px;
  box-sizing: border-box;
  border-radius: 12px;
  background: var(--theme-surface);
  color: var(--theme-text-body);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
}
.uv-title {
  margin: 0;
  font-size: 17px;
  color: var(--theme-text-heading);
}
.uv-desc {
  margin: 10px 0 0;
  font-size: 14px;
  color: var(--theme-text-muted);
}
.uv-notes {
  margin: 12px 0 0;
  max-height: 45vh;
  overflow-y: auto;
  padding: 10px;
  border-radius: 8px;
  background: var(--theme-neutral-bg);
  color: var(--theme-text-body);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.uv-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 14px;
}
.uv-btn {
  padding: 8px 16px;
  border: 1px solid var(--theme-border);
  border-radius: 6px;
  background: transparent;
  color: var(--theme-text-body);
  font-size: 14px;
  text-decoration: none;
  cursor: pointer;
}
.uv-primary {
  border-color: transparent;
  background: var(--theme-accent-main);
  color: var(--theme-text-on-accent);
}

/* 移动端保持「标签 + 内容」同一行，避免关于页条目被拆成上下两行 */
@media (max-width: 600px) {
  .options .option {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .options .option-label {
    flex-shrink: 0;
  }
}
</style>
