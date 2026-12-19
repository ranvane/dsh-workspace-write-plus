/**
 * dsh-workspace-write-plus — host half (DSH 0.3.x API).
 *
 * 适配说明：
 * - 新版 Settings 不再提供 `register(namespace, schema)` / `get(namespace)`，
 *   插件改为导出 `Config`（字段带 `.volatile()`），由 Loader 的配置行自动派生表单，
 *   业务代码通过 `config.<field>.get()` 读取实时值。
 * - `sandbox.confine(argv, policy, signal)` 仍是进程沙箱入口，返回的
 *   `ConfinedArgv`（argv / enforcement / denialSignatures / runnerFailureRules）
 *   字段与 0.3.x 对齐；在选中 `workspace-write++` 且命中放行规则时直接返回未包装的 argv。
 * - `permissionPresets.presets` 仍是普通对象，可在运行时补齐预设表；0.3.x 起
 *   `emitCatalogChanged` 变为私有，目录变更改发公开事件 `permission-presets/catalog-changed`。
 * - 文件变更方法统一为 5 参签名（末尾是 `SandboxExecutionPolicy`），这里同时包装
 *   writeText / writeBytes / editText / patchText / deleteFile / moveFile。
 */

import z from '@deepseek-ai/schemastery'

export const name = 'dsh-workspace-write-plus'

export const inject = ['sandbox', 'permissionPresets']

/** 正式预设的 table key。 */
export const PRESET_ID = 'workspace-write++'
/** 本插件在 profile 里的 Loader 行 id，同时是 Settings 的 namespace。 */
export const SETTINGS_NAMESPACE = 'workspace-write-plus'

const TAG = '[workspace-write-plus]'

/** 预设的旋钮组合：工作区可写 + 不弹审批。 */
const PLUS_SPEC = {
  sandbox: 'workspace-write',
  approval: 'never',
  name: '工作区修改++',
  description: '可写工作区；放行的 Shell 跳过进程沙箱（Git Bash / MSYS 可用），不弹审批。',
}

/** 默认放行的可执行文件名。 */
const DEFAULT_RULES = ['bash', 'pwsh']

/**
 * 插件配置 schema。
 *
 * 字段必须声明 `.volatile()`，Settings 才会把它们投影成可热更新的表单字段；
 * 写入后 `apply` 不需要重启即可读到新值。
 */
export const Config = z.object({
  rules: z.array(z.string()).default(DEFAULT_RULES).volatile(),
  allowFsOutside: z.boolean().default(false).volatile(),
})

/**
 * 归一化路径：统一分隔符、去掉重复斜杠、转小写。
 * @param {unknown} value 原始路径。
 * @returns {string} 归一化后的路径。
 */
function normalizePath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/\/+/g, '/').trim().toLowerCase()
}

/**
 * 去掉 Windows 可执行文件后缀，便于 `bash` 匹配 `bash.exe`。
 * @param {unknown} value 可执行文件名或路径。
 * @returns {string} 去掉 `.exe` 的结果。
 */
function stripExe(value) {
  return String(value || '').replace(/\.exe$/i, '')
}

/**
 * 把通配符规则编译成正则。
 * `*` 不跨目录，`**` 跨任意多层目录。
 * @param {unknown} pattern 通配符规则。
 * @returns {RegExp} 以 `$` 结尾的锚定正则。
 */
function globToRegExp(pattern) {
  let out = '^'
  let i = 0
  const p = String(pattern || '')
  while (i < p.length) {
    if (p[i] === '*' && p[i + 1] === '*') {
      if (p[i + 2] === '/') {
        out += '(?:.*/)?'
        i += 3
      } else {
        out += '.*'
        i += 2
      }
    } else if (p[i] === '*') {
      out += '[^/]*'
      i += 1
    } else if (p[i] === '?') {
      out += '[^/]'
      i += 1
    } else {
      out += p[i].replace(/[.+^${}()|[\]\\]/g, '\\$&')
      i += 1
    }
  }
  return new RegExp(out + '$')
}

/**
 * 取归一化路径的最后一段。
 * @param {unknown} path 路径。
 * @returns {string} 文件名。
 */
function basenameOf(path) {
  const norm = normalizePath(path)
  const parts = norm.split('/')
  return parts[parts.length - 1] || norm
}

/**
 * 判断一条规则是否命中可执行文件。
 * 无斜杠的规则只比文件名；带斜杠或通配符的规则比完整路径。
 * @param {string} rule 放行规则。
 * @param {string} argv0 实际执行的可执行文件。
 * @returns {boolean} 是否命中。
 */
export function matchRule(rule, argv0) {
  const raw = normalizePath(rule)
  if (!raw) return false
  const full = normalizePath(argv0)
  if (!full) return false
  const base = stripExe(basenameOf(full))
  if (!raw.includes('/')) {
    const pat = stripExe(raw)
    try {
      return globToRegExp(pat).test(base)
    } catch {
      return pat === base
    }
  }
  try {
    if (globToRegExp(raw).test(full)) return true
    if (globToRegExp(stripExe(raw)).test(stripExe(full))) return true
  } catch {
    return raw === full
  }
  return false
}

/**
 * 从实时配置读取放行设置。
 * @param {object} config 插件配置（字段为 volatile 引用）。
 * @returns {{ rules: string[], allowFsOutside: boolean }} 归一化后的放行设置。
 */
function readAllow(config) {
  let rules = DEFAULT_RULES.slice()
  let allowFsOutside = false
  try {
    const raw = config && config.rules && typeof config.rules.get === 'function' ? config.rules.get() : undefined
    // 数组本身是配置值：空数组表示“没有规则”，不回退默认值。
    if (Array.isArray(raw)) rules = raw.map((item) => String(item || '').trim()).filter(Boolean)
  } catch {
    /* 读取失败时保留默认规则 */
  }
  try {
    const raw = config && config.allowFsOutside && typeof config.allowFsOutside.get === 'function'
      ? config.allowFsOutside.get()
      : undefined
    allowFsOutside = raw === true
  } catch {
    /* 读取失败时保持关闭 */
  }
  return { rules, allowFsOutside }
}

/**
 * 判断 argv 是否命中放行规则。
 * @param {readonly string[]} argv 实际执行的参数数组。
 * @param {{ rules: string[] }} allow 放行设置。
 * @returns {boolean} 是否放行。
 */
function matchesAllow(argv, allow) {
  const argv0 = argv && argv[0] ? String(argv[0]) : ''
  const rules = allow && Array.isArray(allow.rules) ? allow.rules : DEFAULT_RULES
  for (const rule of rules) {
    if (matchRule(rule, argv0)) return true
  }
  return false
}

/**
 * 读取会话当前选中的预设名。
 * @param {object} ctx 插件上下文。
 * @param {object} session 会话对象。
 * @returns {string} 预设名，读取失败返回空串。
 */
function currentPreset(ctx, session) {
  const presets = ctx.permissionPresets
  if (!presets || !session) return ''
  try {
    return String(presets.current(session) || '')
  } catch {
    return ''
  }
}

/**
 * 从沙箱策略反查所属会话：优先用 policy.sessionId，其次回退到当前调用者。
 * @param {object} ctx 插件上下文。
 * @param {object} policy 沙箱策略。
 * @returns {object|undefined} 会话对象。
 */
function sessionFromPolicy(ctx, policy) {
  const sessions = ctx.get('sessions')
  if (!sessions) return undefined
  const sessionId = policy && typeof policy === 'object' ? policy.sessionId : undefined
  if (sessionId) {
    const found = sessions.get(sessionId)
    if (found) return found
  }
  const agents = ctx.get('agents')
  const initiator = agents && typeof agents.currentInitiator === 'function' ? agents.currentInitiator() : undefined
  if (initiator && initiator.id) return sessions.get(initiator.id)
  return undefined
}

/**
 * 本次调用是否处于 `workspace-write++` 预设下。
 * @param {object} ctx 插件上下文。
 * @param {object} policy 沙箱策略。
 * @returns {boolean} 是否启用放行逻辑。
 */
function plusActive(ctx, policy) {
  const session = sessionFromPolicy(ctx, policy)
  if (!session) return false
  return currentPreset(ctx, session) === PRESET_ID
}

/**
 * 把 `workspace-write++` 补进运行时预设表；已存在则只刷新描述。
 * @param {object} presets permissionPresets 服务。
 * @returns {boolean} 是否实际新增了表项。
 */
function ensurePreset(presets) {
  if (!presets || !presets.presets || typeof presets.presets !== 'object') return false
  const table = presets.presets
  if (table[PRESET_ID]) {
    table[PRESET_ID] = { ...table[PRESET_ID], ...PLUS_SPEC }
    return false
  }
  const ordered = {}
  let inserted = false
  for (const key of Object.keys(table)) {
    ordered[key] = table[key]
    if (key === 'workspace-write') {
      ordered[PRESET_ID] = { ...PLUS_SPEC }
      inserted = true
    }
  }
  if (!inserted) ordered[PRESET_ID] = { ...PLUS_SPEC }
  for (const key of Object.keys(table)) delete table[key]
  Object.assign(table, ordered)
  return true
}

/**
 * 通知权限目录已变化，让客户端刷新预设选择器。
 * 0.3.x 起 `emitCatalogChanged` 是私有方法，改为发射公开事件。
 * 监听器同步抛错会被 cordis 聚合为 AggregateError，所以这里仍要兜住。
 * @param {object} ctx 插件上下文。
 */
function notifyCatalog(ctx) {
  try {
    if (typeof ctx.emit === 'function') ctx.emit('permission-presets/catalog-changed')
  } catch {
    /* 通知失败不影响功能 */
  }
}

/**
 * 插件入口。
 * @param {object} ctx 插件上下文。
 * @param {object} config 已校验的插件配置（volatile 字段为引用）。
 */
export function apply(ctx, config) {
  // 本插件自带设置页，关闭 Settings 的自动表单生成。
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })

  ctx.effect(() => {
    const added = ensurePreset(ctx.permissionPresets)
    if (added) {
      console.log(`${TAG} inserted preset ${PRESET_ID} into the live table`)
      // 预设目录变化需要通知客户端刷新选择器。
      notifyCatalog(ctx)
    } else {
      console.log(`${TAG} preset ${PRESET_ID} already in the table`)
    }
    return () => {
      if (!added) return
      try {
        delete ctx.permissionPresets.presets[PRESET_ID]
      } catch {
        /* ignore */
      }
      notifyCatalog(ctx)
    }
  }, `${name}: ensure preset`)

  ctx.effect(() => {
    const sandbox = ctx.sandbox
    if (!sandbox || typeof sandbox.confine !== 'function') return () => {}
    const hadOwn = Object.prototype.hasOwnProperty.call(sandbox, 'confine')
    const original = sandbox.confine
    sandbox.confine = function confinePlus(argv, policy, signal) {
      const allow = readAllow(config)
      const exe = basenameOf(argv && argv[0] ? String(argv[0]) : '')
      if (plusActive(ctx, policy) && matchesAllow(argv, allow)) {
        console.log(`${TAG} skip process sandbox for ${exe}`)
        return {
          argv: Array.from(argv),
          enforcement: 'full',
          denialSignatures: [],
          runnerFailureRules: [],
        }
      }
      return original.call(this, argv, policy, signal)
    }
    return () => {
      if (hadOwn) sandbox.confine = original
      else delete sandbox.confine
    }
  }, `${name}: wrap sandbox.confine`)

  ctx.inject(['fs'], (fsCtx) => {
    const fs = fsCtx.fs
    if (!fs) return
    /**
     * 各变更方法里沙箱策略参数的下标（DSH 0.3.x 统一 5 参，策略在最后）；
     * deleteFile 没有内容参数，所以策略落在第 4 参（下标 3）。
     */
    const POLICY_ARG = {
      writeText: 4,
      writeBytes: 4,
      editText: 4,
      patchText: 4,
      deleteFile: 3,
      moveFile: 4,
    }
    const present = Object.keys(POLICY_ARG).filter((key) => typeof fs[key] === 'function')
    if (present.length === 0) return
    fsCtx.effect(() => {
      const originals = {}
      for (const key of present) {
        originals[key] = {
          hadOwn: Object.prototype.hasOwnProperty.call(fs, key),
          fn: fs[key],
        }
      }
      function widen(policy) {
        if (!policy || typeof policy !== 'object') return policy
        const allow = readAllow(config)
        if (!allow.allowFsOutside || !plusActive(ctx, policy)) return policy
        if (policy.mode === 'danger-full-access') return policy
        return { ...policy, mode: 'danger-full-access' }
      }
      for (const key of present) {
        const original = originals[key].fn
        const index = POLICY_ARG[key]
        fs[key] = function (...args) {
          args[index] = widen(args[index])
          return original.apply(this, args)
        }
      }
      return () => {
        for (const key of present) {
          if (originals[key].hadOwn) fs[key] = originals[key].fn
          else delete fs[key]
        }
      }
    }, `${name}: wrap fs mutations`)
  })

  ctx.inject(['systemPrompt'], (spCtx) => {
    const systemPrompt = spCtx.systemPrompt
    if (!systemPrompt || typeof systemPrompt.context !== 'function') return
    spCtx.effect(() => systemPrompt.context({
      name: 'workspace-write-plus',
      order: 880,
      text() {
        const allow = readAllow(config)
        const listed = allow.rules.length > 0 ? allow.rules.join(', ') : 'nothing'
        const extra = allow.allowFsOutside ? '; write, edit, patch, delete and move may target paths outside the workspace' : ''
        return [
          'A 工作区修改++ permission (table key workspace-write++) is available in the Permissions picker (same control as read-only / workspace-write / danger-full-access).',
          'While that preset is selected: file tools stay limited to the workspace unless the outside-workspace write allowlist is on; allowlisted shells skip the Windows process sandbox so Git Bash/MSYS mmap and named pipes work.',
          `Current process-sandbox wildcard rules: ${listed}${extra}.`,
          'A rule without a slash matches the executable basename (bash matches any bash.exe). * matches within one path segment; ** matches across directories.',
          'Do not request sandbox_permissions merely to run an allowlisted executable under this preset.',
        ].join(' ')
      },
    }), `${name}: prompt context`)
  })
}
