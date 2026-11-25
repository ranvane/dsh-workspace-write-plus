# AGENTS.md（维护者说明）

面向维护者：写「怎么改」，不写「怎么用」。使用者文档见 `README.md`，API 迁移记录见 `ADAPTATION.md`。

## 功能说明

- 宿主半侧（`src/index.js`）做三件事：
  1. 把 `workspace-write++` 补进 `ctx.permissionPresets.presets`（`cordis.patch.yml` 已声明，这里是兜底）；
  2. 包装 `ctx.sandbox.confine`：当前会话选中 `workspace-write++` 且 `argv[0]` 命中放行规则时，直接返回未包装 argv；
  3. 包装 `ctx.fs.writeText/editText`：设置里打开「工作区外写文件」时把沙箱策略提升为 `danger-full-access`。
- 浏览器半侧（`src/client.js`）注册两个入口：`settings.section`（设置页）与 `plugins.item`（插件页卡片）。

## 关键约束（改之前先看）

- **配置必须走 `Config` + `.volatile()`**：字段只有带 `.volatile()` 才会出现在 Settings 表单里；写入后无需重启即可通过 `config.<field>.get()` 读到新值。普通字段改动会重启插件。
- **Settings 命名空间 = Loader 行 id**：`cordis.patch.yml` 里的 `id: workspace-write-plus` 同时是 `ctx.configForms.get(...)` 的参数。改行 id 必须同步改 `src/client.js` 的 `ENTRY_ID`。
- **客户端插槽名**：设置页用 `settings.section`，插件页卡片用 `plugins.item`（不再是 `settings.plugin.item`）。
- **客户端服务注入**：需要 `slots`、`locale`、`configForms`；`package.json` 的 `dsh.client.inject` 只能列真实存在的客户端包（`@deepseek-ai/dsh-client-locale`、`@deepseek-ai/dsh-client-ui-settings`）。
- **宿主包解析**：`@deepseek-ai/schemastery` 由宿主安装目录解析，插件不要用相对路径或自带副本。
- **写入纪律**：`form.set()` 返回 `Promise<boolean>`；只有返回 `true` 才更新本地草稿。写入前先与当前值比较，相同就跳过——`blur` 与按钮点击会各触发一次提交，重叠写会拿到过期 revision 被 Host 以 `SETTINGS_CONFLICT` 拒绝。

## 需求概述

在 Windows 上让 Git Bash / MSYS 在「可写工作区」的前提下能跑：需要跳过进程沙箱，但不能放开文件边界。

## 仓库定位

本仓库是 `yzxxy010/dsh-workspace-write-plus` 的公开修改版（`ranvane/dsh-workspace-write-plus`），因上游停在 DSH 0.2.x 之前的 API 而分叉。文档里的安装地址一律写死为本仓库 URL，不要再出现 `<你的账号>` 占位符；`package.json` 的 `repository`/`bugs`/`homepage` 也指向本仓库。

## 验证结果（2026-11-24）

- `src/index.js`、`src/client.js` 通过 `node --check`。
- 用宿主 schemastery 实例验证 `Config`：`undefined/null/{}` 均得到默认值 `rules: ['bash','pwsh']`、`allowFsOutside: false`；`rules: []` 保持空数组。
- 模拟宿主 `apply`：预设正确插入/移除，`bash.exe` 命中放行、`cmd.exe` 走原沙箱、切换到其它预设后不再放行、`signal` 透传、`settings.configure` 被调用。
- 模拟客户端 `apply`：`configForms.get('workspace-write-plus')`、`whileServed(['workspace-write-plus'])`、两个插槽注册参数（id/order/label/locale）均符合当前宿主契约。
- 用真实 `SettingsForms`（`@deepseek-ai/dsh-settings`）挂假 `configEditor` 跑 `describe()` + `mutate()`：`{op:'set', path:['rules'], value:[...]}` 被接受并产出 `{rules:[...]}`，确认宿主写路径可用。
- 用假的 React 运行时渲染两个页面组件：无 hook 顺序错误，`plugins.item` 的 `summary` 视图返回纯文本。
- 未做：真实宿主重启后的页面渲染与落盘验证（需重启 DSH 才能加载新代码）。
