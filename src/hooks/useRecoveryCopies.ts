/*
 * The recovery copies of this launch as App holds them: every copy kept with where it stands, the tabs holding
 * one, the read-only tabs showing one, and the restores waiting for their save. It writes to the copies' store
 * (the deletes, the offered mark) and lets a copy go only once its work is safe: a restore whose save landed, a
 * reopened draft now in the Binder, a discard, or a copy identical to its file at launch.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

// -- Utils Imports --
import { reportError } from '../lib/errors'
import { settleReopened, settleRestores, tabContent } from '../lib/recovery/recoveryOffer'

// -- Type Imports --
import type { OpenDocument } from '../types'
import type { RecoveryCopyStore } from '../lib/recovery/recoveryCopy'
import type { KeptCopy, RecoveryLaunch, RestoreWatch } from '../lib/recovery/recoveryOffer'
import type { RecoveryViewState, RestoredBar } from '../lib/recovery/recoveryView'

// ####################
// # SESSION          #
// ####################

// Decide later holds for this run of the app, across Binder switches (each remounts App).
const decidedLater = new Set<string>()

const NO_TABS: ReadonlySet<string> = new Set()

// ####################
// # TYPES            #
// ####################

export interface RecoveryCopies extends RecoveryViewState {
   /** The read-only tabs, current at once (not after a render), for the commit and save guards. */
   readOnlyTabsRef: RefObject<ReadonlySet<string>>
   /** The deletes of settled copies under way, by copy. */
   deletionsRef:    RefObject<ReadonlyMap<string, Promise<void>>>
   adoptLaunch:     (launch: RecoveryLaunch) => void
   /** Deletes a copy the writer discarded; false when the delete failed and the copy stays. */
   discard:         (name: string) => Promise<boolean>
   addCopyTab:      (tabKey: string, name: string) => void
   addReopened:     (tabKey: string, name: string) => void
   watchRestore:    (name: string, watch: RestoreWatch, bar: RestoredBar) => void
   setConfirming:   (name: string | null) => void
   decideLater:     (name: string) => void
   resumeOffer:     (name: string) => void
   dismissRestored: (tabKey: string) => void
}

function without<Value>(record: Readonly<Record<string, Value>>, keys: readonly string[]): Record<string, Value> {
   const next = { ...record }
   for (const key of keys) delete next[key]
   return next
}

// ####################
// # HOOK             #
// ####################

export function useRecoveryCopies(store: RecoveryCopyStore | null, openDocuments: readonly OpenDocument[]): RecoveryCopies {
   const [kept, setKept]                 = useState<readonly KeptCopy[]>([])
   const [reopenedFrom, setReopenedFrom] = useState<Readonly<Record<string, string>>>({})
   const [copyTabs, setCopyTabs]         = useState<Readonly<Record<string, string>>>({})
   const [restores, setRestores]         = useState<Readonly<Record<string, RestoreWatch>>>({})
   const [restoredBars, setRestoredBars] = useState<Readonly<Record<string, RestoredBar>>>({})
   const [confirming, setConfirming]     = useState<string | null>(null)
   const [later, setLater]               = useState<ReadonlySet<string>>(() => new Set(decidedLater))
   // Copies whose work is safe (a restore saved, a draft filed), waiting for their file to be deleted.
   const [settled, setSettled]           = useState<readonly string[]>([])
   const [settledFor, setSettledFor]     = useState(openDocuments)
   const readOnlyTabsRef                 = useRef<ReadonlySet<string>>(NO_TABS)
   const deletionsRef                    = useRef(new Map<string, Promise<void>>())

   // What the tabs did since the last render: a restore whose save landed or a reopened draft now in the Binder
   // settles its copy, a closed tab or an undo before the save ends a restore, and an edit ends a restored bar.
   if (settledFor !== openDocuments) {
      setSettledFor(openDocuments)
      const restoreOutcome = settleRestores(restores, openDocuments)
      const draftOutcome = settleReopened(reopenedFrom, openDocuments)
      const endedBars = Object.entries(restoredBars)
         .filter(([tabKey, bar]) => {
            const tab = openDocuments.find(document => document.tabKey === tabKey)
            return tab === undefined || tabContent(tab) !== bar.content
         })
         .map(([tabKey]) => tabKey)
      const endedRestores = [...restoreOutcome.landed, ...restoreOutcome.dropped]
      const endedTabs = [...draftOutcome.closed, ...draftOutcome.saved.map(entry => entry.tabKey)]
      const safe = [...restoreOutcome.landed, ...draftOutcome.saved.map(entry => entry.name)]
      if (endedRestores.length > 0) setRestores(without(restores, endedRestores))
      if (endedTabs.length > 0) setReopenedFrom(without(reopenedFrom, endedTabs))
      if (endedBars.length > 0) setRestoredBars(without(restoredBars, endedBars))
      if (safe.length > 0) setSettled([...settled, ...safe])
   }

   // Deletes the files of the settled copies. A delete that fails keeps the copy, which then reads as identical
   // to its file at the next launch and goes there.
   useEffect(() => {
      if (store === null) return
      for (const name of settled) {
         if (deletionsRef.current.has(name)) continue
         const deletion = store.remove(name)
            .then(
               () => setKept(current => current.filter(candidate => candidate.name !== name)),
               failure => { reportError('recovery.delete', failure, { surface: 'app' }, { kind: 'degraded' }) },
            )
            .finally(() => {
               deletionsRef.current.delete(name)
               setSettled(current => current.filter(candidate => candidate !== name))
            })
         deletionsRef.current.set(name, deletion)
      }
   }, [store, settled])

   async function discard(name: string): Promise<boolean> {
      if (store !== null) {
         try {
            await store.remove(name)
         } catch (failure) {
            reportError('recovery.delete', failure, { surface: 'app' })
            return false
         }
      }
      setKept(current => current.filter(candidate => candidate.name !== name))
      setConfirming(current => current === name ? null : current)
      return true
   }

   function adoptLaunch(launch: RecoveryLaunch): void {
      const offeredAt = new Date().toISOString()
      const offered = new Set(launch.offered)
      setKept(launch.kept.map(candidate => offered.has(candidate.name)
         ? { ...candidate, copy: { ...candidate.copy, offeredAt } }
         : candidate))
      setReopenedFrom(Object.fromEntries(launch.reopened
         .filter(entry => entry.fromCopy)
         .map(entry => [entry.tab.tabKey, entry.name])))
      if (store === null) return
      for (const name of launch.identical) {
         store.remove(name).catch(failure => reportError('recovery.delete', failure, { surface: 'app' }, { kind: 'degraded' }))
      }
      for (const candidate of launch.kept) {
         if (!offered.has(candidate.name)) continue
         // Without the mark the copy is offered again at the next launch, which loses nothing.
         store.write(candidate.name, JSON.stringify({ ...candidate.copy, offeredAt }))
            .catch(failure => reportError('recovery.update', failure, { surface: 'app' }, { kind: 'degraded' }))
      }
   }

   function addCopyTab(tabKey: string, name: string): void {
      readOnlyTabsRef.current = new Set([...readOnlyTabsRef.current, tabKey])
      setCopyTabs(current => ({ ...current, [tabKey]: name }))
   }

   function decideLater(name: string): void {
      decidedLater.add(name)
      setLater(new Set(decidedLater))
   }

   function resumeOffer(name: string): void {
      decidedLater.delete(name)
      setLater(new Set(decidedLater))
   }

   return {
      kept,
      reopenedFrom,
      copyTabs,
      restoredBars,
      confirming,
      later,
      readOnlyTabsRef,
      deletionsRef,
      adoptLaunch,
      discard,
      addCopyTab,
      addReopened:  (tabKey, name) => setReopenedFrom(current => ({ ...current, [tabKey]: name })),
      watchRestore: (name, watch, bar) => {
         setRestores(current => ({ ...current, [name]: watch }))
         setRestoredBars(current => ({ ...current, [watch.tabKey]: bar }))
      },
      setConfirming,
      decideLater,
      resumeOffer,
      dismissRestored: tabKey => setRestoredBars(current => without(current, [tabKey])),
   }
}
