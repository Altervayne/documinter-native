/*
 * Locating a Binder whose folder moved outside the app. A Binder is keyed by its path everywhere it is remembered,
 * so the move is carried to each of them: its entry in the known list, its kept tab set, and the recovery copies
 * waiting for it. The list and the tab set move first and cannot fail the locate; a copy that cannot be rewritten
 * is reported, and stays offered under its old Binder.
 */

// -- Utils Imports --
import { isSameBinderPath } from '../filesystem/binderPaths'
import { readBinderRegistry, relocateKnownBinder, writeBinderRegistry, type BinderRegistry } from './binderRegistry'
import { moveRestoredTabs, type TabSetStorage } from '../recovery/restoredTabs'
import { relocateRecoveryCopies } from '../recovery/relocateCopies'

// -- Type Imports --
import type { RecoveryCopyStore } from '../recovery/recoveryCopy'

export interface RelocateOptions {
   /** Where the recovery copies are kept, or null where there are none (the web build). */
   store:      RecoveryCopyStore | null
   ignoreCase: boolean
   storage?:   TabSetStorage
}

export interface RelocateOutcome {
   registry:       BinderRegistry
   copiesMoved:    number
   /** Why the copies could not all be moved, or null when they were. */
   copiesFailure:  unknown
}

/**
 * Moves the Binder at `fromPath` to `toPath` in the known list, the tab sets and the recovery copies. A folder
 * already in the list under another entry keeps that entry and its own tabs; the stale entry goes and its copies
 * join the folder.
 */
export async function relocateBinder(fromPath: string, toPath: string, options: RelocateOptions): Promise<RelocateOutcome> {
   const before = readBinderRegistry()
   const listed = before.known.find(binder => binder.path !== fromPath && isSameBinderPath(binder.path, toPath, options.ignoreCase))
   const target = listed?.path ?? toPath
   const registry = relocateKnownBinder(before, fromPath, target)
   writeBinderRegistry(registry)
   if (listed === undefined) moveRestoredTabs(fromPath, target, options.ignoreCase, options.storage)
   if (options.store === null) return { registry, copiesMoved: 0, copiesFailure: null }
   try {
      const copiesMoved = await relocateRecoveryCopies(options.store, fromPath, target, options.ignoreCase)
      return { registry, copiesMoved, copiesFailure: null }
   } catch (failure) {
      return { registry, copiesMoved: 0, copiesFailure: failure }
   }
}
