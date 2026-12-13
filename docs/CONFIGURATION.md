# 配置参考

本文件是 `src/config.ts` 的对照说明。配置面由 Schemastery 声明，每个字段都带默认值，
空配置解析出的就是下文的基线：插件开着、危险 git 操作、对外可见动作与危险 shell 命令
一律 `ask`、没有任何操作被默认放行、五道守卫与审计记录全部启用。默认值为什么这样定，
见 [SECURITY.md](SECURITY.md#默认状态)。

配置写在 DSH profile 里，`apply` 之前由宿主完成校验与填默认值，插件内部看不到「未填」
的状态。配置也可以在 DSH 设置的[可视化面板](#可视化面板)中修改，两条路写的是同一份
配置源：面板保存后落进当前 profile 的 `cordis.patch.yml`，无需重启即生效。最小可用
示例（空配置即默认基线，只改需要改的项）：

```yaml
# ~/.dsh/profiles/<name>/cordis.patch.yml
- id: dsh-dev-workflow
  config: {}
```

## 顶层

| 字段 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `codePaths` | `string[]` | `['src/']` | 算作「代码」的路径前缀，用于判断文档是否滞后 |
| `docs` | 对象 | 见 [`docs`](#docs) | 文档相关路径 |
| `docsCheck` | 对象 | 见 `docsCheck` 一节 | 文档同步检查的开关 |
| `rules` | 对象 | 见 `rules` 一节 | 机械约定 |
| `commitCheck` | 对象 | 见 `commitCheck` 一节 | 提交信息检查的开关、档位与类型清单 |
| `prSections` | `string[]` | `['What', 'Why', 'How to verify', 'Type of change', 'Non-goals', 'Risk and rollback', 'Checklist']` | 兜底的 PR 描述段落名；保持默认值时不生效，判定读仓库自己的模板文件；只能在配置文件里声明 |
| `releaseCheck` | 对象 | 见 [`releaseCheck`](#releasecheck) | 发版前检查的规则开关、版本号模式、分类名 / 待发布段名 / 发版程序 |
| `mode` | `'on' \| 'off'` | `'on'` | 总开关。`off` 不注册任何东西，常驻成本为零 |
| `scope` | `'all' \| 'marked'` | `'all'` | 按仓库生效。`marked` 只检查项目根目录带 `.dsh/dev-workflow.yml` 的仓库 |
| `locale` | `'auto' \| 'en-US' \| 'zh-CN'` | `'auto'` | 本插件自身文案的语言（不是设置页的语言，也不决定模型怎么写提交信息） |
| `enableOwnTrigger` | `boolean` | `true` | 是否运行自带的三个约定检查（提交前、PR 前、发版前） |
| `gitGuard` | 对象 | 见 [`gitGuard`](#gitguard) | 危险 git 操作的策略 |
| `outwardGuard` | 对象 | 见 `outwardGuard` 一节 | 对外可见动作（推送、标签、PR、issue、发布）的策略 |
| `commandGuard` | 对象 | 见 `commandGuard` 一节 | 危险 shell 命令的策略 |
| `fileGuard` | 对象 | 见 `fileGuard` 一节 | 不许读取的敏感路径 |
| `secretGuard` | 对象 | 见 `secretGuard` 一节 | 凭据泄漏预防 |
| `audit` | 对象 | 见 `audit` 一节 | 审计记录的开关与路径 |

### `scope: 'marked'`：按仓库生效

```yaml
- id: dsh-dev-workflow
  config:
    scope: marked
```

`marked` 档下，只有项目根目录带 `.dsh/dev-workflow.yml` 的仓库才被检查，其余仓库里
触发器、五个守卫、技能目录行全部安静。标记文件只看在不在，内容不解析。工具定义是
进程级注册、不看工作目录，未标记的仓库里仍常驻两个工具定义（约 520–770 字符）；
零常驻只有 `mode: 'off'`。项目根目录取向上最近的 `.git`，与 DSH 的定义一致，子目录
里发起调用也命中同一个根。目录的向上查找会缓存，标记的存在性不缓存：会话中新建或
删掉标记，下一次工具调用就生效。

标记不用手写：`/dev-workflow mark` 建好标记（连 `.dsh/` 目录一起，文件带三行注释，
可以直接提交），`/dev-workflow unmark` 删掉它；`status` 会说明当前仓库在不在范围内，
没标记时提示里给出 `mark` 的用法。面板上 `scope` 一项下有「选择文件夹…」按钮（只在
能弹原生目录选择框的宿主里出现），选中的路径由 `POST /api/dev-workflow/scope`
写入，与命令走同一个 `writeMarker`。

### `locale: 'auto'` 的解析时机

`auto` 在每次需要文案时解析（`src/index.ts` 的 `refreshLocale()`），依据是
`Intl.DateTimeFormat().resolvedOptions().locale` 是否以 `zh` 开头；字典只在解析结果
变化时重建。面板改 `locale` 后插件收到 `loader/volatile-update` 就重新解析，不需要
重启；写死则显式写 `en-US` 或 `zh-CN`。面板选中 `auto` 时写出的当前语言是面板按同一
条 `zh` 前缀规则在浏览器里复刻的结果，不是宿主回传的真值。这一项只管插件自身文案
（检查结果、技能正文、审批提示）：提交信息的语言规则写在技能里（subject 一律英文，
正文与页脚项目内自选一种），设置页文案跟随 DSH 界面语言（`client.js` 注册了
`settings.devWorkflow` 命名空间），改这一项都不受影响。

## `docs`

| 字段 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `readme` | `string[]` | `['README.md', 'README.en.md']` | 哪些文件算「README 类文档」 |
| `changelog` | `string` | `'CHANGELOG.md'` | CHANGELOG 的路径 |
| `docsDir` | `string` | `'docs/'` | 文档目录；其下的文件都算文档 |
| `mirrors` | `string[][]` | `[['README.md', 'README.en.md'], ['locale/en.json', 'locale/zh.json']]` | 必须一起改动的文件组，每组一行 |
| `exclude` | `string[]` | `[]` | 不算代码改动的路径前缀；命中的文件既不算代码也不算文档，不触发文档滞后检查 |

`mirrors` 判定（`src/tools/check-doc-sync.ts`）分两级：一组里有文件被改动、其他文件
完全没被碰且仓库里本来就有，则报错（阻塞）；其他文件正躺在暂存区或工作区里编辑，
则只警告。文件在仓库里从未存在过时不按漏改处理，往 `mirrors` 里加一组之前先确认
两份文件真的存在。判定的是这次提交（`git diff --cached`），工作区只用来区分两种
情况；`/dev-workflow check` 判定的才是工作区。`exclude` 在判定「是不是代码改动」
之前生效，可把生成物、快照或脚本放进 `docs/` 这类目录而不误报。

## `rules` 与 `prSections`

| 字段 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `rules.requireChangelogOnFeat` | `boolean` | `true` | `feat` 提交必须带上 CHANGELOG 改动，否则阻塞（本次提交或分支已有都算；仓库里没有 CHANGELOG 时不管） |

分支命名不在这里配，插件也不检查建分支动作；提交头部的类型清单与长度分别是
`commitCheck.types` 与 `commitCheck.subjectMaxLength`。改动粒度（直推 `main` 还是
合成一个 PR）没有对应字段，插件不数一个 PR 里有多少 commit，规则见
[CONTRIBUTING.md](../CONTRIBUTING.md#分支与-pr-粒度)。与文档检查的分工：
`check_doc_sync` 对缺 CHANGELOG 给软提示，本字段把 `feat` 升级为阻塞、其它类型仍是
软警告；仓库没有 CHANGELOG 时两条都不出声，清单读不到时按「有」处理；同一次判定
只出现一条，升级为阻塞时软警告被移除。

`prSections` 是兜底与覆盖。插件先找 `.github/pull_request_template.md`（及 GitHub
认的其余写法，如 `PULL_REQUEST_TEMPLATE.md`、`docs/` 下的同名文件），把它的 `##`
标题映射到七种角色按模板判定，中文模板不改配置也能判定；模板里一个可识别的标题都
没有时判定关掉、只要求描述非空。只要本字段不是默认值，就以它为准、模板不再读，
缺一段或段内为空都阻塞。判定大小写不敏感，标题层级必须是 `##`，数组顺序只影响
报错时列出缺失段落的顺序。本字段只能在文件里声明，面板不显示：

```yaml
- id: dsh-dev-workflow
  config:
    prSections: ['背景', '改动', '验证']
```

## `releaseCheck`

| 字段 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `semver` | `boolean` | `true` | 版本号必须是 `MAJOR.MINOR.PATCH`（可带预发布与构建元数据后缀） |
| `changelog` | `boolean` | `true` | CHANGELOG 必须承载这次发版，或有非空的待发布段 |
| `changelogCategories` | `boolean` | `true` | `###` 标题不在 `categories` 里时提示一句（只提示，不阻塞） |
| `categories` | `string[]` | `['added', 'changed', 'deprecated', 'removed', 'fixed', 'security']` | 允许的 `###` 分类名，大小写不敏感；只能在文件里声明 |
| `unreleased` | `string` | `'Unreleased'` | 发版所切的那一段的标题，大小写不敏感、带不带方括号都认；只能在文件里声明 |
| `publishers` | `string[]` | `['npm', 'npm.exe', 'pnpm', 'pnpm.exe', 'yarn', 'yarn.exe', 'bun', 'bun.exe']` | 哪些程序的 `publish` 子命令算发版；只能在文件里声明 |
| `prereleaseTag` | `boolean` | `true` | 预发布版本不许发到 `latest` |
| `versionPattern` | `string` | `^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$` | 版本号的完整匹配正则；只能在文件里声明 |

`unreleased` 与 `categories` 只做名字对齐，判定逻辑不变。`versionPattern` 写成不能
编译的正则时静默回退到内置的语义化版本匹配；改完后打一个测试 tag 确认匹配。
`publishers` 同时被发版前检查和对外动作守卫读取，加 `cargo` 后 `cargo publish`
才会被问版本号与 CHANGELOG。示例：

```yaml
- id: dsh-dev-workflow
  config:
    releaseCheck:
      unreleased: 未发布
      categories: ['新增', '修复', '变更']
      publishers: ['cargo']
```

## `commitCheck` 与 `docsCheck`

| 字段 | 类型 | 默认值 | 作用 |
| --- | --- | --- | --- |
| `commitCheck.enabled` | `boolean` | `true` | 提交信息检查的开关。`false` 时提交前不再跑 `check_commit_message`，工具仍可手动调用 |
| `commitCheck.onFailure` | `'warn' \| 'block'` | `'block'` | 硬性错误是阻塞还是降级为警告 |
| `commitCheck.types` | `string[]` | `['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert']` | 允许的提交类型 |
| `commitCheck.requireScope` | `boolean` | `false` | `true` 时「缺 scope」从软警告升为硬错误 |
| `commitCheck.subjectMaxLength` | `number` | `50` | 标题描述部分（冒号之后）最长字符数，`min(1)` 且必须是整数 |
| `docsCheck.enabled` | `boolean` | `true` | 文档同步检查的开关 |
| `docsCheck.requireReadmeOnConfig` | `boolean` | `false` | 改动 `package.json` 或 `cordis.patch.yml` 却没动 `docs.readme` 里任何文件时给一条警告 |

提交检查挂在 `git commit` 上，对直推 `main` 的微改动同样生效；
`rules.requireChangelogOnFeat` 也一样。`types` 在面板上是 11 个复选框，从文件加入的
自定义类型会被面板原样保留并一并提交。`docsCheck.enabled` 只作用于提交前那一次
`evaluate()`（连同镜像配对与 `rules.requireChangelogOnFeat`），`check_doc_sync`
工具不受影响，始终可手动调用。

检查信息的轻重固定，`onFailure` 只决定硬性错误要不要挡住提交，且不影响文档同步检查：

| 问题 | 轻重 |
| --- | --- |
| 头部不匹配 / 类型不在 `types` 里 / 标题以句点结尾 | 硬性错误 |
| 标题超过 `subjectMaxLength` | 建议性警告 |
| `!` 标了破坏性变更却没有 `BREAKING CHANGE:` footer | 建议性警告 |
| 缺 scope | 建议性警告；`requireScope: true` 时升为硬性错误 |

## 守卫的动作档位

`gitGuard`、`outwardGuard`、`commandGuard` 的策略字段取 `'deny' | 'ask' | 'allow'`：
`deny` 直接拒绝，工具调用带 `Error: <理由>` 返回；`ask` 走审批提示，宿主没有审批
能力时变成拒绝；`allow` 放行。没有任何一项的默认值是 `allow`。一条命令同时命中多项
时按 `deny > ask > allow` 取最严的一条。策略为 `ask` 且调用来自子代理时，审批服务
返回 `unavailable`，按 `deny` 结算；守卫本身在子代理里照常生效。

## `gitGuard`

| 字段 | 类型 | 默认值 | 拦截什么 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | 守卫总开关 |
| `forcePush` | 动作 | `'ask'` | `git push --force` / `-f` / `--mirror` / `+refspec` |
| `hardReset` | 动作 | `'ask'` | `git reset --hard` |
| `rebase` | 动作 | `'ask'` | `git rebase`；`--continue` / `--abort` / `--skip` 是恢复操作，不问 |
| `amend` | 动作 | `'ask'` | `git commit --amend` |
| `branchDelete` | 动作 | `'ask'` | `git branch -D`、`--delete --force`、`git push --delete` |
| `cleanForce` | 动作 | `'ask'` | `git clean -f`（删未跟踪文件） |
| `checkoutDiscard` | 动作 | `'ask'` | `git checkout -- <path>`、`git checkout .`、`git restore <path>` / `.`（丢弃未暂存改动） |
| `noVerify` | 动作 | `'ask'` | `--no-verify`（跳过 git 钩子） |
| `rememberApproved` | `boolean` | `false` | 同会话内已批准过的同一条命令不再重复询问（需要档里挂了审批通道）；与对外动作守卫共用 |

### `rememberApproved` 的记忆范围

DSH 的审批层是一次性的，只有 `allowed-once`，没有 `allow-always` 与授权存储，守卫把
`ask` 交给 dispatcher 后也拿不到答案。因此本字段为 `true` 时，策略为 `ask` 的命中
操作由守卫自己经 `ctx.get('approval')` 发起审批：`allowed-once` 放行并记进本会话；
`rejected` / `cancelled` / `unavailable` 分别以
`security.guard.approval_rejected` / `approval_cancelled` / `approval_unavailable`
拒绝。被记住的是一次具体调用（工具名加序列化后的参数，对象键按字典序归一化），
参数或工作目录不同即另一次操作；记忆按会话隔离，插件重新加载即清空，不落盘。
两道守卫共用同一份批准记录，批准过一次的 `git push` / `git tag` / `npm publish`
在同一会话里不再重新提问。

边界：只作用于 `ask`，`deny` 永不经过这条路；只有 `allowed-once` 写入记忆，其余
三种下一次重新提问；没挂审批服务或调用没有 agent 时把问题交回 dispatcher，与开关
关闭时相同；另一个 listener 已拒绝或已要提问时，守卫不会自己再问一次。

### 权限策略为 `never` 时

`danger-full-access` 预设把审批策略设为 `never`：`dsh-user-approval` 的 `decide()`
在询问任何审批方之前就返回 `rejected`，宿主随后把拒绝渲染成用户拒绝了该工具，
用户实际没有被问到。因此每道 gate（五道守卫与三个触发器）在返回 `ask` 之前先读
本会话的有效策略（`effectivePolicy(session)`）；策略是 `never` 时 gate 自己返回
`deny`，理由保留自己的判定并追加 `approval.disabled`，说明没有人被问到，以及两条
放行路径：切换到会提问的权限预设，或把对应项设为 `allow`（会一直生效直到改回
`ask`）。读不到策略或调用没有会话时维持 `ask` 交给 dispatcher。实现见
`src/approval-policy.ts` 的 `unaskable()`。`rejected` 因此不等于用户点了拒绝，
`security.guard.approval_rejected` 只陈述结果。

## `outwardGuard` 与 `commandGuard`

| 字段 | 类型 | 默认值 | 拦截什么 |
| --- | --- | --- | --- |
| `outwardGuard.enabled` | `boolean` | `true` | 守卫总开关 |
| `outwardGuard.push` | 动作 | `'ask'` | 任意 `git push`（不含 `--dry-run`）；强推另由 `gitGuard.forcePush` 判定 |
| `outwardGuard.tag` | 动作 | `'ask'` | `git tag <name>` 建标签；`-l` / `-d` / `-v` 等读操作不算 |
| `outwardGuard.pullRequest` | 动作 | `'ask'` | `gh pr create`；`gh pr list` / `view` 不算 |
| `outwardGuard.issue` | 动作 | `'ask'` | `gh issue` 的写操作（`create`、`comment`、`close` 等）；`list` / `view` / `status` 不算 |
| `outwardGuard.publish` | 动作 | `'ask'` | `releaseCheck.publishers` 中程序的 `publish` 子命令；`--dry-run` / `-n` 不算 |
| `commandGuard.enabled` | `boolean` | `true` | 守卫总开关 |
| `commandGuard.dangerousShell` | 动作 | `'ask'` | `rm -rf /`、`rm -rf ~/*`、`rm -r /etc`、`//`、`mkfs`、`dd ... of=/dev/sda`、fork 炸弹、`chmod -R 777 /` |

`git push --force` 同时命中对外守卫与 `gitGuard.forcePush`，理由按更严者胜由强推
那条给出，见 [SECURITY.md](SECURITY.md#outward-guard)。命令守卫从工具调用
的 `command` 字段读命令文本，不绑定工具名，判定复用 `src/shell.ts` 的词法切分；
普通删除（`rm -rf node_modules`、`./dist`、`/tmp/build`）不命中，判定看目标不是
`-rf` 本身，根级与家目录级递归删除不要求带 `-f`。完整清单见
[SECURITY.md](SECURITY.md#command-guard)。

## `fileGuard`、`secretGuard` 与 `audit`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `fileGuard.enabled` | `boolean` | `true` | 守卫总开关 |
| `fileGuard.noRead` | `string[]` | `['.env', '.ssh/id_rsa', '*.pem', '*.key', 'credentials/', '*.p12', '.npmrc', 'secrets/']` | 不许读取的路径模式 |
| `secretGuard.enabled` | `boolean` | `true` | 守卫总开关 |
| `secretGuard.genericHighEntropy` | `boolean` | `false` | 额外标记无前缀的高熵字符串 |
| `audit.enabled` | `boolean` | `true` | 是否写审计记录 |
| `audit.path` | `string` | `'.dev-docs/audit-log.jsonl'` | 每行一个 JSON 对象；相对路径按调用的工作目录解析 |

文件守卫从工具参数取路径、不打开文件就比对，命中即 `deny`，没有档位字段。模式语法：
尾随 `/` 匹配该目录及其中一切；含 `/` 的模式在任意深度匹配（`.ssh/id_rsa` 命中
`C:/Users/x/.ssh/id_rsa`）；否则匹配文件名，首字符是 `.` 时同时覆盖变体（`.env`
覆盖 `.env.local`），但示例变体 `.env.example`、`.env.sample`、`.env.template`、
`.env.dist`、`.env.defaults` 放行。`noRead` 是替换而不是追加，设空数组等于关掉
这一道。理由见 [SECURITY.md](SECURITY.md#file-guard)。

密钥守卫扫描每一次工具调用的全部参数，命中即 `deny`。`noRead` 与凭据前缀都没有
逐条例外的档位，已知误伤（测试夹具里的假 `AKIA`、文档中的 PEM 头示例）只能改清单
或整关守卫。例外只有只读命令行：`grep`、`rg`、`ack`、`findstr`、`sed`，以及只取
`git log` / `git grep` / `git diff` / `git show` / `git rev-list` / `git blame`
的 `git`，一行里全是它们时命中的凭据只记一条 `security.secret_search` 不拦，有任何
程序可能写出或发送则整行 `deny`。`sed -i`、`sed -f`、`sed` 的 `e` 标志（`s/a/b/e`）
与任何 `$(…)`、`<(…)`、`>(…)` 都不算只读。取舍见
[SECURITY.md](SECURITY.md#secret-guard)。

审计每行记录时间、会话、`callId`、工具名、命中的字典键、配置档位（`action`）、
最终决定（`decision`，决策落定时写入）、工作目录与脱敏后的参数：命中的凭据替换为
`[REDACTED]`，敏感路径逐词降到文件名。`action` 与 `decision` 可以不同。写失败累加
计数、第一次写进 debug 日志，不让工具调用因此失败；日志路径没被 `.gitignore` 忽略
时另报 warning（写完第一行后问一次 `git check-ignore`，每个路径说一次）。见
[SECURITY.md](SECURITY.md#审计与落盘)。

## 关闭与降级

| 想要的行为 | 配置 |
| --- | --- |
| 完全关掉插件（零常驻、零介入） | `mode: 'off'` |
| 只在部分仓库生效 | `scope: 'marked'`，然后在要检查的仓库里跑 `/dev-workflow mark` |
| 只关掉提交信息检查 | `commitCheck.enabled: false`（PR 标题也不再按提交规范判；`feat` 的 CHANGELOG 规则、PR 正文与发版检查照旧） |
| 三个触发器全关掉 | `enableOwnTrigger: false` |
| 只关掉文档同步检查 | `docsCheck.enabled: false` |
| 只关掉发版检查的某一条规则 | `releaseCheck.semver` / `changelog` / `changelogCategories` / `prereleaseTag` |
| 换一套分类名 / 待发布段名 / 发版程序 | `releaseCheck.categories` / `unreleased` / `publishers` |
| 放宽版本号格式 | `releaseCheck.versionPattern` 改成你要的正则 |
| 只关掉危险 git 命令守卫 | `gitGuard.enabled: false` |
| 只关掉对外动作守卫 | `outwardGuard.enabled: false` |
| 只关掉危险 shell 命令守卫 | `commandGuard.enabled: false` |
| 只关掉敏感文件守卫 | `fileGuard.enabled: false` 或 `noRead: []` |
| 只关掉密钥守卫 | `secretGuard.enabled: false` |
| 只关掉审计记录 | `audit.enabled: false` |
| 让某个操作放行 / 直接拒绝 | 把该项设为 `'allow'` / `'deny'`（仅限有档位的守卫） |

没有逐条例外，也没有白名单：敏感文件与密钥两道固定 `deny` 只能整关；命令守卫只有
一个档位（`mkfs` 与 `chmod` 不能分档）；git 与对外守卫没有 remote / branch 白名单。
`/dev-workflow on` / `off` 是 `mode` 的运行期等价物，同样撤掉全部注册，区别是不
落盘、保留 `/dev-workflow` 命令本身、不会被无关的设置写入撤销（只有 `mode` 真的
变了才算回答了同一个问题）；`status` 区分「运行期 off（未落盘）」与「配置里 off」。

## 可视化面板

面板与文件配置同源：面板没有自己的存储，走 DSH 的设置控制器（`configForms`），保存
后宿主把新值写进当前 profile 的 `cordis.patch.yml` 并经 `loader/volatile-update`
提交给运行中的插件，不需要重启；手改文件后重新加载同样反映到面板。主区只有开关与
枚举（加上 `subjectMaxLength` 一个数字输入），不提供自由文本。每个守卫的总开关带
一句后果说明，关掉时其下分项同时标出「当前不生效」。

每个字段标题右侧可能带「已覆盖」徽标和「恢复默认」按钮，面板底部还有「全部恢复
默认」。判定看 user 层有没有这个键，而不是值等不等于默认值：覆盖值恰好等于继承值
仍算覆盖。把控件选回或填回继承值（例如 `commitCheck.subjectMaxLength` 从 `72` 改回
`50`）与点「恢复默认」效果相同，保存时发 `{op: 'unset', path: [...]}`，profile 里
那一项被删掉；「全部恢复默认」一次把 draft 里所有被覆盖的项发成 `unset`。只有新值
恰好等于继承值时才 unset；新值不等于继承值但等于当前有效值时草稿被丢掉，不写。

面板可以改的共 38 项：

| 分组 | 项目 |
| --- | --- |
| 工作流模式 | `mode`、`scope`、`locale`、`enableOwnTrigger` |
| 提交规范 | `commitCheck.enabled`、`onFailure`、`types`、`requireScope`、`subjectMaxLength` |
| 文档同步 | `docsCheck.enabled`、`rules.requireChangelogOnFeat`、`docsCheck.requireReadmeOnConfig`、`releaseCheck.semver`、`releaseCheck.changelog`、`releaseCheck.changelogCategories`、`releaseCheck.prereleaseTag` |
| Git 安全 | `gitGuard.enabled`、八个操作档位、`gitGuard.rememberApproved` |
| 对外可见动作 | `outwardGuard.enabled`、`push`、`tag`、`pullRequest`、`issue`、`publish` |
| 命令安全 | `commandGuard.enabled`、`commandGuard.dangerousShell` |
| 文件与密钥 | `fileGuard.enabled`、`secretGuard.enabled`、`secretGuard.genericHighEntropy` |
| 审计日志 | `audit.enabled` |

只能在文件里改的共 13 项。面板高级区（默认折叠、只读）展示其中 7 项并提供打开当前
profile `cordis.patch.yml` 的按钮：`codePaths`、`docs.docsDir`、`docs.changelog`、
`docs.exclude`、`releaseCheck.versionPattern`、`docs.mirrors`、`audit.path`。
另外 6 项连展示都没有：`docs.readme`、`fileGuard.noRead`、`prSections`、
`releaseCheck.categories`、`releaseCheck.unreleased`、`releaseCheck.publishers`。

面板不重复 DSH 自带的插件总开关（`mode: 'off'` 是插件自己的零常驻语义，两者互不
替代），不改 DSH 拥有的审批策略、沙箱模式与插件名册，不写入配置文件以外的地方，
也没有仅本次会话生效的开关；`/dev-workflow off` 不在面板里。

## 相关文档

- 配置字段在代码里的唯一声明：`src/config.ts`
- 面板的浏览器半：`client.js`；Host 半（关闭 schema 页、`loader/volatile-update` 后
  重建注册）在 `src/index.ts` 的 `createRuntime`
- 默认值为什么这样定、守卫的判定细节：[SECURITY.md](SECURITY.md)
