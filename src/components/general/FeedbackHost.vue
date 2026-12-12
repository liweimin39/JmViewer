<script setup>
import { feedbackState, dismissToast, closeConfirm } from '@/utils/feedback.js'
</script>

<template>
  <Teleport to="body">
    <!-- Toast 队列 -->
    <TransitionGroup name="fb-toast" tag="div" class="fb-toast-stack">
      <div
        v-for="item in feedbackState.toasts"
        :key="item.id"
        class="fb-toast"
        :class="`fb-toast-${item.type}`"
        @click="dismissToast(item.id)"
      >
        {{ item.message }}
      </div>
    </TransitionGroup>

    <!-- 确认弹窗 -->
    <div v-if="feedbackState.confirm" class="fb-overlay" @click.self="closeConfirm(false)">
      <div class="fb-panel" role="dialog" aria-modal="true">
        <h3 class="fb-title">{{ feedbackState.confirm.title }}</h3>
        <p class="fb-message">{{ feedbackState.confirm.message }}</p>
        <div class="fb-actions">
          <button type="button" class="fb-btn" @click="closeConfirm(false)">
            {{ feedbackState.confirm.cancelText }}
          </button>
          <button
            type="button"
            class="fb-btn fb-primary"
            :class="{ 'fb-danger': feedbackState.confirm.danger }"
            @click="closeConfirm(true)"
          >
            {{ feedbackState.confirm.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* ============ Toast ============ */
.fb-toast-stack {
  position: fixed;
  left: 50%;
  bottom: 72px;
  z-index: 20000;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: 84vw;
  transform: translateX(-50%);
  pointer-events: none;
}
.fb-toast {
  padding: 10px 16px;
  border-radius: 8px;
  background: var(--theme-menu-bg);
  color: var(--theme-text-option);
  border: 1px solid var(--theme-border-soft);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-line;
  word-break: break-word;
  pointer-events: auto;
  cursor: pointer;
}
.fb-toast-success {
  color: var(--theme-accent-main);
  border-color: var(--theme-accent-main);
}
.fb-toast-error {
  color: var(--theme-danger);
  border-color: var(--theme-danger);
}
.fb-toast-enter-active,
.fb-toast-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}
.fb-toast-enter-from,
.fb-toast-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

/* ============ 确认弹窗 ============ */
.fb-overlay {
  position: fixed;
  inset: 0;
  z-index: 20001;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.5);
  box-sizing: border-box;
}
.fb-panel {
  width: min(340px, 100%);
  padding: 20px;
  border-radius: 12px;
  background: var(--theme-surface);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
  box-sizing: border-box;
}
.fb-title {
  margin: 0;
  font-size: 17px;
  color: var(--theme-text-title);
}
.fb-message {
  margin: 10px 0 18px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--theme-text-muted);
  white-space: pre-line;
  word-break: break-word;
}
.fb-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.fb-btn {
  padding: 8px 18px;
  border-radius: 8px;
  border: 1px solid var(--theme-border-soft);
  background: transparent;
  color: var(--theme-text-option);
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;
  -webkit-tap-highlight-color: transparent;
}
.fb-btn:hover {
  background: var(--theme-neutral-bg);
}
.fb-primary {
  border-color: transparent;
  background: var(--theme-accent-main);
  color: var(--theme-text-on-accent);
}
.fb-primary:hover {
  background: var(--theme-accent-main);
  opacity: 0.9;
}
.fb-primary.fb-danger {
  background: var(--theme-danger);
  color: var(--theme-text-inverse);
}
</style>
