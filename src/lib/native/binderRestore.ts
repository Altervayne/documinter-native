/*
 * Reopening the last active Binder at launch. Only a folder that is really gone counts as missing: any other
 * failure (a locked index, a scope grant refused, a file the reconcile could not read) keeps the Binder as the
 * active one, so the next launch or a retry can open it once the cause is gone.
 */

// -- Type Imports --
import type { BinderBackend } from '../binderBackend'

// ####################
// # TYPES            #
// ####################

export type BinderRestoreOutcome =
   | { kind: 'opened'; backend: BinderBackend }
   | { kind: 'missing' }
   | { kind: 'failed'; error: unknown }

/** The native steps of a restore, injected so the outcome can be tested without Tauri. */
export interface BinderRestoreSteps {
   /** Grants the folder to the file system scope; never creates it. */
   grant(path: string): Promise<void>
   exists(path: string): Promise<boolean>
   open(path: string): Promise<BinderBackend>
}

// ####################
// # RESTORE          #
// ####################

/** Grants, checks and opens the Binder at `path`. The existence check runs after the grant: the scope would
 *  refuse it before. */
export async function restoreBinder(path: string, steps: BinderRestoreSteps): Promise<BinderRestoreOutcome> {
   try {
      await steps.grant(path)
      if (!(await steps.exists(path))) return { kind: 'missing' }
      return { kind: 'opened', backend: await steps.open(path) }
   } catch (error) {
      return { kind: 'failed', error }
   }
}
