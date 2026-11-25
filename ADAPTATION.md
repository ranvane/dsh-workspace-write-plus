# 适配 DSH 0.2.x 的修改说明

本文件记录 `dsh-workspace-write-plus` 从旧宿主 API 迁移到 DSH **0.2.2-rc.1 及以上** 的改动，供本仓库（[ranvane/dsh-workspace-write-plus](https://github.com/ranvane/dsh-workspace-write-plus)）长期维护参考。

## 一、代码位置

安装目录（本次修改的就是这里）：

```
C:\Users\Administrator\.dsh\profiles\web\node_modules\dsh-workspace-write-plus\
```

| 文件 | 作用 | 本次是否修改 |
|---|---|---|
| `src/index.js` | 宿主半侧：预设注入、进程沙箱放行、fs 放行、系统提示词 | 是（重写） |
| `src/client.js` | 浏览器半侧：设置页、插件页卡片 | 是（重写） |
| `package.json` | 版本、`dsh.client.inject`、引擎范围 | 是 |
| `dsh.plugin.json` | 插件清单版本与 `engines.dsh` | 是 |
| `cordis.patch.yml` | 权限预设覆盖 + 插入本插件行 | 否（语法仍有效） |
| `README.md` | 使用说明 | 是 |
| `ADAPTATION.md` | 本文件 | 新增 |

## 二、旧版为什么失效

DSH 0.2.x 删除了旧的「运行时注册 settings 命名空间」模型，并重命名了客户端插槽。

| 旧 API（0.1.x） | 现状 | 新做法（0.2.x） |
|---|---|---|
| `settings.register(ns, Schema)` | 已删除 | 插件导出 `Config`（字段 `.volatile()`），Settings 从 Loader 行 config 自动派生表单 |
| `settings.get(ns)` | 已删除 | 业务代码直接读 `config.<field>.get()`（volatile 引用） |
| 客户端 `ctx.get('settingsScope').bind({namespace})` | 服务已删除 | `ctx.configForms.get(<Loader 行 id>)` |
| slot `settings.plugin.item` | 已改名 | slot `plugins.item` |
| `@deepseek-ai/dsh-client-runtime`、`@deepseek-ai/dsh-client-ui-slots` 作为 client inject | 不是真实包 | 改为 `@deepseek-ai/dsh-client-locale`、`@deepseek-ai/dsh-client-ui-settings` |

另外 `SettingsForms` 不再有 `register`，`@deepseek-ai/dsh-settings` 也不再导出 `settingsNamespace`（原插件靠它兜底，属静默降级）。

`permissionPresets` 服务本身仍存在，`presets` 仍是普通对象、`current(session)` 仍在，所以预设注入逻辑保留，只补了目录变更通知。

## 三、改了什么

### 1. `src/index.js`（宿主）

- 新增 `export const Config`：

  ```js
  export const Config = z.object({
    rules: z.array(z.string()).default(['bash', 'pwsh']).volatile(),
    allowFsOutside: z.boolean().default(false).volatile(),
  })
  ```

- `apply(ctx, config)` 改为从配置引用读取放行设置（`config.rules.get()` / `config.allowFsOutside.get()`），不再访问 `settings.get`。
- 删除 `importPeer` / `peerBases` 动态加载逻辑，改为静态 `import z from '@deepseek-ai/schemastery'`（宿主会按安装目录解析宿主包）。
- 用 `ctx.inject(['settings'], child => child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)))` 关闭自动表单，因为本插件自带页面。
- 预设注入后调用 `permissionPresets.emitCatalogChanged()`，让权限选择器即时刷新。
- `sandbox.confine(argv, policy, signal)` 包装器继续工作，并补上 `signal` 透传。
- `fs.writeText` / `fs.editText` 包装、`systemPrompt.context` 均保持原行为。

### 2. `src/client.js`（浏览器）

- `exports.inject = ['slots', 'locale', 'configForms']`。
- `const form = ctx.configForms.get('workspace-write-plus')`（Loader 行 id）。
- 通过 `ctx.configForms.whileServed(['workspace-write-plus'], ...)` 注册两个入口：
  - `settings.section`：设置页整页，`label` 用 thunk，跟随语言切换。
  - `plugins.item`：插件页卡片，`view === 'summary'` 只输出一行说明，`view === 'page'` 渲染表单。
- 读取快照 `form.getSnapshot()`（`status: loading/ready/unavailable`、`value`），写入 `form.set(field, value)`（返回 `Promise<boolean>`）。
- 规则列表仍是「草稿 + 失焦/回车提交」，空数组表示不放行任何程序（不再回退默认值）。
- 修掉旧版里 `allowPwsh` 判断被复制成 `python` 的笔误。

### 3. `package.json` / `dsh.plugin.json`

- 版本 `0.2.0` → `0.3.0`。
- `engines.dsh` → `>=0.2.2-rc.1`（旧的 `>=0.1.0` 会误导安装器）。
- `dsh.client.inject` 改为真实存在的两个客户端包。

## 四、安装 / 升级

### 方式 A：从本仓库的 GitHub 安装（推荐）

1. 本仓库已公开在 `https://github.com/ranvane/dsh-workspace-write-plus`，直接用即可；要改代码就先 fork，再把下面命令里的 URL 换成你自己的账号：

   ```sh
   cd C:\Users\Administrator\.dsh\profiles\web\node_modules\dsh-workspace-write-plus
   git init
   git add .
   git commit -m "feat: adapt to DSH 0.2.x host API"
   git remote add origin https://github.com/ranvane/dsh-workspace-write-plus.git
   git push -u origin main
   ```

2. 在 profile 里换掉旧包：

   ```sh
   dsh plugin --profile web remove dsh-workspace-write-plus
   dsh plugin --profile web add https://github.com/ranvane/dsh-workspace-write-plus
   ```

   或直接改 `C:\Users\Administrator\.dsh\profiles\web\package.json` 的依赖行后重新安装。

3. 重启 DSH（客户端 bundle 是本地模块，重启后才会重新加载）。

### 方式 B：本地目录直接替换（已在用）

本次已经直接改在 `profiles\web\node_modules\dsh-workspace-write-plus`。重启 DSH 即可生效；若之后重装依赖，该目录会被覆盖，需要重新打补丁或改用方式 A。

### 安装后自检

- 宿主日志出现：`[workspace-write-plus] preset workspace-write++ already in the table`（或 inserted）。
- 设置 → 左侧导航出现「工作区修改++」。
- 插件页「工作区修改++」卡片能展开并保存规则。
- 选中该档后执行 `git --version` 不再报 `couldn't create signal pipe`。
- 取消该档或换回「工作区写入」后，`git` 应恢复失败，说明放行确实按预设生效。

## 五、回滚

把 `src/index.js`、`src/client.js`、`package.json`、`dsh.plugin.json` 恢复为 0.2.0 版本内容即可。预设表由 `cordis.patch.yml` 与 profile 补丁提供，回滚代码不会破坏权限选择器。

## 六、保存失败的定位与修复（0.3.1）

现象：设置页能显示规则、能点「添加规则」，但改完不落盘。

根因有两层：

1. **旧客户端半侧的静默空操作**：旧代码的 `write()` 在 `ctx.get('settingsScope')` 拿到 `null` 后直接 `return`，既不写也不报错——表现就是「能添加、不能保存」。0.2.x 已删除该服务，所以旧 bundle 必然如此。
2. **新客户端半侧的重叠写入**：输入框 `blur` 与「删除 / 添加」按钮点击会各触发一次保存。两次写入同时排队时，后一次会带着过期 revision 被 Host 以 `SETTINGS_CONFLICT` 拒绝，看起来也像「保存不上」。

0.3.1 的处理：

- 写入前先比较：与当前已保存的规则数组完全一致时**直接跳过**，不产生无意义的覆盖写。
- 写入期间把输入框和按钮置灰（`saving`），避免并发。
- 只有 Host 接受（`form.set` 返回 `true`）才清空草稿；失败时**保留用户输入**并显示原因与排查提示。
- 快照 `writable === false` 时显示「当前 profile 的配置是只读的」。

排查顺序：

1. 确认宿主半侧已加载新代码：重启 DSH，日志里应出现 `[workspace-write-plus] preset ...`。
2. 打开设置页，改一条规则，看 `C:\Users\Administrator\.dsh\profiles\web\cordis.patch.yml` 是否新增：

   ```yaml
   - id: workspace-write-plus
     name: dsh-workspace-write-plus
     config:
       rules: [...]
   ```

3. 若页面显示「保存失败」，按提示看宿主日志；若一直显示「正在读取设置…」，说明 `configForms` 快照没到，检查 `dsh.client.inject` 是否仍是 `@deepseek-ai/dsh-client-ui-settings`。
4. 若页面显示「当前 profile 的配置是只读的」，检查是否用只读方式启动或 profile 补丁被更高层覆盖。

## 七、后续升级注意

- 只要 `SettingsForms` 仍是「Config + volatile → 自动派生表单」模型，读取方式保持不变。
- 若未来再次改名 slot 或 `configForms`，优先查 `@deepseek-ai/dsh-cordis-client-runner` 里的 slot 目录（`key:` 列表），以及 `@deepseek-ai/dsh-client-ui-settings` 的 `ConfigForms` 类型声明。
- `permissionPresets.presets` 是运行时表；若某版本把它改成只读，预设注入要改为在 `cordis.patch.yml` 里声明（当前补丁已经声明，注入只是兜底）。
