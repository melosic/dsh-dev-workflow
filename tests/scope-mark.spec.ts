import { afterEach, describe, expect, it, vi } from 'vitest'
import { Config } from '../src/config.js'
import {
  createFormScope,
  loadPanel,
  nodeText,
  renderSection,
  walkRendered,
  type RenderedNode,
} from './harness.js'

// The panel cannot see the filesystem, so "mark this repository" is a folder
// picked in the Host dialog plus a POST to a route the Host half registers. Two
// things can go wrong quietly here: the button can render without a handler
// (the failure the whole stub-based render suite exists to catch), and the
// request can be sent to a path that is not the one the route registers. Both
// are asserted below, along with the two states the operator has to be told
// about — cancelled and failed.

const allNodes = (root: RenderedNode): RenderedNode[] => {
  const nodes: RenderedNode[] = []
  walkRendered(root, (node) => nodes.push(node))
  return nodes
}

/** The mark button, which is the only `button` whose text is the mark label. */
const markButton = (root: RenderedNode, label: string): RenderedNode | undefined =>
  allNodes(root).find(
    (node) => node.type === 'button' && nodeText(node).includes(label) && !node.props.disabled,
  )

const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

interface Call {
  readonly url: string
  readonly method: string
  readonly body: unknown
}

const stubFetch = (answer: unknown): Call[] => {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, method: init.method as string, body: JSON.parse(String(init.body)) })
    return { json: async () => answer } as Response
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the mark-repository button', () => {
  it('is not offered where the Host has no folder dialog', async () => {
    // A plain browser profile has no native picker, so a button that could only
    // fail is worse than no button.
    const panel = await loadPanel(createFormScope(Config({})))

    expect(panel.injected.scopeAvailable).toBe(false)
    expect(
      allNodes(renderSection(panel)).some(
        (node) => node.type === 'button' && nodeText(node).includes('Choose a folder'),
      ),
    ).toBe(false)
  })

  it('asks the Host for a folder and posts the absolute path to the scope route', async () => {
    const calls = stubFetch({ ok: true, file: '/repo/.dsh/dev-workflow.yml' })
    const panel = await loadPanel(createFormScope(Config({})), {
      pickDirectory: async () => '/repo',
    })

    expect(panel.injected.scopeAvailable).toBe(true)
    const button = markButton(renderSection(panel), 'Choose a folder')
    expect(button, 'the mark button should be rendered').toBeDefined()
    ;(button?.props.onClick as () => void)()
    await flush()

    expect(calls).toEqual([
      {
        url: '/api/dev-workflow/scope',
        method: 'POST',
        body: { path: '/repo' },
      },
    ])
    // The success line names the file, because that is the one fact that tells
    // the operator the marker exists now.
    const text = allNodes(renderSection(panel)).map(nodeText).join('\n')
    expect(text).toContain('/repo/.dsh/dev-workflow.yml')
  })

  it('says nothing and writes nothing when the dialog is cancelled', async () => {
    const calls = stubFetch({ ok: true, file: '/never' })
    const panel = await loadPanel(createFormScope(Config({})), {
      pickDirectory: async () => null,
    })

    ;(markButton(renderSection(panel), 'Choose a folder')?.props.onClick as () => void)()
    await flush()

    expect(calls).toEqual([])
    const state = panel.injected.hooks.scope.getSnapshot()
    expect(state).toMatchObject({ picking: false, file: null, error: null })
  })

  it('shows what the Host said when the write is refused', async () => {
    stubFetch({ ok: false, message: '/repo is not a directory' })
    const panel = await loadPanel(createFormScope(Config({})), {
      pickDirectory: async () => '/repo',
    })

    ;(markButton(renderSection(panel), 'Choose a folder')?.props.onClick as () => void)()
    await flush()

    const text = allNodes(renderSection(panel)).map(nodeText).join('\n')
    expect(text).toContain('/repo is not a directory')
  })
})
