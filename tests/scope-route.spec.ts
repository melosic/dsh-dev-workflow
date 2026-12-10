import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCOPE_MARKER, applies, marked } from '../src/scope.js'
import { SCOPE_ROUTE, createScopeRoute, handleScopeRequest } from '../src/scope-route.js'

// The settings panel cannot write files, so it asks the Host to. The path it
// posts is the one the operator picked in the OS dialog — it arrives over HTTP
// and is therefore untrusted, which is what the first half of these specs
// covers. The second half is the point of the route: the marker lands where
// `marked()` looks for it, so the button and `scope: 'marked'` agree.

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const repository = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-scope-route-'))
  roots.push(root)
  mkdirSync(join(root, '.git'), { recursive: true })
  return root
}

const post = (body: unknown): Request =>
  new Request(`http://127.0.0.1:1${SCOPE_ROUTE}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const send = async (body: unknown): Promise<{ status: number; body: Record<string, unknown> }> => {
  const response = await handleScopeRequest(post(body))
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('the scope route', () => {
  it('writes the marker at the repository root and says where', async () => {
    const root = repository()
    const answer = await send({ path: root })

    expect(answer.status).toBe(200)
    expect(answer.body).toEqual({ ok: true, file: join(root, SCOPE_MARKER) })
    expect(marked(root)).toBe(true)
  })

  it('puts the marker at the project root when a subdirectory is picked', async () => {
    // Picking `repo/src` still means "this repository": `writeMarker` walks up to
    // the nearest `.git`, the same walk `marked()` does on every tool call. The
    // two agreeing is the whole contract.
    const root = repository()
    const nested = join(root, 'src', 'deep')
    mkdirSync(nested, { recursive: true })

    const answer = await send({ path: nested })

    expect(answer.body.file).toBe(join(root, SCOPE_MARKER))
    expect(existsSync(join(nested, SCOPE_MARKER))).toBe(false)
    expect(marked(nested)).toBe(true)
  })

  it('leaves the marker a file the user can delete to opt back out', async () => {
    const root = repository()
    await send({ path: root })

    const marker = join(root, SCOPE_MARKER)
    expect(readFileSync(marker, 'utf8')).toContain('/dev-workflow unmark')
    // Nothing reads the contents, so a hand-written file of any shape counts.
    writeFileSync(marker, '')
    expect(marked(root)).toBe(true)
    rmSync(marker)
    expect(marked(root)).toBe(false)
  })

  it('refuses a body that is not JSON, or names no usable path', async () => {
    expect(await send('not json')).toEqual({
      status: 400,
      body: { ok: false, message: 'the request body is not JSON' },
    })
    expect((await send({})).status).toBe(400)
    expect((await send({ path: 'relative/dir' })).body).toEqual({
      ok: false,
      message: 'path must be absolute',
    })
    const file = join(repository(), 'a-file')
    writeFileSync(file, '')
    expect((await send({ path: file })).body).toEqual({
      ok: false,
      message: `${file} is not a directory`,
    })
    // A path that does not exist is refused with the same message, not a crash.
    expect((await send({ path: join(file, 'missing') })).status).toBe(400)
  })

  it('registers one POST route below /api with a buffered body', () => {
    const route = createScopeRoute()

    expect(route.path).toBe('/api/dev-workflow/scope')
    expect(route.path.startsWith('/api/')).toBe(true)
    expect(route.methods).toEqual(['POST'])
    expect(route.requestBody).toBe('buffered')
  })

  it('serves a repository the plugin would otherwise skip', async () => {
    // The end of the chain: what the button writes is what `applies()` reads on
    // every tool call. Without this the route could write a plausible file in a
    // plausible place and the plugin would still ignore it.
    const root = repository()

    expect(applies('marked', root)).toBe(false)
    await send({ path: root })
    expect(applies('marked', root)).toBe(true)
  })
})
