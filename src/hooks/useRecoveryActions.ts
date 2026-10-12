/*
 * The recovery offer's actions, wired to App's tab levers: Restore as one ordinary edit of the file's tab, Show
 * the copy in a read-only tab beside it, Use this version, Discard (a copy's own tab closes with it), Decide
 * later, Save to the Binder, and Open from the Recovery copies window. Also reads the recovery state into what
 * the screens show for the active tab.
 */

// -- Utils Imports --
import { reportError } from '../lib/errors'
import { restoreEdit, tabContent, tabFromCopy } from '../lib/recovery/recoveryOffer'
import { copyChangeCount, copyRows, recoveryBarFor, tabsHoldingCopy } from '../lib/recovery/recoveryView'

// -- Type Imports --
import type { Dispatch, RefObject, SetStateAction } from 'react'
import type { OpenDocument } from '../types'
import type { RecordOptions } from '../lib/undoHistory'
import type { KnownBinder } from '../lib/native/binderRegistry'
import type { KeptCopy } from '../lib/recovery/recoveryOffer'
import type { RecoveryControls } from '../contexts/RecoveryContext'
import type { RecoveryCopies } from './useRecoveryCopies'

// ####################
// # TYPES            #
// ####################

interface RecoveryLevers {
   recovery:         RecoveryCopies
   openDocuments:    readonly OpenDocument[]
   openDocumentsRef: RefObject<OpenDocument[]>
   /** Null with no tab open. */
   activeTabKey:     string | null
   ignoreCase:       boolean
   knownBinders:     readonly KnownBinder[]
   setOpenDocuments: Dispatch<SetStateAction<OpenDocument[]>>
   /** The usual activation: flushes the outgoing tab's pending save first. */
   activateTab:      (tabKey: string) => Promise<void>
   /** Activates a tab at once, for a close or an edit that follows in the same step. */
   switchTabNow:     (tabKey: string, followedByEdit: boolean) => void
   /** Closes a tab without the unsaved-changes question. */
   performCloseTab:  (tabKey: string) => void
   commitActiveEdit: (kind: string, produceNext: (document: OpenDocument) => OpenDocument, options?: RecordOptions) => void
   openDocument:     (documentId: string) => Promise<void>
   saveAs:           () => void
   leaveBinderView:  () => void
   switchBinder:     ((path: string) => Promise<void>) | null
}

function holdsCopyItself(kept: KeptCopy): boolean {
   return kept.standing.state === 'never-saved' || kept.standing.state === 'gone'
}

function reportUnreadableCopy(kept: KeptCopy): void {
   reportError('recovery.restore', new Error('The recovery copy does not hold a readable document'), {
      surface:       'app',
      documentKind:  kept.copy.kind,
      documentTitle: kept.copy.title,
   })
}

// ####################
// # HOOK             #
// ####################

export function useRecoveryActions(levers: RecoveryLevers): RecoveryControls {
   const { recovery, openDocuments, openDocumentsRef, activeTabKey } = levers
   const activeTab = openDocuments.find(document => document.tabKey === activeTabKey)

   function find(name: string): KeptCopy | undefined {
      return recovery.kept.find(candidate => candidate.name === name)
   }

   /** The open tab of a copy's file, never a tab showing the copy itself. */
   function fileTabOf(kept: KeptCopy): OpenDocument | undefined {
      if (kept.copy.documentId === null) return undefined
      return openDocumentsRef.current.find(document =>
         document.documentId === kept.copy.documentId && recovery.copyTabs[document.tabKey] === undefined)
   }

   /** Puts the copy into the tab of its file as one edit; the copy goes once that save lands. */
   function restoreInto(tab: OpenDocument, kept: KeptCopy): void {
      const edit = restoreEdit(kept.copy)
      if (edit === null) {
         reportUnreadableCopy(kept)
         return
      }
      recovery.watchRestore(
         kept.name,
         { tabKey: tab.tabKey, syncedAtRestore: tab.syncedUpdatedAt, fileContent: tabContent(tab) },
         { name: kept.name, changeCount: copyChangeCount(kept), content: edit.content },
      )
      levers.commitActiveEdit(edit.kind, edit.produce, edit.options)
   }

   function restore(name: string): void {
      const kept = find(name)
      if (kept === undefined || activeTab === undefined) return
      restoreInto(activeTab, kept)
   }

   function showCopy(name: string): void {
      const kept = find(name)
      if (kept === undefined) return
      const shown = openDocumentsRef.current.find(document => recovery.copyTabs[document.tabKey] === name)
      if (shown !== undefined) {
         void levers.activateTab(shown.tabKey)
         return
      }
      const copyTab = tabFromCopy(kept.copy, crypto.randomUUID())
      if (copyTab === null) {
         reportUnreadableCopy(kept)
         return
      }
      recovery.addCopyTab(copyTab.tabKey, name)
      const fileTabKey = fileTabOf(kept)?.tabKey
      levers.setOpenDocuments(documents => {
         const index = documents.findIndex(document => document.tabKey === fileTabKey)
         return index === -1 ? [...documents, copyTab] : [...documents.slice(0, index + 1), copyTab, ...documents.slice(index + 1)]
      })
      void levers.activateTab(copyTab.tabKey)
   }

   function takeCopy(): void {
      if (activeTabKey === null) return
      const name = recovery.copyTabs[activeTabKey]
      const kept = name === undefined ? undefined : find(name)
      if (kept === undefined) return
      const fileTab = fileTabOf(kept)
      if (fileTab === undefined) {
         // The file's tab was closed meanwhile: it opens again, and its bar offers the restore.
         levers.performCloseTab(activeTabKey)
         if (kept.copy.documentId !== null) void levers.openDocument(kept.copy.documentId)
         return
      }
      levers.switchTabNow(fileTab.tabKey, true)
      levers.performCloseTab(activeTabKey)
      restoreInto(fileTab, kept)
   }

   function closeCopy(): void {
      if (activeTabKey === null) return
      const name = recovery.copyTabs[activeTabKey]
      const kept = name === undefined ? undefined : find(name)
      const fileTab = kept === undefined ? undefined : fileTabOf(kept)
      const copyTabKey = activeTabKey
      if (fileTab !== undefined) levers.switchTabNow(fileTab.tabKey, false)
      levers.performCloseTab(copyTabKey)
   }

   /** Deletes a copy; a tab holding it or showing it closes with it. */
   async function discardCopy(name: string): Promise<void> {
      const { reopenedFrom, copyTabs } = recovery
      if (!(await recovery.discard(name))) return
      for (const tab of [...openDocumentsRef.current]) {
         if (reopenedFrom[tab.tabKey] === name || copyTabs[tab.tabKey] === name) levers.performCloseTab(tab.tabKey)
      }
   }

   async function discardAll(): Promise<void> {
      for (const name of recovery.kept.map(candidate => candidate.name)) await discardCopy(name)
   }

   function open(name: string): void {
      const kept = find(name)
      if (kept === undefined) return
      if (kept.standing.state === 'elsewhere') {
         if (kept.copy.binderPath !== null && levers.switchBinder !== null) void levers.switchBinder(kept.copy.binderPath)
         return
      }
      levers.leaveBinderView()
      recovery.resumeOffer(name)
      if (holdsCopyItself(kept)) {
         const reopened = openDocumentsRef.current.find(document => recovery.reopenedFrom[document.tabKey] === name)
         if (reopened !== undefined) {
            void levers.activateTab(reopened.tabKey)
            return
         }
         const tab = tabFromCopy(kept.copy, crypto.randomUUID())
         if (tab === null) {
            reportUnreadableCopy(kept)
            return
         }
         recovery.addReopened(tab.tabKey, name)
         levers.setOpenDocuments(documents => [...documents, tab])
         void levers.activateTab(tab.tabKey)
         return
      }
      const fileTab = fileTabOf(kept)
      if (fileTab !== undefined) void levers.activateTab(fileTab.tabKey)
      else if (kept.copy.documentId !== null) void levers.openDocument(kept.copy.documentId)
   }

   const copyTabTitles = new Map<string, string>()
   for (const [tabKey, name] of Object.entries(recovery.copyTabs)) {
      const kept = find(name)
      if (kept !== undefined) copyTabTitles.set(tabKey, kept.copy.title)
   }

   const switchBinder = levers.switchBinder
   return {
      copyCount:       recovery.kept.length,
      bar:             activeTab === undefined ? null : recoveryBarFor(activeTab, recovery),
      tabMarks:        tabsHoldingCopy(openDocuments, recovery),
      copyTabTitles,
      rows:            copyRows(recovery.kept, levers.knownBinders, levers.ignoreCase),
      windowOpen:      recovery.windowOpen,
      openWindow:      () => recovery.setWindowOpen(true),
      closeWindow:     () => recovery.setWindowOpen(false),
      restore,
      showCopy,
      takeCopy,
      closeCopy,
      askDiscard:      name => recovery.setConfirming(name),
      cancelDiscard:   () => recovery.setConfirming(null),
      discard:         name => { void discardCopy(name) },
      discardAll:      () => { void discardAll() },
      later:           name => recovery.decideLater(name),
      dismissRestored: () => { if (activeTabKey !== null) recovery.dismissRestored(activeTabKey) },
      saveDraft:       levers.saveAs,
      open,
      openBinder:      switchBinder === null ? null : path => { void switchBinder(path) },
   }
}
