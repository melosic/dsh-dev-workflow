# 开发指引

本文给在本仓库改代码的人：架构要点、模块地图、本地循环、工具清单、
双语政策、token 预算的复算方法，以及加一条新规则要动什么。
协作规则（分支、提交信息、PR 流程）见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)；
配置字段见 [CONFIGURATION.md](CONFIGURATION.md)；
守卫拦什么、默认档位见 [SECURITY.md](SECURITY.md)；
发版步骤见 [PUBLISHING.md](PUBLISHING.md)。这些事实只在各自文件里写，
本文不复述。

## 架构要点

DSH 是 Cordis 微内核：内核提供上下文、服务注册与事件总线，工具、技能、
命令、子进程都是插件。本插件入口是 `src/index.ts`，具名导出五个：
`name`（`dev-workflow`，须与 `cordis.patch.yml` 的 `id` 一致）、
`inject`、`apply`、`Config`、`createRuntime`。

- **不使用 `export default`。** DSH 的 loader 在 ESM/CJS 互操作时会解包
  默认导出，同文件里的 `inject` / `Config` / `name` 会跟着丢掉，插件以
  错误形式挂载。不要新增导出：`tests/register.spec.ts` 断言导出恰好五个。
- `inject` 只声明两个无法缺席的宿主服务：`tools`（两个检查工具）和
  `skills`（工作流规范）。写的是服务名，不是 npm 包名。
- `subprocess`（跑 git）、`commands`（`/dev-workflow`）、`settings`
  （设置面板）故意不写进 `inject`，用 `ctx.get(...)` / `ctx.inject(...)`
  可选取用。缺了它们插件照样挂载，只是少一项能力。代价是服务可能在
  插件存活期间消失，所以每次使用前重新取，不要缓存服务本身
  （见 `src/git.ts` 的 `service()`、`src/index.ts` 的 `activate()`）。
- 依赖方向单向：`index.ts` 依赖所有模块，模块之间只向下依赖
  （`commands` 与 `triggers` 依赖 `checks`，`checks` 依赖 `tools` 与
  `shell`）。没有循环，没有全局单例；各模块导出 `createX(options)`
  工厂，需要的能力由调用方注入。

### Runtime 与注销

`createRuntime(ctx, config)` 把「插件当前在做什么」收敛成访问器加一个
开关（`active` / `setActive`）。`off` 不是安静地不回答，而是把注册
本身撤掉：常驻 token 成本等于这些注册，关掉后必须归零。`releases`
数组按注册顺序存 disposer，`setActive(false)` 逆序逐个调用。

`ctx.tools.register()` 与 `ctx.commands.register()` 返回的 disposer
绑定的是服务自己的上下文，不是调用方 fiber。只存数组的话，插件 fiber
卸载（热重载、禁用）时注册不会消失，会留下悬挂的工具定义。所以
`bind()` 把 disposer 包一层幂等，再用 `ctx.effect(...)` 挂到本插件
fiber 上，显式 `off` 与 fiber 卸载两条路都能清干净。`ctx.on` 的
disposer 本来就归当前 fiber，没有这个问题。

### 设置面板

面板分两半，靠设置命名空间字符串配对：Host 半在 `src/index.ts`，
浏览器半是仓库根目录手写的 `client.js`（本包没有打包器，不走 `src/`
编译）。

- Host 半用 `configure({ auto: false })` 关掉 schema 自动页，因为面板
  需要分组、说明文字和只读高级区，自动页给不了。
- 面板保存时 loader 把新值提交进运行中的 volatile 引用，读取方自然
  看到新值，这是「改完不用重启」的机制。`resync()` 只重算 locale，
  并在「构建注册时用到的开关」签名变化时整体重建注册；签名没变时，
  手工 `/dev-workflow off` 不会被一次无关编辑撤销。
- 浏览器半只渲染、不持久化：`DraftForm` 暂存草稿，`save()` 把改动
  拼成 `{ op: 'set' | 'unset', path, value }` 批次，带读到的 revision
  调 `scope.mutate(ops, revision)`，冲突检测与落盘归宿主。`unset`
  表示回到继承值，选回默认值也发它。导航项在 Host 开始服务该命名
  空间之后才注册（`configForms.whileServed`），否则卡片读不到东西。
- 面板不引入 DSH 私有组件，类名带 `dsw-dev-workflow-` 前缀，颜色只用
  主题发布的 `--dsw-alias-*` token，不认识的回落到字面量。
- 命名空间写错两半永不配对，`tests/settings-schema.spec.ts` 拿
  `cordis.patch.yml` 的 `id:` 逐字比对；Host 注册与往返另有
  `tests/settings-register.spec.ts`、`tests/settings-roundtrip.spec.ts`。

### 一次动作检查的数据流

agent 调 bash/pwsh 工具时，八个监听器挂在同一个 `tools/pre-execute`
waterfall 上，互相独立：三个触发器（提交前、PR 创建前、打 tag /
发布前）守规范，五个守卫（危险 git、对外动作、危险 shell、敏感
路径、凭据泄漏）守工作成果。开关分别是 `enableOwnTrigger` 与各守卫
的 `enabled`，判定细节与默认档位见 [SECURITY.md](SECURITY.md)。

监听器先 `await next()`，上游 allow 时才自查。`next()` 返回 allow
以外的值时不改判上游：`cancel` 原样透传；`deny` 保留拒绝，只把本级
发现追加进理由；guard 只在自己的策略更严（`deny` 对上游的 `ask`）
时覆盖。

八个监听器共享四样东西，改其中任何一样都要想清影响面：

- `src/shell.ts`：命令行解析（见下），保证各监听器对「什么算 git、
  什么算程序名」答案一致。
- `src/triggers/shared.ts`：截断、双语提示、结算与文件读取，三个
  触发器共用。结算自己通过审批接缝提问，只有拿到 `allowed-once`
  才记入状态——dispatcher 在监听器返回之后才结算 `ask`，答案不
  回传，「返回 ask」不等于获批。
- `src/approval-policy.ts`：审批类型与 `unaskable()`——会话审批策略
  为 `never` 时把 `ask` 改成自己给出的 `deny` 并说明原因，因为问了
  也没人答。它刻意不 import 任何本地模块，否则会与守卫侧成环。
- `src/guard/shared.ts`：`createGuard()` 提供接线、计数、审计与档位
  决策，五道守卫各自只给一个 `detect(exec)`；策略差异（谁是 `ask`、
  谁固定 `deny`）留在各自文件。`outward-guard.ts` 复用触发器的
  `detectRelease()` / `detectPullRequest()`，因为「什么算一次发版」
  只能有一个答案。
- `src/state.ts`：命中计数与「同一会话同一问题只提示一次」的记忆，
  只在用户批准后记入；拒绝、取消、没人被问到都不记。

### 共用的判定层

`src/checks.ts` 的 `evaluate(input, config, t)` 是纯函数：给一份工作区
变更加一条提交信息，返回问题清单。调用方有触发器（提交前拦截，并用
另一语言的 `t` 渲染双语提示）和 `/dev-workflow check`。
`checkCommitMessage(input, t)` 同理被工具本身和 PR 触发器共用——
PR 标题在 squash merge 后就是 `main` 上的提交信息，必须过同一套规则。

纯函数不是洁癖：审批提示的中英两份，每一份都必须用对应语言的翻译器
重跑一遍 `evaluate`，否则英文提示里会嵌中文问题（见「双语政策」）。
工作区只读一次（`git status --porcelain=v1 --untracked-files=all`，
由调用方执行），之后都是对文件列表与字符串的操作，这是能重跑的前提。

PR 检查还用 `src/tools/merge-preview.ts` 跑 `git merge-tree`，算本分支
与本地另一个未合并分支会不会冲突。它只写对象库，不碰工作区、索引与
网络，所以放在 `pre-execute` 上安全。

### 不跑 shell 的命令行解析

插件要识别 `git commit`、`gh pr create`、`git tag`、`npm publish`、
`git push --force`，但不通过执行 shell 来识别。`src/shell.ts` 只做
有限词法：`tokenize()` 处理引号、转义与 `&&` / `||` / `;` / `|` /
换行，`${VAR}` 保留为一个词；`segments()` 按运算符切段逐段判断；
`skipWrappers()` 剥掉 `sudo`、`env`、`npx` 等包装词与 `VAR=value`
赋值；`programInvocations()` 取程序名 basename；`gitInvocations()`
在其上跳过带值的全局选项取出子命令。

`tokenize()` 与 `quoteCommandWords()` 是同一个 `lexWords()` 的薄包装，
差别只剩 `retainSubstitution` 一个开关。不要再写第二份词法：曾经有过
两份，对「换行算不算分隔符」答案不同，一行 `git status` 后跟一行
`npm publish` 就被读成一条命令，五个识别器全部看不见第二条。

能力边界是刻意的：引号里的 `git commit` 不算命令；shell 的 `-c`
参数与 `$(...)`、反引号里的命令递归解析；解释器内部（`node -e`、
`python -c`）不透明，不读；提交信息含 `$(...)` 或反引号、或用
`git commit -F -` / `gh pr create --body-file -` 时放弃判定。
原则是宁可不开口，也不误报。哪些情形算一次提交、PR、发版，见
[SECURITY.md](SECURITY.md)。

### 错误处理约定

- 工具执行失败返回 `{ error: ... }`，不抛异常；`/dev-workflow check`
  遇到 git 不可用返回 `{ kind: 'error', text }`。
- 事件监听器必须总是 settle，门禁里抛异常会变成工具调用失败。
- 没有可用服务时静默降级：没有 `subprocess` 时判定退化为只检查提交
  信息；没有 `commands` 时命令不注册；没有 `approval` 时宿主把
  `ask` 变成拒绝，这是宿主行为，不是插件的选择。

## 模块地图

下表与 `src/` 双向一致，由 `pnpm ci:checks` 校验：地图里每一行都要有
对应文件，`src/` 下每个 `.ts` 也都要有对应行。新增或删除模块时同步
改这一节。`client.js` 在仓库根目录，不走 `src/` 编译，单列在最后。

```
src/
├── index.ts                  插件入口：构造 Runtime，注册/注销全部资源
├── config.ts                 Schemastery 配置面（唯一声明处，每个字段带默认值）
├── scope.ts                  这个仓库要不要规则（`scope: marked` 时读标记文件）
├── scope-route.ts            设置面板选好的文件夹 → 写标记文件（只对 owner 开放的 POST 路由）
├── i18n.ts                   locale 解析 + 字典读写 + t()
├── state.ts                  会话内去重状态与守卫命中计数（纯内存）
├── cwd.ts                    会话当前目录（header 只记起点，`cd` 之后要问服务）
├── shell.ts                  不跑 shell 的命令行解析（触发器与守卫共用）
├── checks.ts                 一次变更的判定逻辑（触发器与 /dev-workflow check 共用）
├── pr-sections.ts            PR 正文按哪几个 `##` 段落判定（先读模板，配置是覆盖）
├── approval-policy.ts        `never` 档下不提问，以及审批接缝缺席时的降级
├── git.ts                    通过可选服务 subprocess 运行 git
├── audit.ts                  脱敏后的审计记录（.dev-docs/audit-log.jsonl）
├── skills/
│   └── provider.ts           技能 provider：目录条目 + 按需全文
├── tools/
│   ├── result.ts             CheckResult 与统一的渲染格式
│   ├── merge-preview.ts      两条分支合并会不会冲突（只读，git merge-tree）
│   ├── check-commit-message.ts
│   └── check-doc-sync.ts
├── triggers/
│   ├── shared.ts             三个触发器共用的截断、双语提示、结算与文件读取
│   ├── pre-commit.ts         tools/pre-execute 上的提交前检查
│   ├── pre-pr.ts             gh pr create 的标题、描述与并行分支冲突检查
│   └── pre-release.ts        git tag / npm publish 的发版检查
├── guard/
│   ├── shared.ts             五道守卫共用的事件接线与档位决策
│   ├── approval.ts           守卫侧审批提问：把接缝的答案翻成放行或拒绝
│   ├── git-guard.ts          危险 git 命令
│   ├── outward-guard.ts      对外可见动作（推送、标签、PR、issue、发布）
│   ├── command-guard.ts      危险 shell 命令
│   ├── file-guard.ts         敏感路径
│   └── secret-guard.ts       凭据泄漏
└── commands/
    └── dev-workflow.ts       /dev-workflow 的子命令分派

client.js                     浏览器半：设置面板（仓库根目录，不走 src/ 的编译）
```

`src/` 之外的一切都不进构建产物：`tsconfig.json` 的 `include` 只有
`src/**/*.ts`，`rootDir` 是 `src`。`locale/` 是展示元数据与字典
（目录名必须是单数，文件名是短 id），`skills/` 是规范正文，
`tests/` 是测试。

两件事都叫「状态」，不要混：插件会话状态在 `src/state.ts`，纯内存，
进程结束即忘，不落盘是设计目标；开发进度在 `.dev-docs/PROGRESS.md`，
跨会话保留，被 `.gitignore` 忽略。`.dev-docs/` 是本机私有目录，克隆
后不一定存在，任何会发布出去的文件都不能引用它，`AGENTS.md` 只放
稳定规则不放进度也是这个原因。

## 工具与命令

参数、返回结构与判定规则以工具定义为准（`src/tools/`），本文只留
清单。两个工具都是幂等的纯查询：读参数、返回结论，不改仓库、不写
文件。工具名只能含 `[A-Za-z0-9_-]` 且不超过 64 字符，不得用 `:`
等命名空间分隔符，这是宿主的 function-name 合同。

| 名字 | 一句说明 |
| --- | --- |
| `check_commit_message` | 按 Conventional Commits 校验一条提交信息，阻塞项与建议分开返回 |
| `check_doc_sync` | 检查文档是否跟着代码一起动：成对镜像漏改是阻塞项，没动文档是建议 |
| `/dev-workflow` | 不经模型的命令：`status` / `on` / `off` / `check` / `mark` / `unmark`，无命令服务时静默跳过 |

`off` 注销工具、技能 provider 与八个监听器，命令自身保留，否则用户
没有命令可以敲回来。`mark` / `unmark` 在项目根建删标记文件
`.dsh/dev-workflow.yml`，面板上的「选择文件夹…」走同一份写入。
`status` 输出开关、locale、生效范围、最近一次检查、守卫命中计数
（短标签加次数）、审计状态六行，细节以 `src/commands/dev-workflow.ts`
为准。

不另注册「问用户」工具：宿主已有 `ask_user_question`，守卫的决定也
只有 allow / deny / cancel / ask 且不能改写参数。需要选项的决策写在
规范里，由 agent 在拼命令之前问。

## 本地循环

```bash
pnpm install
pnpm test:watch     # 边改边跑
```

提交前跑与 CI 相同的检查（脚本定义见 `package.json`）：

```bash
pnpm typecheck && pnpm typecheck:tests && pnpm typecheck:client && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm ci:checks
```

CI 另有 commitlint 校验提交信息与 PR 标题；本地由 husky 的
`commit-msg` 钩子在提交时执行同一套规则，差别只在什么时候跑。

- **不要用裸 `tsc`。** 脚本都经过 `scripts/with-src.mjs`，保证 `src/`
  不存在时安静跳过，并用项目内固定的 TypeScript。裸 `tsc` 会用到
  PATH 上任意版本，报与 CI 无关的错误。
- `pnpm build` 产出 `lib/`，但测试不读 `lib/`：spec 直接 import
  `../src/*.js`，由 Vitest 转译。改完 `src/` 不需要先构建。
- 三份 tsconfig 各管一段：`tsconfig.json` 查发布源码，
  `tsconfig.test.json` 查 `tests/`，`tsconfig.client.json` 用
  `allowJs` + `checkJs` 查手写的 `client.js`（配 `client-env.d.ts`
  的宿主类型），那是浏览器半唯一的编译期保障。`scripts/` 是 `.mjs`，
  由 ESLint 覆盖。三份配置都显式写 `types`，省略会让 node 类型环境
  随 TypeScript 版本漂移；`tsconfig.client.json` 写 `[]`，因为那一半
  是浏览器代码。`client.js` 的 `noImplicitAny` 故意关着，文件没有
  注解，打开只会淹没真正的信号；要开先补注解。

### 测试约定

`tests/harness.ts` 不是测试文件，只被 spec 导入。加新 spec 优先复用
它，不要再写一份假 context。每个 spec 顶部一行注释说明覆盖什么；
spec 数量不写进文档，`ls tests/*.spec.ts | wc -l` 才是答案。

- 假 ctx 只记录、不服务：`createHarness()` 记下注册调用，让 spec
  断言「注册了什么」。`commands` 与 `subprocess` 默认为 `undefined`
  （模拟没有这两项能力的 profile），需要时用 `{ commands: true }` 打开。
- 阻塞与建议分开断言：`evaluate()` 的 `ok` 只看 `errors`。建议走
  `TriggerOptions.warn` 写进日志，`createHarness()` 的 `warnings`
  数组收的就是它；另一个 sink `log` 是 debug 级别，拿它断言「用户
  被告知了」等于没断言。
- 断言报错文本用 `t()` 而不是字面量，字典改动时测试跟着动。
- 建 runtime 的 spec 用 `harnessConfig()`，不要直接 `Config({})`：
  默认 `audit.path` 是相对路径，驱动工具调用的 spec 会把夹具追加进
  本仓库的 `.dev-docs/audit-log.jsonl`，污染在 diff 里看不见。
  `harnessConfig()` 默认关审计落盘，测审计本身的 spec 自己传路径。

### CI 会拦什么

`.github/workflows/ci.yml` 两个 job：`verify`（ubuntu，Node 22）跑
上面整套加 commitlint（分支提交与 PR 标题都查，squash 合并后落进
`main` 的是标题）；`floor`（windows-latest，Node 20）只跑
install / typecheck / test / build，证明 `engines.node >= 20` 的下限
和 Windows 路径语义。`main` 保护要求 `verify` 通过、要求 PR、禁止
强制推送。

`pnpm ci:checks`（`scripts/ci-checks.mjs`）是一组无第三方依赖的守卫，
每条的理由写在脚本头注释里，那里是唯一出处，本文不逐条复述。改检查
时改脚本注释，不要在本文另写一份。几条容易踩的：

- 两份 locale 字典 key 集合必须完全一致，英文面不得出现 CJK 字符
  （`src/` 注释除外）。
- 成对镜像文件同改（见「双语政策」）；改一半就失败，前提是另一半
  在仓库里已经存在。
- 模块地图与 `src/` 双向一致（见「模块地图」）。
- 文档相对链接必须指向真实文件；发布页、版本号、DSH 版本清单等
  多处对齐的事实都在这里查。

TypeScript 卡在 6.x：`typescript-eslint` 的 peer 范围不支持 TS 7，
装上后 `pnpm lint` 在读第一个文件前就退出。`.github/dependabot.yml`
因此按版本区间跳过 TS 7 提案，天花板跟着 linter 走。

## 双语政策

中文为准，分三层：

| 对象 | 规则 |
| --- | --- |
| 规范 | `skills/dsh-dev-workflow/SKILL.zh.md` 是唯一为准版；英文 `SKILL.md` 是参考译本，发版时集中更新，开头注明以中文为准及译本对应版本，不要求同 PR 同步，CI 只验两份 frontmatter 合法 |
| README | `README.md` 中文为默认版，`README.en.md` 为英文版，两份成对同改 |
| 字典 | `locale/en.json` 与 `locale/zh.json` 成对同改，key 集合完全一致，CI 强制 |

README 与字典两对写在 `src/config.ts` 的 `docs.mirrors` 默认值里，
`check_doc_sync` 与 CI 查的是同一份约定。规范不在 mirrors 里。
「同步」指结构与关键事实一致，不是逐字对译；数字、命令、路径、
默认值要在两种语言里说同一件事，这条靠 review，机器只验成对同改
与 key 对齐。翻译正确性是人工审查项，CI 查不出来。

用户可见字符串一律走 `t()`，不得硬编码。字典是扁平 JSON，key 用点分
路径，值是 `{name}` 插值模板；缺失的 key 回退为 key 本身，漏翻译会
显眼地出现在输出里。`locale/en.json` 的 `meta` 是唯一嵌套对象，数
key 时先想清楚数的是顶层还是扁平化后的叶子，测试断言的是两边键集
相等，不写死数量。

语言选择：配置 `locale` 取 `auto`（默认，按运行时 locale 以 `zh`
开头判中文）/ `en-US` / `zh-CN`。每次需要文案时解析，只在值真的
变了时重建字典，改配置不必重启；技能目录条目与正文走同一个解析，
永远同一种语言。`locale/` 目录名与短 id 文件名是宿主约定，内部
`Locale` 类型仍写作 `en-US` / `zh-CN`，与文件名无关。

审批提示给两份：显示语言由客户端决定，与插件 `config.locale` 无关，
所以 `displayReason` 同时给 `en` 与 `zh`。中文键必须是字面 `zh`，
写 `zh-CN` 匹配不上，会静默退回英文。问题清单必须用对应语言的
翻译器重跑判定（见「共用的判定层」），守卫理由存字典 key、渲染时
才展开；secret-guard 的参数只有模式名，匹配到的值绝不进入任何输出
或审计记录。

什么文本走 `t()`：用户可见输出、工具与参数描述、技能目录摘要走；
面向贡献者的长文档、代码注释、诊断日志不走。注释必须用英文，日志
记字典 key 而不是译文，key 是稳定标识符。`t()` 占位符缺失不报错，
留下字面 `{name}`，输出里出现它优先怀疑漏传参数。

## Token 预算

装上插件后每条请求多付多少 token，靠复算，不靠抄数字：

```bash
pnpm build
node scripts/token-probe.mjs
```

脚本输出两种语言的常驻字符数与估算 token，以及两份规范正文的字符数
与行数。口径写在脚本里：常驻只计两个工具定义（名称、描述、参数
schema，输出 schema 不进上下文）加一行技能目录条目；估算按非 CJK
4 字符/token、CJK 1 字符/token，是保守上界；规范正文去掉 frontmatter
再计，与 `SkillProvider.get()` 交给模型的一致。本文不保存实测数字，
需要时现跑。

量级判断是设计约束：常驻增量应在几百 token。守住它的几条：

- 规范放在技能里按需读取，不进系统提示；全文每个会话至多付一次。
- 目录行只有 `skill.summary` 一句，不附章节摘要或规则清单。
- 工具描述保持一句话，规则写进描述会每轮重复付费。
- 不监听消息事件往上下文塞内容，常驻成本不随会话增长。
- 同一时刻只有一种 locale 生效，常驻的是一份目录行、一份工具描述。

`mode: 'off'` 时不注册任何东西，常驻增量为零，这是它实现成注销注册
的原因。`scope: 'marked'` 且仓库未标记时只省掉目录行，工具定义是
进程级注册，照旧常驻。改常驻内容（新增工具、改 `skill.summary`、
改工具描述）后重跑脚本；CI 不校验数字，若某次改动把增量从几百推到
几千，说明内容放错了层，应回到技能正文。

## 加一条新规则要动什么

改一个行为，文档至多动两份：[CONFIGURATION.md](CONFIGURATION.md)
（新字段）与 [SECURITY.md](SECURITY.md)（新规则拦什么、默认值）。
其余是代码与配套文件。以 git-guard 新增一条危险命令为例：

1. `src/config.ts`：在 `gitGuard` 下加字段，默认值用 `guardAction()`
   工厂，不要共享 schema 实例（会把先解析的值串到其它字段）。
2. `src/guard/git-guard.ts`：在判定链加分支。顺序有意义：取最严规则，
   同级保留先入列者；`--no-verify` 在所有子命令判定之后才追加。
3. `locale/en.json` + `locale/zh.json`：加 `security.guard.<name>`
   整句与 `<name>.label` 短标签，缺 label 状态行会把 key 原样打出来。
   同一句文案被多种命令共用时传 `params`（只传命令种类，不传路径或
   命中的内容），不要为每种写法各写一句。
4. `tests/guard.spec.ts`：至少一条命中、一条最近的不该命中的反例。
5. 文档两份：CONFIGURATION 加字段行，SECURITY 加规则说明。
6. `CHANGELOG.md` 的 `[Unreleased]` 加一条。

加一整道新守卫同理，另加：写 `src/guard/<name>-guard.ts`（纯函数
`detect<Name>` 加薄壳 `create<Name>Guard` 交给 `createGuard()`）；
`src/config.ts` 加 `<name>Guard` 组，`enabled` 默认 `true`，每个叶子
`.volatile()`；`src/index.ts` 两处——`activate()` 注册与
`registrationSignature()` 加上该开关，漏掉后者面板切换会静默无效到
重启；`client.js` 加面板分组并入 `tests/settings-schema.spec.ts` 的
`REQUIRED` 清单（必须恰好相等）；同步 `tests/register.spec.ts` 与
`tests/settings-register.spec.ts` 的监听器计数；本文模块地图加一行
（机器校验的索引，不算散文同步）。新规则默认必须是 `ask`，
`file-guard` / `secret-guard` 固定 `deny`。

新增检查工具或触发器同理：工具在本文清单加一行，参数写进工具定义
本身，不另写参数表。

## 已知的坑

- `ask` 在没有 `approval` 服务的 profile 里退化成拒绝，是宿主行为。
  排查「问了却没弹窗」先确认 profile 是否装了审批能力。
- DSH 版本写两处，方向不能漂移：`peerDependencies` 的精确版本清单是
  「哪些运行时能装」，`devDependencies` 是「CI 跑在哪」。测试跑通新
  版本不是从清单删旧版本的理由。升级步骤见
  [PUBLISHING.md](PUBLISHING.md)。
- 本机 `~/.npmrc` 若有 `minimum-release-age`，会挡住刚发布不到一天的
  版本的解析，不挡 `--frozen-lockfile` 下载，CI 不受影响。本地装新
  版本用命令行 `--config.minimumReleaseAge=0`，不要改任何一份
  `.npmrc`。用 `pnpm config get minimum-release-age` 确认本机状态。
- `src/shell.ts` 改动同时影响触发器与守卫，`src/checks.ts` 被触发器
  与命令共用，不要只改一侧、只测一侧。

## 文档防反弹规则

- 一个事实只写在一处，其他地方链接过去，不复述。写之前先找它现在
  住在哪份文档；找不到再决定归谁。
- 一份文档回答一个问题、服务一个读者：README 给用户，规范给其他
  仓库里的 agent，CONFIGURATION 查表，SECURITY 讲边界，本文给
  贡献者，PUBLISHING 只给发版的人。答不上「读者是谁、问题是什么」
  的内容不进文档。
- 新增文档须说明读者是谁、回答什么问题、为何不能并入现有文档；
  能加一节解决的不新增文件。原则上新增一份，要合并或删除一份旧的。
- 机器可校验的事实不写散文：配置默认值以 `src/config.ts` 为准，
  模块地图由 CI 双向校验，token 数字现跑脚本，工具参数以工具定义
  为准，CI 检查清单以脚本头注释为准。文档只留一句说明和命令。
- 先说做什么，理由和例外放后面；例外进表格，不进正文长段。规范
  除外，理由是规范的一部分。
- 删掉一句话读者不会做错事的，就删。文字写平实，不写口号。
