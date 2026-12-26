/*
 * What App does with unsaved work before a Binder switch unmounts it, before the window closes and before an update is
 * installed: the open schema and every tab with a file are saved, and every never-saved tab holding content is kept as
 * a recovery copy of this Binder, offered again when it opens (lib/leaving decides). App stands above the language
 * context, so it hands its strings in.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useRef } from 'react'
import type { RefObject } from 'react'

// -- Library Imports --
import { getCurrentWindow } from '@tauri-apps/api/window'

// -- Context Imports --
import { useNativeBinderControls } from '../contexts/NativeBinderContext'
import { useToast } from '../contexts/ToastContext'

// -- Utils Imports --
import { fillShown, reportError } from '../lib/errors'
import { blurFocusedField } from '../lib/focusedField'
import { createLeaving } from '../lib/leaving'
import { holdsSameContent } from '../lib/openDocument'
import { isTauri } from '../lib/platform'
import { hasUnsavedWork, standingOf } from '../lib/recovery/documentStanding'
import { createLeavingCopies } from '../lib/recovery/leavingCopies'
import { buildRecoveryCopy } from '../lib/recovery/recoveryCopy'
import { mirroredChangeCount } from '../lib/recovery/recoveryMirror'
import { canSaveTab } from '../lib/recovery/recoveryOffer'
import { holdSwitchNotice, tabsKeptOnSwitch } from '../lib/recovery/switchKeptTabs'
import { registerBeforeInstall } from '../lib/updater/beforeInstall'

// -- Type Imports --
import type { OpenDocument } from '../types'
import type { SwitchFlush } from '../contexts/NativeBinderContext'
import type { FirstSaves } from '../lib/firstSaves'
import type { T } from '../lib/i18n'
import type { Held, Leaving, LeavingWork, UnsavedWork } from '../lib/leaving'
import type { RecoveryCopyStore } from '../lib/recovery/recoveryCopy'
import type { SchemaSession } from '../lib/schemaSession'

/** How long the reason a window stays open is shown. */
const HELD_TOAST_MS = 10_000

interface LeavingOptions {
   t:                    T
   openDocumentsRef:     RefObject<OpenDocument[]>
   /** An edit was committed that `openDocumentsRef` does not hold yet. */
   hasUnmirroredEditRef: RefObject<boolean>
   readOnlyTabsRef:      RefObject<ReadonlySet<string>>
   /** The Tin import under way, null when there is none. */
   tinImportRef:         RefObject<Promise<void> | null>
   schemaSession:        SchemaSession
   firstSaves:           FirstSaves
   store:                RecoveryCopyStore | null
   /** The copy each tab was reopened from. */
   reopenedFrom:         Readonly<Record<string, string>>
   /** The recovery copies being deleted, their work being safe. */
   deletionsRef:         RefObject<ReadonlyMap<string, Promise<void>>>
   /** Hands React the edits committed with their render deferred. */
   handOverEdits:        () => void
   untilMirror:          (isReached: () => boolean) => Promise<void>
   saveBeforeLeaving:    (tabKey: string) => Promise<string | null>
}

interface Latest extends LeavingOptions {
   showToast:  ReturnType<typeof useToast>['showToast']
   binderPath: string | null
   binderName: string
}

function isUnsaved(document: OpenDocument): boolean {
   return document.saveStatus === 'dirty' || document.saveStatus === 'saving'
}

/** What cannot be left, for the writer. */
function namesOf(works: readonly UnsavedWork[]): string {
   return works.map(({ title }) => `"${title}"`).join(', ')
}

function logFailure(failure: unknown, tabCount: number): void {
   if (failure !== undefined) reportError('recovery.keep-on-close', failure, { tabCount, trigger: 'manual' }, { kind: 'degraded' })
}

/** Gives a minimized window back, so the reason it stays open is seen. */
async function showWindow(): Promise<void> {
   try {
      const appWindow = getCurrentWindow()
      if (await appWindow.isMinimized()) await appWindow.unminimize()
   } catch {
      // The window stays minimized, and open.
   }
}

/** The unsaved work of App, read through `latestRef` at each step. */
function unsavedWorkOf(latestRef: RefObject<Latest>): LeavingWork {
   const editableTabs = (): OpenDocument[] => latestRef.current.openDocumentsRef.current.filter(document => canSaveTab(document.tabKey, latestRef.current.readOnlyTabsRef.current))
   const tabsWithFile = (): OpenDocument[] => editableTabs().filter(document => document.documentId !== null)
   const findTab = (tabKey: string): OpenDocument | undefined => editableTabs().find(document => document.tabKey === tabKey)
   const tabsToKeep = (which: 'drafts' | 'all'): OpenDocument[] => which === 'drafts'
      ? tabsKeptOnSwitch(latestRef.current.openDocumentsRef.current, latestRef.current.readOnlyTabsRef.current)
      : editableTabs().filter(document => hasUnsavedWork(standingOf({ document, changeCount: mirroredChangeCount(document.tabKey) })))
   const asUnsaved = (document: OpenDocument): UnsavedWork => ({ key: document.tabKey, title: document.meta.title || latestRef.current.t.untitledDoc })
   const unsavedSchema = (): UnsavedWork | null => {
      const { schemaSession, t } = latestRef.current
      const open = schemaSession.getOpen()
      return open === null || schemaSession.isSaved() ? null : { key: open.record.id, title: open.record.name || t.schemaNew }
   }

   const { store } = latestRef.current
   const copies = store === null ? null : createLeavingCopies(store)
   const copyNameOf = (document: OpenDocument): string => latestRef.current.reopenedFrom[document.tabKey] ?? document.tabKey
   // Where the focus was before the fields were left.
   let focused: HTMLElement | null = null

   return {
      settleEdits: async () => {
         const active = document.activeElement
         if (active instanceof HTMLElement && active !== document.body) focused = active
         if (blurFocusedField()) await new Promise(resolve => setTimeout(resolve, 0))
         latestRef.current.handOverEdits()
         // An edit marks its tab unsaved one render after the mirror holds it.
         await latestRef.current.untilMirror(() => !latestRef.current.hasUnmirroredEditRef.current
            && tabsWithFile().every(document => isUnsaved(document) || mirroredChangeCount(document.tabKey) === 0))
      },
      importing:   () => latestRef.current.tinImportRef.current?.catch(() => {}) ?? null,
      saveSchema:  async () => await latestRef.current.schemaSession.flush() ? null : unsavedSchema(),
      startSaving: () => {
         // As written by this pass: a tab shows that it is saved one render later.
         const written = new Map<string, OpenDocument>()
         const isWritten = (document: OpenDocument): boolean => {
            const saved = written.get(document.tabKey)
            return saved !== undefined && holdsSameContent(document, saved)
         }
         return {
            unsavedTabs: async () => {
               const { firstSaves, untilMirror, hasUnmirroredEditRef } = latestRef.current
               await untilMirror(() => !hasUnmirroredEditRef.current)
               for (const { tabKey } of editableTabs().filter(document => document.documentId === null)) {
                  const landing = firstSaves.landing(tabKey)
                  if (landing !== null) await landing
                  if (firstSaves.idOf(tabKey) !== null) await untilMirror(() => findTab(tabKey)?.documentId !== null)
               }
               return tabsWithFile().filter(document => isUnsaved(document) && !isWritten(document)).map(asUnsaved)
            },
            saveTab: async tabKey => {
               const before = findTab(tabKey)
               const savedId = await latestRef.current.saveBeforeLeaving(tabKey)
               // A tab closed meanwhile has nothing left to save.
               if (savedId === null) return findTab(tabKey) === undefined
               if (before !== undefined) written.set(tabKey, before)
               return true
            },
         }
      },
      keepCopies: async (which, onWritten) => {
         if (copies === null) return
         const { binderPath, reopenedFrom } = latestRef.current
         const now = Date.now()
         const writes = await Promise.allSettled(tabsToKeep(which).map(document => {
            const changeCount = mirroredChangeCount(document.tabKey)
            return copies.keep({
               name:     copyNameOf(document),
               isNew:    reopenedFrom[document.tabKey] === undefined,
               contents: () => JSON.stringify(buildRecoveryCopy({ document, changeCount }, now, null, binderPath)),
               document,
            }).then(onWritten)
         }))
         const refused = writes.find(write => write.status === 'rejected')
         if (refused !== undefined) throw refused.reason
      },
      unkept: which => {
         const unkept = copies === null ? [] : tabsToKeep(which).filter(document => !copies.isKept(copyNameOf(document), document)).map(asUnsaved)
         const schema = which === 'all' ? unsavedSchema() : null
         return schema === null ? unkept : [...unkept, schema]
      },
      giveUpCopies:       () => copies?.giveUp(),
      untilCopiesDeleted: () => Promise.allSettled([copies?.untilDeleted(), ...latestRef.current.deletionsRef.current.values()]),
      restoreFocus:       () => {
         const element = focused
         focused = null
         const active = document.activeElement
         if (element === null || !element.isConnected || (active !== null && active !== document.body)) return
         // A dialog that opened meanwhile keeps the keys to itself.
         if (document.querySelector('[aria-modal="true"]') !== null && element.closest('[aria-modal="true"]') === null) return
         element.focus({ preventScroll: true })
      },
      reportHeld: held => {
         const { t, showToast } = latestRef.current
         const say = (text: string): void => { showToast(text, { type: 'warning', duration: HELD_TOAST_MS }) }
         logFailure(held.failure, held.work.length)
         if (held.reason === 'slow') say(t.closeStillSaving)
         if (held.reason === 'unsaved') say(t.closeHeld)
         if (held.reason === 'lost' && held.work.length > 0) say(fillShown(t.closeWouldLose, { names: namesOf(held.work) }))
         if (held.isImporting) say(t.closeStillImporting)
         void showWindow()
      },
   }
}

/** Says why the Binder did not change. */
function reportSwitchHeld(held: Held, { t, showToast }: Latest): void {
   if (held.failure !== undefined) {
      reportError('recovery.keep-on-switch', held.failure, { tabCount: held.work.length, trigger: 'manual' }, { shown: t.switchKeepFailed })
   }
   else {
      const text = held.reason === 'slow' ? t.switchStillSaving : fillShown(t.switchUnsaved, { names: namesOf(held.work) })
      showToast(text, { type: 'warning', duration: HELD_TOAST_MS })
   }
}

function updateHeldText(held: Held, { t }: Latest): string {
   logFailure(held.failure, held.work.length)
   return held.work.length === 0 ? t.updateStillSaving : fillShown(t.updateHeld, { names: namesOf(held.work) })
}

/** Asks `leaving` at each close of the window. Returns the way to stop. */
function holdWindowClose(leaving: Leaving): () => void {
   let isStopped = false
   let stop: (() => void) | null = null
   void getCurrentWindow().onCloseRequested(async event => {
      if (!(await leaving.close())) event.preventDefault()
   }).then(unlisten => {
      if (isStopped) unlisten()
      else stop = unlisten
   })
   return () => {
      isStopped = true
      stop?.()
   }
}

export function useLeaving(options: LeavingOptions): void {
   const nativeBinder = useNativeBinderControls()
   const { showToast } = useToast()
   const latest: Latest = { ...options, showToast, binderPath: nativeBinder?.activePath ?? null, binderName: nativeBinder?.activeName ?? '' }
   const latestRef = useRef(latest)
   useEffect(() => { latestRef.current = latest })

   // Registered once: the host keeps the last flush handed in, whichever render it came from.
   const registerSwitchFlush = useEffectEvent((flush: SwitchFlush) => nativeBinder?.registerSwitchFlush(flush))
   useEffect(() => {
      const leaving = createLeaving(unsavedWorkOf(latestRef))
      const unregister = registerSwitchFlush({
         prepare: async () => {
            const held = await leaving.prepare('switch')
            if (held !== null) {
               reportSwitchHeld(held, latestRef.current)
               return false
            }
            const { openDocumentsRef, readOnlyTabsRef, binderName } = latestRef.current
            const count = tabsKeptOnSwitch(openDocumentsRef.current, readOnlyTabsRef.current).length
            if (count > 0) holdSwitchNotice({ count, binderName })
            return true
         },
         abandon: () => {
            holdSwitchNotice(null)
            leaving.abandon('switch')
         },
      })
      const unregisterInstall = registerBeforeInstall({
         prepare: async () => {
            const held = await leaving.prepare('update')
            return held === null ? null : updateHeldText(held, latestRef.current)
         },
         abandon: () => leaving.abandon('update'),
      })
      const stopListening = isTauri() ? holdWindowClose(leaving) : null
      return () => {
         unregister?.()
         unregisterInstall()
         stopListening?.()
      }
   }, [])
}
