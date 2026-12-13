# 安全与触发

本文件说明插件在何时介入、五道守卫各判定什么、默认值是什么，以及哪些路径它看不见。字段的完整定义见 [CONFIGURATION.md](CONFIGURATION.md)，判定细节以 `src/guard/`、`src/triggers/` 的实现和对应测试为准。

本插件不是安全边界。它只在 DSH 会话的工具调用路径上降低事故概率；关掉插件、换终端、直接调 git 都能绕过。会话外的提交由 `.husky/` 与 commitlint 校验，合并门槛由 GitHub 分支保护负责。

## 默认状态

| 项 | 默认 | 说明 |
| --- | --- | --- |
| `mode` | `on` | 启动时为 `off` 则不注册工具、技能、命令与监听器；设置面板的标记路由仍注册，以便在关掉时也能标记仓库 |
| `scope` | `all` | `marked` 时只在项目根有 `.dsh/dev-workflow.yml` 的仓库介入；标记文件只看是否存在，不读内容 |
| `enableOwnTrigger` | `true` | 管提交、PR、发版三个约定触发器；关掉不影响五道守卫 |
| 五道守卫的 `enabled` | 均为 `true` | 各自独立开关，关掉一道不影响其余 |
| 可配置档位 | 均为 `ask` | 没有任何一项默认 `allow`；`deny` 只来自配置显式写入，或 file-guard、secret-guard 的固定档位 |
| `gitGuard.rememberApproved` | `false` | 开启后本会话内同一调用批准过一次不再问；只影响 `ask`，`deny` 照常拒绝 |
| `secretGuard.genericHighEntropy` | `false` | 无前缀高熵字符串的识别，见 secret-guard 一节 |
| `audit.enabled` / `audit.path` | `true` / `.dev-docs/audit-log.jsonl` | 见审计一节 |

`scope: marked` 按会话当前工作目录向上找项目根（最近的 `.git`）判定；会话中途 `cd` 会改变判定结果。`/dev-workflow mark` / `unmark` 写入或删除标记文件，`/dev-workflow status` 显示当前仓库是否在范围内。

## 介入点与判定顺序

八个监听器都挂在 `tools/pre-execute` 上，在工具派发前运行。DSH 没有「PR 即将创建」或「即将发版」事件，因此三个约定触发器与守卫一样，从执行动作的那条 shell 命令行识别。注册顺序固定：

1. 约定触发器：提交前、PR 前、发版前（`enableOwnTrigger` 管辖）；
2. git-guard、outward-guard、command-guard、file-guard、secret-guard。

`tools/pre-execute` 是 waterfall：先注册的在外层，先看到调用、最后决定结果，`next()` 返回内层决定。汇总规则如下：

- 内层返回 `cancel` 时原样透传，不追加判断；调用信号已中止时返回 `cancel`。
- 内层返回 `deny` 时，约定触发器保留该拒绝，只把自己的发现追加进拒绝理由；守卫的 `ask` 不覆盖内层 `deny`，守卫自己的 `deny` 则作为最终决定返回。
- 内层返回 `ask` 时，约定触发器先完成自己的判定，再把发现并入那一问：`reason` 带完整清单，`displayReason` 追加一行说明回答该问同时回答本项检查。不重复提问，也不跳过检查。
- 同一道守卫内部多项命中时按 `deny > ask > allow` 取最严一条，同级取先入列者。git-guard 的每一项命中都计数并审计；其余守卫只计数并审计最终取中的那一项。被配置放宽为 `allow` 的命中同样计数、审计，状态行单独标出「已放行」。
- 约定触发器只返回 `ask`，不返回 `deny`：提交信息或 PR 描述不规范是作者可明知的取舍。只有配置显式写了 `deny` 的守卫策略、以及固定 `deny` 的两道守卫会真正拒绝。

审批策略为 `never` 时，插件不返回没人会回答的 `ask`，改为自己 `deny`，理由中说明没有人被问到及放行路径。读不到策略或没有会话时维持 `ask`。宿主没有审批服务时，`ask` 由宿主降级为拒绝，操作被拦下而非静默放行。

五道守卫共用 `src/guard/shared.ts` 的 `createGuard()` 接线、计数、审计与档位决策，各自只提供识别函数。审批提示的 `displayReason` 同时给出 `en` 与 `zh` 两份，每份用对应翻译器重新判定生成；中文键必须是字面 `zh`。`reason` 使用插件当前语言，带完整发现清单，供模型读取。

### 命令行词法

判定只读命令文本，不执行 shell。`src/shell.ts` 是唯一的词法层，触发器与守卫共用：

- 按引号、转义切词，`&&`、`||`、`;`、`|`、`&`、换行分段，每段独立判定；引号里的 `git commit` 只是字符串，不算提交。
- 跳过前导 `VAR=value` 赋值与包装词（`sudo`、`doas`、`env`、`nohup`、`command`、`exec`、`time`、`npx` 及限流器 `timeout`、`nice`、`stdbuf`、`ionice`、`watch`，含各自的带值选项与 `timeout` 的时长参数），取程序名 basename。
- `sh`、`bash`、`zsh`、`dash`、`ksh`、`ash` 的 `-c` 参数（含 `-lc` 等组合写法）与 `npx -c` / `--call` 的脚本递归解析；`$(...)` 与反引号内的命令同样递归解析。
- `git` 调用跳过 `-C`、`-c`、`--git-dir` 等带值全局选项后取子命令；`gh` 调用跳过 `-R` / `--repo` / `--hostname` 等全局选项后取组与动词。
- 每个词保留「是否为字面文本」的信息：单引号内是字面文本；含 `$(...)`、`${...}`、反引号或裸 `$var` 的值要在 shell 展开，插件看不到最终字面量，相关规则不判定，并在结论中以 warning 说明未判定，不冒充查过且通过。

### 同一问题只问一次

去重状态只在内存（`src/state.ts`），不落盘，插件重启后清空，跨会话重新提示。键为会话、检查类型（`commit` / `doc` / `pr` / `release`）与目标指纹（FNV-1a）：提交用信息或命令文本，文档用变更文件集，PR 用标题（无标题时用描述，再退回命令文本），发版用版本号（无版本号时用命令文本）。单会话最多记 512 个目标、最多 32 个会话，超出淘汰最久未用者。

只在批准（`allowed-once`）后记入。拒绝、取消、`never` 策略下自拒、没有审批通道，都不记入，同一命令再跑仍会被问。拒绝时返回插件自己的 `deny` 并带发现清单，不透传宿主的通用拒绝文本。`/dev-workflow status` 显示最近一次检查结果、守卫命中次数与审计状态。

`rememberApproved` 开启时，git-guard 与 outward-guard 共用批准记忆，按工具名与完整参数的指纹判定「同一调用」；参数有任何不同即重新提问。

## git-guard

判定破坏性 git 操作。只看 `command` 字段的命令行。八个策略键默认均为 `ask`：

| 操作 | 策略键 |
| --- | --- |
| `push --force` / `-f` / `+refspec` / `--mirror` | `gitGuard.forcePush` |
| `reset --hard` | `gitGuard.hardReset` |
| `rebase`（见下方例外） | `gitGuard.rebase` |
| `commit --amend` | `gitGuard.amend` |
| `branch -D` / `branch --delete --force`；`push --delete` / `-d` / `--prune` / `:refspec`；`tag -d` / `--delete`；`update-ref -d` / `--delete` | `gitGuard.branchDelete` |
| `clean -f` / `--force`；`gc --prune=now` / `--prune=all` | `gitGuard.cleanForce` |
| `checkout -- <path>` / `checkout .` / `checkout ./`；`restore <path>` / `restore .`；`checkout` / `restore` / `switch` 带 `--force`、`--discard-changes` 或 `-f`；`stash drop` / `stash clear` | `gitGuard.checkoutDiscard` |
| 任意 git 子命令带 `--no-verify` | `gitGuard.noVerify` |

判定规则：

- 短选项按字母匹配（`-fd` 含 `f`）；长选项不参与短选项匹配。
- 单独的 `--force-with-lease`（含 `--force-with-lease=<ref>`）不算强推；与 `--force`、`-f`、`+refspec` 同时出现时仍按强推判定。强推命中的理由第二行附改用 `--force-with-lease` 的建议。
- `rebase --continue` / `--abort` / `--skip` 不命中；带 `--exec` 或 `-x` 的 `rebase` 也不命中——这是已知边界，见「看不见什么」。
- `restore --staged` / `-S` 不命中；`restore --source=<非 HEAD>` 不命中。
- `reset --soft`、`clean -n`、`branch -d`、`checkout <branch>` 不命中。
- `--no-verify` 与操作同现时两项都计数、审计；同级时操作先入列，理由报操作。
- `cleanForce` 与 `hardReset` 是独立策略键：前者删未跟踪文件，后者丢已跟踪改动。
- `noVerify` 默认 `ask` 而非 `deny`：它是钩子出错时的逃生通道，确认的意义是让操作者知道自己在跳过什么。

## outward-guard

判定本机可回退、但离开本机即被他人看见的动作。只看 `command` 字段。五项默认均为 `ask`，不默认 `deny`：要的是同意，用户批准后命令原样放行。

| 动作 | 策略键 |
| --- | --- |
| 任意 `git push`（`--dry-run` / `-n` 除外） | `outwardGuard.push` |
| `git tag <name>` 建标签（读标签的 `-l` / `-d` / `-v` 等不算） | `outwardGuard.tag` |
| `gh pr create`，及 `gh pr` 的写动词（`merge`、`close`、`reopen`、`review`、`edit` 等；`list`、`view`、`status`、`diff`、`checks` 与帮助不算） | `outwardGuard.pullRequest` |
| `gh issue` 的写动词（`create`、`comment`、`close`、`edit`、`transfer` 等；`list`、`view`、`status` 与帮助不算，裸 `gh issue` 不算） | `outwardGuard.issue` |
| 发布命令（默认 `npm` / `pnpm` / `yarn` / `bun` 的 `publish`，含 `yarn npm publish`；`--dry-run` / `-n` 除外） | `outwardGuard.publish` |

识别复用触发器的同一份判定（`detectRelease`、`detectPullRequest`、`detectPullRequestChange`、`detectIssue`），「什么算发版」只有一个答案。发布程序名单来自 `releaseCheck.publishers`，改名单同时改变发版检查与本守卫的覆盖面。强推同时命中 git-guard 与本守卫，理由由更严者胜出，同级时 git-guard 先入列。

以下对外动作不在覆盖面内：`gh release create` / `edit`、`gh api` 的写操作、CI 中运行的发布。见「看不见什么」。

## command-guard

判定不可逆的 shell 命令。只看 `command` 字段，单一策略键 `commandGuard.dangerousShell`，默认 `ask`。理由只给出命中的形状名，不复述命令行全文；只是提到命令的字符串（如 `echo "rm -rf /"`）不命中，判定看程序名。

| 形状 | 判定 |
| --- | --- |
| 递归删除：`rm`、`rmdir`、`rd`、`del`、`erase`、`Remove-Item`、`ri`、`delete-item`、`srm` | 须带递归标志（`-r` / `-R`、`--recursive`、`-Recurse`、cmd 式 `/s`），且目标危险（见下）；递归删除没有操作数（如目标被 `$(...)` 拆走）同样命中 |
| `find <根> -delete` / `-exec` 等、`xargs` 委托 `rm`、`rmdir`、`shred`、`unlink` | 按委托的程序与根目录判定；无根目录时递归即命中，有过滤条件时只认根与家目录 |
| 整卷擦除：`format`、`Format-Volume`、`Clear-Disk`、`Initialize-Disk`、`diskpart`、`mkfs` / `mkfs.*` | `format` 等须带盘符或 `-RemoveData` / `-Force` / `-Full` 类标志；`diskpart` 与 `mkfs*` 直接命中 |
| `dd if=` / `of=` 指向块设备；重定向直写块设备 | 设备为 `sd*`、`hd*`、`vd*`、`nvme*n*`、`mmcblk*`、`disk*`、`loop*` |
| fork 炸弹 `:(){ :|:& };:` | 按形状匹配 |
| `chmod -R` 加 `777` 类权限（`777`、`a+rwx`、`+rwx`） | 目标须为危险目标 |
| shell `-c` 嵌套超过 4 层 | 直接命中，不再深入解析 |

危险目标指：`/`、`/*`、`//`、`~`、`$HOME`、`${HOME}`、`$env:USERPROFILE`、`%USERPROFILE%`、`%HOMEPATH%`、`.`、`..`、`*`、`./*`、`../*`、盘根（`C:`、`C:/`、`C:\` 等价），以及 `/` 或盘根下单段系统目录（如 `/etc`、`C:/Windows`），含上述目标的 `/*` 形式。
普通删除不命中：`rm build.log`、`rm -rf node_modules`、`rm -rf ./dist`、`rm -rf /tmp/build` 均放行。判定看目标，不看 `-rf` 本身。

## file-guard

判定工具参数中是否指名敏感路径。固定 `deny`，没有档位字段；关闭方式是 `fileGuard.enabled: false` 或 `fileGuard.noRead: []`。只比对路径字符串，任何情况下不打开文件。
拒绝理由给出命中的路径与规则（`security.sensitive_file_blocked` 的 `{file}` 与 `{rule}`），并提示改从环境变量读取或让用户只提供需要的部分。默认 `deny` 而非 `ask`，是因为审批提示必须展示路径本身，而那正是要挡住的东西。

默认 `noRead` 共八项：

| 模式 | 覆盖范围 |
| --- | --- |
| `.env` | 本身及变体（`.env.local`、`.env.production`）；`.env.example`、`.env.sample`、`.env.template`、`.env.dist`、`.env.defaults` 除外 |
| `.ssh/id_rsa` | 任意深度，含绝对路径 |
| `*.pem`、`*.key`、`*.p12` | 按扩展名，任意深度 |
| `credentials/`、`secrets/` | 目录本身、其中一切，及同名裸文件 |
| `.npmrc` | 任意深度 |

匹配规则：`*` 不跨 `/`；含 `/` 的模式在任意深度匹配；以 `.` 开头且无 `*` 的模式覆盖其点号变体（示例后缀除外，见上表）。Windows 上路径大小写不敏感比较。

路径来源：已知工具的真实参数字段（`read` / `read_image` / `edit` / `write` 的 `file_path`，`glob` 的 `pattern` / `path`，`grep` 的 `path` / `include`，以及 `read_file`、`read_files`、`write_file`、`edit_file`、`apply_patch` 的 `path` / `file_path` / `paths` / `files`）；
未知工具只看名为 `path`、`paths`、`file`、`files`、`file_path`、`file_paths` 的字段。shell 命令中只取已知读取或搬运程序（`cat`、`grep`、`rg`、`Get-Content`、`cp`、`tar`、`curl`、`dd` 的 `if=` / `of=` 等）的操作数，`xargs` 委托的程序递归判定，`sh -c` 内部同样判定。
`grep`、`sed`、`awk` 等的第一个自由词是表达式而非路径，不参与匹配；因此 `cat .env` 被拦，`echo "add .env to gitignore"` 与 `grep -rn credentials .` 不被拦。

同一路径的不同写法按同一文件判定：引号由词法层拆掉（`cat ".env"`、`cat .e''nv`）；非 Windows 平台上再按去掉反斜杠后的路径匹配一次（`cat .\env` 与 `cat .env` 等价），Windows 上反斜杠是分隔符，不做这一步。

## secret-guard

扫描每一次工具调用的全部参数（递归进入数组与对象，最深 32 层），不只 shell 命令。固定 `deny`，不可配置档位；关闭方式是 `secretGuard.enabled: false`。识别十八种有固定形状的凭据：

| 模式 | 形状 |
| --- | --- |
| AWS access key | `AKIA` + 16 位大写字母数字 |
| AWS secret access key | `aws_secret_access_key` 后跟可选引号与 40 位 `[A-Za-z0-9/+=]` |
| GitHub token | `gh[pors]_`（即 `ghp_`、`gho_`、`ghs_`、`ghr_`）+ 16 位以上 |
| GitHub fine-grained token | `github_pat_` + 20 位以上 |
| Slack token | `xoxb-` / `xoxp-` / `xoxa-` / `xoxr-` / `xoxs-` + 10 位以上 |
| npm token | `npm_` + 36 位字母数字 |
| GitLab token | `glpat-` + 20 位以上 |
| Anthropic key | `sk-ant-` + 20 位以上（排在 OpenAI 之前判定） |
| OpenAI key | `sk-` + 20 位以上（下限避免误伤 `sk-learn` 类词） |
| Stripe secret key | `sk_live_` / `rk_live_` + 16 位以上；测试键不列 |
| Google API key | `AIza` + 35 位 |
| SendGrid key | `SG.` + 22 位 + `.` + 22 位 |
| Twilio API key | `SK` + 32 位小写十六进制 |
| JWT | `eyJ` 开头的三段 base64url，每段 8 位以上 |
| Bearer token | `Bearer` 后跟 20 位以上不透明值 |
| 密码赋值 | `password` / `passwd` / `pwd` 后跟带引号的 6 位以上值；不带引号不判定，避免误伤类型声明与函数调用 |
| 连接串 | `scheme://user:password@host` 形式 |
| 私钥头 | `-----BEGIN … PRIVATE KEY-----` |

占位值放行：匹配文本含 `EXAMPLE`、`YOUR_…` 类占位词、四个以上连续 `x` / `X`、八个以上连续 `0`，或已脱敏为 `[REDACTED]`。无前缀、无固定形状的通用密钥识别不了；`secretGuard.genericHighEntropy` 打开后，32 位以上且熵不低于 3.5 的字符串也判定，默认关闭，因为它是唯一会拦下普通文本的规则。

唯一例外是只读命令行：整行每个程序都只读时放行，并记一条 `security.secret_search`（状态行显示为已放行）。
只读指搜索程序（`grep`、`egrep`、`fgrep`、`rg`、`ag`、`ack`、`ack-grep`、`findstr`、`Select-String`、`sed`），或只取 `git log` / `grep` / `diff` / `show` / `rev-list` / `blame` 的 `git`。
以下写法不算只读：`sed -i` / `--in-place`、`sed -f` / `--file`、`sed` 的 `e` 标志，以及整行含 `$(...)`、`<(...)`、`>(...)`。任一程序可能写出或发送（`curl`、`echo` 重定向、`xargs`、管道另一端的非只读程序等），整行保持拒绝。非 shell 工具调用没有只读例外。

命中后绝不回显：理由只给出模式的技术名（如 `AWS access key`），不含匹配值，并提示已发送到任何地方的凭据应轮换；同一值不进入审计记录。

## 约定触发器

三个触发器共用同一套判定逻辑与词法层，结论一致但覆盖面不同于手动检查：自动检查判定的是这次提交、这次 PR、这次发版；`/dev-workflow check` 判定工作区。读不到仓库或 git 时，自动检查把原因写进结论（warning，含 git 原话），不静默少跑规则。检查通过但带 warning 时，warning 逐条写入日志（`warn` 级别），命令照常执行；结论详情最多展示 4 条，超出以一行说明省略条数。

### 什么算一次提交，检查什么

命令行中出现 `git commit`（含包装词、`sh -c` 内部、复合命令的一段）即算一次提交；同一行多个 `git commit` 只判定第一个。提交信息按以下方式读取：`-m` / `--message` / `--message=` / `-mXXX`，多个 `-m` 以空行拼接；短选项按字母拆开，`-am`、`-avm`、`-qm` 与 `-m` 等价；
`-F` / `--file` 指向的文件在判定时刻读取（相对会话 cwd），读不到报「信息不可读」；`-F -` 从 stdin 读，信息未产生，放弃判定并以 warning 说明；`--amend` 且命令行未写信息时读 `git log -1 --format=%B`。信息含 shell 展开（见词法一节）时不判定并以 warning 说明；单引号内的值是字面文本，照常判定。

判定对象是这次提交的文件集，不是整个工作区：取暂存区（`git diff --cached --name-only -z`）；`git commit -a` / `--all` 时改读 `git status --porcelain --untracked-files=no -z`（已暂存加未暂存的已跟踪改动，不含未跟踪文件），且不再读工作区。
普通提交另读工作区（`git status --porcelain=v1 -z --untracked-files=all`），只用于区分镜像对的另一半是完全没动（报错）还是正在编辑（降为 warning）。
`docsCheck.enabled` 打开且文件集可读时，另读 `git ls-files --cached --others --exclude-standard -z` 判断配对文件与 CHANGELOG在仓库中是否存在；读失败时按「都存在」处理。
`feat` 提交且 `rules.requireChangelogOnFeat` 打开时，另读分支文件集（`git merge-base HEAD @{upstream}` 到 `HEAD` 的 diff），读不到按空集处理，该集合只能解除拦截。一次判定最多跑五次 git（暂存集、工作区、`ls-files`、merge-base、分支 diff），`-a` 提交少一次工作区读取。

检查内容：

- 提交信息（`commitCheck.enabled` 默认开）：Conventional Commits 的类型、格式、标题长度、句尾句号、`!` 与 `BREAKING CHANGE:` 页脚配套；跨模块、缺 scope 为软警告。`commitCheck.onFailure` 默认 `block`，设为 `warn` 时硬错误降为警告。
- 文档同步与下条 `feat` 规则（`docsCheck.enabled` 默认开，关掉时两条都不跑）：成对文件（`docs.mirrors`，默认README 中英、locale 中英两对）只改一半且另一半在仓库中存在则报错，另一半在工作区编辑中则降为 warning；
  改了代码（`codePaths`，默认 `src/`，扣除 `docs.exclude`）未动文档或 CHANGELOG 则警告；`docsCheck.requireReadmeOnConfig` 默认关，打开后改 `package.json` /`cordis.patch.yml` 未动 README 时警告。
- `feat` 与 CHANGELOG：`rules.requireChangelogOnFeat` 默认开；`feat` 提交、仓库有 `docs.changelog`（默认 `CHANGELOG.md`）、且本次提交与分支已有文件集都不含它时阻塞。与文档同步的同类警告只出现一条。

### 什么算一次 PR，检查什么

`gh pr create` 算一次 PR 创建；`gh pr edit` / `gh pr merge` 带 `--title` / `-t` /`--subject` 时同样判定（标题最终落到主干）。同一行只判定第一个。
标题、正文取自 `--title` / `-t`、`--body` / `-b`、`--body-file` / `-F`（含 `--opt=value` 形式），其余带值选项按已知名单跳过，不误当标题。`--body-file` 在判定时刻读取（相对会话 cwd）；`-F -` 不读。标题或正文含 shell 展开时对应规则不判定并以 warning 说明；
`--fill` 或未给标题与正文时记 warning 说明填充内容无法校验，不冒充查过。

检查内容：

- 标题：复用提交信息的判定函数与同一套配置（`commitCheck.enabled` / `onFailure` 同样生效），因为 squash merge 后 PR 标题就是主干上的提交信息。
- 描述段落：依据仓库自己的 PR 模板（`.github/pull_request_template.md` 等GitHub 认的七个路径），把 `##` 标题映射到七种角色（改了什么 / 为什么 /怎么验证 / 变更类型 / 非目标 / 风险与回滚 / 检查清单，中英文写法都认），映射不上的标题不进判定；缺段或段内为空都算缺失。
  判定前剥掉 HTML 注释，注释不算段内内容，其中的 `#<数字>` 也不算关联 Issue。配置改过 `prSections` 时以配置为准，不读模板；没有模板时用内置七段（What / Why / How to verify / Type of change / Non-goals /Risk and rollback / Checklist）；
  模板中没有可识别标题时整段检查关闭，只要求描述非空。段名逐字匹配、大小写不敏感、层级须为 `##`。
- 验证段：内容只是「无 / 没有 / none / n/a」类推脱答复时报错。
- 检查清单：只在标为检查清单的那一段内数未勾选的 `- [ ]` / `* [ ]`；选项型段落不算；描述整体为空时不跑这条。
- 关联 Issue：标题与正文（剥注释后）没有 `#<数字>` 时只警告；编号全是该 PR 自身编号（`edit` / `merge` 的参数）时同样只警告；`create` 时尚无编号，按无引用处理。
- 分支冲突：本地未合并分支与本分支会冲突时记 warning，点名分支与冲突文件；判定用 `git merge-tree --write-tree`，只写对象库，不碰工作区与索引。

只有 advisory 警告（`--fill` 未给标题、未关联 Issue、自引用）而无阻塞项时不弹确认框，警告写入日志并留在状态记录中；其余 warning 或错误按 `ask` 处理。

### 什么算一次发版，检查什么

同一条命令行可同时含建标签与发布，两件都收集；每类只取第一个。`git tag <name>` 算建标签：跳过 `-a`、`-s` 等无值选项与 `-m` / `-F` / `-u` 等带值选项，取第一个非选项词为标签名；`-l` / `--list`、`-d` / `--delete`、`-v` / `--verify` 是读操作，不算发版。
标签名含 shell 展开时版本规则不判定并记 warning。发布指 `releaseCheck.publishers` 中程序的 `publish` 子命令（默认 npm / pnpm /yarn / bun 及其 `.exe`，含 `yarn npm publish`），读 `--tag` / `--tag=` 为 dist-tag，未写时记为 `latest`；
`--dry-run` / `-n` 不算发版。`pnpm --filter <pkg> publish` 读被发布包的 `package.json`（相对会话 cwd），读不到时记 warning 说明比对的是当前目录版本。`<publisher> version <kind>` 一步完成改版本号、提交与打标签，识别后记 warning说明它越过了提交与标签两道检查。
`npx npm publish` 经包装词剥离后同样识别。

版本号取自标签（去掉 `v` 前缀），无标签时退回 `package.json` 的 `version`；`package.json` 与 CHANGELOG 在判定时刻从会话 cwd 读取，读不到就不跑对应规则。规则均可单独关闭（`releaseCheck.*`，默认全开）：

| 规则 | 判定 | 开关 |
| --- | --- | --- |
| 版本格式 | 须匹配 `releaseCheck.versionPattern`（默认 SemVer，可带预发布与构建元数据） | `releaseCheck.semver` |
| 标签与 manifest 一致 | 去掉 `v` 前缀后标签名须与 `package.json` 的 `version` 相同 | 随版本规则 |
| 预发布不推 latest | 版本带预发布后缀而 dist-tag 为 `latest` 时阻塞，提示改用 `--tag next` | `releaseCheck.prereleaseTag` |
| CHANGELOG 有待发布段 | 须有 `releaseCheck.unreleased` 段（默认 `[Unreleased]`，大小写不敏感，方括号可有可无） | `releaseCheck.changelog` |
| 待发布段不为空 | 待发布段与 `[<version>]` 段都为空才算空；版本段按带 `v` 与不带 `v` 两种写法查 | 同上 |
| CHANGELOG 分类 | 待发布段内 `###` 标题不在 `releaseCheck.categories` 名单（默认 Added / Changed / Deprecated / Removed / Fixed / Security）时只提示不阻塞 | `releaseCheck.changelogCategories` |

非 JS 包管理器发版的仓库把程序名加入 `releaseCheck.publishers` 后，发版检查与 outward-guard 才会看见它；中文 CHANGELOG 用 `releaseCheck.unreleased` 与 `releaseCheck.categories` 对齐段名与分类名。

## 审计与落盘

守卫命中时写审计记录（约定触发器不写）。`audit.enabled` 默认开，写入 `audit.path`（相对路径按会话 cwd 解析），每行一个 JSON 对象，同步追加。每次命中写一条，决定落定后再写一条带 `decision` 的记录。字段为时间、会话、调用 id、工具名、命中的规则 key、应用的档位、决定、工作目录 `cwd`，以及该次调用的参数副本（命令行与提交信息全文在内）。
参数落盘前经两道处理：命中的凭据（及开启高熵检测时的长随机串）替换为 `[REDACTED]`；命中 `noRead` 的路径只保留文件名。敏感文件内容从不进入审计，因为 file-guard 不打开文件。

审计文件按敏感文件对待：插件不改 `.gitignore`，写完后以 `git check-ignore` 核对路径，未被忽略时以 warning 提示一次（每个路径一次）。审计记录不回进模型上下文。写入失败只记 `debug` 日志（每个进程一次），绝不因写不出日志而失败工具调用。

普通日志与审计分开：守卫命中时 `ctx.logger.debug` 只记规则标识（形如 `[dsh-dev-workflow] git guard: security.guard.force_push`，五道守卫前缀分别为 `git guard`、`outward guard`、`command guard`、`file guard`、`secret guard`），不带命令行与提交信息全文。

插件的落盘只有两处：脱敏后的审计记录，以及用户执行 `/dev-workflow mark` 时的范围标记文件（`unmark` 删除它）。去重与命中计数只在内存。插件不持有凭据，不硬编码密钥；secret-guard 只识别形状，不校验有效性。服务端代码不发起网络请求；设置面板经宿主连接调用本插件的标记路由。唯一的子进程是经 `subprocess` 服务解析的 `git`，不执行 git 以外的程序。

## 看不见什么

以下路径不拦截。用这些路径完成动作时，拦不住是已知边界，不是缺陷之外的承诺：

| 路径 | 原因 |
| --- | --- |
| 用户自己终端里的提交、推送、发版 | 插件只在 DSH 会话内运行；会话外由 husky 与分支保护负责 |
| 脚本文件内部的动作（`./release.sh`）、非 shell 工具内部代办的提交 / PR / 发版 | 只看被调用的命令文本与参数，不看脚本内部 |
| 解释器内联代码（`node -e "…readFileSync('.env')"`、`python -c "…"`） | 只判定参数文本，不做动态解析 |
| 纯动态拼装的命令（`eval`、变量展开的脚本）；`flock -c "<命令>"` | 命令藏在选项值或展开结果里，词法层取不回 |
| `gh release create` / `edit` | 不在识别集内；发布页内容来自仓库中已 review 的文件，签名走操作者登录 |
| `gh api` 的写操作 | 路径才是语义所在，本守卫只读命令行的词；插件也不写仓库设置 |
| `nx release`、`lerna publish`、`changesets` 等工具链发版 | 命令行看不出最终动作；可把程序名加入 `releaseCheck.publishers` 的仅限其 `publish` 子命令 |
| CI 或其他机器上的发布（含 Actions 中由 `v*` 标签触发的 `npm publish`） | 不在 DSH 会话内；由工作流的版本一致性门禁与 provenance 负责 |
| `git push --follow-tags` 的标签部分 | `push` 按推送拦截，不额外判定标签 |
| `rebase --exec` / `-x` | git-guard 不命中（见 git-guard 一节）；命令本身仍可能被其他守卫判定 |
| 同一行第二个同类动作 | 提交、PR、标签、发布每类只判定第一个 |
| 无固定形状的通用密钥 | secret-guard 只识别十八种形状；高熵规则默认关闭 |
| `scope: marked` 且仓库未标记 | 按配置不介入；`status` 会显示这一状态 |

`sudo`、`env`、`npx` 等包装词与 `timeout 120` 类限流器前缀会被剥离，`sh -c "…"` 内部与 `$(...)` 内命令会被递归解析，这些写法不构成绕过。

## 降级与手动路径

主路径是会话内自动拦截，三个断点均不降级：`tools/pre-execute` 存在且为 waterfall，命令行在动作发生前可见，拦下命令行即拦下动作。设置面板有一处真实降级：宿主不暴露 locale，面板在浏览器侧按同一条 `zh` 前缀规则重算解析结果；非回环环境不提供打开文件。面板是可选的，没有 `settings` 服务时只是没有该页面，不影响守卫与触发器。架构细节见 [DEVELOPMENT.md](DEVELOPMENT.md)。

| 场景 | 行为 |
| --- | --- |
| 检查通过但带 warning | 命令照常执行，warning 写日志并记入状态 |
| 提交信息 / PR 正文 / 标签名含 shell 展开，或从 stdin 读 | 对应规则不判定，结论带 warning 说明 |
| 仓库读不到改动文件集（非仓库、无 git、命令失败） | 文档规则不跑，结论带 warning 说明原因；消息规则照常跑 |
| 分支尚无任何提交 | 与普通仓库一样判定，不读成读取失败 |
| 读不到 `package.json` 或 CHANGELOG | 只跑能跑的发版规则 |
| 没有 `approval` 服务 | `ask` 由宿主降级为拒绝；不记入去重状态 |
| 审批策略为 `never` | 插件自己 `deny` 并说明原因；不记入去重状态 |
| 没有 `subprocess` 服务 | git 读不到文件集，提交判定只跑消息规则并说明；PR 检查不比对分支冲突；守卫不受影响 |
| 启动时 `mode: 'off'` | 不注册工具、技能、命令与监听器（标记路由除外）；运行中改为 `off` 则注销工具、技能与监听器，命令保留 |
| `enableOwnTrigger: false` 或某守卫 `enabled: false` | 对应监听器不注册，其余照常 |

`/dev-workflow check` 判定工作区（`git status` 的变更文件集），不判定某次提交；带 `--message "<type>: <subject>"`（或 `-m`）时连消息规则一起跑，不带时输出明说「提交信息规则未包含」。结果记入状态，渲染为错误与警告清单；只有警告时结论写明另有几条建议，不写成无问题。
`/dev-workflow off` 注销工具、技能与全部监听器，但保留 `/dev-workflow` 命令本身作为回头路；回显说明恢复方式，`status` 区分运行期 off 与配置 off。启动时配置为 `mode: 'off'` 时命令不注册，恢复须改配置。

## 怎么报告

绕过直接开[公开 issue](https://github.com/Melosic/dsh-dev-workflow/issues/new)。本插件不是安全边界，「该拦的命令被放行」是缺陷：可复现、应修复，公开便于他人补充。
唯一走私密渠道的情形是报告本身携带真实凭据：先把值替换为 `xxx`，或走 [security advisory](https://github.com/Melosic/dsh-dev-workflow/security/advisories/new)，不得把活 token、私有 key 或 `.env` 内容贴进公开 issue。
报障应使用 `.github/ISSUE_TEMPLATE/bug-report.yml` 表单，并附 DSH 版本与 `/dev-workflow status` 的完整输出，否则无法分辨是配置值、版本差异还是规则本就如此。

## 依赖、供应链与发布产物

- 运行期零依赖：`package.json` 无 `dependencies`，能力来自宿主服务与 Node 内建模块。
- DSH 域内 peer 写精确版本清单 `0.2.0-rc.2 || 0.2.1-rc.2 || 0.2.2-rc.5`，不写范围、不用 `^` / `~`：清单上每个版本都实际加载过，失配时由宿主在加载时禁用并说明，而不是在会话中报运行时错误。`devDependencies` 另把 DSH 域内各包钉在精确实测基线（当前 `0.2.2-rc.5`），与清单是两条独立的线。
  清单的维护规则见 [PUBLISHING.md](PUBLISHING.md)。
- 插件经 `cordis.patch.yml` 声明为 bundle patch，`scripts/ci-checks.mjs` 校验它同时被 `package.json` 的 `dsh.bundle.patch` 声明并列入 `files`。
- `package.json` 的 `files` 是白名单，当前包含 `lib/`、`src/`、`client.js`、`skills/`、`locale/`、`cordis.patch.yml`、`README.md`、`README.en.md`、`CHANGELOG.md`、`LICENSE`；完整清单以 `pnpm pack --dry-run` 输出为准。
  `tests/`、`docs/`、`.dev-docs/` 与密钥文件不在发布包内。白名单的风险是新加的必要文件忘了写入 `files`，发布前须核对 pack 输出。
- 发布前审计须显式指定官方 registry：`pnpm audit --registry=https://registry.npmjs.org`。开发机 `.npmrc` 指向只读镜像，用默认值只会得到端点不存在或无 lockfile 的错误。运行期零依赖意味着审计命中必然在开发期路径，影响贡献者机器而非使用者；要修，但不得为让命令变绿删掉真实的开发工具。
- npm 凭据只存在于开发机 `~/.npmrc` 或 `npm login` 的凭据存储，从不写入仓库；项目 `.npmrc` 只含 `auto-install-peers`、`strict-peer-dependencies`、`resolution-mode` 三项，无 `_authToken`。发布命令须显式带 `--registry=https://registry.npmjs.org`，镜像是同步端点而非发布端点。
- 本插件不执行发布。正式发布由 `.github/workflows/release.yml` 在 `v*` 标签时运行：先校验标签与 `package.json` 版本一致，凭据取自仓库 secret `NPM_TOKEN`，带 OIDC provenance，发布后回查 registry 上的 tarball 版本。发布页由会话中的 agent 用操作者登录的 `gh` 创建，内容来自仓库中已 review 的文件。

## 相关文档

- 字段与取值：[CONFIGURATION.md](CONFIGURATION.md)
- 架构与本地开发：[DEVELOPMENT.md](DEVELOPMENT.md)
- 决策记录：[DECISIONS.md](DECISIONS.md)
- 发布流程：[PUBLISHING.md](PUBLISHING.md)
- 用户说明：[../README.md](../README.md)；贡献规则：[../CONTRIBUTING.md](../CONTRIBUTING.md)；仓库规则：[../AGENTS.md](../AGENTS.md)
- 工作流规范（中文为准）：[../skills/dsh-dev-workflow/SKILL.zh.md](../skills/dsh-dev-workflow/SKILL.zh.md)；英文参考译本：[../skills/dsh-dev-workflow/SKILL.md](../skills/dsh-dev-workflow/SKILL.md)
