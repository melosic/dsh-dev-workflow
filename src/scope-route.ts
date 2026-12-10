import { statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { writeMarker } from './scope.js'

// `/dev-workflow mark` derives the repository from the session's working
// directory. The settings panel has no session, so it asks the operator to pick
// the folder in the host's own dialog and posts that path here. Both callers end
// at `writeMarker`, which is the only place that decides where the marker goes.

/** The route the panel posts to. Absolute, below `/api`, as Connection requires. */
export const SCOPE_ROUTE = '/api/dev-workflow/scope'

/** The part of a Connection fetch route this plugin fills in. */
export interface ScopeFetchRoute {
  readonly path: string
  readonly methods: readonly 'POST'[]
  readonly requestBody: 'buffered'
  readonly fetch: (request: Request) => Promise<Response>
}

const reply = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

/**
 * Write the scope marker into the directory the operator picked.
 *
 * The path arrives from the browser, so it is untrusted input and is checked
 * before anything is written: it has to be an absolute path that is currently a
 * directory. What the marker then means is unchanged — {@link writeMarker}
 * walks up to the nearest `.git`, exactly as the command does.
 * @param request - the authenticated request from Connection.
 * @returns the marker path on success, or the reason it was refused.
 */
export async function handleScopeRequest(request: Request): Promise<Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return reply(400, { ok: false, message: 'the request body is not JSON' })
  }
  const path = (body as { path?: unknown } | null)?.path
  if (typeof path !== 'string' || path.trim() === '') {
    return reply(400, { ok: false, message: 'path is required' })
  }
  if (!isAbsolute(path)) {
    return reply(400, { ok: false, message: 'path must be absolute' })
  }
  let directory = false
  try {
    directory = statSync(path).isDirectory()
  } catch {
    // A path that does not exist falls through to the same refusal: from here
    // "missing" and "not a directory" are the same answer.
  }
  if (!directory) {
    return reply(400, { ok: false, message: `${path} is not a directory` })
  }
  try {
    return reply(200, { ok: true, file: writeMarker(path) })
  } catch (error) {
    return reply(500, {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * The route registration handed to the `connection` service.
 *
 * Only owner peers reach an exact route, so the handler adds no authentication
 * of its own — the validation above is about the path's shape, not the caller.
 * @returns the route to register.
 */
export function createScopeRoute(): ScopeFetchRoute {
  return {
    path: SCOPE_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: handleScopeRequest,
  }
}
