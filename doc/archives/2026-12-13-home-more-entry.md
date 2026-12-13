# 2026-12-13 首页推荐板块新增「查看更多」入口

## 背景

首页推荐分区只有横向滚动，无法进入对应板块的完整列表；同时需要区分两类板块：
真正的分类板块应复用分类页并自动定位，特殊推荐板块需要独立的完整列表页。

## 变更文件

- `src/components/index/RecommendationsSection.vue`
- `src/views/PromoteSectionView.vue`（新增）
- `src/views/CategoriesView.vue`
- `src/router/index.js`
- `src/api/JmcomicApi.js`
- 代理仓库 `JmViewer_JMComicApi-proxy`：`src/core/handler.js`

## 具体改动

1. `RecommendationsSection` 标题行右侧新增「查看更多」，按 `section.type` 分流：
   - `promote` → `/promote-section/:id`；
   - `category_id` / `not_in_category_id` → `/categories?cid=&slug=`；
   - `library` / `novels` 不显示入口；窄屏缩小字号与间距。
2. 新增 `PromoteSectionView`：基于 `/promote_list?id=&page=` 无限滚动，先取板块信息拿标题；
   接口页码从 0 开始、滚动容器从 1 开始，请求时 `page - 1`，累计条数达到 `total` 后显示「没有更多了」；
   顶部返回键复用登录页返回样式，无历史时回首页；失败保留重试入口。
3. `CategoriesView` 支持路由预选分类：`cid` 为空串视为未提供（此前会抢占匹配分支导致不定位）；
   `slug` 同时匹配分类的 `slug` 与中文 `name`（promote 接口的 `slug` 存的是中文名）。
4. `JmcomicApi` 新增 `getPromoteList(sectionId, page, signal)`，直连走 `/promote_list`，代理模式走转发。
5. 代理白名单补 `'/promote_list': { upstream: '/promote_list', params: ['id', 'page'] }`；
   EdgeOne 重新部署后根路径 `endpoints` 已包含该接口，线上验证通过。

## 验证

- `npm run build` 通过。
- 页面点击后 URL 正确：promote 板块进入独立页，分类板块进入分类页并选中对应分类。
- 代理根路径 `endpoints` 含 `/promote_list`，代理模式无限滚动正常。
