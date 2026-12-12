import { reactive } from 'vue'

/**
 * 全局反馈状态：Toast 队列与应用内确认弹窗
 * 通过 FeedbackHost 组件统一渲染，避免使用原生的 alert / confirm
 */
export const feedbackState = reactive({
  toasts: [],
  confirm: null,
})

let toastSeq = 0

/**
 * 显示一条 Toast
 * @param {string} message - 文本内容，支持换行
 * @param {'info'|'success'|'error'} [type] - 类型，决定颜色
 * @param {number} [duration] - 自动关闭时间（毫秒），传 0 不自动关闭
 */
export function toast(message, type = 'info', duration = 2400) {
  const id = ++toastSeq
  feedbackState.toasts.push({ id, message: String(message ?? ''), type })
  if (duration > 0) {
    setTimeout(() => dismissToast(id), duration)
  }
  return id
}

/** 关闭指定 Toast */
export function dismissToast(id) {
  const index = feedbackState.toasts.findIndex((t) => t.id === id)
  if (index !== -1) feedbackState.toasts.splice(index, 1)
}

/**
 * 打开确认弹窗，返回 Promise<boolean>
 * 可传字符串直接作为提示内容
 */
export function confirmDialog(options = {}) {
  const config = typeof options === 'string' ? { message: options } : options
  return new Promise((resolve) => {
    feedbackState.confirm = {
      title: config.title || '确认操作',
      message: config.message || '',
      confirmText: config.confirmText || '确定',
      cancelText: config.cancelText || '取消',
      danger: config.danger !== false,
      resolve,
    }
  })
}

/** 关闭确认弹窗并回传结果 */
export function closeConfirm(result) {
  const current = feedbackState.confirm
  feedbackState.confirm = null
  current?.resolve?.(result)
}
