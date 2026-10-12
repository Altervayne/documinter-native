/**
 * NativeBinderContext, the bridge from the native host down to components inside <App/>.
 *
 * The Binder lifecycle (switch / open / create) lives in NativeBinderHost, ABOVE App. The Header
 * Binder-switcher lives inside HeaderMenuBar, BELOW it. Rather than thread callbacks through App, the
 * host publishes the controls here and the switcher reads them. The value is null on the web (App is
 * mounted without this provider) and before a Binder opens, so a consumer renders nothing off native.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
import { createContext, useContext, type ReactNode } from 'react'
import type { KnownBinder } from '../lib/native/binderRegistry'
import type { BinderFlowError } from '../lib/native/binderFlowError'

/** Something to act on from the OS file association, set by the host once a Binder is mounted, consumed by
 *  App: a `.mint` document already inside the open Binder (by root + absolute path), a loose `.mint`
 *  outside any Binder (opened as a scratch tab), a `.tin` bundle to import into the open Binder (the merge
 *  / replace dialog, targeting the root), or a `.mintplate` template to import into the open Binder's
 *  templates. */
export type PendingLaunchOpen =
   | { kind: 'binder-doc'; binderRoot: string; filePath: string }
   | { kind: 'loose';      filePath: string }
   | { kind: 'tin';        filePath: string }
   | { kind: 'template';   filePath: string }

/** What a Binder switch asks of App before it unmounts it. */
export interface SwitchFlush {
   /** Saves the active document and keeps every never-saved tab as a recovery copy of this Binder. False
    *  cancels the switch (the failure was already reported). */
   prepare(): Promise<boolean>
   /** The switch failed after `prepare`: undoes what it wrote, and App carries on as before. */
   abandon(): void
}

/** What the Binder list reads and does, on Welcome (no Binder open) and inside the app. The host owns every write
 *  to the known list; these only ask it. */
export interface BinderListControls {
   /** The open Binder's absolute path (its id), or null on Welcome. */
   activePath:   string | null
   /** Every remembered Binder, most-recent first (includes the active one). */
   known:        KnownBinder[]
   /** The known Binders whose folder is gone from the disk: kept in the list, offered to Locate. */
   missingPaths: readonly string[]
   /** A flow is in flight (a pick / open / create); the list disables its actions. */
   busy:         boolean
   /** The last flow error, shown by whichever list started it. A picked folder that holds no Binder is refused
    *  before anything opens. */
   error:        BinderFlowError | null
   switchBinder(path: string): Promise<void>
   /** Picks a folder that already holds a Binder and opens it. */
   openBinder(): Promise<void>
   /** Creates the Binder in a new folder named after it, inside `parentDir`. */
   createBinder(name: string, parentDir: string): Promise<void>
   deleteBinder(path: string): Promise<void>
   /** Renames the Binder as the app shows it; its folder keeps its name. An empty name changes nothing. */
   renameBinder(path: string, name: string): void
   /** Drops a Binder from the list; its folder stays on disk. */
   removeBinder(path: string): void
   /** Picks the folder a missing Binder moved to and points everything kept for it there. */
   locateBinder(path: string): Promise<void>
   /** Checks which known folders are gone and recounts the open Binder's documents. */
   refreshBinders(): void
}

export interface NativeBinderControls extends BinderListControls {
   activePath: string
   activeName: string
   /** App hands in what a switch asks of it before it unmounts; every switch awaits `prepare` first.
    *  Returns the unregister. */
   registerSwitchFlush(flush: SwitchFlush): () => void
   /** A launched `.mint` waiting to open in this Binder, or null. App opens it then calls consume. */
   pendingLaunchOpen: PendingLaunchOpen | null
   consumeLaunchOpen(): void
}

const NativeBinderContext = createContext<NativeBinderControls | null>(null)

export function NativeBinderProvider({ value, children }: { value: NativeBinderControls; children: ReactNode }) {
   return <NativeBinderContext.Provider value={value}>{children}</NativeBinderContext.Provider>
}

/** The native Binder controls, or null off native (web) / before a Binder is open. */
export function useNativeBinderControls(): NativeBinderControls | null {
   return useContext(NativeBinderContext)
}
