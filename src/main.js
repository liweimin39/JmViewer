// ★ 第一行！必须在所有 import 之前
import 'core-js/actual'
import 'core-js/actual/promise/with-resolvers' // 保险：显式补
import { logger } from '@/utils/logger.js'
import './styles/theme.css'
import './styles/basic.css'

logger.init()

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { setting } from '@/components/general/Setting.js'
import { jmApi } from '@/api/JmcomicApi.js'

/**
 * Android 9 WebView（Chrome 66~70）支持 grid 的 gap，但不支持 flex 的 gap，
 * 且 @supports (gap) 无法区分两者。这里做一次性布局探测，命中旧内核时挂 .no-flex-gap，
 * 由各样式表末尾的回退规则补间距。
 */
function markFlexGapSupport() {
  try {
    const box = document.createElement('div')
    box.style.cssText =
      'position:absolute;left:-9999px;top:0;width:1px;display:flex;flex-direction:column;gap:1px'
    const child = document.createElement('div')
    child.style.cssText = 'width:1px;height:0'
    box.appendChild(child)
    document.documentElement.appendChild(box)
    const supported = box.getBoundingClientRect().height >= 1
    box.remove()
    if (!supported) document.documentElement.classList.add('no-flex-gap')
  } catch {
    document.documentElement.classList.add('no-flex-gap')
  }
}

markFlexGapSupport()

async function bootstrap() {
  setting.init()
  try {
    await jmApi.init()
  } catch (e) {
    console.error('jmApi 初始化失败（可能是网络问题，页面仍会挂载）:', e)
  }
  createApp(App).use(router).mount('#app')
}

bootstrap().catch((error) => {
  // logger 已在模块加载时接管全局 error / unhandledrejection，这里只兜启动链路
  logger.error('[启动失败]', error)
})
