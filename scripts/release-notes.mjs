// Draft the release page for a version from what the repository already records.
//
// GitHub's `--generate-notes` reads pull request *titles*, so the page it makes is
// a commit log: "fix(shell): read a newline as a command boundary by @melosic in
// #96". Nobody reading a release wants that — they want to know what changed for
// them, whether to upgrade, and how. The changelog already says what changed, one
// sentence per entry; this script turns it into the page shape docs/PUBLISHING.md
// asks for and leaves the English half blank, because it is a translation and a
// translation is not a thing a script can invent.
//
// Attribution is real, not guessed: a merged pull request is a squash commit whose
// subject ends in `(#N)`, so the entry's own commit names its author and any issue
// it closed. An issue is linked; a pull request is not — the reader's question is
// "who reported this", and a PR number only answers "who typed the fix".
//
// Usage: node scripts/release-notes.mjs [version] [--from <tag>] [--force]
//        version defaults to package.json's.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Kept as a URL: every path below is resolved against it, and only `cwd` needs a
// plain path.
const root = new URL('../', import.meta.url)

// The one string `ci:checks` looks for to keep a half-written page out of a release.
const pendingMarker = '<!-- TODO: translate this half -->'

const CATEGORIES = {
  Added: '新增',
  Changed: '改动',
  Deprecated: '弃用',
  Removed: '移除',
  Fixed: '修复',
  Security: '安全',
}

function git(args) {
  return execFileSync('git', args, {
    cwd: fileURLToPath(root),
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  })
}

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

// Git records an author name as typed; GitHub stores a lowercase login. Both spell
// this maintainer, and only one of them is a working `@mention`.
const canonicalLogins = new Map()
function canonical(name) {
  if (canonicalLogins.has(name)) return canonicalLogins.get(name)
  let login = name
  try {
    const out = execFileSync('gh', ['api', `users/${name}`, '--jq', '.login'], {
      cwd: fileURLToPath(root),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (out) login = out
  } catch {
    // No `gh`, not signed in, or not a GitHub account. The typed name is still the
    // best guess available; a wrong mention costs less than no attribution.
  }
  canonicalLogins.set(name, login)
  return login
}

const argv = process.argv.slice(2)
const packageJson = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const version = argv.find((a) => /^\d+\.\d+\.\d+$/.test(a)) ?? packageJson.version
if (packageJson.version !== version) {
  fail(`package.json says ${packageJson.version}, asked for ${version}`)
}

const repoUrl = packageJson.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')
const slug = repoUrl.replace(/^https?:\/\/github\.com\//, '')

// ------------------------------------------------------------ the changelog

const changelog = readFileSync(new URL('CHANGELOG.md', root), 'utf8')
const heading = `## [${version}]`
const start = changelog.indexOf(heading)
if (start === -1) fail(`CHANGELOG.md has no ${heading} section`)
const nextHeading = changelog.indexOf('\n## [', start + heading.length)
const section = changelog.slice(start, nextHeading === -1 ? changelog.length : nextHeading)

const groups = []
let current
for (const line of section.split(/\r?\n/)) {
  const category = /^### (.+)$/.exec(line)
  if (category) {
    current = { english: category[1].trim(), entries: [] }
    groups.push(current)
    continue
  }
  const entry = /^- (.+)$/.exec(line)
  if (entry && current) current.entries.push(entry[1].trim())
}
const filled = groups.filter((g) => g.entries.length > 0)
if (filled.length === 0) fail(`${heading} has no entries to publish`)

const unknown = filled.filter((g) => !(g.english in CATEGORIES))
if (unknown.length > 0) {
  fail(
    `no release-page heading for changelog section(s): ${unknown.map((g) => g.english).join(', ')}`,
  )
}

// ------------------------------------------------------- who wrote each entry

// The entries were added by commits in the range. `git log -p` on the changelog
// gives the added lines verbatim, so an entry maps to the commit that introduced it
// rather than to whichever later commit happened to edit the line.
const fromFlag = argv.indexOf('--from')
const from =
  (fromFlag === -1 ? undefined : argv[fromFlag + 1]) ??
  git(['tag', '--list', 'v*', '--sort=-v:refname'])
    .split('\n')
    .map((t) => t.trim())
    .find((t) => t && t !== `v${version}`)
if (!from) fail('no previous tag to compare against; pass --from <tag>')

// Ends at HEAD, not at the tag: the draft is written before the tag exists, which
// is the only order that lets the page be reviewed and translated in the release PR.
const log = git([
  'log',
  '--format=%x01%H%x02%s',
  '-p',
  '--no-color',
  `${from}..HEAD`,
  '--',
  'CHANGELOG.md',
])

const authors = new Map()
for (const block of log.split('\u0001')) {
  if (!block.trim()) continue
  const [header, ...rest] = block.split('\n')
  const [sha, subject] = header.split('\u0002')
  const added = rest
    .filter((l) => /^\+\s*-\s/.test(l))
    .map((l) => l.replace(/^\+\s*-\s/, '').trim())
  if (added.length === 0) continue

  const pull = /\(#(\d+)\)\s*$/.exec(subject.trim())
  let login
  let issues = []
  if (pull) {
    try {
      const pr = JSON.parse(
        execFileSync('gh', ['pr', 'view', pull[1], '--json', 'author,closingIssuesReferences'], {
          cwd: fileURLToPath(root),
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      )
      login = pr.author?.login
      issues = (pr.closingIssuesReferences ?? []).map((i) => i.number)
    } catch {
      // A past push, a private fork, or `gh` not signed in. The commit still knows
      // who authored it; only the issue link is lost, and a missing link is better
      // than a wrong one.
    }
  }
  // `%an` is a display name, not a login — "@Some Name" is not a mention, and
  // `@Melosic` and `@melosic` are the same account spelled two ways, since git
  // records the name as typed while GitHub stores a canonical lowercase login.
  // Resolve the canonical form once per distinct name; drop the attribution when
  // the name is not a login at all.
  const fallback = git(['log', '-1', '--format=%an', sha]).trim()
  if (!login && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(fallback)) login = canonical(fallback)

  for (const entry of added) {
    if (!authors.has(entry)) authors.set(entry, { login, issues })
  }
}

// ----------------------------------------------------------------- the page
function chineseEntry(entry) {
  const who = authors.get(entry)
  if (!who) return `- ${entry}`
  const issues = who.issues.map((n) => `[#${n}](https://github.com/${slug}/issues/${n})`).join(' ')
  const link = issues ? `（${issues}）` : ''
  const mention = who.login ? ` @${who.login}` : ''
  return `- ${entry}${link}${mention}`
}

const install = `dsh plugin --profile <profile> add @melosic/dsh-dev-workflow@${version}`
const compare = `Full Changelog: [${from}...v${version}](${repoUrl}/compare/${from}...v${version})`

const chinese = [
  `[中文](#cn-v${version}) | [English](#en-v${version})`,
  '',
  `<h3 id="cn-v${version}">v${version}</h3>`,
  '',
  filled
    .map((g) => `#### ${CATEGORIES[g.english]}\n\n${g.entries.map(chineseEntry).join('\n')}`)
    .join('\n\n'),
  '',
  '#### 升级',
  '',
  `\`${install}\``,
  '',
  '#### 已知问题',
  '',
  '- 无',
].join('\n')

const english = [
  `<h3 id="en-v${version}">v${version}</h3>`,
  '',
  pendingMarker,
  '',
  filled.map((g) => `#### ${g.english}\n\n- TODO`).join('\n\n'),
  '',
  '#### Upgrade',
  '',
  `\`${install}\``,
  '',
  '#### Known issues',
  '',
  '- None',
].join('\n')

const page = `${chinese}\n\n${english}\n\n${compare}\n`

const directory = new URL('docs/releases/', root)
const destination = new URL(`docs/releases/v${version}.md`, root)
if (existsSync(destination) && !argv.includes('--force')) {
  fail(`docs/releases/v${version}.md already exists; --force to overwrite`)
}
mkdirSync(directory, { recursive: true })
writeFileSync(destination, page)

const entries = filled.flatMap((g) => g.entries)
const attributed = entries.filter((e) => authors.get(e)?.login).length
const linked = entries.filter((e) => authors.get(e)?.issues.length).length
process.stdout.write(
  `docs/releases/v${version}.md: ${entries.length} entries in ${filled.length} sections, ` +
    `${attributed} attributed, ${linked} with a linked issue, range ${from}..HEAD\n` +
    'The English half is a placeholder; ci:checks will refuse it until it is translated.\n',
)
