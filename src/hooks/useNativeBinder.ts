/*
 * The native Binder lifecycle, owned by the host above App: which Binder is open, the create / open / switch /
 * delete flows, launch-restore and the OS-launched file, and every write to the known-Binders list (rename,
 * remove, locate, the document count). Errors surface as state, never thrown, so a failed pick never dead-ends
 * the Welcome screen.
 *
 * A Binder whose folder is gone stays in the list, marked missing, until it is located or removed: a launch that
 * finds it gone and a folder deleted while open both keep the entry.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Tauri Imports --
import { invoke } from '@tauri-apps/api/core'
import { exists } from '@tauri-apps/plugin-fs'
import { join, sep } from '@tauri-apps/api/path'

// -- Utils Imports --
import { createFilesystemBackend } from '../lib/filesystem/filesystemBackend'
import { isSameBinderPath } from '../lib/filesystem/binderPaths'
import { slugify } from '../lib/text'
import {
   readBinderRegistry, writeBinderRegistry,
   rememberBinder, setActivePath, forgetBinder, renameKnownBinder, recordDocumentCount,
   type KnownBinder,
} from '../lib/native/binderRegistry'
import { takePendingLaunchFile, onLaunchFile, resolveBinderRoot } from '../lib/native/launchFile'
import { restoreBinder } from '../lib/native/binderRestore'
import { findMissingBinders, holdsBinder, type BinderPresenceSteps, type BinderProbeSteps } from '../lib/native/binderPresence'
import { relocateBinder } from '../lib/native/binderRelocate'
import { pickFolder } from '../lib/native/pickFolder'
import { readBinderLaunch } from '../lib/appSettings'
import { dropRestoredTabs } from '../lib/recovery/restoredTabs'
import { binderPathsIgnoreCase, nativeRecoveryStore } from '../lib/recovery/nativeRecoveryCopies'
import { reportError, type ErrorOperation } from '../lib/errors'

// -- Type Imports --
import type { BinderBackend } from '../lib/binderBackend'
import type { BinderFlowError } from '../lib/native/binderFlowError'
import type { PendingLaunchOpen, SwitchFlush } from '../contexts/NativeBinderContext'

// #########
// # TYPES #
// #########

export type BinderPhase = 'loading' | 'welcome' | 'open'

/** The last Binder did not reopen at launch, though its folder is there: the real message and the Binder to
 *  try again. A folder that is gone is not a notice: its row says so. */
export interface RestoreFailedNotice {
   path:    string
   message: string
}

export interface NativeBinder {
   phase:        BinderPhase
   backend:      BinderBackend | null
   activePath:   string | null
   known:        KnownBinder[]
   missingPaths: string[]
   notice:       RestoreFailedNotice | null
   error:        BinderFlowError | null
   busy:         boolean
   pendingLaunchOpen: PendingLaunchOpen | null
   /** A launched `.tin` / `.mintplate` waiting for a Binder to import into (the Welcome screen prompts),
    *  or null when nothing is waiting. */
   pendingImportKind: 'tin' | 'template' | null
   createBinder(name: string, parentDir: string): Promise<void>
   openBinder(): Promise<void>
   switchBinder(path: string): Promise<void>
   deleteBinder(path: string): Promise<void>
   renameBinder(path: string, name: string): void
   removeBinder(path: string): void
   locateBinder(path: string): Promise<void>
   refreshBinders(): void
   registerSwitchFlush(flush: SwitchFlush): () => void
   consumeLaunchOpen(): void
   /** Drop a pending launched import without acting on it (the user chose to ignore the file). */
   dismissPendingImport(): void
}

// ###########
// # HELPERS #
// ###########

const PRESENCE_STEPS: BinderPresenceSteps = {
   grant:  path => invoke<void>('allow_binder_directory', { path }),
   exists: path => exists(path),
}

function probeSteps(): BinderProbeSteps {
   return { resolveRoot: resolveBinderRoot, separator: sep(), ignoreCase: binderPathsIgnoreCase() }
}

/** Logs a failed Binder flow and returns what the list that started it shows (no toast reaches Welcome). */
function binderFailure(operation: ErrorOperation, failure: unknown): BinderFlowError {
   return { kind: 'failed', message: reportError(operation, failure, { surface: 'welcome' }).message }
}

/** Closes a Binder's backend. A failure to close is logged and changes nothing for the writer. */
function disposeQuietly(backend: BinderBackend): void {
   backend.dispose().catch(error => reportError('binder.dispose', error, {}, { kind: 'degraded' }))
}

function withPath(paths: string[], path: string): string[] {
   return paths.includes(path) ? paths : [...paths, path]
}

function withoutPaths(paths: string[], ...removed: string[]): string[] {
   return paths.filter(path => !removed.includes(path))
}

/** The fresh list, or the current one when they hold the same paths: an unchanged check re-renders nothing. */
function settledPaths(current: string[], fresh: string[]): string[] {
   return current.length === fresh.length && current.every((path, index) => path === fresh[index]) ? current : fresh
}

/** Counts the open Binder's documents into its entry. Resolves to the new list when the count changed, else null.
 *  A failed count is logged and keeps the last one. */
async function recountDocuments(backend: BinderBackend, path: string): Promise<KnownBinder[] | null> {
   try {
      const count = (await backend.listDocuments()).length
      const registry = readBinderRegistry()
      const updated = recordDocumentCount(registry, path, count)
      if (updated === registry) return null
      writeBinderRegistry(updated)
      return updated.known
   } catch (failure) {
      reportError('binder.list-documents', failure, { surface: 'binder' }, { kind: 'degraded' })
      return null
   }
}

// ########
// # HOOK #
// ########

export function useNativeBinder(): NativeBinder {
   const [phase, setPhase]                 = useState<BinderPhase>('loading')
   const [backend, setBackend]             = useState<BinderBackend | null>(null)
   const [activePath, setActivePathState]  = useState<string | null>(null)
   const [known, setKnown]                 = useState<KnownBinder[]>(() => readBinderRegistry().known)
   const [missingPaths, setMissingPaths]   = useState<string[]>([])
   const [notice, setNotice]               = useState<RestoreFailedNotice | null>(null)
   const [error, setError]                 = useState<BinderFlowError | null>(null)
   const [busy, setBusy]                   = useState(false)
   const [pendingLaunchOpen, setPendingLaunchOpen] = useState<PendingLaunchOpen | null>(null)
   // A launched `.tin` / `.mintplate` held until a Binder is active to import into: published as a pending
   // open by the effect below once activePath is set (whether from launch-restore, create, or open).
   const [pendingImport, setPendingImport] = useState<{ kind: 'tin' | 'template'; filePath: string } | null>(null)

   // Re-open the last-active Binder on launch, unless the launch setting asks for the list. A folder gone from the
   // disk falls back to Welcome, no longer the active one and marked missing in the list; any other failure keeps
   // it active and says what failed, with a retry. StrictMode double-invokes this in dev, so a backend opened by a
   // torn-down run is disposed in cleanup.
   useEffect(() => {
      let cancelled = false
      let openedBackend: BinderBackend | null = null

      void (async () => {
         const registry = readBinderRegistry()
         const path = registry.activePath
         if (path === null || readBinderLaunch() === 'list') {
            if (!cancelled) setPhase('welcome')
            return
         }
         const outcome = await restoreBinder(path, { ...PRESENCE_STEPS, open: target => createFilesystemBackend(target) })
         if (outcome.kind === 'opened') {
            openedBackend = outcome.backend
            if (cancelled) return
            setBackend(outcome.backend)
            setActivePathState(path)
            setPhase('open')
            return
         }
         if (outcome.kind === 'missing') {
            const cleared = setActivePath(registry, null)
            writeBinderRegistry(cleared)
            if (cancelled) return
            setKnown(cleared.known)
            setMissingPaths(current => withPath(current, path))
            setPhase('welcome')
            return
         }
         const message = reportError('binder.restore', outcome.error, { surface: 'welcome', trigger: 'startup' }).message
         if (cancelled) return
         setNotice({ path, message })
         setPhase('welcome')
      })()

      return () => {
         cancelled = true
         if (openedBackend) disposeQuietly(openedBackend)
      }
   }, [])

   // Adopt a freshly opened backend, then dispose the one it replaces. The new backend is always opened
   // BEFORE this runs, so a failed open leaves the current Binder working. The activePath change remounts
   // App and clears its tabs.
   const finishOpen = (nextBackend: BinderBackend, path: string, name?: string): void => {
      const previous = backend
      const updated = rememberBinder(readBinderRegistry(), { path, name })
      writeBinderRegistry(updated)
      setKnown(updated.known)
      setMissingPaths(current => withoutPaths(current, path))
      setBackend(nextBackend)
      setActivePathState(path)
      setNotice(null)
      setError(null)
      setPhase('open')
      if (previous && previous !== nextBackend) disposeQuietly(previous)
   }

   // Latest values for the captured effects and the async flows, which must see the current active Binder, its
   // backend and the current openBinderAtPath (all change across renders).
   const activePathRef = useRef(activePath)
   activePathRef.current = activePath
   const backendRef = useRef(backend)
   backendRef.current = backend

   // Re-opening the active Binder would load a pool under its own key, then dispose the old backend and
   // close that key: never re-open it, the switch is a no-op.
   const isActiveBinder = (path: string): boolean =>
      activePathRef.current !== null && isSameBinderPath(path, activePathRef.current, binderPathsIgnoreCase())

   // App registers what a switch asks of it: a switch unmounts App, which would drop an edit still in the
   // autosave debounce and every never-saved tab. A failure there (already reported by App) cancels the
   // switch; a switch that fails after it hands App back what it wrote.
   const switchFlushRef = useRef<SwitchFlush | null>(null)
   const abandonSwitch = (): void => { switchFlushRef.current?.abandon() }
   const registerSwitchFlush = (flush: SwitchFlush): (() => void) => {
      switchFlushRef.current = flush
      return () => { if (switchFlushRef.current === flush) switchFlushRef.current = null }
   }

   const countDocuments = async (): Promise<void> => {
      const current = backendRef.current
      const path = activePathRef.current
      if (current === null || path === null) return
      const updated = await recountDocuments(current, path)
      if (updated !== null) setKnown(updated)
   }

   // Before another Binder replaces the open one: App saves and keeps what it must, then the Binder's count is
   // taken while its backend is still open. False cancels the switch.
   const prepareToLeave = async (): Promise<boolean> => {
      if (switchFlushRef.current !== null && !(await switchFlushRef.current.prepare())) return false
      await countDocuments()
      return true
   }

   const createBinder = async (name: string, parentDir: string): Promise<void> => {
      setBusy(true)
      setError(null)
      let prepared = false
      try {
         const target = await join(parentDir, slugify(name))
         if (isActiveBinder(target)) return
         if (!(await prepareToLeave())) return
         prepared = true
         // Rust creates the folder (its std::fs is not gated by the fs scope) then grants it, so we never
         // hit the scoped mkdir on a path not yet in scope.
         await invoke('create_binder_directory', { path: target })
         const nextBackend = await createFilesystemBackend(target)
         finishOpen(nextBackend, target, name)
      } catch (failure) {
         if (prepared) abandonSwitch()
         setError(binderFailure('binder.create', failure))
      } finally {
         setBusy(false)
      }
   }

   // Only a folder that already holds a Binder opens: any other folder is refused before anything is written.
   const openBinder = async (): Promise<void> => {
      setBusy(true)
      setError(null)
      let prepared = false
      try {
         const picked = await pickFolder()
         if (picked === null || isActiveBinder(picked)) return
         if (!(await holdsBinder(picked, probeSteps()))) {
            setError({ kind: 'not-a-binder' })
            return
         }
         if (!(await prepareToLeave())) return
         prepared = true
         await invoke('allow_binder_directory', { path: picked })
         const nextBackend = await createFilesystemBackend(picked)
         finishOpen(nextBackend, picked)
      } catch (failure) {
         if (prepared) abandonSwitch()
         setError(binderFailure('binder.open', failure))
      } finally {
         setBusy(false)
      }
   }

   // Grant + open a Binder at a known path (a recent pick, or a launched `.mint`'s resolved root). The
   // grant is idempotent, so a persisted-scope path re-grants harmlessly; a launched Binder never opened
   // before still gets its scope. Returns whether it opened, for the launch flow.
   const openBinderAtPath = async (path: string): Promise<boolean> => {
      setBusy(true)
      setError(null)
      let prepared = false
      try {
         if (isActiveBinder(path)) return true
         if (!(await prepareToLeave())) return false
         prepared = true
         await invoke('allow_binder_directory', { path })
         const nextBackend = await createFilesystemBackend(path)
         finishOpen(nextBackend, path)
         return true
      } catch (failure) {
         if (prepared) abandonSwitch()
         setError(binderFailure('binder.switch', failure))
         return false
      } finally {
         setBusy(false)
      }
   }

   const openBinderAtPathRef = useRef(openBinderAtPath)
   openBinderAtPathRef.current = openBinderAtPath

   // A known Binder whose folder is gone is marked missing instead of failing to open.
   const switchBinder = async (path: string): Promise<void> => {
      if ((await findMissingBinders([path], PRESENCE_STEPS)).length > 0) {
         setMissingPaths(current => withPath(current, path))
         return
      }
      await openBinderAtPath(path)
   }

   // The open Binder's folder vanished from the disk (deleted or moved in a file manager): close it, keep its entry
   // marked missing, and fall back to Welcome. Reads refs so the watcher (a captured effect) sees the live state.
   const leaveVanishedBinder = (path: string): void => {
      if (activePathRef.current !== path) return
      const updated = setActivePath(readBinderRegistry(), null)
      writeBinderRegistry(updated)
      setKnown(updated.known)
      setMissingPaths(current => withPath(current, path))
      const previous = backendRef.current
      setBackend(null)
      setActivePathState(null)
      setNotice(null)
      setPhase('welcome')
      if (previous) void previous.dispose().catch(() => { /* the folder is already gone; nothing to close cleanly */ })
   }
   const leaveVanishedBinderRef = useRef(leaveVanishedBinder)
   leaveVanishedBinderRef.current = leaveVanishedBinder

   // Delete a Binder folder from disk (the name-typed confirmation happens in the UI). The ACTIVE Binder
   // holds its index.sqlite + folder watch open, which LOCKS the folder against deletion, so we first drop
   // to Welcome (App stops touching it) and dispose the backend to release those handles, THEN delete. A
   // non-active Binder has no open handles and deletes directly. The registry entry and the kept tabs are
   // forgotten only on a successful delete, so a blocked / failed delete leaves the Binder recoverable in the list.
   const deleteBinder = async (path: string): Promise<void> => {
      setBusy(true)
      setError(null)
      try {
         if (activePathRef.current === path) {
            const previous = backendRef.current
            setBackend(null)
            setActivePathState(null)
            setNotice(null)
            setPhase('welcome')
            if (previous) await previous.dispose()
         }
         await invoke('delete_binder_directory', { path })
         const updated = forgetBinder(readBinderRegistry(), path)
         writeBinderRegistry(updated)
         dropRestoredTabs(path, binderPathsIgnoreCase())
         setKnown(updated.known)
         setMissingPaths(current => withoutPaths(current, path))
      } catch (failure) {
         setError(binderFailure('binder.delete', failure))
      } finally {
         setBusy(false)
      }
   }

   const renameBinder = (path: string, name: string): void => {
      const registry = readBinderRegistry()
      const updated = renameKnownBinder(registry, path, name)
      if (updated === registry) return
      writeBinderRegistry(updated)
      setKnown(updated.known)
   }

   // The open Binder stays listed: removing it would leave the app on a Binder the list no longer knows.
   const removeBinder = (path: string): void => {
      if (activePathRef.current === path) return
      const updated = forgetBinder(readBinderRegistry(), path)
      writeBinderRegistry(updated)
      setKnown(updated.known)
      setMissingPaths(current => withoutPaths(current, path))
   }

   // The writer points a missing Binder at the folder it moved to. Only a folder holding a Binder is taken; the
   // entry, the kept tabs and the recovery copies all move to the new path.
   const locateBinder = async (path: string): Promise<void> => {
      setBusy(true)
      setError(null)
      try {
         const picked = await pickFolder()
         if (picked === null) return
         if (!(await holdsBinder(picked, probeSteps()))) {
            setError({ kind: 'not-a-binder' })
            return
         }
         await invoke('allow_binder_directory', { path: picked })
         if (picked !== path) {
            const outcome = await relocateBinder(path, picked, { store: nativeRecoveryStore, ignoreCase: binderPathsIgnoreCase() })
            setKnown(outcome.registry.known)
            if (outcome.copiesFailure !== null) {
               reportError('binder.locate', outcome.copiesFailure, { surface: 'welcome' }, { kind: 'degraded' })
            }
         }
         setMissingPaths(current => withoutPaths(current, path, picked))
      } catch (failure) {
         setError(binderFailure('binder.locate', failure))
      } finally {
         setBusy(false)
      }
   }

   const refreshBinders = (): void => {
      const paths = readBinderRegistry().known.map(entry => entry.path)
      void findMissingBinders(paths, PRESENCE_STEPS).then(missing => setMissingPaths(current => settledPaths(current, missing)))
      void countDocuments()
   }

   // Which listed folders are gone, checked whenever Welcome shows the list or the list changes.
   const knownPaths = known.map(entry => entry.path).join('\n')
   useEffect(() => {
      if (phase !== 'welcome') return
      let cancelled = false
      const paths = knownPaths === '' ? [] : knownPaths.split('\n')
      void findMissingBinders(paths, PRESENCE_STEPS).then(missing => {
         if (!cancelled) setMissingPaths(current => settledPaths(current, missing))
      })
      return () => { cancelled = true }
   }, [phase, knownPaths])

   // The open Binder's document count, kept on its entry for the list: taken when it opens and on every external
   // change. Its own saves are counted when it is left and whenever the list is refreshed.
   useEffect(() => {
      if (backend === null || activePath === null) return
      let cancelled = false
      const recount = (): void => {
         void recountDocuments(backend, activePath).then(updated => { if (!cancelled && updated !== null) setKnown(updated) })
      }
      recount()
      const unsubscribe = backend.subscribe(recount)
      return () => {
         cancelled = true
         unsubscribe()
      }
   }, [backend, activePath])

   // Notice when the active Binder's folder vanishes from disk. Checks on window focus (the "deleted in Explorer,
   // alt-tab back" flow) plus a slow interval backstop, so a gone folder never lingers or crashes a later access.
   useEffect(() => {
      if (activePath === null) return
      let cancelled = false
      const check = async (): Promise<void> => {
         try {
            if (!(await exists(activePath)) && !cancelled) leaveVanishedBinderRef.current(activePath)
         } catch { /* a transient stat error is not proof the folder is gone; ignore */ }
      }
      const onFocus = (): void => { void check() }
      window.addEventListener('focus', onFocus)
      const interval = window.setInterval(() => { void check() }, 5000)
      return () => {
         cancelled = true
         window.removeEventListener('focus', onFocus)
         clearInterval(interval)
      }
   }, [activePath])

   // Open the OS-launched file. A `.tin` / `.mintplate` is held (pendingImport) until a Binder is active,
   // then imported. A `.mint` resolves its Binder, adopts it when it differs from the active one (remounting
   // App), then publishes the pending open App consumes; a loose `.mint` (no Binder) publishes a loose open
   // against whatever Binder is active, or waits on the Welcome screen until one opens. The cold-start drain
   // is intentionally unguarded so StrictMode's remount does not discard it (the second run drains null);
   // the live event listener is torn down on unmount.
   useEffect(() => {
      let active = true

      const handleLaunchPath = async (filePath: string): Promise<void> => {
         const lower = filePath.toLowerCase()
         if (lower.endsWith('.tin'))       { setPendingImport({ kind: 'tin',      filePath }); return }
         if (lower.endsWith('.mintplate')) { setPendingImport({ kind: 'template', filePath }); return }
         const root = await resolveBinderRoot(filePath)
         if (root !== null) {
            if (root !== activePathRef.current) {
               const opened = await openBinderAtPathRef.current(root)
               if (!opened) return
            }
            setPendingLaunchOpen({ kind: 'binder-doc', binderRoot: root, filePath })
         } else {
            setPendingLaunchOpen({ kind: 'loose', filePath })
         }
      }

      // A launched file that cannot be followed is logged; the file stays where it is.
      const followLaunch = async (filePath: string | null): Promise<void> => {
         try {
            if (filePath !== null) await handleLaunchPath(filePath)
         } catch (error) {
            reportError('launch.open', error, { trigger: 'launch' })
         }
      }

      void (async () => {
         try {
            await followLaunch(await takePendingLaunchFile())
         } catch (error) {
            reportError('launch.open', error, { trigger: 'launch' })
         }
      })()

      const unsubscribe = onLaunchFile(filePath => { if (active) void followLaunch(filePath) })
      return () => { active = false; unsubscribe() }
   }, [])

   // Once a Binder is active (from launch-restore, create, or open), hand a waiting `.tin` / `.mintplate`
   // down to App as a pending import. Held separately from the launch effect so it fires no matter how the
   // Binder opened, and so a cold-start Binder restore does not race the launch drain.
   useEffect(() => {
      if (activePath !== null && pendingImport !== null) {
         setPendingLaunchOpen({ kind: pendingImport.kind, filePath: pendingImport.filePath })
         setPendingImport(null)
      }
   }, [activePath, pendingImport])

   const consumeLaunchOpen   = (): void => setPendingLaunchOpen(null)
   const dismissPendingImport = (): void => setPendingImport(null)

   return {
      phase, backend, activePath, known, missingPaths, notice, error, busy, pendingLaunchOpen,
      pendingImportKind: pendingImport?.kind ?? null,
      createBinder, openBinder, switchBinder, deleteBinder, renameBinder, removeBinder, locateBinder, refreshBinders,
      registerSwitchFlush, consumeLaunchOpen, dismissPendingImport,
   }
}
