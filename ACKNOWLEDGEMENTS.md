# 致谢

dsh-dev-workflow 是一份薄薄的编排层，大部分价值来自别人的工作。下列每一项都能在仓库里找到对应引用；某项被移除时同步删行，遗漏欢迎提 issue 或 PR 补上。

## 宿主提供的上游包

`dependencies` 为空，运行期不依赖任何第三方包；下面这些由宿主提供，本包只通过 `peerDependencies` 声明兼容范围（精确版本清单的理由见 [docs/PUBLISHING.md](docs/PUBLISHING.md)）。DeepSeek 域内三个包来自同一 monorepo [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)；Cordis 与 Schemastery 是被它 vendor 进来的上游项目，保留原作者署名。

| 包 | 源目录 | 作者 | 许可证 | 本插件如何使用 |
| --- | --- | --- | --- | --- |
| `@deepseek-ai/dsh` | `apps/cli` | DeepSeek | MIT | 宿主平台本体：`tools` / `skills` / `commands` / `subprocess` 服务与 `tools/pre-execute` 门禁事件 |
| `@deepseek-ai/dsh-tools` | `packages/core/tools` | DeepSeek | MIT | `defineTool()` 与工具执行、门禁合同（`ToolExecution` / `PreToolDecision`）的类型来源 |
| `@deepseek-ai/dsh-skill` | `packages/skill/skill` | DeepSeek | MIT | 技能 provider 的注册合同（`list()` / `get()`、`locator`、`rank`） |
| `@deepseek-ai/cordis` | `vendor/cordis` | Shigma <shigma10826@gmail.com> | MIT | 微内核框架：`apply(ctx, config)` 插件模型、`ctx.inject`、`ctx.effect`、事件系统 |
| `@deepseek-ai/schemastery` | `vendor/schemastery` | Shigma <shigma10826@gmail.com> | MIT | `src/config.ts` 的配置面声明与默认值校验 |

## 作为实现范式研读的官方包

没有引入依赖，但关键写法都能在它们中间找到出处（API 用法先核对随宿主出货的官方包，后动手）：`@deepseek-ai/dsh-tool-bash`（disposer 归属处理，`ctx.effect(() => once)` 重新绑定）；`@deepseek-ai/dsh-skill-badge`（`defineTool()` 最小范式、技能 provider 形状）；`@deepseek-ai/dsh-plan-mode`（`ctx.get('subprocess')` + 本地结构接口读 peer 服务）；`@deepseek-ai/dsh-agent-preset`（`skills/<name>/SKILL.md` 随包布局、`files` 声明 `skills/` 的先例）；`@deepseek-ai/dsh-commands`（命令名约束 `^[a-z][a-z0-9_-]*$` 与 `register()` 合同）；`@deepseek-ai/dsh-app-boot`（locale 读取路径 `${specifier}/locale/en.json`、peer 兼容校验逻辑）；`@deepseek-ai/dsh-skill-filesystem` 与 `@deepseek-ai/dsh-skill-office`（技能正文随包的 `skills/` 与 `assets/` 两种布局、`exports` 写法）。

## 社区形态参照

`package.json` 的形态首次实现前比对过社区已发布的插件，没有复制其中任何一行代码：`dsh-qoder-connect`（masknull <masknull@outlook.com>，MIT）；`dsh-approval-gate`（moon0930 <1025504368@qq.com>，MIT）。

## 规范的作者

技能正文直接引用并转述下面的规范，本插件只是把规则变成可执行的检查：

| 规范 | 作者 / 维护者 | 被引用之处 |
| --- | --- | --- |
| [Conventional Commits 1.0.0](https://www.conventionalcommits.org/) | Conventional Commits 社区 | `src/tools/check-commit-message.ts` 的全部规则与 `src/config.ts` 的 `COMMIT_TYPES` |
| [Semantic Versioning 2.0.0](https://semver.org/) | Tom Preston-Werner | SKILL 的「版本发布」章、`package.json` 的 `version`、`CHANGELOG.md` 的版本标题 |
| [Keep a Changelog 1.1.0](https://keepachangelog.com/) | Olivier Lacan | [CHANGELOG.md](CHANGELOG.md) 与 SKILL 的「CHANGELOG 维护」整章 |

## 开发工具链

均为 `devDependencies`，不进入发布产物：[TypeScript](https://www.typescriptlang.org/)（Apache-2.0，源码语言与类型检查）；[ESLint](https://eslint.org/) / [typescript-eslint](https://typescript-eslint.io/)（MIT，静态检查）；[Prettier](https://prettier.io/)（MIT，格式化）；[Vitest](https://vitest.dev/)（MIT，测试运行器）；[Husky](https://typicode.github.io/husky/)（MIT，本地 git 钩子）；[lint-staged](https://github.com/lint-staged/lint-staged)（MIT，只对暂存文件跑 lint 与 format）；[commitlint](https://commitlint.js.org/)（MIT，提交信息校验，`@commitlint/config-conventional`）；[@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped)（MIT，Node 内建模块的类型）。
