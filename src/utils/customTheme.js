/**
 * 自定义主题：常用配色项 + 自动派生全部 CSS 变量 + localStorage 持久化
 * --------------------------------------------------------------------------
 * 1. 用户只需挑选 6 个常用颜色，其余变量按混色规则自动派生；
 * 2. 可保存多套主题，app_theme 里存 `custom:<id>` 指向当前使用的一套；
 * 3. 应用方式：把派生结果写成 <html> 的内联 CSS 变量，优先级高于主题类。
 */

const STORAGE_KEY = 'custom_themes'
const MAX_THEMES = 20
const NAME_MAX = 12
const HEX_RE = /^#[0-9a-fA-F]{6}$/

// 可编辑的常用配色项
export const CUSTOM_COLOR_FIELDS = [
  { key: 'bg', label: '背景' },
  { key: 'card', label: '卡片' },
  { key: 'text', label: '文字' },
  { key: 'primary', label: '主色' },
  { key: 'accent', label: '强调色' },
  { key: 'border', label: '边框' },
]

export const DEFAULT_COLORS = {
  bg: '#ffffff',
  card: '#fff3e8',
  text: '#3d2818',
  primary: '#e08850',
  accent: '#d47020',
  border: '#e8c0a0',
}

// ==================== 颜色工具 ====================

function parseHex(hex) {
  const match = HEX_RE.exec(String(hex || ''))
  if (!match) return [0, 0, 0]
  const num = parseInt(match[0].slice(1), 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function toHex(rgb) {
  return (
    '#' +
    rgb
      .map((value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0'))
      .join('')
  )
}

/** 两色混合，t=0 取 a，t=1 取 b */
function mix(a, b, t) {
  const from = parseHex(a)
  const to = parseHex(b)
  return toHex(from.map((value, i) => value + (to[i] - value) * t))
}

function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((value) => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** 该底色上应使用的文字色（用于色块预览、按钮文字） */
export function contrastText(hex) {
  // 以黑/白两种文字的对比度取更优的一个（亮度 0.179 是二者的分界点）
  return luminance(hex) > 0.179 ? '#1a1a1a' : '#ffffff'
}

// ==================== 变量派生 ====================

function buildVars(colors) {
  const bg = colors.bg
  const card = colors.card
  const text = colors.text
  const primary = colors.primary
  const accent = colors.accent
  const border = colors.border

  const dark = luminance(bg) < 0.4
  // 渐变色向亮/暗方向混合的目标色
  const toward = dark ? '#ffffff' : '#000000'
  const fade = (color, t) => mix(color, bg, t)

  const danger = dark ? '#ff6b6b' : '#b20e0e'
  const success = dark ? '#4ade80' : '#28a745'

  const vars = {
    /* 基础颜色 */
    '--theme-bg': bg,
    '--theme-text': text,
    '--theme-text-strong': mix(text, toward, 0.25),
    '--theme-text-title': accent,
    '--theme-text-heading': text,
    '--theme-text-option': text,
    '--theme-text-inverse': '#ffffff',
    '--theme-text-on-accent': contrastText(accent),
    '--theme-logo': primary,

    /* 主色 */
    '--theme-primary': primary,
    '--theme-primary-light': fade(primary, 0.55),
    '--theme-primary-lighter': fade(primary, 0.7),
    '--theme-primary-soft': fade(primary, 0.82),
    '--theme-primary-wash': fade(primary, 0.88),
    '--theme-card-bg': card,
    '--theme-menu-bg': mix(card, bg, 0.6),

    /* 强调色 */
    '--theme-accent': accent,
    '--theme-accent-light': fade(accent, 0.35),
    '--theme-accent-soft': fade(accent, 0.15),
    '--theme-accent-main': accent,
    '--theme-accent-pale': fade(accent, 0.5),
    '--theme-accent-muted': fade(accent, 0.4),
    '--theme-accent-bright': accent,
    '--theme-accent-strong': mix(accent, toward, 0.25),
    '--theme-accent-deep': mix(accent, toward, 0.45),

    /* 渐变色 */
    '--theme-gradient-end': fade(primary, 0.55),

    /* 边框线条 */
    '--theme-border': border,
    '--theme-border-light': fade(border, 0.45),
    '--theme-title-underline': border,

    /* 背景色 */
    '--theme-banner-bg': dark ? mix(bg, '#000000', 0.4) : mix(text, '#000000', 0.45),
    '--theme-neutral-bg': mix(bg, text, dark ? 0.12 : 0.07),
    '--theme-image-bg': fade(text, 0.45),

    /* 阴影 */
    '--theme-shadow': fade(border, 0.55),
    '--theme-shadow-strong': dark ? '#000000' : fade(text, 0.35),

    /* 遮罩与半透明 */
    '--theme-overlay': dark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(0, 0, 0, 0.5)',
    '--theme-overlay-strong': dark ? 'rgba(0, 0, 0, 0.78)' : 'rgba(0, 0, 0, 0.6)',
    '--theme-overlay-gradient': dark ? 'rgba(0, 0, 0, 0.9)' : 'rgba(0, 0, 0, 0.8)',
    '--theme-loading-overlay': dark ? 'rgba(0, 0, 0, 0.6)' : 'rgba(0, 0, 0, 0.15)',
    '--theme-input-bg': dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.5)',

    /* 加载动画 */
    '--theme-loading': accent,
    '--theme-loading-shadow': mix(accent, '#ffffff', 0.2),
    '--theme-loading-bg': mix(accent, toward, 0.3),
    '--theme-loading-glow': accent,

    /* 状态色 */
    '--theme-warning': dark ? '#ffb340' : '#ff9900',
    '--theme-warning-bg': dark ? 'rgb(120, 85, 40)' : 'rgb(255, 223, 174)',
    '--theme-danger': danger,

    /* 进度条 */
    '--theme-progress-bg': fade(accent, 0.65),
    '--theme-progress-border': fade(accent, 0.25),
    '--theme-progress-frame': text,

    /* 扩展变量 */
    '--theme-surface': card,
    '--theme-accent-wash': fade(accent, 0.86),
    '--theme-accent-wash-strong': fade(accent, 0.76),
    '--theme-text-body': text,
    '--theme-text-muted': fade(text, dark ? 0.35 : 0.4),
    '--theme-text-weak': fade(text, dark ? 0.55 : 0.6),
    '--theme-text-placeholder': fade(text, dark ? 0.7 : 0.72),
    '--theme-border-soft': fade(border, 0.72),
    '--theme-danger-soft': fade(danger, 0.9),
    '--theme-danger-border': fade(danger, 0.7),
    '--theme-success': success,
    '--theme-success-soft': fade(success, 0.9),
    '--theme-success-border': fade(success, 0.7),
  }

  return { vars, dark }
}

const VAR_KEYS = Object.keys(buildVars(DEFAULT_COLORS).vars)

// ==================== 应用 / 清除 ====================

/**
 * 把自定义主题写成 <html> 内联变量（调用前需先移除内置主题类）
 * @param {object} colors 6 个常用颜色
 */
export function applyCustomTheme(colors) {
  const { vars, dark } = buildVars(colors)
  const el = document.documentElement
  for (const key of VAR_KEYS) {
    el.style.setProperty(key, vars[key])
  }
  el.style.colorScheme = dark ? 'dark' : 'light'
}

/** 清除内联变量，切回内置主题类时调用 */
export function clearCustomThemeVars() {
  const el = document.documentElement
  for (const key of VAR_KEYS) {
    el.style.removeProperty(key)
  }
  el.style.removeProperty('color-scheme')
}

// ==================== 持久化 ====================

function normalizeColors(raw) {
  const colors = { ...DEFAULT_COLORS }
  for (const field of CUSTOM_COLOR_FIELDS) {
    const value = raw?.[field.key]
    if (typeof value === 'string' && HEX_RE.test(value)) {
      colors[field.key] = value.toLowerCase()
    }
  }
  return colors
}

export function normalizeCustomName(name) {
  return String(name || '').trim().slice(0, NAME_MAX) || '我的主题'
}

export function newCustomThemeId() {
  return 'ct' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

/** 读取全部自定义主题（自动过滤 / 修正脏数据） */
export function loadCustomThemes() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item) => item && typeof item.id === 'string' && item.id)
      .map((item) => ({
        id: item.id,
        name: normalizeCustomName(item.name),
        colors: normalizeColors(item.colors),
      }))
      .slice(0, MAX_THEMES)
  } catch {
    return []
  }
}

export function saveCustomThemes(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_THEMES)))
}

export function findCustomTheme(id) {
  return loadCustomThemes().find((theme) => theme.id === id) || null
}
