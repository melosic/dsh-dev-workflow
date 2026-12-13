import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMMIT_TYPES, Config, SUBJECT_MAX_LENGTH } from '../src/config.js'

// SKILL.zh.md is the authoritative specification; SKILL.md is a reference
// translation updated at release time. The two are not required to change
// together or expose the same sections, so this spec does not compare their
// structure. It pins what still has to hold for both files: valid frontmatter
// for the host, and the configured thresholds stated in prose.

const FILES = {
  en: 'skills/dsh-dev-workflow/SKILL.md',
  zh: 'skills/dsh-dev-workflow/SKILL.zh.md',
} as const

describe('skills/dsh-dev-workflow', () => {
  it('declares valid frontmatter in both languages', () => {
    for (const file of Object.values(FILES)) {
      const text = readFileSync(file, 'utf8')
      const lines = text.split(/\r?\n/)
      expect(lines[0]?.trim(), file).toBe('---')
      const close = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
      expect(close, file).toBeGreaterThan(0)

      const frontmatter = lines.slice(1, close).join('\n')
      expect(/^name:\s*(\S.*)$/m.exec(frontmatter)?.[1]?.trim(), file).toBe('dsh-dev-workflow')
      expect(/^description:/m.test(frontmatter), file).toBe(true)
    }
  })

  it('marks the English file as a reference translation of the Chinese text', () => {
    const english = readFileSync(FILES.en, 'utf8')
    expect(english).toContain('Reference translation')
    expect(english).toContain('SKILL.zh.md')
    expect(english).toContain('authoritative')
  })
})

// The specification states the default thresholds in prose, and the gate enforces
// them from `src/config.ts`. Both are read by different people at different times,
// so the only thing keeping them equal is this test: change the default without
// touching the skill and the two documents disagree about what the rule is.
describe('skill thresholds match the configured defaults', () => {
  const texts = {
    en: readFileSync(FILES.en, 'utf8'),
    zh: readFileSync(FILES.zh, 'utf8'),
  }

  it('states the configured subject length', () => {
    const limit = Config({}).commitCheck.subjectMaxLength.get()
    expect(limit).toBe(SUBJECT_MAX_LENGTH)
    expect(texts.en).toContain(`${limit} characters`)
    expect(texts.zh).toContain(`${limit} 字符`)
  })

  it('lists exactly the configured commit types', () => {
    const types = [...Config({}).commitCheck.types.get()]
    expect(types).toEqual([...COMMIT_TYPES])

    // Only the commit-type table counts. A scope table also uses `| `name` | … |`
    // rows, so the rows are taken from the contiguous block holding `feat`.
    for (const [file, text] of Object.entries(texts)) {
      const rows = text.split(/\r?\n/)
      const anchor = rows.findIndex((line) => /^\s*\|\s*`feat`\s*\|/.test(line))
      expect(anchor, file).toBeGreaterThan(-1)

      const block: string[] = []
      for (const line of rows.slice(anchor)) {
        if (!/^\s*\|/.test(line)) break
        block.push(line)
      }
      const listed = block
        .map((line) => /^\s*\|\s*`([a-z]+)`\s*\|/.exec(line)?.[1])
        .filter((name): name is string => name !== undefined)
      expect(new Set(listed), file).toEqual(new Set(types))
    }
  })

  it('says scope is optional, as the default requires it not', () => {
    expect(Config({}).commitCheck.requireScope.get()).toBe(false)
    expect(texts.en).toMatch(/`scope` is optional/)
    expect(texts.zh).toMatch(/`scope` 可选/)
  })
})
