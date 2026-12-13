<script setup>
import { ref } from 'vue'
import { setting } from './Setting.js'
import { ServerSpeedTester } from './ServerSpeedTester.js'

const servers = ['图源1', '图源2', '图源3', '图源4', '图源5', '图源6']
const activeIndex = ref(Number(setting.using_imgserver_index) || 0)
const open = ref(false)

const tester = new ServerSpeedTester()
const testing = ref(false)
const tested = ref(false)
// 每台图源的测速结果：{ text, success, fastest }
const speedMap = ref({})
let bestTime = Infinity

// 点主按钮：切换展开/收起
function toggle() {
  open.value = !open.value
}

// 点某个图源：切换 + 自动收起
function select(i) {
  activeIndex.value = i
  setting.setOption('using_imgserver_index', i)
  open.value = false
}

function applyResult(result) {
  const map = { ...speedMap.value }

  if (!result.success) {
    map[result.index] = { text: result.error || '失败', success: false, fastest: false }
    speedMap.value = map
    return
  }

  if (result.time < bestTime) {
    bestTime = result.time
    for (const key of Object.keys(map)) {
      if (map[key].fastest) map[key] = { ...map[key], fastest: false }
    }
    map[result.index] = {
      text: `${Math.round(result.time)}ms`,
      success: true,
      fastest: true,
    }
    // 自动切到当前最快的图源
    activeIndex.value = result.index
    setting.setOption('using_imgserver_index', result.index)
  } else {
    map[result.index] = {
      text: `${Math.round(result.time)}ms`,
      success: true,
      fastest: false,
    }
  }
  speedMap.value = map
}

async function runSpeedTest() {
  if (testing.value) return
  testing.value = true
  speedMap.value = {}
  bestTime = Infinity
  try {
    await tester.test(applyResult)
  } finally {
    testing.value = false
    tested.value = true
  }
}
</script>

<template>
  <div class="switch-server" @click="toggle">
    <span>图源{{ activeIndex + 1 }}</span>
    <div class="sh-sr-cr" :class="{ open }">
      <div
        class="server-speed-test"
        :class="{ testing }"
        @click.stop="runSpeedTest"
      >
        {{ testing ? '测速中…' : tested ? '重新测速' : '快捷测速' }}
      </div>
      <div
        v-for="(n, i) in servers"
        :key="i"
        class="server-name"
        :class="{ active: i === activeIndex }"
        @click.stop="select(i)"
      >
        {{ n }}
        <span
          v-if="speedMap[i]"
          class="speed-ms"
          :class="{ failed: !speedMap[i].success, fastest: speedMap[i].fastest }"
        >
          {{ speedMap[i].text }}
        </span>
      </div>
    </div>
  </div>
</template>
