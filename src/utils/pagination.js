// 列表分页的统一解析工具
// 各接口返回结构不一致：纯数组、{content, total}、{list, total}、{item, totalCnt} 等

// 每页条数，和后端分页保持一致
export const PAGE_SIZE = 80
// 账号类列表（收藏、追踪）每页 20 条，与其他列表不同
export const ACCOUNT_PAGE_SIZE = 20

/**
 * 取出列表：纯数组直接返回，对象按常见字段依次查找
 * @param {*} data 接口响应
 * @param {string[]} [keys] 额外的包装字段顺序
 * @returns {Array}
 */
export function extractList(data, keys = ['content', 'list', 'item', 'data']) {
  if (Array.isArray(data)) return data
  if (!data || typeof data !== 'object') return []
  for (const key of keys) {
    if (Array.isArray(data[key])) return data[key]
  }
  return []
}

/**
 * 取出总数：兼容 total / totalCnt / total_count，缺失或非法时返回 null
 * @param {*} data 接口响应
 * @returns {number|null}
 */
export function extractTotal(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  for (const key of ['total', 'totalCnt', 'total_count']) {
    const value = data[key]
    if (value === undefined || value === null || value === '') continue
    const num = Number(value)
    if (Number.isFinite(num)) return num
  }
  return null
}
