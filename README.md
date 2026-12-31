# dsh-preset-factory（预设工坊）

把「自建 Claude 预设」这套可用方案保存成模板，并封装成一个 DeepSeek Harness 宿主插件——它提供一个工具 `preset_create`，让 AI 按你给的名字和 id 生成一个新的智能体预设。

## 怎么用

装好本插件并重启 DSH 之后，在会话里直接说：

> 帮我用 dsh-preset-factory 插件创建一个新预设，名字叫「写作助手」，id 是 `writer`。

- `名字` = 预设显示名（`name`，可中文）
- `id` = 预设 id（只能小写字母、数字、连字符，如 `writer` 或 `my-writer`）
- 少说了 `名字` 或 `id` 时，AI 应该先问你，**不会自己编**；工具也会拒收缺项或不合法的 id。

AI 做三件事：

1. 调 `preset_create(name, id)` → 在 `~/.dsh/plugin-sources/<id>-preset/` 生成一个新的预设 bundle（本插件只生成，不自动安装）。
2. 调 `plugin_manager install_bundle(target=该目录)` 安装。
3. 提醒你**重启 DSH 桌面端**——profile 层的 bundle 只在启动时解析，重启后新预设才出现在预设列表里。

想改说明或排序，可以在提示里说「说明是……，排序 42」；对应工具的可选参数 `description`、`order`（默认 100）。

## 它保存的是什么方案

`template/` 就是当前本机在用的 `@local/dsh-claude-preset`（预设 id = `claude`）：Claude Code 行为提示词、11 项工具描述影子、Plan Mode 规划段、9 段式压缩、delegation 子代理组等，全部随新预设一起打包（自包含，不依赖 npm 上的 `dsh-claude-preset` 或原 `@local/dsh-claude-preset`）。生成时改这几处：

| 项 | 模板占位符 | 生成结果 |
|---|---|---|
| 包名 | `__PACKAGE_NAME__` | `@local/dsh-<id>-preset`（目录 `<id>-preset`） |
| 预设 id | `__PRESET_ID__` | 用户给的 `<id>`；声明行 id 为 `preset-<id>` |
| 显示名 | `__PRESET_NAME__` | 用户给的名字；生成包的中英文插件标题也同步为这个名字 |
| 图标 | 模板的 `icon.svg` | 按预设 id 生成稳定的颜色与几何记号，避免生成包共用图标 |
| 说明 | `__DESCRIPTION__` | 用户给的说明，缺省为「`<名字>：基于 Claude 预设模板创建的自定义预设。`」 |
| 排序 | `__PRESET_ORDER__` | 默认 100 |
| 提示词/压缩插件 | `name: '__PACKAGE_NAME__'`、`'__PACKAGE_NAME__/compaction'` | 指向新包自己带的代码 |

也就是说，之前踩过的几个坑都固化在模板里了：

- **「人格」走 `claude-code-prompt`，不是 `persona`**：它通过 `ctx.systemPrompt.section` 把 `harness:identity` 置空、把 `deployment:persona-prefix` 换成 `CLAUDE_CODE_PROMPT`，再给每个绑定该预设的 agent 套上工具描述影子（见 `template/index.js`）。不要改回 `persona` 插件 + 英文 prefix/suffix 的手写版。
- **工具清单按官方 `standard` 预设对齐**，并按平台互斥 `tool-bash`/`tool-pwsh`、Windows 下 `tool-fs` 关 `applyPatch` 等。
- **不再引用已退役的 workflow 插件**。DSH 0.4.0 的迁移说明（见 app.asar 内置文档）写明：不再提供 `workflow` / `ralph` 工具，要从自定义 `cordis.patch.yml`、bundle patch、预设插件列表里删除 `@deepseek-ai/dsh-workflow-ptc`、`@deepseek-ai/dsh-tool-workflow`、`@deepseek-ai/dsh-client-ui-workflow-run`、`@deepseek-ai/dsh-tool-ralph`，并移除仅供它们的 `workflowEngine` 隔离/注入。**所以新版不是「缺这两个依赖」，而是这两个依赖已经退役、应当删掉**：
  - 上游 npm `dsh-claude-preset@1.0.4` 的 `cordis.patch.yml` 仍引用 `workflow-ptc` / `tool-workflow` → 在新版 DSH 上不兼容（这就是「原版插件有问题」的根因）。
  - 本模板由当前可用的本地 `claude` 预设版本改写，该版本已不含那两个插件条目；本次又清掉了 `delegation` 组里残留的 `isolate: { workflowEngine: true }`。

> 备注：当前在用的 `claude-preset/cordis.patch.yml` 里那行 `workflowEngine: true` 还留着没动（它目前能正常跑）；改动只发生在模板里。要同步清理的话，改完需重启才生效。

模板版权：`dsh-claude-preset@1.0.4`，MIT，作者 killher，<https://github.com/killher1/dsh-claude-preset>。本仓库的 `template/` 是它的内联副本 + DSH 0.4.0-rc.2 适配 + 占位符化。

## 安装

需要 DSH 版本：0.4.0-rc.2（新版本出来如果插件清单变了，见下面「更新模板」）。

在任意能调用 `plugin_manager` 的会话里，对 AI 说「安装 dsh-preset-factory 插件，源码目录是 `~/.dsh/plugin-sources/dsh-preset-factory`」，或者自己装：

```
plugin_manager action=install_bundle target=<本仓库绝对路径>
```

装完**重启 DSH 桌面端**。之后会话的工具列表里会出现 `preset_create`。如果是从 GitHub 安装：

```
git clone https://github.com/cengshisuran/dsh-preset-factory ~/.dsh/plugin-sources/dsh-preset-factory
```

再用 `plugin_manager install_bundle(target=该目录)`。

## 命令行自测

```
node test/factory.test.mjs
```

不需要安装依赖。测试覆盖：模板不含退役 workflow 引用、name/id 缺失与非法 id 的拒绝、生成结果（包名/预设 id/显示名/说明/排序/自引用包名/占位符无残留）、重复 id 拒绝、`apply()` 注册的工具可执行且会要求先安装。

## 目录结构

```
dsh-preset-factory/
├─ index.js                 # 宿主插件：注册 preset_create 工具 + createPreset()
├─ cordis.patch.yml         # bundle patch：把本插件作为宿主行插入
├─ package.json
├─ template/                # 预设模板（生成时整体复制）
│  ├─ package.json          #   含占位符
│  ├─ cordis.patch.yml      #   含占位符；已去 workflow 残留
│  ├─ index.js / compaction.js / prompt-text.js / tool-descriptions.js
│  ├─ locale/ icon.svg
├─ test/factory.test.mjs
├─ LICENSE / README.md
```

生成出来的预设目录是同样结构的独立包（`template/` 的内容平铺进去，包名 `@local/dsh-<id>-preset`、预设行 `preset-<id>`）。

## 更新模板（以后）

- 只改 `template/` 下的文件；保留 5 个占位符：`__PACKAGE_NAME__`、`__PRESET_ID__`、`__PRESET_NAME__`、`__DESCRIPTION__`、`__PRESET_ORDER__`（`package.json` 里的 name/description 由代码直接写，不依赖占位符）。
- DSH 升级后，如果官方预设新增/改名了工具行，以 `app.asar` 里的 `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` 为准核对 `template/cordis.patch.yml` 的插件清单；已退役的插件不要再加回来。
- 改完跑一遍 `node test/factory.test.mjs`。已生成的旧预设不会自动更新（每个预设目录是一份独立副本）；要让旧包在插件列表里改名、换图标，需单独更新其 `locale/` 和 `icon.svg`，再让 DSH 重新加载该包。

## 已知边界

- 只生成 bundle 目录，不自动安装、不改 profile；安装由 AI 调 `plugin_manager install_bundle` 完成，生效要重启桌面端。
- 不处理「改现有预设」；id 与内置/既有保留 id（standard、chat、ptc、minimal、cordis、claude）冲突或目标目录已存在时会报错。
- 生成的预设默认继承 Claude 预设行为；想改人格文案，改生成目录里的 `prompt-text.js`（大段 CLAUDE_CODE_PROMPT 在 `template/prompt-text.js`）或 `cordis.patch.yml` 里 `plan-mode` 的 section。
- 会话里如果当前预设没有 `tool-plugin-manager` 行，AI 可能没有 `plugin_manager` 工具——切到带它的预设安装即可。

## License

MIT（见 `LICENSE`）。`template/` 内含来自 `dsh-claude-preset@1.0.4`（MIT, killher）的代码。
