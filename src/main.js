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
