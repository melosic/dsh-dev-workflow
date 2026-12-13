# 发布指引

只给发版的人：发布前核什么、命令怎么写、发布后怎么确认落地。流程规范以中文版 `skills/dsh-dev-workflow/SKILL.zh.md` 的「版本发布」与「撤回已发布版本」为准；本文是它在本仓库的可执行清单。

## 一次性准备

| 前置条件 | 检查方式 |
| --- | --- |
| 已登录 npm，账号对 `@melosic` scope 有发布权 | `npm whoami --registry=https://registry.npmjs.org` |
| `gh` 已登录（建 GitHub Release 用） | `gh auth status` |
| 工作区干净、`main` 已同步 | `git status --short`、`git log --oneline -1` |

- `npm whoami` 报 `ENEEDAUTH` 就是没登录，先 `npm login`，不要绕。本机 `~/.npmrc` 的 registry 指向只读镜像 `registry.npmmirror.com`，不能发布；所有发布相关命令显式带 `--registry=https://registry.npmjs.org`。仓库用 pnpm、没有 `package-lock.json`：裸 `npm audit` 报 `ENOLOCK`，`pnpm audit` 走默认 registry 报 `ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`，审计也要显式带官方 registry（见检查清单第 4 项）。

## 发布前检查清单（顺序即执行顺序）

### 1. 元数据与 bundle manifest

- `name` 为 `@melosic/dsh-dev-workflow`（无 scope 的名字已被他人占用）；`version` 与待发布版本一致；`type` 为 `module`（ESM-only）。
- `main` / `types` / `exports` 指向 `lib/`；`exports` 含 `.`、`./client`、`./cordis.patch.yml`、`./locale/*.json`、`./skills/*`、`./package.json`。
- `dsh.bundle.patch` 为 `./cordis.patch.yml`，且该文件真实存在并列入 `files` 白名单（`pnpm ci:checks` 强制声明与随包发布两条）。
- patch 内容：`id: dsh-dev-workflow`、`name: '@melosic/dsh-dev-workflow'`，id 不与 DSH 已有 loader 条目冲突。这条与文件存在没有自动守卫，靠第 2 项打包清单和一次真实安装确认：装到空 profile 后 `/dev-workflow status` 能出六行、两个工具出现在工具列表里，manifest 整条链路才算通；CI 绿不能代替。

核对命令：`node -e "console.log(require('./package.json').dsh.bundle.patch)"`、`dsh plugin --profile <scratch> add @melosic/dsh-dev-workflow`。

### 2. 打包产物

跑 `pnpm pack --dry-run`，产物应含 `lib/**`、`src/**`、`client.js`、`cordis.patch.yml`、`locale/en.json`、`locale/zh.json`、`skills/` 两份 SKILL、`README.md`、`README.en.md`、`CHANGELOG.md`、`LICENSE`、`package.json`；完整清单以实际输出为准。盯四点：`cordis.patch.yml` 不在则装上不挂载；`client.js` 不在则设置面板空白（它由 `dsh.client` 声明，不靠 `files` 兜底）；`docs/`、`tests/` 不在是刻意的（`files` 是白名单）；目录名是单数 `locale/`，复数会静默读不到字典。

### 3. 门禁

```bash
pnpm typecheck && pnpm typecheck:tests && pnpm typecheck:client && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm ci:checks
```

`ci:checks` 每项打印一行，通过的也打印；失败打印 `error: <原因>` 并以非零码退出。输出不在这里抄，跑命令看；每项为什么存在见 `scripts/ci-checks.mjs` 顶部注释。发布时自动再跑：`prepublishOnly`（lint、format:check、三个 typecheck、test、build、ci:checks），打包时 `prepack`（build、ci:checks）。`lib/` 是 gitignore 的构建产物，少了它发出去的包装上不能用，所以打包必然在编译之后。

### 4. 审计

跑 `pnpm audit --registry=https://registry.npmjs.org`。`dependencies` 为空、运行期零依赖，命中的必然是开发期路径。判断标准是「这条路径能不能到达用户」，不能到达就不阻塞、也不为让审计变绿删工具。已知一例：`fflate` 经宿主的 `dsh-skill-office` 链路进来，不在本包产物里，由宿主侧升级。

### 5. 规范一致性

以下由 `pnpm ci:checks` 与 CI 机械保证，本文不复述判定细节：locale 两份字典 key 一致；`cordis.patch.yml` 已声明且在 `files` 里；两份 SKILL 的 frontmatter 合法；发布入口文件存在于 `files` 白名单；成对镜像文件同改（README 与 locale 两对，只改一半就失败）；`package.json` 版本与每个 git tag 在 `CHANGELOG.md` 里都有标题；随仓库发布的 `.md` 不按编号引用开发分期；`engines.dsh` 与 `@deepseek-ai/dsh` peer 写同一份精确版本清单；`CHANGELOG.md` 每条不超过 120 字；`feat:` / `fix:` 标题或 `src/` 改动必须触碰 `CHANGELOG.md`；底部每个版本链接指向正确的 compare 区间；英文面（`locale/en.json`、`client.js` 的 `EN` 块、`src/` 非注释代码）没有 CJK 字符；发布页模板与 `docs/releases/` 当前版本页的中英两半条目对齐（第 14、16 项）；`repository.url` / `homepage` / `bugs.url` 指向同一仓库；`docs/DEVELOPMENT.md` 模块地图与 `src/` 双向一致。用户可见文本一律走 `t()`、只出现在 `locale/*.json`，不硬编码。新提交标题全部符合 Conventional Commits：`.husky/commit-msg` 管提交时，CI 再对 PR 新增范围跑 `commitlint`。存量违规是 `c247d5d` 与 `fd8004f` 两条历史提交的正文行（`body-max-line-length`）；改写已发布历史不可接受，所以豁免的是范围，不是规则，新提交仍受同一门禁约束。另外两条由测试断言：`mode` 默认 `'on'`、四类守卫默认值都不是 `allow`（`tests/settings-schema.spec.ts`）；`inject` 声明完整（`export const inject = ['tools', 'skills']`，`commands` 与 `subprocess` 经 `ctx.get(...)` 可选读取，`tests/register.spec.ts`）。人工核对一条：`CHANGELOG.md` 的 `[Unreleased]` 含本次全部变更。

### 6. 名称可用性

```bash
npm view dsh-dev-workflow          version --registry=https://registry.npmjs.org  # 他人占用
npm view @melosic/dsh-dev-workflow version --registry=https://registry.npmjs.org  # 首次发布前 E404 = 可用
```

已发布之后第二条返回版本号，是查「上一个版本是什么」，不再是可用性检查。

## DSH 版本要求：`engines.dsh` 与 peerDependencies

写错的后果：新装被直接拒绝，已装的在启动时被禁用并打印原因。DSH 加载前做兼容校验，规则是：

- `engines.dsh` 优先，写了就完全取代 peer 校验，不取交集。本项目 `engines.dsh` 与三个 DSH 域 peer 写同一份精确版本清单，`ci:checks` 第 9 项盯着 `engines.dsh` 与 `@deepseek-ai/dsh` peer 不漂移、且必须是精确版本清单而非范围。
- `dependencies` 不参与兼容判断；`peerDependenciesMeta.optional` 也不救场，校验只遍历 `peerDependencies` 本身。只校验 `@deepseek-ai/dsh` 与 `@deepseek-ai/dsh-*` 前缀的 peer；`@deepseek-ai/cordis`（`^4.0.4`）、`@deepseek-ai/schemastery`（`^3.18.4`）不参与，仍是普通 npm peer。
- `0.x` 下不用 `^`、`~` 或范围：范围会宣称没测过的版本兼容，失配的第一个信号就变成用户会话里的运行时错误。写实测过的精确版本，用 `||` 连接，如 `0.2.0-rc.2 || 0.2.1-rc.2 || 0.2.2-rc.5`。DSH 判定带 `includePrerelease: true`，比严格 semver 宽容，「DSH 没拒装」不能当作范围写对的证据；精确清单没有这个歧义。`engines.dsh` 写成非字符串会直接抛错。
- 代价：DSH 发新预发布，本插件要跟一版才装得上。这是有意的，「没测过」读作「不支持」，修法是测了再发版，不是拉宽范围。
- 名单与 CI 基线是两件事：名单是用户能装的运行时，`devDependencies` 里的精确版本是 CI 实际跑的版本。升级基线先于名单：改 `devDependencies` 三个精确版本 → `pnpm install`（本机 `minimum-release-age` 挡 24 小时内新版本时加 `--config.minimumReleaseAge=0`；该设置只拦解析、不拦 `--frozen-lockfile` 下载，CI 不需要额外参数）→ 跑 `pnpm typecheck && pnpm typecheck:tests && pnpm typecheck:client && pnpm test` → 再决定名单加不加。不要为跑测试把名单收成单个基线，旧版本用户会装不上或被禁用。
- 豁免机制（profile 下 `compatibility.json`、`dsh plugin allow-version <package@version> --dsh-version <runtime> --accept-risk`）是给用户应急的，不是包作者的正规出路，不依赖它。声明前先看真实版本列表，不凭记忆写：`npm view @deepseek-ai/dsh versions --registry=https://registry.npmjs.org`。

## 发布一个版本

### 第一步：确认 `main` 是绿的

`git switch main && git pull`，`git log --oneline -3`。分支保护要求 `verify` 通过。CI 红了就不要往下走。

### 第二步：把 `[Unreleased]` 移到版本标题下，写发布页

在发布 PR 里完成，tag 之前 review 完：

- `CHANGELOG.md`：`## [Unreleased]` 下全部条目移到 `## [<版本号>] - <YYYY-MM-DD>` 下；`[Unreleased]` 原位保留并清空；更新底部链接定义（`[Unreleased]` 指向新版本与 `main` 的比较，新增 `[<版本号>]` 指向该 tag 与上一版本，首个版本指向该 tag）；不编辑已发布的段落，更正写成新条目。
- 发布页 `docs/releases/v<版本号>.md`：`node scripts/release-notes.mjs` 生成中文半页、英文半页留占位；人工翻译英文半页（生成器不机翻），按下面模板补升级 / 已知问题 / 致谢。条目逐字抄 changelog，不重写、不另加摘要；要改条目改 changelog。`ci:checks` 第 16 项守着：两半条目数相同（升级 / 已知问题 / 致谢不计）、中文半页条目不少于 changelog 该版本条目数、出现 `TODO` 或 `/pull/数字` 链接就红。生成器给条目加 `@作者` 与它关掉的 issue 链接，不给 PR 链接。

### 第三步：版本号与之对齐

`package.json` 的 `version` 改成与标题一致。版本号只有这一个来源，README、徽章、文档里的引用都从它派生，不手动维护第二份。英文 SKILL 译本在这一步集中更新一次，并注明对应的中文版版本。

### 第四步：合并发布 PR，打 tag

发布 PR squash 合并后，在合并提交上打 tag 并推送。tag 打在定义「发布什么」的那个提交上，推送 tag 就是发布动作。

```bash
git switch main && git pull
git tag v<版本号>
git push origin v<版本号>
```

### 第五步：让 `.github/workflows/release.yml` 发布

工作流（`on: push: tags: ['v*']`，`permissions: contents: read`）依次：校验 tag 与 `package.json` 的 `version` 相等，不等直接失败；重跑 test / lint / typecheck / build / ci:checks / format:check（tag 可以从没跑过 CI 的本地分支打出来，不信任历史）；问 registry 这个版本在不在，在就跳过发布（日志写明这份没有 provenance），不在才 `npm publish --provenance --access public`（OIDC 签 provenance）；最后 `npm view` 核对 registry 上的版本等于 `package.json` 的版本。

- 需要仓库 secret `NPM_TOKEN`（Settings → Secrets and variables → Actions），用 npm 的 Automation 类型，普通 publish token 过不了 2FA。缺它时工作流明确写「没有 NPM_TOKEN」并停下。
- provenance 要求 `repository.url` 与仓库路径逐字符一致（全小写 `melosic`）。写成 `Melosic` 会被 npm 以 422 拒绝，看起来像凭据问题，实际是大小写；`ci:checks` 第 15 项在 CI 里先比对。
- scoped 包靠 `publishConfig.access: "public"` 防默认私有，工作流也显式带 `--access public`。正式版不加 `--tag`，推到 `latest`；预发布版本（`-rc.1`、`-beta.1`、`-alpha.1`）必须 `--tag next`。
- 手动发布只剩两个理由：工作流坏了，或先发 `--tag next` 预发布。命令 `npm publish --registry=https://registry.npmjs.org`（预发布加 `--tag next`），并自己补上工作流自动做的四步。手动发布没有 provenance；之后 tag 推上去时工作流看到版本已在 registry 会跳过，发布页按第七步自己补，attestation 没有。
- 工作流不建发布页：Actions 里只有 `github.token`，建出来的页面归 `github-actions[bot]` 且无法转让。发布页在第七步由会话用操作者自己的 `gh` 登录建。永远不要用 `--generate-notes`，那是 PR 标题清单。

### 第六步：验证它真的落地了

```bash
npm view @melosic/dsh-dev-workflow versions  --registry=https://registry.npmjs.org
npm view @melosic/dsh-dev-workflow dist-tags --registry=https://registry.npmjs.org
```

`latest` 指向新版本、`versions` 里有新版本号，才算成功。发布后立刻 `npm view` 返回 404 可能是 CDN 负缓存，先查 dist-tag 与 registry 状态、稍后再查，不要假设成功，也不要急着重发。

### 第七步：建 GitHub Release

等 npm 发完再建，页面不早于包存在：

```bash
gh release create v<版本号> --verify-tag --title "v<版本号>" --notes-file docs/releases/v<版本号>.md
```

`--verify-tag` 让 tag 不存在时直接失败。这一步失败不重推 tag，补建发布页即可；漏建不影响安装。已发出的发布页可以事后改：`gh release edit v<版本号> --notes-file <仓库内的文件>`；名字漏了 `v` 用 `gh release edit <tag> --title v<版本号>` 改，tag 本身不要动。

发布页模板（示例版本取已发布的一版，形状以此为准）：

```markdown
[中文](#cn-v0.5.0) | [English](#en-v0.5.0)

<h3 id="cn-v0.5.0">v0.5.0</h3>

#### 新增

- 条目一（与 changelog 一致）

#### 破坏性变更

- 配置字段 `old` 更名为 `new`；旧名仍兼容一个版本

#### 升级

`dsh plugin --profile <profile> add @melosic/dsh-dev-workflow@0.5.0`

#### 已知问题

- 无

<h3 id="en-v0.5.0">v0.5.0</h3>

#### Added

- Entry one, translated from the changelog

#### Breaking changes

- The `old` field is now `new`; the old name still works for one version

#### Upgrade

`dsh plugin --profile <profile> add @melosic/dsh-dev-workflow@0.5.0`

#### Known issues

- None

Full Changelog: [v0.4.2...v0.5.0](https://github.com/melosic/dsh-dev-workflow/compare/v0.4.2...v0.5.0)
```

约束：英文半页是译文不是第二份摘要，两边不一致以 `CHANGELOG.md` 为准；每种语言一个锚点、顶部跳转指向它们，不整页复制两遍；分类标题各自保留，`BREAKING` 条目两段都放最前；升级 / 已知问题 / 致谢只出现在发布页，没有已知问题写「无」、不删节；最后一行固定是对比链接；内部实现细节、重构流水账、commit hash、PR 审查过程不写。模板不单独存文件，存的是填好的 `docs/releases/v<版本号>.md`，它要在 tag 前被 review 和翻译、且能被 `ci:checks` 检查，所以不写进被 gitignore 的目录。

## 发布后 24 小时内：安装可能停在上一版

pnpm 的 `minimumReleaseAge` 默认 1440 分钟（24 小时）；用户级 `~/.npmrc` 里的 `minimum-release-age=1440` 也会被各版本 pnpm 一起继承。新版本发布不到 24 小时时，不带版本号的安装会静默回退到上一版，不报错、不提示。查自己受不受限：`pnpm config get minimum-release-age`（0 或空不受限，1440 是 24 小时）。截止线是发布时间加 24 小时，发布时间查 `npm view @melosic/dsh-dev-workflow time --registry=https://registry.npmjs.org`。

| 做法 | 怎么写 | 代价 |
| --- | --- | --- |
| 安装时指名版本 | `add @melosic/dsh-dev-workflow@<版本号>` | 每次要记住版本号 |
| 给这一个包开永久口子 | profile 的 `pnpm-workspace.yaml` 写 `minimumReleaseAgeExclude: ['@melosic/dsh-dev-workflow']` | 只影响这一个包 |
| 关掉整个 profile 的门槛 | `minimumReleaseAge: 0` | 对该 profile 所有包生效 |
| 等满 24 小时 | — | 发布当天装不到 |

指名版本或带范围时 pnpm 会把版本写进 `minimumReleaseAgeExclude`，之后裸名安装也能解析到新版。三个坑：`@*`、`@>=<版本号>` 会被拒绝（名单只接受精确版本或裸包名）；`minimumReleaseAgeStrict: true` 单独写不放行，只是把静默回退换成报错询问；不要手工删 `minimumReleaseAgeExclude` 那行，lockfile 已记新版本时删了连卸载都失败，要么保留、要么同时写 `minimumReleaseAge: 0`。本地刚发完就装一遍验证也会被挡，一次性绕过写在命令行、不改 `~/.npmrc`：`pnpm add @melosic/dsh-dev-workflow@latest --config.minimumReleaseAge=0`。这条只拦解析、不拦 `--frozen-lockfile`，CI 不需要额外参数。

## 撤回、废弃与回滚

| 情况 | 做法 |
| --- | --- |
| 发布 < 72 小时且有致命问题 | `npm unpublish @melosic/dsh-dev-workflow@<version> --registry=https://registry.npmjs.org` |
| 发布 > 72 小时 | `unpublish` 不可用，`npm deprecate` 标注问题版本，再发修复版 |
| 只是功能回退 | `revert` 提交回退，`[Unreleased]` 对应分类写明回退了什么、为什么 |

0.x 阶段破坏性变更本来就在允许范围内，「引入不兼容」本身不是撤回理由；判断标准是这个版本对已装的人是否造成实际伤害：装不上、装上就崩、静默禁用，立刻处理（< 72 小时 unpublish，> 72 小时 deprecate 加补丁版）；行为与文档不符但功能可用，不撤回，`[Unreleased]` 的 `Fixed` 写明随下版发；设计方向错了，不撤回旧版，新版本用 `Changed` + `BREAKING` 标注并附迁移说明。底线：废弃信息说清问题是什么、影响哪些版本、用什么替代；绝不用删版本掩盖坏发布，发新版本；不删原来的 CHANGELOG 条目；密钥进了已推送的提交就是泄露，删提交不够，必须轮换。`unpublish` 前提：72 小时内；只能指定单个版本或整个项目，不接受 tag 与范围；显式带官方 registry，执行后以 `npm view ... versions` 里不再有该版本号为准；撤最后一个版本会被 npm 拦住，`--force` 后 24 小时同名同版本发不回来，此时通常应直接发更高的补丁版。

相关文档：[CHANGELOG.md](../CHANGELOG.md)、[SECURITY.md](SECURITY.md)、[DEVELOPMENT.md](DEVELOPMENT.md)、[CONTRIBUTING.md](../CONTRIBUTING.md)。
