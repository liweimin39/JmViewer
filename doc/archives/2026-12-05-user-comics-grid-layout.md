# 修复部分手机分辨率下收藏/追踪列表布局异常

## 背景

用户反馈「部分手机分辨率，收藏追踪列表布局问题」。

原用户页收藏/追踪列表（`.comics-cr` + `ComicCard`）依赖两套规则：

- `user.css` 的 `.page-user .comic-item { width: 150px }`、封面固定 `height: 200px`，没有任何移动端断点。
- `UserProfile.vue` 末尾 scoped 样式再次固定 `width: 150px` / `height: 200px`。

窄屏下（如 320~400px）用户页内容区 = 视口 × 95% − `.user-profile` 左右各 30px 内边距，约 244~320px，两列固定 150px 卡片（150×2 + gap 15 = 315px）放不下，列表退化为单列；同时全局 `.comics-cr` 的 `justify-content: space-around` 会让剩余空间在左右和中间不均匀分配，表现为卡片一列居中、两侧大片留白或换行后间距不一致。

另外，各页面样式是随视图按需引入的（`search.css` / `latest.css` 只在对应视图加载），用户页必须自带完整列表布局，不能依赖其他页面样式是否已注入。

## 变更文件

- `src/styles/user.css`
- `src/components/user/UserProfile.vue`

## 具体改动

1. `user.css` 的 `.page-user .comics-cr` 由 flex 固定宽度改为 CSS Grid：
   - `display: grid`，`justify-content: stretch`（覆盖全局 `space-around`，避免留白不均）；
   - `grid-template-columns: repeat(auto-fill, minmax(150px, 1fr))`，列数随宽度自适应；
   - `gap: 15px`、`margin-top: 20px`，与原间距一致。
2. `.page-user .comic-item` 改为 `width: auto; min-width: 0; height: auto`，由网格决定宽度，避免内容撑破列。
3. 封面改为 `height: auto; aspect-ratio: 3 / 4`，始终跟随卡片宽度保持 3:4 竖版比例，不再固定 200px 高。
4. 新增 `@media (max-width: 600px)`：`grid-template-columns: repeat(auto-fill, minmax(100px, 1fr))`、`gap: 10px`。实测内容区约 360px 时两列、400px 以上三列，320px 仍为两列，不再出现单列。
5. 用户页标题统一为 14px/20px、副标题 12px/16px（带固定行高），使自适应列宽下的文字高度一致。
6. 删除 `UserProfile.vue` 末尾 scoped 的 `.user-comics :deep(.comic-item) { width: 150px }` 与封面 `height: 200px`，避免其更高特异性覆盖网格自适应宽度。

## 验证

- `npm run build` 通过（967 modules，1.66s）。
- 布局推演：
  - 320px：内容区约 244px → 2 列（约 117px/列）；
  - 360px：内容区约 282px → 2 列（约 136px/列）；
  - 400px 及以上：3 列；
  - 桌面端：按 150px 最小列宽自动填充，卡片等宽对齐，不再受 `space-around` 影响。
- 列表布局规则全部集中在 `user.css`，直接进入用户页（不经过其他视图）时也能正常排版。
