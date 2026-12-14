/*
 * A small synchronous picture of the clipboard, for the one question a menu cannot wait on: is Paste enabled. It says
 * what the clipboard held the last time anything looked, and only that: the content a paste works from is always a
 * fresh read. It is refreshed after this app's own write and read, and, while a menu watches it, when the window gets
 * the focus back and after any copy or cut made outside this app's keys (text copied in a field). Framework free,
 * shaped for useSyncExternalStore.
 */

// -- Utils Imports --
import { clipboardTransport } from './clipboardTransport'

// -- Type Imports --
import type { ClipboardTransport } from './clipboardTransport'

// #########
// # TYPES #
// #########

export type ClipboardSnapshot =
   /** Not looked at yet, or the look failed. */
   | { status: 'unknown' }
   | { status: 'none' }
   /** Typst nodes of this app are on the clipboard; `size` is the characters of the payload. */
   | { status: 'nodes'; size: number }
   /** Documint blocks of this app are on the clipboard; `size` is the characters of the payload. */
   | { status: 'blocks'; size: number }
   | { status: 'other' }

// #########
// # STATE #
// #########

let snapshot: ClipboardSnapshot = { status: 'unknown' }
let serial = 0
const listeners = new Set<() => void>()
let stopWatching: (() => void) | null = null

// ###########
// # HELPERS #
// ###########

function emit(): void {
   for (const listener of listeners) listener()
}

function watchWindow(transport: ClipboardTransport): () => void {
   const onFocus = (): void => { void refreshSnapshot(transport) }
   // The copy event fires before the clipboard changes, so the look waits one turn.
   const onForeignCopy = (): void => {
      setSnapshot({ status: 'unknown' })
      setTimeout(() => { void refreshSnapshot(transport) }, 0)
   }
   window.addEventListener('focus', onFocus)
   document.addEventListener('copy', onForeignCopy)
   document.addEventListener('cut', onForeignCopy)
   return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('copy', onForeignCopy)
      document.removeEventListener('cut', onForeignCopy)
   }
}

// ##############
// # PUBLIC API #
// ##############

export function getSnapshot(): ClipboardSnapshot {
   return snapshot
}

/** Records what the clipboard now holds, and drops any look that was still on its way. */
export function setSnapshot(next: ClipboardSnapshot): void {
   serial++
   snapshot = next
   emit()
}

/** Looks at the clipboard once and records it; a look that fails, or is overtaken by a newer one, records nothing
 *  but 'unknown'. Never throws. */
export async function refreshSnapshot(transport: ClipboardTransport = clipboardTransport): Promise<void> {
   const mine = ++serial
   let next: ClipboardSnapshot
   try {
      const read = await transport.read()
      next = read.status === 'payload' ? { status: read.format === 'typst-nodes' ? 'nodes' : 'blocks', size: read.text.length }
         : read.status === 'other' ? { status: 'other' }
         : { status: 'none' }
   } catch {
      next = { status: 'unknown' }
   }
   if (mine !== serial) return
   snapshot = next
   emit()
}

/** Subscribes to the snapshot; the first subscriber starts the window watching and the last one stops it. */
export function subscribeSnapshot(listener: () => void, transport: ClipboardTransport = clipboardTransport): () => void {
   listeners.add(listener)
   if (listeners.size === 1) {
      stopWatching = watchWindow(transport)
      void refreshSnapshot(transport)
   }
   return () => {
      listeners.delete(listener)
      if (listeners.size === 0) {
         stopWatching?.()
         stopWatching = null
      }
   }
}
