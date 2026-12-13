# 2026-12-12 统一各列表页的分页与到底判断

## 背景

各接口返回结构不一致：最新是纯数组（无 total），分类是数组/对象（可能带 total），
收藏是数组（带 total），追踪用 totalCnt，通知是纯数组（无 total）。
原代码各自解析，导致部分页面到底后仍在请求空页、收藏缺总数时只加载一页、最新与分类没有到底提示。

## 变更文件

- `src/utils/pagination.js`（新增）
- `src/styles/basic.css`
- `src/views/SearchView.vue`
- `src/views/LatestView.vue`
- `src/views/CategoriesView.vue`
- `src/components/user/UserProfile.vue`

## 具体改动

1. 新增 `pagination.js`：
   - `extractList(data, keys)`：纯数组直接返回，否则按 `content / list / item / data` 取列表；
   - `extractTotal(data)`：兼容 `total / totalCnt / total_count`，缺失返回 `null`；
   - `PAGE_SIZE = 80` 统一常量。
2. 判断规则统一：
   - 有总数：`maxPage = max(1, ceil(total / 80))`，当前页 `>= maxPage` 视为到底；
   - 无总数：本页条数 `< 80` 视为到底，并把 `maxPageIndex` 设为当前页，停止后续请求。
3. 搜索页、最新页、分类页复用同一规则，并在列表底部显示「没有更多了」。
4. 用户页：
   - 收藏、追踪：每页 20 条，支持纯数组或 `{list, total}` / `{item, totalCnt}`，缺总数时按 20 条兜底；
   - 通知：支持纯数组且无总数，以「本页为空」作为到底依据，未读数量按当前页统计。
5. `.comics-end-tip` 样式移到全局 `basic.css`，避免三个页面重复定义。

## 验证

- `npm run build` 通过。
- 各页面末页后不再请求下一页；不足一页、恰好整页、多页三种情况均能正确判断。
