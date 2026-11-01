/*
 * The Structure rows the writer folded: a Repeat or a repeated grid row hides the blocks of its template under it.
 * Open by default, so the store holds the folded node ids. Kept at module level for the session, so the folds
 * survive the panel unmounting with its dock tab; never saved to disk and never an undo step.
 */

// -- React Imports --
import { useSyncExternalStore } from 'react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// #########
// # STORE #
// #########

let folded: ReadonlySet<NodeId> = new Set()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
   listeners.add(listener)
   return () => { listeners.delete(listener) }
}

function getSnapshot(): ReadonlySet<NodeId> {
   return folded
}

function toggleFold(nodeId: NodeId): void {
   const next = new Set(folded)
   if (next.has(nodeId)) next.delete(nodeId)
   else next.add(nodeId)
   folded = next
   listeners.forEach(listener => listener())
}

// ########
// # HOOK #
// ########

export interface StructureFolds {
   folded: ReadonlySet<NodeId>
   toggle: (nodeId: NodeId) => void
}

export function useStructureFolds(): StructureFolds {
   return { folded: useSyncExternalStore(subscribe, getSnapshot), toggle: toggleFold }
}

/** Forgets every fold; for tests, which share the module. */
export function resetStructureFolds(): void {
   folded = new Set()
   listeners.forEach(listener => listener())
}
