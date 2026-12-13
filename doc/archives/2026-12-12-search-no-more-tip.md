# 2026-12-12 搜索结果增加「没有更多了」提示

## 背景

搜索页虽然已用接口返回的 `total` 计算出 `maxPageIndex` 来停止加载，但加载到末页时没有任何提示，
用户无法判断是否还有内容。

## 变更文件

- `src/views/SearchView.vue`

## 具体改动

1. 新增 `noMore` 状态：每页返回后根据 `total` 计算 `maxPage = ceil(total / 80)`，
   当前页 `>= maxPage` 时置为 `true`；接口缺少 `total` 时，以「本页条数 < 80」兜底。
2. `initPage` / `research`（切换排序）时重置 `noMore`，避免沿用上一次搜索的状态。
3. 列表底部新增 `— 没有更多了 —` 提示，仅在无加载中、无错误且已有结果时显示。
4. 补充 `.comics-end-tip` 样式（居中、弱化颜色、13px）。

## 验证

- `npm run build` 通过。
- 结果不足一页、恰好整页、多页三种情况分别由 `total` 判断，末页后不再请求下一页。
