# 贡献指引

本文是本仓库的协作规则：怎么报、怎么提、怎么合并。动手前先读 [`AGENTS.md`](AGENTS.md)（稳定规则清单）；目录职责、测试组织与已知坑在
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)，本文只留本地循环要点。

## 这个插件怎么工作

![dsh-dev-workflow 怎么工作](docs/assets/how-it-works.png)

一次工具调用进入 DSH 后，插件最多挂上八个监听器，分两层：三个触发器判「合不合规范」（提交信息、PR 描述、版本号与
CHANGELOG），五道守卫判「回不回得来」（命令、git、对外操作、读文件、凭据外泄），默认 `ask`，不替用户决定。两层都命中时只出一条提示，理由合并显示。

## 报障与提议

报障请用 [bug 报告表单](.github/ISSUE_TEMPLATE/bug-report.yml)，它强制填 DSH 版本与 `/dev-workflow status`
的完整输出：缺这两项分不清是配置不同、版本差异，还是规则本就如此设计。

发现绕过（该拦的命令被放行、规则可被静默跳过）直接开公开 issue。本插件不是安全边界，绕过属于缺陷而不是漏洞，公开讨论更容易被搜到。唯一例外是报告里要贴真实凭据：那会直接泄露到公网，请走
[security advisory](https://github.com/melosic/dsh-dev-workflow/security/advisories/new)，或先把值替换成
`xxx` 再开 issue。功能提议用普通 issue 的自由文本，本仓库不设功能请求表单。

## 环境与本地循环

- Node.js >= 20（`engines.node` 下限；CI 跑 Node 22）；pnpm 版本写在
`packageManager` 字段。只用 pnpm：`pnpm-lock.yaml` 随仓库提交，不要用 npm / yarn 装依赖，也不要手工编辑 lockfile。

```bash
git clone https://github.com/melosic/dsh-dev-workflow.git
cd dsh-dev-workflow
pnpm install
pnpm test:watch     # 边改边跑
```

提交前跑与 CI 相同的检查面（CI 多一项 commitlint，只在 PR 上跑；本地由 husky 的 `commit-msg` 钩子在提交时执行同一套规则）：

```bash
pnpm typecheck && pnpm typecheck:tests && pnpm typecheck:client && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm ci:checks
```

要点：测试不读 `lib/`，spec 直接 import `../src/*.js` 由 Vitest 转译，改完 `src/` 不必先构建，也不存在「测的是旧产物」的假绿。不要用裸
`tsc`：脚本都经过 `scripts/with-src.mjs`，用项目内固定的 TypeScript；裸 `tsc` 会用到 PATH 上任意版本，报与 CI 无关的错误。版本号只有
`package.json` 一个来源，改版本走发版流程，见 [`docs/PUBLISHING.md`](docs/PUBLISHING.md)。

## 分支与 PR 粒度

改动分三档，按「回滚单位」和「有没有人需要看」选，不按文件数选：

| 档 | 典型改动 | 怎么落地 |
| --- | --- | --- |
| 微改动 | 版本号、错别字、注释、单行修复、依赖小升级 | 直接 commit 到 `main`，不开分支、不开 PR |
| 任务级 | 新增检查规则、重构模块、一批 bug 修复加兼容小功能 | 一条分支、多个 commit、一个 PR，squash 合并 |
| 紧急 / 不兼容 | 线上问题、带 `BREAKING CHANGE:` 的改动 | `hotfix/*` 单独 PR，squash 合并 |

微改动直推 `main`：提交信息仍是 Conventional Commits，subject 不超过 50 字符；每个 commit
自己就是回滚单位。只走「改错了不用评审也能看出来」的改动——加了新行为、动了公共接口、改了逻辑，一律走任务级。以后可能想查背景的、涉及公共 API / 行为变化 / 安全的，哪怕只有几行，开了 PR
更好。

任务级：从最新 `main` 切分支，分支里多个 commit、最终只开一个 PR。 squash 合并后 `main` 上只留一个任务提交，信息取自 PR 标题，所以 PR 标题必须是完整的
Conventional Commit，正文写清改了什么、为什么、怎么验证。回滚用 `git revert <squash-commit>`。版本：有兼容新功能升 minor，只有修复升
patch（发版时定，不在每个 PR 里改版本号）。

紧急与不兼容：`hotfix/<短描述>` 从 `main` 切、单独 PR。不兼容改动在 type 后加 `!` 或写 `BREAKING CHANGE:` 脚注；0.x 阶段 MINOR
位可以含破坏性变更，但仍要在 `CHANGELOG.md` 里标出 `BREAKING`。

`main` 上已推送的 commit 不 rebase、不 amend，写错了追加新 commit，回滚用 `git revert`。这一节不由插件强制：没有触发器盯「开 PR」，
`ci:checks` 也不数，粒度靠本文与 PR 模板引导。

## 分支命名

| 前缀 | 用于 |
| --- | --- |
| `feature/` | 新功能 |
| `fix/` | 修缺陷 |
| `docs/` | 只改文档 |
| `hotfix/` | 线上问题的紧急修复 |

这张表与提交的 `type` 是两份清单，故意不同源：分支名 squash 后不留， type 落进提交信息，多出来的 `chore` / `ci` / `build` 不该当成功能分支。不要从
`COMMIT_TYPES` 推导它，也不要新增派生清单。名字其余部分用小写 kebab-case；前缀是约定不是门禁，CI 不校验分支名。

`main` 受保护：任务级改动必须经 PR 合并且 `verify` 通过；管理员可以绕过（未勾选 *Do not allow bypassing the above
settings*），所以微改动直推才推得上去，其余协作者只能走 PR。强推与删除分支对所有人禁止。换一个仓库要重新核对这组设置：若勾了 *Require a pull request before
merging* 又勾了不许绕过，直推会被 GitHub 拒绝，要么放行管理员直推，要么微改动也走 PR。这是所有者的设置，不是 agent 该改的。

## 提交信息

Conventional Commits，`type(scope): subject`：

```
feat(guard): block force-push to a protected branch
fix(trigger): stop swallowing the pre-PR check when a guard asks
docs(readme): say what the plugin is for
```

- `type` 用 feat / fix / docs / style / refactor / perf / test /
build / ci / chore / revert；`scope` 可选，写模块名。
- `subject` 祈使句、小写开头、不加句号，长度上限见配置
`commitCheck.subjectMaxLength`。
- 破坏性变更在 type 后加 `!` 或写 `BREAKING CHANGE:` 脚注，建议
两者都写：`!` 说明有东西坏了，脚注说清坏的是什么。

husky 的 `commit-msg` 钩子跑 commitlint，格式不对提交直接失败。原子提交是推荐不是强制，不必为了拆而拆。

## PR 流程

适用于任务级与紧急修复；微改动直推 `main` 不走这里。从 `main` 切分支 → 提交前跑本地循环 → 推分支开 PR（目标 `main`）→ 等 `verify` 通过 → squash
合并。

PR 模板有七个不能改名、不能降级、不能删空的标题： `## What` · `## Why` · `## How to verify` · `## Type of change` · `##
Non-goals` · `## Risk and rollback` · `## Checklist`。标题文字与 `##`
层级不能改，正文语言不限；「None」「不适用」或一句话就是完整回答，留空或删标题会被判失败。`## Type of change` 是删掉不符的行，不是勾选框；`## Checklist` 每个
`- [ ]` 都要勾，不适用的行删掉并在 Non-goals 说明；`## Where to look first` 是唯一允许删除的标题。issue 引用（`Closes
#123`）必须是真文本，写在 HTML 注释里不算。改动超过 500 行时 `ci:checks` 提示考虑拆分，是警告不是失败。

## 文档与双语同步

改了行为就要改文档，同一个 PR 里完成。CI 验的镜像对：

| 改了 | 必须同时改 |
| --- | --- |
| `README.md`（中文，默认版） | `README.en.md` |
| `locale/en.json` | `locale/zh.json` |

只改一边 `ci:checks` 直接失败。规范以中文版 `skills/dsh-dev-workflow/SKILL.zh.md` 为准，英文版 `SKILL.md`
是参考译本，发版时集中更新，不要求同 PR 修改，CI 只验两份 frontmatter。新增文档先过 [`AGENTS.md`](AGENTS.md)
的文档原则：说明读者与为什么不能并入现有文档，并登记到那里的文档入口。

「同步」指结构与关键事实一致，不是逐字对译：章节数量与层级顺序一致，数字、命令、路径、默认值在两种语言里说同一件事，译文可以有自己的行文；有意保留的差异在 PR 正文写明。机器验的只有成对同改与
locale 键对齐，译文对不对、像不像机翻，是 review 的活。英文面（`locale/en.json`、`client.js` 的 `EN` 块、`src/` 非注释代码）不得出现 CJK
字符，`ci:checks` 会查。

用户可见文本一律走 `t()`，不得硬编码；`locale/en.json` 加键， `locale/zh.json` 同步加。面板设置项新增可编辑字段时，还要在 `client.js`
的渲染里登记，否则它出现在配置文件里却没有控件。 `CHANGELOG.md` 的 `[Unreleased]` 段常驻顶部，用户能感知的改动记一条，写清改了什么和为什么，每条不超过 120 字。

## 安全操作规范

- 新增的危险操作检测，默认档位必须是 `ask`，不能是 `allow`；守卫
边界见 [`docs/SECURITY.md`](docs/SECURITY.md)。
- 会丢弃工作、重写远端历史、外传数据的动作，都要有对应守卫或触发器。
- 判断失败（解析不了、读不到文件、命令跑不起来）不能静默放行：要么
报 warning 说明「这条没查」，要么按最严处理。
- 测试里不要写真实凭据；夹具假密钥要符合守卫能识别的模式，但不能是真的。

## 给 AI 工具看的规则

`AGENTS.md` 只放稳定规则，不放进度；进度写 `.dev-docs/PROGRESS.md` （本机私有，已 gitignore）。`AGENTS.md` 改了要同步 `CLAUDE.md`
等副本——用软链接或构建脚本，不要手动维护多份。

## 许可证

提交即表示你同意以 [MIT](LICENSE) 许可证发布你的贡献。
