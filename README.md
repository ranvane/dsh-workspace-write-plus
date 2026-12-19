# 工作区修改++

## 这个仓库是什么

这是 [yzxxy010/dsh-workspace-write-plus](https://github.com/yzxxy010/dsh-workspace-write-plus) 的**修改版**，维护在 [ranvane/dsh-workspace-write-plus](https://github.com/ranvane/dsh-workspace-write-plus)，公开可读。

- **上游**：原作者 yzxxy010 的插件，提供第四档权限预设「工作区修改++」。
- **为什么有这个仓库**：DSH 升到 `0.2.x` 后改了 Settings 与客户端插槽的 API，上游版本在设置页读不到配置，所以这里按新 API 重写了宿主半侧与浏览器半侧，并修了保存流程；`0.3.x` 后又适配了文件夹变更接口与权限目录事件。逐项差异见 [ADAPTATION.md](./ADAPTATION.md)。
- **和上游的关系**：功能定位一致，代码已经分叉。上游若继续更新，不会自动合并到这里；遇到问题请提到本仓库的 Issues，而不是上游。

只想要插件本身、不关心这段来历的，直接看下面的「安装」。

## 它解决什么问题

Windows 上用 DeepSeek Harness，一跑 `git` 就炸：

```
fatal error - couldn't create signal pipe, Win32 error 5
```

这不是 Git 坏了。官方「工作区写入」会给子进程套一层受限令牌，Git for Windows / MSYS 需要内存映射和命名管道，一套上就起不来。

这个插件在权限选择器里加第四档：**工作区修改++**。文件还是只能改工作区，但放行的程序（默认 Git Bash 和 PowerShell）不再套那层进程沙箱。选上之后，`git --version` 就能正常出来。

它不是「完全访问」。不想把整个磁盘交给模型的时候用这一档。

> **版本要求：DSH `^0.3.0-rc.4`（0.3.0 系列）。** 本仓库 0.4.0 适配 0.3.0-rc.4 起的宿主：文件写入方法改为 5 参并新增 patch/delete/move，预设目录变更改发公开事件；更早的 DSH 0.2.x 请用 0.3.1。迁移细节见 [ADAPTATION.md](./ADAPTATION.md)。

## 安装

从本仓库安装：

```sh
dsh plugin --profile web add https://github.com/ranvane/dsh-workspace-write-plus
```

装完重启一次 DSH。输入框旁边的权限选择器里会出现 **工作区修改++**，命令是 `/permission workspace-write++`。

想改代码自己用，先 fork 本仓库，再把上面的 URL 换成你自己的账号。改完的版本请自行改 `package.json` 里的 `name`，否则会和本仓库的安装记录撞名。

## 更新

本仓库通过 GitHub 地址安装，没有发布到 npm。pnpm 会把首次拉取的提交固定在 profile 的 `pnpm-lock.yaml` 里，所以重跑 `add`（同一地址）、`install` 或升级 DSH 都不会取到新代码，必须显式刷新这个依赖：

```sh
dsh plugin --profile web update dsh-workspace-write-plus
```

然后重启 DSH，让宿主半侧重新加载新代码。如果只想临时固定到某个提交（例如退回旧版），把地址换成带完整提交号的形式重新安装：

```sh
dsh plugin --profile web add "git+https://github.com/ranvane/dsh-workspace-write-plus#<完整提交号>"
```

更新后确认 `~/.dsh/profiles/web/node_modules/dsh-workspace-write-plus/package.json` 里的 `version` 已变成新版本（当前是 `0.4.0`）。如果跨了一个不兼容的 DSH 大版本，先核对插件的 `engines.dsh` 范围；不匹配时宿主会拒绝加载并提示用 `allow-version` 确认风险。更新失败或取到不兼容的版本时，profile 的 `package.json` 与 `pnpm-lock.yaml` 会被恢复，重跑 `dsh plugin --profile web install` 即可回到原来的版本。

## 怎么用

1. 选中 **工作区修改++**
2. 该 `git`、该跑脚本就直接跑
3. 想放行别的程序，打开 **设置 → 工作区修改++**，或到插件页展开「工作区修改++」卡片

默认已经放行了 `bash` 和 `pwsh`。Windows 上 Git Bash 往往是从 PowerShell 拉起来的，两个都要放，子进程才不会继续继承受限令牌。

## 放行规则

设置页是一份可增删的名单，一行一条。改完立刻生效，值通过 DSH 的插件配置表单写入当前 profile 的补丁，重启还在。

| 你写下的 | 实际匹配 |
|---|---|
| `bash` | 任意目录里的 `bash.exe` |
| `pwsh` | 任意目录里的 PowerShell |
| `aa` | 任意目录里的 `aa.exe` |
| `**/Git/bin/bash.exe` | 只放行 Git 自带的那一个 bash |
| `C:/Program Files/Git/**` | Git 安装目录下的所有程序 |
| `*` | 这一档里所有程序都不套进程沙箱 |

不带斜杠，只看文件名；带斜杠或 `*` / `**`，按路径匹配。`*` 不跨目录，`**` 可以跨任意多层。

名单留空的话，所有程序仍走进程沙箱——等于这一档退化成「工作区写入、但不弹审批」。

另外还有一个单独开关：**工作区外写文件**。默认关。打开后，write / edit / patch（含 `apply_patch`）/ delete / move 都可以落到工作区外面。这和放行 Shell 不是一回事，按需再开。

## 和另外三档

权限选择器里还是那四个格子，底层沙箱模式其实只有三种。++ 是一档预设，不是新的沙箱类型。

| | 文件 | 进程沙箱 | 审批 |
|---|---|---|---|
| 只读 | 不能写 | 包裹 | 要问 |
| 工作区写入 | 只能写工作区 | 包裹，Windows 上 Git Bash 会挂 | 要问 |
| **工作区修改++** | 只能写工作区 | 命中规则的程序跳过 | 不问 |
| 完全访问 | 不限制 | 不包裹 | 不问 |

## 目录结构

```
dsh-workspace-write-plus/
├── src/
│   ├── index.js          # 宿主半侧：预设注入、进程沙箱放行、fs 放行、系统提示词
│   └── client.js         # 浏览器半侧：设置页与插件页卡片
├── scripts/
│   └── test-glob.mjs     # 通配符规则的自测脚本
├── cordis.patch.yml      # 覆盖权限预设表 + 插入插件行
├── dsh.plugin.json       # 插件清单
├── package.json
├── README.md
├── ADAPTATION.md         # 0.2.x / 0.3.x API 迁移说明
├── AGENTS.md             # 维护者说明
└── LICENSE
```

## 更新日志

- **0.4.0（2026-12-19）**：适配 DSH 0.3.0-rc.4。`engines.dsh` 改为 `^0.3.0-rc.4`，peerDependencies 对齐宿主的 cordis 4.2.1 / schemastery 3.20.1；预设目录变更由私有的 `emitCatalogChanged()` 改为 `ctx.emit('permission-presets/catalog-changed')`；「工作区外写文件」开关的包装从 writeText/editText 扩展到 writeBytes/patchText/deleteFile/moveFile；客户端刷新版本号与提示文案。
- **文档（2026-11-25）**：开头补上「这个仓库是什么」——上游来源、分叉原因、与上游的关系；安装命令改为本仓库的固定地址，去掉 `<你的账号>` 占位符。
- **0.3.1（2026-11-24）**：修复保存。写入前跳过无变化的提交，写入期间禁用控件，失败时保留草稿并显示原因；只读 profile 给出提示。新增「保存失败排查」到 `ADAPTATION.md`。
- **0.3.0（2026-11-24）**：适配 DSH 0.2.x。Settings 改为 `Config` + `.volatile()` 派生表单，客户端改用 `ctx.configForms` 与 `plugins.item` 插槽；删除 `settings.register/get`、`settingsScope` 依赖；修正默认放行名单里误写成 `python` 的笔误；新增 `ADAPTATION.md`。
- **0.2.0**：加入「工作区外写文件」开关与通配符放行规则。
- **0.1.x**：首个可用版本，提供第四档权限预设。

## 许可

MIT。
