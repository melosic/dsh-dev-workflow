import type { Context } from '@deepseek-ai/cordis'

// Where a session is running, as opposed to where it started.
//
// `session.header.cwd` is written once, when the session is created, and never
// changes. A later `cd` is recorded by the host as a `working-directory/change`
// event and projected into the `workingDirectory` service — so reading the
// header made every check judge whatever repository the session began in.
// Nothing failed loudly when that directory was also a repository; the answers
// were simply about the wrong tree.

/** The session surface this file reads. The host's Session is structurally wider. */
export interface SessionLike {
  readonly header: { readonly cwd?: string }
}

/** Where a session is now, or `undefined` when nothing can say. */
export type CwdResolver = (session: SessionLike) => string | undefined

// Spelled out rather than imported: `@deepseek-ai/dsh-working-directory` is not
// in this plugin's peer set, and the type below is the whole of what is used.
interface WorkingDirectoryService {
  get(session: SessionLike): string
}

/**
 * Read the current directory from the host's `workingDirectory` service.
 *
 * The read is synchronous and does no I/O. `ensure()` asks the same question
 * differently and is the wrong one here: these calls sit on
 * `tools/pre-execute`, where a filesystem probe per tool call is a cost, and
 * where `ensure()` may restore a directory that vanished — a gate that changes
 * the session is no longer a gate. Whether the directory is a repository is
 * answered by the git runner anyway, which reports `not-a-git-repository`.
 *
 * The service is looked up on every call rather than captured once: a profile
 * loads its plugins in its own order, and reading it at mount time would freeze
 * out a service that arrives a moment later.
 * @param ctx - the plugin's own context; the service is an optional capability,
 *   so it is read through `ctx.get` rather than `inject`.
 * @returns a resolver that answers `undefined` on a profile without the service.
 */
export function createCwdResolver(ctx: Context): CwdResolver {
  return (session) => {
    try {
      return (ctx.get('workingDirectory') as WorkingDirectoryService | undefined)?.get(session)
    } catch {
      // A gate has to settle: a service that throws here must not surface as a
      // tool failure. The caller falls back to the header, which is what this
      // plugin read before the service existed.
      return undefined
    }
  }
}

/**
 * Ask the resolver, then the session itself.
 *
 * Stated once so every call site falls back the same way: a resolver that has
 * no answer, and a profile with no resolver at all, both land on the header.
 * @param resolve - the resolver, when the profile provides one.
 * @param session - the session in question.
 * @returns the directory, or `undefined` when even the header is missing.
 */
export function resolveCwd(
  resolve: CwdResolver | undefined,
  session: SessionLike,
): string | undefined {
  return resolve?.(session) ?? session.header.cwd
}
