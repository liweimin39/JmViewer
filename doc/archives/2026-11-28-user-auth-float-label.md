# 2026-11-28 用户页登录/注册输入框浮动标签

## 背景

用户页（我的 → 云端账号）的登录、注册、忘记密码表单使用原生 `placeholder` 提示，聚焦后提示文字仍在输入框中间，输入时被内容覆盖，不够清晰。改为浮动标签：默认居中显示，聚焦或已输入时移动到输入框左上角。

## 变更文件

- `src/components/user/AuthForms.vue`
- `src/styles/user.css`

## 具体改动

- 登录（用户名、密码）、注册（用户名、邮箱、密码、确认密码）、忘记密码（邮箱）共 7 个输入框改为 `<label class="float-field">` 包裹：
  - `input` 的 `placeholder` 设为空格，配合 `:placeholder-shown` 判断是否为空；
  - 提示文字放到 `.float-label`，与输入框同级。
- `user.css` 新增浮动标签样式：
  - 输入框上内边距 18px、下内边距 6px，为悬浮文字留出空间；
  - 标签默认垂直居中，`input:focus + .float-label` 与 `input:not(:placeholder-shown) + .float-label` 时定位到左上角（top 8px、字号 11px、强调色）；
  - 加 0.15s 过渡，聚焦时边框变强调色。
- 点击标签区域即可聚焦输入框；注册页的性别 `select` 保持原样式。

## 验证

- `npm run build` 通过（Vite 964 modules，1.54s）。
- 建议手动回归：登录/注册/忘记密码三个 Tab 下，空输入框提示居中；点击或输入后提示移到左上角；清空并失焦后提示回到中间；按 Enter 提交逻辑不受影响。
