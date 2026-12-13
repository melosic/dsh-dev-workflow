# dsh-dev-workflow

<p align="center">
  <strong>中文</strong> | <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@melosic/dsh-dev-workflow"><img src="https://img.shields.io/npm/v/@melosic/dsh-dev-workflow?style=flat-square&color=6c5ce7" alt="npm"></a>
  <a href="https://www.npmjs.com/package/@melosic/dsh-dev-workflow"><img src="https://img.shields.io/npm/dm/@melosic/dsh-dev-workflow?style=flat-square&color=4b6fff" alt="npm downloads"></a>
  <a href="https://github.com/Melosic/dsh-dev-workflow/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Melosic/dsh-dev-workflow/ci.yml?style=flat-square&label=CI" alt="CI"></a>
</p>

<p align="center"><strong>给 <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a>（dsh）的开发工作流规范与检查插件</strong></p>

<p align="center"><code>dsh plugin --profile web add @melosic/dsh-dev-workflow</code></p>

---

这个插件做两件事：先给智能体一套现成的开发工作方式，再在关键节点检查它有没有照做。

## 规范

插件随包分发一份完整的开发工作流规范（[SKILL.zh.md](skills/dsh-dev-workflow/SKILL.zh.md)，中文版为准，英文版为参考译本），内容包括分支模型、提交信息、原子提交、Pull Request 流程、文档同步、版本发布与安全操作。

仓库没有自己的规则时，智能体直接按这份规范工作。仓库已有 `AGENTS.md`、贡献指南等规则时，以仓库的规则为准，规范只作兜底。

规范全文不在每轮对话中注入。常驻上下文的只有一行技能目录和两个工具定义，合计约 200–250 token；规范在需要时才被读取。

## 检查与守卫

规范中可机械验证的部分，由插件在动作发生时自动检查；危险或对外可见的动作，会先停下来取得确认。

| 智能体在做什么 | 插件做什么 |
| --- | --- |
| `git commit` | 检查提交信息格式；`feat` 提交是否补了 CHANGELOG；文档是否随代码更新 |
| `gh pr create` | 检查描述是否包含模板要求的段落、清单是否完成、是否关联 Issue |
| `git tag` / `npm publish` | 检查版本号格式、标签与 `package.json` 是否一致、CHANGELOG 是否有对应段落 |
| `git reset --hard`、`rm -rf`、`git push --force` 等 | 暂停并询问，确认后才执行 |
| 读取 `.env`、私钥等敏感文件，或参数中带真实密钥 | 拒绝，不提供逐次放行 |

其余时候插件保持安静，不介入正常开发。拦截时给出原因和更安全的替代做法，例如：

> **force push 会重写远端历史，可能丢弃他人的提交。**
> 建议改用 `--force-with-lease`：它会拒绝覆盖尚未拉取的提交。

守卫共五道：命令、git、对外动作三道默认为“询问”；敏感文件与凭据两道默认为“拒绝”。每道守卫的判定范围、默认值与已知边界见 [docs/SECURITY.md](docs/SECURITY.md)。

## 安装、更新与卸载

### 在界面中安装

`Plugins`（左上角）→ `Add plugin`（页面右上角）→ 粘贴包名 → `Install`：

```
@melosic/dsh-dev-workflow
```

![添加插件对话框](https://raw.githubusercontent.com/Melosic/dsh-dev-workflow/main/docs/assets/install-dialog.png)

安装后在插件列表中确认其处于启用状态。对话框中的 `Registry` 默认使用本机 pnpm 配置，也可选择 npm 官方源或国内镜像源。

### 使用命令行安装

安装到启动 dsh 所用的 profile。以 `dsh web` 启动时，profile 为 `web`：

```bash
dsh plugin --profile web add @melosic/dsh-dev-workflow
```

dsh 自带的 profile 包括 `web`、`headless`、`acp`、`sdk` 与 `sdk-minimal`，自建 profile 使用其自身名称。桌面应用的 profile 为 `desktop`，须使用应用自带的命令行工具：

```bash
"<桌面应用安装目录>/resources/runtime/cli/bin/dsh.cmd" plugin --profile desktop add @melosic/dsh-dev-workflow
```

请使用 dsh 的安装命令，不要直接使用 `npm install`：profile 只加载其 `dsh.profile.bundles` 清单中登记的包，安装命令会同时写入依赖与登记项。

```bash
# 更新 / 卸载（profile 前缀与安装时一致）
dsh plugin --profile web add @melosic/dsh-dev-workflow@latest
dsh plugin --profile web remove @melosic/dsh-dev-workflow
```

重新加载 dsh 后，运行 `/dev-workflow status` 确认插件状态。第一行显示“已开启”即表示安装成功；行为设置在设置面板中调整，无需重启。

## 配置

默认规则采用 Conventional Commits 与 Keep a Changelog。可调整的项目包括提交类型、是否要求 scope、标题长度、PR 段落、CHANGELOG 分类名称与发布工具清单等，完整字段见 [docs/CONFIGURATION.md](docs/CONFIGURATION.md)。

两项常用设置：

- **按仓库生效**：`scope: 'marked'` 时，仅在根目录带有 `.dsh/dev-workflow.yml` 的仓库中启用检查与守卫。
- **完全关闭**：`/dev-workflow off` 会撤下工具、技能、触发器与守卫，常驻成本降为零；`/dev-workflow on` 可重新启用。

## 边界

- 本插件是提交前的预检，不替代 CI；CI 的结果才是最终判定。
- 本插件不审查代码内容，不运行测试，不格式化代码。
- 需要判断的事项由用户决定，插件只负责在执行前提出询问。
- 无法读取提交信息或变更文件清单时，插件会说明该规则未执行，不会报告为通过。
- 识别能力的已知边界见 [docs/SECURITY.md](docs/SECURITY.md)。

## 环境要求

| 组件 | 版本 |
| --- | --- |
| DeepSeek Harness | `0.2.0-rc.2`、`0.2.1-rc.2` 或 `0.2.2-rc.5` |
| Node.js | `>=20`（宿主可能要求更高版本） |
| pnpm | 任意版本，仅 `dsh plugin` 需要，须在 `PATH` 中 |

DSH 版本只列出实际测试过的版本，不使用范围声明。版本不符时，`dsh plugin add` 会拒绝安装并给出 `dsh plugin allow-version` 的处理方式；已安装的旧版本会在启动时被禁用并说明原因。

## 文档

- [skills/dsh-dev-workflow/SKILL.zh.md](skills/dsh-dev-workflow/SKILL.zh.md) — 规范全文（中文版为准）
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md) — 全部配置字段与默认值
- [docs/SECURITY.md](docs/SECURITY.md) — 守卫的判定范围、默认值与已知边界
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — 架构、开发流程与双语政策
- [docs/DECISIONS.md](docs/DECISIONS.md) — 架构决策记录
- [docs/PUBLISHING.md](docs/PUBLISHING.md) — 发版清单
- [CHANGELOG.md](CHANGELOG.md) — 版本历史
- [CONTRIBUTING.md](CONTRIBUTING.md) — 贡献方式

## 许可证

[MIT](LICENSE)
