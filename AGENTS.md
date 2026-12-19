# AGENTS.md（维护者说明）

面向维护者：写「怎么改」，不写「怎么用」。使用者文档见 `README.md`，API 迁移记录见 `ADAPTATION.md`。

## 功能说明

- 宿主半侧（`src/index.js`）做四件事：
  1. 把 `workspace-write++` 补进 `ctx.permissionPresets.presets`（`cordis.patch.yml` 已声明，这里是兜底）；
  2. 预设表变化后通过 `ctx.emit('permission-presets/catalog-changed')` 通知客户端刷新（0.3.x 起 `emitCatalogChanged` 是私有方法）；
  3. 包装 `ctx.sandbox.confine`：当前会话选中 `workspace-write++` 且 `argv[0]` 命中放行规则时，直接返回未包装 argv（`ConfinedArgv` 四字段：argv / enforcement / denialSignatures / runnerFailureRules）；
  4. 包装 `ctx.fs` 的六个变更方法 `writeText / writeBytes / editText / patchText / deleteFile / moveFile`：设置里打开「工作区外写文件」时把策略参数提升为 `danger-full-access`（策略分别在参数下标 4、4、4、4、3、4，见 `src/index.js` 的 `POLICY_ARG`）。
- 浏览器半侧（`src/client.js`）注册两个入口：`settings.section`（设置页）与 `plugins.item`（插件页卡片）。

## 关键约束（改之前先看）

- **配置必须走 `Config` + `.volatile()`**：字段只有带 `.volatile()` 才会出现在 Settings 表单里；写入后无需重启即可通过 `config.<field>.get()` 读到新值。普通字段改动会重启插件。
- **Settings 命名空间 = Loader 行 id**：`cordis.patch.yml` 里的 `id: workspace-write-plus` 同时是 `ctx.configForms.get(...)` 的参数。改行 id 必须同步改 `src/client.js` 的 `ENTRY_ID`。
- **客户端插槽名**：设置页用 `settings.section`，插件页卡片用 `plugins.item`（不再是 `settings.plugin.item`）。
- **客户端服务注入**：需要 `slots`、`locale`、`configForms`；`package.json` 的 `dsh.client.inject` 只能列真实存在的客户端包（`@deepseek-ai/dsh-client-locale`、`@deepseek-ai/dsh-client-ui-settings`）。
- **宿主包解析**：`@deepseek-ai/schemastery` 由宿主安装目录解析，插件不要用相对路径或自带副本。
- **写入纪律**：`form.set()` 返回 `Promise<boolean>`；只有返回 `true` 才更新本地草稿。写入前先与当前值比较，相同就跳过——`blur` 与按钮点击会各触发一次提交，重叠写会拿到过期 revision 被 Host 以 `SETTINGS_CONFLICT` 拒绝。
- **版本门槛**：`engines.dsh` 是 `^0.3.0-rc.4`，首次运行（`0.3.0-rc.4`）支持的是 0.3.0 系列；升级宿主大版本时要按 `dsh-doc` 的 `dsh-version.md` 重新定范围。
- **变更方法签名**：0.3.x 的 fs 变更方法统一 5 参（末尾是 `SandboxExecutionPolicy`），新增方法时要同步 `POLICY_ARG` 并核对下标；`ctx.emit` 会把监听器异常聚合为 `AggregateError` 抛出，通知类调用要保留 `try/catch`。

## 需求概述

在 Windows 上让 Git Bash / MSYS 在「可写工作区」的前提下能跑：需要跳过进程沙箱，但不能放开文件边界。

## 仓库定位

本仓库是 `yzxxy010/dsh-workspace-write-plus` 的公开修改版（`ranvane/dsh-workspace-write-plus`），因上游停在 DSH 0.2.x 之前的 API 而分叉。文档里的安装地址一律写死为本仓库 URL，不要再出现 `<你的账号>` 占位符；`package.json` 的 `repository`/`bugs`/`homepage` 也指向本仓库。

## 验证结果（2026-12-19）

- `src/index.js`、`src/client.js` 通过 `node --check`。
- `scripts/test-glob.mjs` 8 个用例全过。
- 用宿主 0.3.0-rc.4 的 schemastery 3.20.1 验证 `Config`：`undefined/null/{}` 解析出默认值 `rules: ['bash','pwsh']`、`allowFsOutside: false`（volatile 字段是带 `.get()` 的引用）；`rules: []` 保持空数组。
- 模拟宿主 `apply`：预设插入到 `workspace-write` 之后且移除正常；`ctx.emit('permission-presets/catalog-changed')` 被调用；`settings.configure({auto:false})` 被调用；`bash.exe` 命中放行、`cmd.exe` 走原沙箱、切到其它预设不放行、`initiator` 回退与 `signal` 透传正常；`allowFsOutside` 关闭时六个 fs 方法原样透传，打开时都拿到 `{...policy, mode:'danger-full-access'}` 且其余参数不变，非 ++ 会话不加宽，`undefined` 策略保持 `undefined`；`ctx.emit` 抛 `AggregateError` 时 dispose 不抛出且清理完成。
- 模拟客户端 `apply`：`configForms.get('workspace-write-plus')`、`whileServed(['workspace-write-plus'])`、`settings.section` 与 `plugins.item` 的注册参数（id/order/label/locale）、`summary` 视图返回纯文本、启动日志 `v0.4.0` 均正确。
- 未做：真实宿主重启后的页面渲染与落盘验证（需重启 DSH 才能加载新代码）；profile 里通过 `github:` 安装，必须推送仓库并重新安装才会取到 0.4.0。
