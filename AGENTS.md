# AGENTS.md

本仓库的稳定规则，供 AI 编码工具与协作者共同遵守。不记录进度状态；进度见 `.dev-docs/PROGRESS.md`（仅本机，未纳入版本控制，克隆后不存在）。

## 项目一句话

dsh-dev-workflow 是 DSH 的开发工作流守门员与编排器插件。它是插件，不是模式：不试图成为 DSH 内置的第五种模式，而是在现有模式中提供工作流能力。先给 AI 一套做事的方法（规范），再在提交、PR、发版节点检查它有没有照做，危险和对外的动作先问人，其余时间安静干活。

## 核心原则

- 按规范开发，从这个插件能跑起来起就用它检查自己。
- 安全默认，显式确认，最小权限；按动作自动触发，不靠用户手动切档。
- 常驻摘要 + 按需全文，token 成本可控：常驻增量控制在几百 token 量级。
- 技能注入为主，工具调用为辅，事件监听极简；平时安静，只在关键节点自动介入。
- 面向用户的短文本双语，面向贡献者的长文档单语。
- 原子提交是推荐实践，不是强制拦截。

## 关键约束

- 改动分三档（微改动直推 `main`；任务级一条分支、多个 commit、一个 squash 合并的 PR；紧急与不兼容走 `hotfix/*` 单独 PR），分支命名与细则只写在 [`CONTRIBUTING.md`](CONTRIBUTING.md)，不在这里再抄一份。粒度是习惯，插件不检查。
- 一个 PR 只做一件事；改动超过 500 行就拆，或在 PR 正文里写清「哪几块、从哪读起」。合并是 squash，分支上的多个关注点落进 `main` 时只剩一个提交、一条信息。
- `main` 上已推送的 commit 不 rebase、不 amend，写错了追加新 commit，回滚用 `git revert`。提交信息用 Conventional Commits，由 commitlint 在提交时校验。
- 文档与代码同 PR 更新；`CHANGELOG.md` 的 `[Unreleased]` 段常驻顶部。
- 成对文件同改（`ci:checks` 强制）：`README.md`（中文，默认版）与 `README.en.md`；`locale/en.json` 与 `locale/zh.json`（DSH 约定目录为单数 `locale/`，短语言 id）。
- 规范以中文版 `skills/dsh-dev-workflow/SKILL.zh.md` 为准；英文版 `SKILL.md` 是参考译本，发版时集中更新并注明对应版本，不要求与中文版同 PR 修改。
- 「同步」指结构与关键事实一致，不是逐字对译：章节数量与层级顺序一致，数字、命令、路径、默认值说同一件事；有意保留的差异在 PR 正文里写明。机器能验的只有成对同改与 locale 键对齐，其余是 review 的活。
- 代码注释用英文；用户可见文本一律走 `t()`，不得硬编码。敏感文件不得读取，密钥不得硬编码。
- 包为 ESM-only：`"type": "module"`，源码必须使用 ESM 语法。工具名只能包含 `[A-Za-z0-9_-]` 且不超过 64 字符（DeepSeek function-name 合同），不得使用 `:` 等命名空间分隔符。
- DSH 插件 API 以本机实际版本为准；核对结论见 `.dev-docs/DSH-API-NOTES.md`（仅本机）。

## 文档原则（防反弹）

- 一个事实只写在一处，其他地方链接过去，不复述。
- 一份文档一个问题、一个读者：[`README.md`](README.md) 给用户，SKILL 给其他仓库里的 Agent，[`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) 是查表用的参考，[`docs/SECURITY.md`](docs/SECURITY.md) 讲边界，[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 给贡献者，[`docs/PUBLISHING.md`](docs/PUBLISHING.md) 只给发版的人，[`docs/DECISIONS.md`](docs/DECISIONS.md) 记决策与代价。
- 新增文档须先说明读者是谁、回答什么问题、为什么不能并入现有文档的一节；说不清就不新增。原则上新增一份，要合并或删除一份旧的。
- 机器可校验的事实不写散文：配置默认值、模块地图、token 数字由代码或脚本生成 / 校验，文档只留一句说明和复算命令，不抄数字。
- 先说做什么，理由和例外放后面；例外进表格，不进正文长段。SKILL 除外：理由和例子是规范的一部分，保留。
- 删金句：判断标准是「删掉这句，读者会做错什么吗」，不会就删。文字要像维护者本人说的话，不像评审答辩。
- 中文为准：规范与 README 先写中文版，英文版是译本；译本落后时以中文版为准，不为对齐英文版改中文版。

## 常用命令

```bash
pnpm install        # 安装依赖
pnpm build          # 编译 TypeScript 到 lib/
pnpm typecheck      # 仅类型检查，不产出（另有 typecheck:tests、typecheck:client）
pnpm lint           # ESLint
pnpm format         # Prettier 写入（format:check 只查不改）
pnpm test           # Vitest 单次运行（test:watch 监听模式）
pnpm ci:checks      # 结构守卫，与 CI 同一套
```

## 文档入口

- 完整工作流规范：`skills/dsh-dev-workflow/SKILL.zh.md`（中文，为准版）/ `skills/dsh-dev-workflow/SKILL.md`（英文，参考译本）
- 用户说明：[`README.md`](README.md) / [`README.en.md`](README.en.md)；变更记录：[`CHANGELOG.md`](CHANGELOG.md)
- 配置参考：[`docs/CONFIGURATION.md`](docs/CONFIGURATION.md)；安全边界：[`docs/SECURITY.md`](docs/SECURITY.md)
- 开发指引：[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)；决策记录：[`docs/DECISIONS.md`](docs/DECISIONS.md)
- 发布指引：[`docs/PUBLISHING.md`](docs/PUBLISHING.md)；贡献指引：[`CONTRIBUTING.md`](CONTRIBUTING.md)

本机还有三份 `.dev-docs/` 下的工作文件，不随仓库发布、克隆后不存在：`prompt.md`（完整开发提示词）、`PROGRESS.md`（当前进度）、`DSH-API-NOTES.md`（API 核对结论）。会发布给用户的文档不引用它们。

`AGENTS.md` 是唯一主文件。若需供其他工具（如 Claude Code）使用，用软链接或构建脚本同步 `CLAUDE.md` 等副本，不要手动维护多份。
