<script setup>
import { ref, watch } from 'vue'
import {
  CUSTOM_COLOR_FIELDS,
  DEFAULT_COLORS,
  contrastText,
  normalizeCustomName,
} from '@/utils/customTheme.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  theme: { type: Object, default: null },
})
const emit = defineEmits(['close', 'save', 'delete'])

const name = ref('')
const colors = ref({ ...DEFAULT_COLORS })

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.theme?.name || '我的主题'
    colors.value = { ...DEFAULT_COLORS, ...(props.theme?.colors || {}) }
  },
)

function applyHex(key, event) {
  const raw = String(event.target.value || '').trim()
  const match = /^#?([0-9a-f]{6})$/i.exec(raw)
  if (match) {
    // 支持省略 # 和大小写，统一转成小写 #rrggbb
    colors.value[key] = '#' + match[1].toLowerCase()
  }
  // 非法输入恢复为当前有效色值
  event.target.value = colors.value[key]
}

function handleSave() {
  emit('save', {
    id: props.theme?.id || null,
    name: normalizeCustomName(name.value),
    colors: { ...colors.value },
  })
}
</script>

<template>
  <div v-if="open" class="ct-overlay" @click.self="emit('close')">
    <div class="ct-panel">
      <div class="ct-header">
        <h3>{{ theme ? '编辑自定义主题' : '新建自定义主题' }}</h3>
        <button class="ct-close" @click="emit('close')">✕</button>
      </div>

      <label class="ct-name">
        <span>主题名称</span>
        <input v-model="name" maxlength="12" placeholder="我的主题" />
      </label>

      <div class="ct-fields">
        <label v-for="field in CUSTOM_COLOR_FIELDS" :key="field.key" class="ct-field">
          <span>{{ field.label }}</span>
          <input
            type="color"
            :value="colors[field.key]"
            @input="colors[field.key] = $event.target.value"
          />
          <input
            class="ct-hex"
            type="text"
            maxlength="7"
            spellcheck="false"
            :value="colors[field.key]"
            @change="applyHex(field.key, $event)"
          />
        </label>
      </div>

      <div
        class="ct-preview"
        :style="{ background: colors.bg, color: colors.text, borderColor: colors.border }"
      >
        <span
          class="ct-preview-card"
          :style="{ background: colors.card, borderColor: colors.border }"
        >
          卡片
        </span>
        <span
          class="ct-preview-primary"
          :style="{ background: colors.primary, color: contrastText(colors.primary) }"
        >
          主色
        </span>
        <span
          class="ct-preview-accent"
          :style="{ background: colors.accent, color: contrastText(colors.accent) }"
        >
          强调色
        </span>
      </div>

      <div class="ct-actions">
        <button v-if="theme" class="ct-btn danger" @click="emit('delete')">删除</button>
        <span class="ct-spacer"></span>
        <button class="ct-btn" @click="emit('close')">取消</button>
        <button class="ct-btn primary" @click="handleSave">保存并应用</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ct-overlay {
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
.ct-panel {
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
.ct-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ct-header h3 {
  margin: 0;
  font-size: 17px;
  color: var(--theme-text-heading);
}
.ct-close {
  padding: 4px 6px;
  border: none;
  background: none;
  color: var(--theme-text-muted);
  font-size: 18px;
  cursor: pointer;
}
.ct-name {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 14px 0;
  font-size: 14px;
  color: var(--theme-text-muted);
}
.ct-name input {
  padding: 8px 10px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 6px;
  background: var(--theme-input-bg);
  color: var(--theme-text-body);
  font-size: 15px;
  outline: none;
}
.ct-name input:focus {
  border-color: var(--theme-accent-main);
}
.ct-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.ct-field {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 8px;
  background: var(--theme-accent-wash);
  font-size: 14px;
}
.ct-field span {
  flex: 1;
}
.ct-field code {
  font-size: 11px;
  color: var(--theme-text-weak);
}
.ct-field input {
  width: 34px;
  height: 26px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
}
.ct-hex {
  width: 66px;
  height: 26px;
  padding: 0 4px;
  box-sizing: border-box;
  border: 1px solid var(--theme-border-soft);
  border-radius: 4px;
  background: var(--theme-surface);
  color: var(--theme-text-body);
  font-size: 11px;
  font-family: monospace;
  cursor: text;
  outline: none;
}
.ct-hex:focus {
  border-color: var(--theme-accent-main);
}
.ct-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 14px 0;
  padding: 12px;
  border: 1px dashed;
  border-radius: 8px;
  font-size: 14px;
}
.ct-preview-card {
  padding: 6px 10px;
  border: 1px solid;
  border-radius: 6px;
}
.ct-preview-primary,
.ct-preview-accent {
  padding: 6px 10px;
  border-radius: 6px;
}
.ct-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ct-spacer {
  flex: 1;
}
.ct-btn {
  padding: 8px 14px;
  border: 1px solid var(--theme-border-soft);
  border-radius: 6px;
  background: var(--theme-neutral-bg);
  color: var(--theme-text-body);
  font-size: 14px;
  cursor: pointer;
}
.ct-btn.primary {
  border-color: var(--theme-accent-main);
  background: var(--theme-accent-main);
  color: var(--theme-text-on-accent);
}
.ct-btn.danger {
  border-color: var(--theme-danger-border);
  background: var(--theme-danger-soft);
  color: var(--theme-danger);
}
</style>
