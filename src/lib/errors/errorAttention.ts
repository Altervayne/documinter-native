/*
 * What the writer has not looked at yet: the failures reported since the error log was last open, and
 * whether it is open now. The menu-bar status item and the About menu's count read it. A failure counts
 * once however often it repeats; a degraded entry (the app fell back and the writer lost nothing) never
 * counts. While the log is open every failure lands in it in view, so none counts.
 *
 * Module-level like the channel, so the count survives a Binder switch, which remounts the app.
 */

// -- Type Imports --
import type { ErrorSink } from './errorChannel'

// ####################
// # TYPES            #
// ####################

export interface ErrorAttentionSnapshot {
   /** Failures reported since the log was last open. */
   unseen:  number
   logOpen: boolean
}

export interface ErrorAttention {
   /** Feeds the counter; register it on the channel. */
   readonly sink: ErrorSink
   getSnapshot(): ErrorAttentionSnapshot
   subscribe(listener: () => void): () => void
   /** Opens the log: everything reported so far is seen. */
   openLog(): void
   closeLog(): void
}

// ####################
// # STORE            #
// ####################

export function createErrorAttention(): ErrorAttention {
   const listeners = new Set<() => void>()
   const unseenIds = new Set<string>()
   let snapshot: ErrorAttentionSnapshot = { unseen: 0, logOpen: false }

   function publish(next: ErrorAttentionSnapshot): void {
      if (next.unseen === snapshot.unseen && next.logOpen === snapshot.logOpen) return
      snapshot = next
      for (const listener of listeners) listener()
   }

   return {
      sink: {
         receive(entry) {
            if (entry.kind !== 'failure' || snapshot.logOpen) return
            unseenIds.add(entry.id)
            publish({ ...snapshot, unseen: unseenIds.size })
         },
         clear() {
            unseenIds.clear()
            publish({ ...snapshot, unseen: 0 })
         },
      },
      getSnapshot: () => snapshot,
      subscribe(listener) {
         listeners.add(listener)
         return () => { listeners.delete(listener) }
      },
      openLog() {
         unseenIds.clear()
         publish({ unseen: 0, logOpen: true })
      },
      closeLog() {
         publish({ ...snapshot, logOpen: false })
      },
   }
}
