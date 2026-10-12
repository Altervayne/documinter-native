/*
 * Moving the recovery copies of a Binder whose folder moved: each copy names the Binder folder it belongs to, and
 * a copy offered only in its own Binder would otherwise wait for a folder that no longer exists.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'

// -- Type Imports --
import type { RecoveryCopyStore } from './recoveryCopy'

/** Rewrites every copy of `fromPath` under its own name with `toPath` as its Binder. Resolves to how many it
 *  rewrote; rejects on the first failed read or write, leaving the copies not reached on the old path. */
export async function relocateRecoveryCopies(
   store:      RecoveryCopyStore,
   fromPath:   string,
   toPath:     string,
   ignoreCase: boolean,
): Promise<number> {
   const stored = await store.read()
   let moved = 0
   for (const { name, copy } of stored) {
      if (copy.binderPath === null || !isSameBinderPath(copy.binderPath, fromPath, ignoreCase)) continue
      await store.write(name, JSON.stringify({ ...copy, binderPath: toPath }))
      moved++
   }
   return moved
}
