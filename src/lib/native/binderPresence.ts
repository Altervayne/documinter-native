/*
 * Whether the known Binders are still where the list says, and whether a picked folder holds a Binder. The native
 * steps are injected so both answers can be tested without Tauri.
 *
 * A Binder is missing only when its folder is really gone: a check that fails for any other reason (a refused
 * grant, a transient error) keeps the Binder listed as present, so a passing hiccup never marks it lost.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'

// ####################
// # TYPES            #
// ####################

/** The native steps of a presence check: grant the folder to the file system scope, then ask whether it exists. */
export interface BinderPresenceSteps {
   grant(path: string): Promise<void>
   exists(path: string): Promise<boolean>
}

/** The native steps of the "holds a Binder" check: the Binder root above a file, or null outside any Binder. */
export interface BinderProbeSteps {
   resolveRoot(filePath: string): Promise<string | null>
   separator:  string
   ignoreCase: boolean
}

// A file name that never needs to exist: the root lookup only walks the parents of the path it is given.
const PROBE_FILE = 'binder-probe.mint'

// ####################
// # CHECKS           #
// ####################

/** The paths among `paths` whose folder is gone, in the order given. */
export async function findMissingBinders(paths: readonly string[], steps: BinderPresenceSteps): Promise<string[]> {
   const answers = await Promise.all(paths.map(async path => {
      try {
         await steps.grant(path)
         return { path, missing: !(await steps.exists(path)) }
      } catch {
         // Not proof the folder is gone.
         return { path, missing: false }
      }
   }))
   return answers.filter(answer => answer.missing).map(answer => answer.path)
}

/** True when `folder` is the root of a Binder (it holds the `.documinter/` folder), not merely a folder inside one. */
export async function holdsBinder(folder: string, steps: BinderProbeSteps): Promise<boolean> {
   const probe = `${folder.replace(/[/\\]+$/, '')}${steps.separator}${PROBE_FILE}`
   const root = await steps.resolveRoot(probe)
   return root !== null && isSameBinderPath(root, folder, steps.ignoreCase)
}
