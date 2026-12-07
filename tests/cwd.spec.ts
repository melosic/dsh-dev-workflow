import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Config } from '../src/config.js'
import { createCwdResolver, resolveCwd } from '../src/cwd.js'
import * as plugin from '../src/index.js'
import { SCOPE_MARKER } from '../src/scope.js'
import { createTranslator } from '../src/i18n.js'
import { createWorkflowState } from '../src/state.js'
import { createPreCommitTrigger } from '../src/triggers/pre-commit.js'
import type { GitRunner } from '../src/git.js'
import type { Context } from '@deepseek-ai/cordis'
import { createHarness, makeExec, makeGit, type Harness } from './harness.js'

const t = createTranslator('en-US')

const headerSession = (cwd: string): { header: { cwd: string } } => ({ header: { cwd } })

const made: string[] = []

/**
 * Build a throwaway directory tree.
 * @param layout - relative paths to create; a trailing `/` means a directory,
 *   anything else a file whose parent directories are created for it.
 * @returns the absolute root.
 */
function tree(layout: readonly string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'dsh-cwd-'))
  made.push(root)
  for (const entry of layout) {
    const target = join(root, entry)
    if (entry.endsWith('/')) mkdirSync(target, { recursive: true })
    else {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, '')
    }
  }
  return root
}

afterAll(() => {
  for (const root of made) rmSync(root, { recursive: true, force: true })
})

describe('src/cwd.ts', () => {
  it('answers nothing for a profile with no working-directory service', () => {
    const resolve = createCwdResolver(createHarness().ctx)

    // Looked up per call, so a service that arrives after this plugin mounted
    // is still used — and a profile without one settles on the header.
    expect(resolve(headerSession('/repo/header'))).toBeUndefined()
    expect(resolveCwd(resolve, headerSession('/repo/header'))).toBe('/repo/header')
  })

  it('reads the directory the session is in now, not the one it started in', () => {
    const harness: Harness = createHarness({ workingDirectory: true })
    harness.workingDirectory.moved('/repo/after-cd')
    const resolve = createCwdResolver(harness.ctx)

    expect(resolve(headerSession('/repo/before-cd'))).toBe('/repo/after-cd')
  })

  it('falls back to the session header when the service has no answer', () => {
    expect(resolveCwd(undefined, headerSession('/repo/header'))).toBe('/repo/header')
  })

  it('falls back to the session header when the service throws', () => {
    const ctx = {
      get: () => ({
        get: () => {
          throw new Error('projection unavailable')
        },
      }),
    } as unknown as Context
    const resolve = createCwdResolver(ctx)

    // A gate has to settle: a throwing service is no answer, not a failure.
    expect(resolve(headerSession('/repo/header'))).toBeUndefined()
    expect(resolveCwd(resolve, headerSession('/repo/header'))).toBe('/repo/header')
  })
})

describe('the registered gates read the directory the session is in', () => {
  // The scope gate is what makes this observable end to end: it asks the same
  // question the triggers do, and its answer decides whether a force push is
  // examined at all. A session that `cd`s into a marked repository and then
  // pushes must be examined there, not in the unmarked tree it began in.
  const forcePush = (cwd: string) => makeExec('git push --force origin main', { cwd })
  const allow = async () => ({ kind: 'allow' as const })

  it('applies the rules of the repository the session moved to', async () => {
    const started = tree(['.git/'])
    const moved = tree(['.git/', SCOPE_MARKER])
    const harness = createHarness({ workingDirectory: true })
    plugin.apply(harness.ctx, Config({ scope: 'marked' }))
    harness.workingDirectory.moved(moved)

    const kinds = await Promise.all(
      harness.listeners.map(
        async (listener) => (await listener.listener(forcePush(started), allow)).kind,
      ),
    )

    expect(kinds).toContain('ask')
  })

  it('leaves the gates quiet when the session moved out of a marked repository', async () => {
    const started = tree(['.git/', SCOPE_MARKER])
    const moved = tree(['.git/'])
    const harness = createHarness({ workingDirectory: true })
    plugin.apply(harness.ctx, Config({ scope: 'marked' }))
    harness.workingDirectory.moved(moved)

    for (const listener of harness.listeners) {
      const decision = await listener.listener(forcePush(started), allow)
      expect(decision.kind).toBe('allow')
    }
  })
})

describe('src/triggers/pre-commit.ts working directory', () => {
  /** Build the listener the way the runtime does, recording the directory it reads. */
  function trigger(cwd: (session: { header: { cwd?: string } }) => string | undefined) {
    const state = createWorkflowState()
    const resolved = Config({})
    const seen: string[] = []
    const base: GitRunner = makeGit(() => [])
    const git = (directory: string): GitRunner => {
      seen.push(directory)
      return base
    }
    const listener = createPreCommitTrigger({
      config: () => resolved,
      t: () => t,
      state,
      git,
      cwd,
      log: () => {},
      warn: () => {},
    })
    return { listener, seen }
  }

  it('judges the commit in the directory the session moved to', async () => {
    const { listener, seen } = trigger(() => '/repo/after-cd')

    await listener(makeExec('git commit -m "fix: ok"', { cwd: '/repo/before-cd' }), async () => ({
      kind: 'allow',
    }))

    expect(seen).toEqual(['/repo/after-cd'])
  })

  it('judges the commit in the session header when no service answers', async () => {
    const { listener, seen } = trigger(() => undefined)

    await listener(makeExec('git commit -m "fix: ok"', { cwd: '/repo/header' }), async () => ({
      kind: 'allow',
    }))

    expect(seen).toEqual(['/repo/header'])
  })
})
