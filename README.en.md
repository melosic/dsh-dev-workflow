# dsh-dev-workflow

<p align="center">
  <a href="README.md">中文</a> | <strong>English</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@melosic/dsh-dev-workflow"><img src="https://img.shields.io/npm/v/@melosic/dsh-dev-workflow?style=flat-square&color=6c5ce7" alt="npm"></a>
  <a href="https://www.npmjs.com/package/@melosic/dsh-dev-workflow"><img src="https://img.shields.io/npm/dm/@melosic/dsh-dev-workflow?style=flat-square&color=4b6fff" alt="npm downloads"></a>
  <a href="https://github.com/Melosic/dsh-dev-workflow/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Melosic/dsh-dev-workflow/ci.yml?style=flat-square&label=CI" alt="CI"></a>
</p>

<p align="center"><strong>A development-workflow specification and checking plugin for <a href="https://github.com/deepseek-ai/deepseek-harness">DeepSeek Harness</a> (dsh)</strong></p>

<p align="center"><code>dsh plugin --profile web add @melosic/dsh-dev-workflow</code></p>

---

This plugin does two things: it gives the agent a ready-made way of working, and it checks that work at the moments that matter.

## The specification

The plugin ships a complete development-workflow specification ([SKILL.zh.md](skills/dsh-dev-workflow/SKILL.zh.md); the Chinese text is authoritative and the English [SKILL.md](skills/dsh-dev-workflow/SKILL.md) is a reference translation). It covers the branch model, commit messages, atomic commits, the pull-request process, documentation sync, releases, and safe operations.

When a repository has no rules of its own, the agent works to this specification. When a repository has its own `AGENTS.md`, contributor guide, or similar rules, those rules take precedence and the specification is only a fallback.

The full text is not injected into every conversation. What stays resident is one skill-catalogue line and two tool definitions, about 200–250 tokens in total; the specification is read only when needed.

## Checks and guards

The parts of the specification that a machine can verify are checked automatically when the action happens. Destructive or outward-facing actions pause for confirmation first.

| The agent is about to | The plugin |
| --- | --- |
| `git commit` | Checks the message format, whether a `feat` commit added a CHANGELOG entry, and whether the documentation moved with the code |
| `gh pr create` | Checks the description for the sections the template asks for, unticked checklist items, and a linked issue |
| `git tag` / `npm publish` | Checks the version format, that the tag and `package.json` agree, and that the CHANGELOG has the section |
| `git reset --hard`, `rm -rf`, `git push --force`, and similar | Pauses and asks; runs only after confirmation |
| Read `.env`, a private key, or another sensitive file, or pass a real secret as an argument | Refuses, with no per-call approval |

The rest of the time the plugin stays quiet and does not interrupt normal development. When it does stop an action, it gives the reason and a safer alternative:

> **A force push rewrites remote history and can discard other people's commits.**
> Prefer `--force-with-lease`: it refuses to overwrite commits you have not fetched.

There are five guards. The command, git, and outward-action guards default to asking; the sensitive-file and credential guards default to refusing. What each guard covers, its default, and its known boundaries are documented in [docs/SECURITY.md](docs/SECURITY.md).

## Install, update, and uninstall

### From the window

`Plugins` (top left) → `Add plugin` (top right of the page) → paste the package name → `Install`:

```
@melosic/dsh-dev-workflow
```

![The Add plugin dialog](https://raw.githubusercontent.com/Melosic/dsh-dev-workflow/main/docs/assets/install-dialog.png)

Then check the plugin list to confirm it is enabled. The dialog's `Registry` selector defaults to your own pnpm configuration; the official npm registry and the mainland-China mirror are also available.

### From the command line

Install it into the profile you boot dsh with. If you start with `dsh web`, that is `web`:

```bash
dsh plugin --profile web add @melosic/dsh-dev-workflow
```

The templates that ship with dsh are `web`, `headless`, `acp`, `sdk`, and `sdk-minimal`; a profile of your own takes its own name. The desktop app's profile is `desktop`, and it must be managed with the command-line tool the app ships:

```bash
"<desktop install>/resources/runtime/cli/bin/dsh.cmd" plugin --profile desktop add @melosic/dsh-dev-workflow
```

Use DSH's installer rather than `npm install`: a profile only loads the bundles named in its own `dsh.profile.bundles` list, and the installer writes both the dependency and that entry.

```bash
# update / uninstall — copy the profile prefix from above
dsh plugin --profile web add @melosic/dsh-dev-workflow@latest
dsh plugin --profile web remove @melosic/dsh-dev-workflow
```

Reload dsh, then run `/dev-workflow status` to confirm the plugin's state. If the first line says it is on, the install worked. Behaviour is changed in the settings panel; nothing there needs a restart.

## Configuration

The defaults are the common ones (Conventional Commits and Keep a Changelog). Adjustable items include the commit-type list, whether a scope is required, subject length, the expected PR sections, the changelog category names, and which publishing tools count. The full field list is in [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

Two settings are worth knowing:

- **Per repository**: with `scope: 'marked'`, checks and guards apply only in repositories whose root carries a `.dsh/dev-workflow.yml`.
- **Fully off**: `/dev-workflow off` withdraws the tools, skill, triggers, and guards, and the resident cost drops to zero; `/dev-workflow on` brings them back.

## Boundaries

- This plugin is a pre-flight check; it does not replace CI, whose result is the verdict.
- It does not review code, run tests, or format anything.
- Matters that need judgement are decided by the user; the plugin only asks before the action runs.
- When it cannot read the commit message or the changed-file list, it says that rule did not run instead of reporting a pass.
- The known boundaries of its detection are documented in [docs/SECURITY.md](docs/SECURITY.md).

## Requirements

| Component | Version |
| --- | --- |
| DeepSeek Harness | `0.2.0-rc.2`, `0.2.1-rc.2`, or `0.2.2-rc.5` |
| Node.js | `>=20` (the host may require newer) |
| pnpm | any version; only needed by `dsh plugin`, and it must be on `PATH` |

DSH versions are listed exactly, not as a range: these are the versions this plugin has actually been tested on. On a version mismatch, `dsh plugin add` refuses the install and prints the `dsh plugin allow-version` escape hatch; an already-installed older copy is disabled at startup with the reason stated.

## Documentation

- [skills/dsh-dev-workflow/SKILL.zh.md](skills/dsh-dev-workflow/SKILL.zh.md) — the full specification (Chinese text authoritative)
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md) — every configuration field and its default
- [docs/SECURITY.md](docs/SECURITY.md) — what each guard covers, its default, and the known boundaries
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — architecture, development workflow, and language policy
- [docs/DECISIONS.md](docs/DECISIONS.md) — architecture decision records
- [docs/PUBLISHING.md](docs/PUBLISHING.md) — the release checklist
- [CHANGELOG.md](CHANGELOG.md) — release history
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to contribute

## License

[MIT](LICENSE)
