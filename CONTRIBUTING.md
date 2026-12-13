# 贡献指引

感谢你愿意为 dsh-dev-workflow 花时间。本文是本仓库的**协作规则**：怎么报、怎么提、怎么合并。
「怎么在本仓库里改代码」——目录职责、本地循环、测试怎么组织、有哪些坑——在
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。两份文档互补，不重复。

动手前请先读 [`AGENTS.md`](AGENTS.md)：那是稳定规则清单，本文是它的展开。

## 这个插件怎么工作

改任何一行代码之前，先建立这张图。所有能力都长在同一个点上。

![dsh-dev-workflow 怎么工作](docs/assets/how-it-works.png)

一次工具调用进入 DSH 后，插件最多挂上八个监听器，分两层：

- **三个触发器**判「合不合规范」——提交信息、PR 描述、版本号与 CHANGELOG。纯函数加一次文件读。
- **五道守卫**判「回不回得来」——命令、git、对外操作、读文件、凭据外泄。默认 `ask`，不替用户决定。

两层都命中时只出一条提示，两边的理由合并显示，不会连问两次。

## 报障与提议

报障请用 [bug 报告表单](.github/ISSUE_TEMPLATE/bug-report.yml)。它强制填两项：DSH 版本、
以及 `/dev-workflow status` 的完整输出。理由是「插件没反应」这类报障里，绝大多数最终查明
是配置值不同、版本差异，或者规则本就如此设计——缺这两项无法分辨。

发现绕过（某条该拦的命令被放行、某条规则可以被静默跳过）可以直接开公开 issue。本插件不是安全边界，
绕过属于缺陷而不是漏洞，公开讨论更容易被搜到、被补充「我也遇到了」。

唯一的例外是报告里要贴真实凭据——活密钥、真 token、你家 `.env` 里那一行。那会直接泄露到公网，
请走 [security advisory](https://github.com/Melosic/dsh-dev-workflow/security/advisories/new)，
或先把值替换成 `xxx` 再开 issue。

功能提议用普通 issue 的自由文本即可。本仓库不设功能请求表单：没人填的表单比没有更糟。

## 环境要求

- Node.js >= 20（`engines.node` 声明的下限；CI 跑 Node 22）
- pnpm（版本写在 `packageManager` 字段）

```bash
git clone https://github.com/Melosic/dsh-dev-workflow.git
cd dsh-dev-workflow
pnpm install
```

装完先跑一遍完整的本地循环，确认环境是好的：

```bash
pnpm typecheck && pnpm typecheck:tests && pnpm typecheck:client && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm ci:checks
```

这条命令和 CI 的检查面一致（CI 多一项 commitlint，只在 PR 上跑）。

只用 pnpm。`pnpm-lock.yaml` 随仓库提交，不要用 npm / yarn 装依赖，也不要手工编辑 lockfile——
混用包管理器会让同一个仓库出现两套解析结果。

版本号只有 `package.json` 一个来源，改版本走发版流程，见 [`docs/PUBLISHING.md`](docs/PUBLISHING.md)。

## 分支与 PR 粒度

改动分三档，按「回滚单位」和「有没有人需要看」来选，不按文件数选：

| 档 | 典型改动 | 怎么落地 |
|---|---|---|
| 微改动 | 版本号、错别字、注释、单行修复、依赖小升级 | 直接 commit 到 `main`，不开分支、不开 PR |
| 任务级 | 新增检查规则、重构模块、一批 bug 修复加兼容小功能 | 一条分支、多个 commit、**一个** PR，squash 合并 |
| 紧急 / 不兼容 | 线上问题、带 `BREAKING CHANGE:` 的改动 | `hotfix/*` 单独 PR，squash 合并 |

### 微改动：直推 `main`

- 不开分支，不开 PR，提交后直接 `git push` 到 `main`。
- 提交信息仍然是 Conventional Commits，用 `fix:` / `chore:` / `docs:`，subject 不超过
  50 字符。
- 每个 commit 自己就是一个回滚单位：出问题 `git revert <commit>` 单独撤，不动相邻提交。
- 只走「改错了不用评审也能看出来」的改动。加了新行为、动了公共接口、改了逻辑，
  一律走任务级——直推省下的不是时间，是没有人看过这件事。

哪些算微改动：

| 情况 | 例子 |
|---|---|
| 错别字、注释、README 小修、格式化、单行 bug 修复 | — |
| 版本号与发布杂务 | `chore: bump version to 0.9.1`、补一条 CHANGELOG 条目 |
| 依赖小升级 | 补丁版本、不涉及 API 变化 |
| CI / 配置小修 | 改 workflow 超时、修 lint 配置、调整忽略文件 |
| 生成物与锁文件 | 重新生成 lockfile、同步构建产物 |
| 撤销一个明确的小提交 | `git revert <commit>` 后直接推 `main` |
| 个人仓库的日常小提交 | 低风险、本来也不需要别人 review |

有些情况改动虽小，**开了 PR 更好**：以后可能想查背景的（PR 里写两句为什么），
或者涉及公共 API、行为变化、安全的（哪怕只有几行）。

```bash
# 微改动：改版本号，直接落到 main
git switch main && git pull
# 编辑 package.json 的 version
git add package.json
git commit -m "chore: bump version to 0.9.1"
git push
```

### 任务级：一条分支、一个 PR

- 从最新的 `main` 切分支，前缀见下一节。
- 分支里可以有多个 commit，**最终只开一个 PR**。不要一个 commit 开一个 PR：评审要看的是
  这个任务是否成立，不是逐条看你如何走到那里。
- squash 合并，`main` 上只留一个任务提交。这个提交的信息取自 PR 标题，所以 PR 标题必须
  是一条完整的 Conventional Commit，正文写清改了什么、为什么、怎么验证。
- 回滚整个任务用 `git revert <squash-commit>`，一个提交撤掉一件事。
- 版本号：这批里有兼容的新功能 → minor（`0.9.0` → `0.10.0`）；只有修复 → patch
  （`0.9.0` → `0.9.1`）。

```bash
# 任务级：一条分支、多个 commit、一个 PR
git switch main && git pull
git switch -c feat/scope-whitelist
# … 若干次提交 …
git commit -m "feat(scope): read a whitelist of project folders"
git push -u origin feat/scope-whitelist
gh pr create --title "feat(scope): read a whitelist of project folders" \
  --body-file .github/pull_request_template.md
# 等 verify 通过
gh pr merge --squash --delete-branch
```

### 紧急修复与不兼容改动

- `hotfix/<短描述>` 从 `main` 切，单独 PR，squash 合并。
- 不兼容改动在 type 后加 `!`，或写 `BREAKING CHANGE:` 脚注，版本升 major。
- 0.x 阶段 MINOR 位也可以含破坏性变更，但仍要在 `CHANGELOG.md` 里标出 `BREAKING`。

### 不在 `main` 上改写历史

`main` 上已经推送的 commit 不 rebase、不 amend。发现写错了就追加一个新 commit：改写已推送的
历史会让别人的分支与 `main` 失去共同祖先，而 `revert` 留下的是「这里错过一次、后来改回来了」，
对读历史的人更有用。

### 这一节不由插件强制

插件不检查你开了几个 PR、有没有开分支——没有触发器盯「开 PR」这个动作，`ci:checks` 也不数。
粒度是习惯，靠这份文档和 PR 模板引导。把「一个 commit 一个 PR」做成硬拦截，只会让微改动
也去开 PR，正好是反效果。

## 分支命名

从 `main` 切出，前缀按改动性质选：

| 前缀 | 用于 |
|---|---|
| `feature/` | 新功能 |
| `fix/` | 修缺陷 |
| `docs/` | 只改文档 |
| `hotfix/` | 线上问题的紧急修复 |

这张表与提交的 `type` 是**两份清单，故意不同源**：分支只在 `main` 的合并历史里出现一次
（squash 之后连分支名都不留），而 type 落进提交信息，多出来的 `chore` / `ci` / `build` 之类
不该被当成一条功能分支。别指望从 `COMMIT_TYPES` 推导它，也别新增一份派生清单。

名字里的其余部分用小写 kebab-case。前缀是约定，不是门禁：CI 不校验分支名。

`main` 受保护：任务级改动必须通过 PR 合并，且 `verify` 必须通过。管理员可以绕过这条限制
（*Do not allow bypassing the above settings* 未勾选），所以微改动直推才推得上去；其余协作者
仍然只能走 PR。强推与删除分支对所有人都是禁止的。

**换一个仓库要重新核对**：分支保护里若勾了 *Require a pull request before merging* 又勾了
*Do not allow bypassing the above settings*，直推会被 GitHub 直接拒绝，连管理员也推不上去，
上面那条规则就落不了地——要么在仓库设置里放行管理员直推，要么把微改动也当任务级走 PR。
这是所有者的设置，不是 agent 该改的：`gh api` 改分支保护等于动没人让你动的共享配置。

## 提交信息

Conventional Commits，`type(scope): subject`：

```
feat(guard): block force-push to a protected branch
fix(trigger): stop swallowing the pre-PR check when a guard asks
docs(readme): say what the plugin is for
```

- `type` 用 feat / fix / docs / style / refactor / perf / test / build / ci / chore / revert
- `scope` 可选，写模块名（guard、trigger、config、scope、skill…）
- `subject` 祈使句、小写开头、不加句号，长度上限见插件配置的 `commitCheck.subjectMaxLength`
- 破坏性变更在 type 后加 `!`，**或**写 `BREAKING CHANGE:` 脚注（规范两者择一即可）。建议两者都写：`!` 说明有东西坏了，脚注说清坏的是什么

husky 的 `commit-msg` 钩子会跑 commitlint，格式不对提交直接失败。

**原子提交是推荐，不是强制。** 一个提交只做一件事更好读，但不必为了拆而拆。

## PR 流程

适用于任务级与紧急修复；微改动直推 `main`，不走这里。

1. 从 `main` 切分支，按上面的前缀命名
2. 提交前跑一遍本地循环（见「环境要求」）
3. 推分支，开 PR，目标是 `main`
4. 等 `verify` 通过，然后 squash 合并

PR 模板有七个**不能改名、不能降级、不能删空**的标题：

`## What` · `## Why` · `## How to verify` · `## Type of change` · `## Non-goals` · `## Risk and rollback` · `## Checklist`

模板顶部的注释写了细则。要点：

- 标题文字和 `##` 层级都不能改，正文用什么语言都行
- 「None」「不适用」或一句话就是完整回答；留空或删掉标题会被判失败
- `## Type of change` 是「删掉不符的行」，不是勾选框
- `## Checklist` 里每一个 `- [ ]` 都要勾；不适用的行删掉并在 Non-goals 说明
- `## Where to look first` 是唯一允许删除的标题
- issue 引用（`Closes #123`）必须是真文本，写在 HTML 注释里不算

**改动超过 500 行时**，`ci:checks` 会提示考虑拆分。这是警告不是失败。

## 文档与代码同 PR

改了行为就要改文档，同一个 PR 里完成。CI 会验的镜像对：

| 改了 | 必须同时改 |
|---|---|
| `README.md`（中文，默认版） | `README.en.md` |
| `locale/en.json` | `locale/zh.json` |

只改一边，`ci:checks` 直接失败。规范以中文版
`skills/dsh-dev-workflow/SKILL.zh.md` 为准，英文版 `SKILL.md` 是参考译本，
发版时集中更新，不要求同 PR 修改。新增的文档要登记到 [`docs/README.md`](docs/README.md)，否则它不会被任何人找到。

**「同步」的标准是结构与关键事实一致，不是逐字对译。** 章节数量与层级顺序要一致；数字、
命令、路径、默认值要在两种语言里说同一件事；翻译可以有自己的行文。有意保留的差异（某个
只在一种语言里存在的例子、某段在中文里更长的解释）在 PR 正文里写明即可，不需要为了对称
硬凑一句。

机器验的只有两件：成对同改、locale 键对齐。剩下的是 review 的活——
「这条中文和这条英文说的是同一件事吗」和「这条译文读起来像不像机翻」一样，只能人看。

`CHANGELOG.md` 的 `[Unreleased]` 段常驻顶部。用户能感知的改动记一条，写清「改了什么」和「为什么」。

## 改用户可见文本

所有面向用户的字符串走 `t()`，不得硬编码。`locale/en.json` 加键，`locale/zh.json` 同步加。
CI 只校验两边的键对齐，译文对不对仍然要人看——这是 review 的一部分。

面板上的设置项还有一层：新增可编辑字段要同时在 `client.js` 的渲染里登记，否则它出现在配置文件里却没有控件。

## 安全操作规范

- 新增的危险操作检测，默认档位必须是 `ask`，不能是 `allow`
- 任何会丢弃工作、重写远端历史、外传数据的动作，都要有对应的守卫或触发器
- 判断失败（解析不了、读不到文件、命令跑不起来）时**不能静默放行**：要么报 warning 说明「这条没查」，要么按最严处理
- 测试里不要写真实凭据。夹具用的假密钥要符合守卫能识别的模式，但不能是真的

## 给 AI 工具看的规则

`AGENTS.md` 只放稳定规则，不放进度。进度写 `.dev-docs/PROGRESS.md`（本机私有，已 gitignore）。
`AGENTS.md` 改了要同步 `CLAUDE.md` 等副本——用软链接或构建脚本，不要手动维护多份。

## 许可证

提交即表示你同意以 [MIT](LICENSE) 许可证发布你的贡献。
