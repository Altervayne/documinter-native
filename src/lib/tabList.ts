/*
 * The open-tab list as App changes it, as pure steps: closing a tab, and the set a Binder opens with. The list may
 * be empty: closing the last tab, a Tin replace and a Binder with nothing to open all leave no tab, and the
 * workspace shows its start surface.
 */

// -- Type Imports --
import type { LaunchTabs } from './appSettings'

// #########
// # TYPES #
// #########

interface Tab {
   tabKey: string
}

/** The list after a close, and the tab active after it (null: no tab left). */
export interface TabListAfterClose<T extends Tab> {
   tabs:         T[]
   activeTabKey: string | null
}

export interface LaunchTabInputs<T extends Tab> {
   setting:  LaunchTabs
   /** The tabs of the Binder's stored set, already loaded. Read only when the setting restores them. */
   restored: readonly T[]
   /** The tabs a recovery copy reopens. They open whatever the setting says. */
   reopened: readonly T[]
   /** A launched document is on its way to a tab of its own. */
   launchOpenPending: boolean
   /** Makes the one new document of the "new" setting. */
   newDocument: () => T
}

// ###########
// # CLOSE   #
// ###########

/** Closes `closingTabKey`: an active tab hands over to its right neighbour, else its left. Null when the tab is
 *  not in the list. */
export function closeTabIn<T extends Tab>(tabs: readonly T[], activeTabKey: string | null, closingTabKey: string): TabListAfterClose<T> | null {
   const index = tabs.findIndex(tab => tab.tabKey === closingTabKey)
   if (index === -1) return null
   const remaining = tabs.filter(tab => tab.tabKey !== closingTabKey)
   if (activeTabKey !== closingTabKey) return { tabs: remaining, activeTabKey }
   const neighbour = remaining[index] ?? remaining[index - 1]
   return { tabs: remaining, activeTabKey: neighbour?.tabKey ?? null }
}

// ###########
// # LAUNCH  #
// ###########

/** The tabs a Binder opens with. A recovery copy's tab opens whatever the setting says, so a crash is never
 *  hidden behind "none"; "new" adds its document only when nothing else is about to open. */
export function launchTabSet<T extends Tab>({ setting, restored, reopened, launchOpenPending, newDocument }: LaunchTabInputs<T>): T[] {
   const tabs = [...(setting === 'restore' ? restored : []), ...reopened]
   if (setting === 'new' && tabs.length === 0 && !launchOpenPending) return [newDocument()]
   return tabs
}
