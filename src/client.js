/**
 * dsh-workspace-write-plus — browser half (hand-written ModuleLoader bundle).
 *
 * 适配说明（DSH 0.2.x 起，0.3.x 客户端 API 无变化）：
 * - `settingsScope` 服务已删除，改用 `ctx.configForms.get(<Loader 行 id>)` 读写
 *   由插件 Config schema 派生的表单字段。
 * - 插件页卡片 slot 由 `settings.plugin.item` 改名为 `plugins.item`。
 * - Settings 分区仍用 `settings.section`，label 用 thunk 便于跟随语言切换。
 */

window.__ModuleLoader__.load({
  id: "dsh-workspace-write-plus",
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" })

    var React = require("react")
    var E = React.createElement
    var useState = React.useState
    var useEffect = React.useEffect

    var TAG = "[workspace-write-plus/client]"
    var NS = "workspaceWritePlus"
    /** profile 里的 Loader 行 id；Settings 表单按它取配置。 */
    var ENTRY_ID = "workspace-write-plus"
    var STYLE_ID = "dsh-workspace-write-plus-style"
    var DISPLAY_NAME = "工作区修改++"
    var DEFAULT_RULES = ["bash", "pwsh"]

    var zh = {
      nav: DISPLAY_NAME,
      title: DISPLAY_NAME,
      lead: "第四档权限，和只读 / 工作区写入 / 完全访问出现在同一个选择器。文件仍锁工作区；命中规则的程序跳过进程沙箱，用来修 Git Bash / MSYS 的内存映射错误。",
      "allow.title": "进程沙箱放行规则（仅在选中「工作区修改++」时生效）",
      "allow.help": "不带斜杠只比文件名：bash 能匹配任意目录的 bash.exe。带斜杠或通配符比完整路径：* 不跨目录，** 跨任意多层。",
      "allow.add": "添加规则",
      "allow.remove": "删除",
      "allow.placeholder": "例如 python、bash、pwsh、aa、**/Git/bin/bash.exe",
      "allow.empty": "没有规则时，所有程序仍走进程沙箱。",
      "allow.fs": "工作区外写文件",
      "allow.fsHint": "危险：让 write / edit / patch / delete / move 也按 full 放行。默认保留工作区边界。",
      cardDesc: "用通配符配置「工作区修改++」放行的进程沙箱",
      error: "保存失败",
      errorHint: "Host 拒绝了这次写入。请确认已重启 DSH 让宿主半侧加载新代码；仍失败请查看宿主日志。",
      readonly: "当前 profile 的配置是只读的，无法保存改动。",
      hint: "在输入框权限选择器里选「工作区修改++」，或使用 /permission workspace-write++。",
      loading: "正在读取设置…",
      unavailable: "该插件当前未加载，暂时无法配置。",
    }

    var en = {
      nav: DISPLAY_NAME,
      title: DISPLAY_NAME,
      lead: "A fourth permission preset in the same picker as read-only / workspace-write / danger-full-access. File tools stay workspace-bound; executables matching a rule skip the process sandbox so Git Bash / MSYS mmap works.",
      "allow.title": "Process-sandbox rules (only while 工作区修改++ is selected)",
      "allow.help": "No slash: match the executable basename (bash matches any bash.exe). With slashes or wildcards: match the full path. * stays in one segment; ** crosses directories.",
      "allow.add": "Add rule",
      "allow.remove": "Remove",
      "allow.placeholder": "e.g. python, bash, pwsh, aa, **/Git/bin/bash.exe",
      "allow.empty": "With no rules, every process still goes through the sandbox.",
      "allow.fs": "Write outside the workspace",
      "allow.fsHint": "Dangerous: also treat write / edit / patch / delete / move as full access. Off by default.",
      cardDesc: "Wildcard process-sandbox bypasses for 工作区修改++",
      error: "save failed",
      errorHint: "The Host refused this write. Restart DSH so the host half loads the new code, then retry; if it still fails, check the host log.",
      readonly: "This profile's configuration is read-only, so changes cannot be saved.",
      hint: "Pick 工作区修改++ in the composer permission control, or run /permission workspace-write++.",
      loading: "Loading settings…",
      unavailable: "This plugin is not loaded right now, so it cannot be configured.",
    }

    var CSS = [
      ".wwp-page{display:flex;flex-direction:column;gap:16px;padding:4px 2px 24px;max-width:720px;color:var(--dsw-alias-label-primary)}",
      ".wwp-lead{font-size:13px;line-height:1.55;color:var(--dsw-alias-label-secondary);margin:0}",
      ".wwp-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:4px}",
      ".wwp-card h3{margin:0 0 8px;font-size:13px;font-weight:600}",
      ".wwp-row{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1)}",
      ".wwp-row:first-of-type{border-top:none;padding-top:0}",
      ".wwp-row label{display:flex;flex-direction:column;gap:2px;font-size:13px;cursor:pointer;flex:1}",
      ".wwp-row .hint{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.45}",
      ".wwp-row input[type=checkbox]{margin-top:3px}",
      ".wwp-rule{display:flex;align-items:center;gap:8px;padding:6px 0}",
      ".wwp-rule input[type=text]{flex:1;min-width:0;font:inherit;font-size:13px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}",
      ".wwp-ruleBtn,.wwp-addBtn{appearance:none;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:6px 10px;cursor:pointer}",
      ".wwp-addBtn{margin-top:8px;align-self:flex-start}",
      ".wwp-error{margin:0;font-size:12px;color:var(--dsw-alias-status-danger,#e5484d)}",
    ].join("\n")

    /**
     * 注入本插件的样式表；返回清理函数。
     * @returns {Function} 移除 style 标签的清理函数。
     */
    function ensureStyles() {
      try {
        if (typeof document === "undefined" || typeof document.getElementById !== "function") return function () {}
        if (document.getElementById(STYLE_ID)) return function () {}
        var style = document.createElement("style")
        style.id = STYLE_ID
        style.textContent = CSS
        document.head.appendChild(style)
        return function () {
          try { if (style.parentNode) style.parentNode.removeChild(style) } catch (error) { /* best effort */ }
        }
      } catch (error) {
        return function () {}
      }
    }

    /**
     * 订阅一个 ConfigForm 的快照。
     * @param {object} form ctx.configForms.get() 返回的表单控制器。
     * @returns {object} 当前快照 `{status, value, revision, writable}`。
     */
    function useFormSnapshot(form) {
      var state = useState(function () { return form.getSnapshot() })
      var snap = state[0]
      var setSnap = state[1]
      useEffect(function () {
        setSnap(form.getSnapshot())
        return form.subscribe(function () { setSnap(form.getSnapshot()) })
      }, [form])
      return snap
    }

    /**
     * 把表单写入包装成带错误提示的写操作。
     * @param {object} form 表单控制器。
     * @param {Function} setError 错误文本设置器。
     * @returns {Function} `(field, value) => Promise<boolean>`：true 表示 Host 已接受。
     */
    function useWriter(form, setError) {
      return function (field, value) {
        setError("")
        return form.set(field, value).then(function (accepted) {
          if (!accepted) setError("Host refused the write")
          return accepted === true
        }).catch(function (error) {
          setError(String(error && error.message ? error.message : error))
          return false
        })
      }
    }

    /**
     * 从表单值里取规则数组，缺省时回退默认规则。
     * @param {object} value 表单值。
     * @returns {string[]} 规则数组。
     */
    function rulesFromValue(value) {
      if (value && Array.isArray(value.rules)) {
        return value.rules.map(function (item) { return String(item || "") })
      }
      return DEFAULT_RULES.slice()
    }

    /**
     * 判断两个规则数组是否等价（用于跳过无变化的写入，避免重叠写造成版本冲突）。
     * @param {string[]} left 规则数组。
     * @param {string[]} right 规则数组。
     * @returns {boolean} 是否等价。
     */
    function sameRules(left, right) {
      if (left.length !== right.length) return false
      for (var index = 0; index < left.length; index += 1) {
        if (left[index] !== right[index]) return false
      }
      return true
    }

    function CheckRow(props) {
      return E("div", { className: "wwp-row" },
        E("input", {
          id: props.id,
          type: "checkbox",
          checked: !!props.checked,
          disabled: !!props.disabled,
          onChange: function (event) { props.onToggle(event.target.checked) },
        }),
        E("label", { htmlFor: props.id },
          E("span", null, props.title),
          E("span", { className: "hint" }, props.hint)
        )
      )
    }

    /**
     * 规则编辑器：编辑草稿、失焦或回车提交。
     *
     * 写入策略：
     * - 与当前已保存值相同则跳过，避免 blur/click 重叠写导致版本冲突；
     * - 只有 Host 接受后才清空草稿，失败时保留用户输入并显示原因；
     * - 写入期间禁用控件，避免并发写。
     * @param {object} props `{t, value, write, disabled}`。
     * @returns {object} React 元素。
     */
    function AllowList(props) {
      var t = props.t
      var value = props.value || {}
      var write = props.write
      var disabled = props.disabled === true
      var rules = rulesFromValue(value)
      var draftState = useState(null)
      var draft = draftState[0]
      var setDraft = draftState[1]
      var savingState = useState(false)
      var saving = savingState[0]
      var setSaving = savingState[1]
      var shown = draft || rules
      var locked = disabled || saving

      /**
       * 提交一组规则；成功才丢弃草稿。
       * @param {string[]} next 当前显示的规则（含空行）。
       */
      function commit(next) {
        var cleaned = next.map(function (item) { return String(item || "").trim() }).filter(function (item) { return item.length > 0 })
        // 没有真实变化就不写，避免连续 blur/click 触发重叠写入。
        if (sameRules(cleaned, rules)) {
          setDraft(null)
          return
        }
        setSaving(true)
        write("rules", cleaned).then(function (accepted) {
          setSaving(false)
          if (accepted) setDraft(null)
        })
      }

      function changeAt(index, text) {
        var next = shown.slice()
        next[index] = text
        setDraft(next)
      }

      function removeAt(index) {
        var next = shown.slice()
        next.splice(index, 1)
        setDraft(next)
        commit(next)
      }

      return E("div", { className: "wwp-card" },
        E("h3", null, t("allow.title")),
        E("p", { className: "wwp-lead" }, t("allow.help")),
        shown.length === 0 ? E("p", { className: "wwp-lead" }, t("allow.empty")) : null,
        shown.map(function (rule, index) {
          return E("div", { className: "wwp-rule", key: "rule-" + index },
            E("input", {
              type: "text",
              value: rule,
              disabled: locked,
              placeholder: t("allow.placeholder"),
              onChange: function (event) { changeAt(index, event.target.value) },
              onBlur: function () { commit(shown) },
              onKeyDown: function (event) {
                if (event.key === "Enter") {
                  event.preventDefault()
                  commit(shown)
                }
              },
            }),
            E("button", {
              type: "button",
              className: "wwp-ruleBtn",
              disabled: locked,
              onClick: function () { removeAt(index) },
            }, t("allow.remove"))
          )
        }),
        E("button", {
          type: "button",
          className: "wwp-addBtn",
          disabled: locked,
          onClick: function () {
            var next = shown.concat([""])
            setDraft(next)
          },
        }, t("allow.add")),
        E(CheckRow, {
          id: props.idPrefix + "-fs",
          checked: value.allowFsOutside === true,
          disabled: locked,
          title: t("allow.fs"),
          hint: t("allow.fsHint"),
          onToggle: function (on) { write("allowFsOutside", on) },
        })
      )
    }

    /**
     * Settings 分区整页。
     * @param {object} props `{t, form}`。
     * @returns {object} React 元素。
     */
    function SettingsPage(props) {
      var t = props.t
      var form = props.form
      var snap = useFormSnapshot(form)
      var errorState = useState("")
      var write = useWriter(form, errorState[1])
      var ready = snap.status === "ready"
      var value = ready ? (snap.value || {}) : {}
      var readOnly = ready && snap.writable === false
      return E("div", { className: "wwp-page" },
        E("p", { className: "wwp-lead" }, t("lead")),
        E(AllowList, { t: t, value: value, write: write, disabled: !ready || readOnly, idPrefix: "wwp-page" }),
        snap.status === "loading" ? E("p", { className: "wwp-lead" }, t("loading")) : null,
        snap.status === "unavailable" ? E("p", { className: "wwp-lead" }, t("unavailable")) : null,
        readOnly ? E("p", { className: "wwp-lead" }, t("readonly")) : null,
        errorState[0] ? E("p", { className: "wwp-error" }, t("error") + ": " + errorState[0] + " — " + t("errorHint")) : null,
        E("p", { className: "wwp-lead" }, t("hint"))
      )
    }

    /**
     * 插件页卡片：`summary` 只渲染一行说明，`page` 渲染表单。
     * @param {object} props `{t, view, form}`。
     * @returns {object} React 元素或字符串。
     */
    function PluginCard(props) {
      var t = props.t
      var form = props.form
      // hooks 必须无条件调用：同一实例在 summary/page 之间切换时不能改变 hook 顺序。
      var snap = useFormSnapshot(form)
      var errorState = useState("")
      var write = useWriter(form, errorState[1])
      if (props.view === "summary") return t("cardDesc")
      var ready = snap.status === "ready"
      var value = ready ? (snap.value || {}) : {}
      var readOnly = ready && snap.writable === false
      return E("div", { className: "wwp-page" },
        E(AllowList, { t: t, value: value, write: write, disabled: !ready || readOnly, idPrefix: "wwp-plugin" }),
        snap.status === "loading" ? E("p", { className: "wwp-lead" }, t("loading")) : null,
        snap.status === "unavailable" ? E("p", { className: "wwp-lead" }, t("unavailable")) : null,
        readOnly ? E("p", { className: "wwp-lead" }, t("readonly")) : null,
        errorState[0] ? E("p", { className: "wwp-error" }, t("error") + ": " + errorState[0] + " — " + t("errorHint")) : null
      )
    }

    exports.name = "dsh-workspace-write-plus/client"
    exports.inject = ["slots", "locale", "configForms"]

    exports.apply = function (ctx) {
      var t = ctx.locale.bind(NS)
      var form = ctx.configForms.get(ENTRY_ID)
      // 便于在浏览器控制台确认加载的是新版客户端 bundle。
      try { console.info(TAG + " v0.4.0 entry=" + ENTRY_ID) } catch (error) { /* ignore */ }

      ctx.effect(function () {
        var disposeStyle = ensureStyles()
        var disposeDict
        try {
          disposeDict = ctx.locale.register(NS, { zh: zh, en: en })
        } catch (error) {
          console.warn(TAG + " dictionary registration failed:", error && error.message ? error.message : error)
        }
        return function () {
          try { if (typeof disposeStyle === "function") disposeStyle() } catch (error) { /* best effort */ }
          try { if (typeof disposeDict === "function") disposeDict() } catch (error) { /* best effort */ }
        }
      }, "dsh-workspace-write-plus: styles, dictionaries")

      // Host 服务该 entry 时才注册页面，避免在未加载的部署里留下空壳。
      ctx.effect(function () {
        return ctx.configForms.whileServed([ENTRY_ID], function () {
          var disposeSection = ctx.slots.inject("settings.section", function () {
            return ctx.slots.register({
              name: "settings.section",
              id: ENTRY_ID,
              order: 24,
              label: function () { return t("nav") },
              locale: NS,
            }, function Page() {
              return E(SettingsPage, { t: t, form: form })
            })
          })

          var disposeCard = ctx.slots.inject("plugins.item", function () {
            return ctx.slots.register({
              name: "plugins.item",
              id: ENTRY_ID,
              order: 24,
              label: function () { return t("title") },
              locale: NS,
            }, function Card(props) {
              return E(PluginCard, { t: t, form: form, view: props.view })
            })
          })

          return function () {
            try { if (typeof disposeSection === "function") disposeSection() } catch (error) { /* best effort */ }
            try { if (typeof disposeCard === "function") disposeCard() } catch (error) { /* best effort */ }
          }
        })
      }, "dsh-workspace-write-plus: pages")
    }

    return module.exports
  },
})
