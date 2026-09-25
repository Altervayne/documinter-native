// ###############################################################################################
// # DOCK POLICY                                                                                 #
// #                                                                                             #
// # Pure policy over the structural dock model (lib/dockLayout.ts): which panels are docked now,#
// # and where a panel returns when it comes back. Split from the structural transforms so it is #
// # testable with no React and no registry coupling (inputs injected by useDockState).          #
// #                                                                                             #
// # Two rules:                                                                                  #
// #  - Applicability: a panel not applicable to the current document (e.g. Pages in an infinite #
// #    doc) is force-undocked and remembered, then auto-restored when it applies again.         #
// #  - Deliberate close: a panel the user closed by hand stays closed until reopened, over      #
// #    auto-restore.                                                                            #
// ###############################################################################################

// -- Type Imports --
import type { DockLayout, DockSide, PanelId, FloatingPanels, WindowPlacement } from './dockLayout'

// -- Lib Imports --
import {
   addPanel, removePanel, isPanelDocked, locatePanel, dockedPanels, toggleGroupCollapsed, groupExists, mergePanelIntoGroup,
   splitPanelToNewGroup, setActiveTab,
} from './dockLayout'

// #########
// # TYPES #
// #########

/**
 * Why a panel is currently not docked, and where it last lived.
 *  - `auto: true`  the system undocked it because it stopped being applicable; restore it when it
 *                  applies again.
 *  - `auto: false` the user closed it on purpose; leave it closed until the user reopens it.
 */
export interface PanelMemory {
   side: DockSide
   auto: boolean
   /** Present only when the panel was floating when hidden: showing it restores it floating at this
    *  geometry rather than docking it. */
   placement?: WindowPlacement
   /** The group was collapsed when the panel was undocked; restore that on re-dock so a panel that
    *  cycles out and back returns collapsed, not expanded. */
   collapsed?: boolean
   /** The group the panel was tabbed into, so it rejoins that exact group instead of a new standalone
    *  one. The group may be gone by restore time (dropped if the panel was alone in it), which falls
    *  back to a fresh group. */
   groupId?: string
   /** The tab position within `groupId`. Only meaningful alongside `groupId`; clamped on restore since
    *  the group's tab count may have shifted while the panel was gone. */
   tabIndex?: number
   /** The group's position in its column. A panel alone in its group takes the group with it, so this is
    *  where the fresh group goes back (clamped), instead of the bottom of the column. */
   groupIndex?: number
   /** The panel was a background tab when the system undocked it, so it rejoins its group without taking
    *  the front from the tab the user is looking at. */
   background?: boolean
}

export type ClosedPanels = Partial<Record<PanelId, PanelMemory>>

/** A monotonic source of fresh group ids. Injected so the policy stays pure and deterministic in
 *  tests (pass a counter); the hook passes a real unique-id generator. */
export type GroupIdFactory = () => string

// ####################
// # INTERNAL HELPERS #
// ####################

function activePanelOf(layout: DockLayout, groupId: string): PanelId | null {
   for (const column of [layout.left, layout.right]) {
      const group = column?.groups.find(candidate => candidate.id === groupId)
      if (group) return group.activePanel
   }
   return null
}

/** Tabs a panel into a group without changing which tab the group shows. */
function mergeAsBackgroundTab(layout: DockLayout, panelId: PanelId, groupId: string, tabIndex: number): DockLayout {
   const front  = activePanelOf(layout, groupId)
   const merged = mergePanelIntoGroup(layout, panelId, groupId, tabIndex)
   return front === null ? merged : setActiveTab(merged, groupId, front)
}

/**
 * Docks a panel back at `side`, rejoining the group it was tabbed into when it still exists, else a
 * fresh standalone group at its remembered position (the top of the column for a first-time panel that
 * docks on top, the bottom otherwise). A panel with a docked `tabHost` joins the host's group as a
 * background tab instead, when it is placed for the first time or its remembered group is gone. Capturing `groupId` on the way out is always safe: a panel alone in
 * its group takes the group with it, so `groupExists` is false here and this falls back to the new-group
 * path. The remembered `collapsed` state is restored only on that new-group path; a group we merge into
 * already owns its collapsed state, so toggling it here would fight the user's current setting.
 */
function dockRemembered(
   layout:      DockLayout,
   panelId:     PanelId,
   memory:      PanelMemory | undefined,
   side:        DockSide,
   nextGroupId: GroupIdFactory,
   atTop:       boolean,
   tabHost:     PanelId | undefined,
): DockLayout {
   if (memory?.groupId && groupExists(layout, memory.groupId)) {
      const tabIndex = memory.tabIndex ?? Infinity
      return memory.background
         ? mergeAsBackgroundTab(layout, panelId, memory.groupId, tabIndex)
         : mergePanelIntoGroup(layout, panelId, memory.groupId, tabIndex)
   }
   // A panel whose remembered group is gone (its host left with it and came back first) rejoins its host too.
   const host = tabHost !== undefined ? locatePanel(layout, tabHost) : null
   if (host !== null) return mergeAsBackgroundTab(layout, panelId, host.groupId, Infinity)
   const newId = nextGroupId()
   const groupIndex = memory === undefined ? (atTop ? 0 : undefined) : memory.groupIndex
   let next = groupIndex === undefined
      ? addPanel(layout, panelId, side, newId)
      : splitPanelToNewGroup(layout, panelId, side, groupIndex, newId)
   if (memory?.collapsed) next = toggleGroupCollapsed(next, newId)
   return next
}

// #############################
// # VISIBILITY (show / hide)  #
// #############################

/** The full visibility state of the side panels: docked (in `layout`), floating (in `floating`), or
 *  hidden (remembered in `hidden`). Every panel is in at most one of the three. */
export interface VisibilityState {
   layout:   DockLayout
   floating: FloatingPanels
   hidden:   ClosedPanels
}

/** A panel is visible when it is docked or floating. */
export function isPanelVisible(layout: DockLayout, floating: FloatingPanels, panelId: PanelId): boolean {
   return isPanelDocked(layout, panelId) || panelId in floating
}

/**
 * Toggles a panel between visible and hidden, remembering enough to restore it exactly. Showing
 * restores it the way it was hidden (floating at its geometry, or docked at its side), or docks it at
 * its default side the first time. All hides are deliberate (auto: false), so the applicability
 * reconcile leaves them alone until the user shows them again. `defaultAtTop` docks a never-placed panel
 * above the column's groups rather than below them; `defaultTabHost` tabs it in with that panel instead.
 */
export function togglePanelVisibility(
   state:          VisibilityState,
   panelId:        PanelId,
   defaultSide:    DockSide,
   nextGroupId:    GroupIdFactory,
   defaultAtTop:   boolean = false,
   defaultTabHost: PanelId | undefined = undefined,
): VisibilityState {
   const { layout, floating, hidden } = state

   if (panelId in floating) {
      const placement = floating[panelId]!
      const nextFloating = { ...floating }
      delete nextFloating[panelId]
      return { layout, floating: nextFloating, hidden: { ...hidden, [panelId]: { side: defaultSide, auto: false, placement } } }
   }

   if (isPanelDocked(layout, panelId)) {
      const location = locatePanel(layout, panelId)!
      const memory: PanelMemory = {
         side: location.side, auto: false, groupId: location.groupId, tabIndex: location.tabIndex, groupIndex: location.groupIndex,
      }
      return { layout: removePanel(layout, panelId), floating, hidden: { ...hidden, [panelId]: memory } }
   }

   const memory = hidden[panelId]
   const nextHidden = { ...hidden }
   delete nextHidden[panelId]
   if (memory?.placement) {
      return { layout, floating: { ...floating, [panelId]: memory.placement }, hidden: nextHidden }
   }
   const side = memory?.side ?? defaultSide
   return {
      layout: dockRemembered(layout, panelId, memory, side, nextGroupId, defaultAtTop, defaultTabHost),
      floating,
      hidden: nextHidden,
   }
}

// #####################
// # RECONCILE (apply) #
// #####################

/**
 * Brings the layout in line with what is applicable to the current document:
 *  1. A docked panel that is no longer applicable is undocked and remembered (auto).
 *  2. An applicable panel that is not docked is auto-restored (if auto-undocked), left closed (if the
 *     user closed it), or first-time docked to its default side (default-open panels only); a
 *     default-closed panel never placed stays hidden until revealed. A first-time panel in
 *     `defaultAtTop` docks above the column's groups; one in `defaultTabHosts` tabs in with its host.
 * Deliberate closes are never overridden. Returns the reconciled layout + updated memory map.
 */
export function reconcileDock(
   layout:          DockLayout,
   closed:          ClosedPanels,
   applicable:      PanelId[],
   defaultSides:    Record<PanelId, DockSide>,
   defaultOpen:     Set<PanelId>,
   nextGroupId:     GroupIdFactory,
   defaultAtTop:    ReadonlySet<PanelId> = new Set(),
   defaultTabHosts: Partial<Record<PanelId, PanelId>> = {},
): { layout: DockLayout; closed: ClosedPanels } {
   let nextLayout = layout
   const nextClosed: ClosedPanels = { ...closed }

   // ===== 1. Undock panels that are docked but no longer applicable =====
   for (const panelId of dockedPanels(layout)) {
      if (applicable.includes(panelId)) continue
      const location = locatePanel(nextLayout, panelId)
      if (!location) continue
      // Remember the collapsed state and group / tab so re-docking rejoins that group, not a new one.
      const group = nextLayout[location.side]?.groups[location.groupIndex]
      nextClosed[panelId] = {
         side: location.side,
         auto: true,
         groupId: location.groupId,
         tabIndex: location.tabIndex,
         groupIndex: location.groupIndex,
         ...(group?.collapsed ? { collapsed: true } : {}),
         ...(group !== undefined && group.activePanel !== panelId ? { background: true } : {}),
      }
      nextLayout = removePanel(nextLayout, panelId)
   }

   // ===== 2. Restore or first-time-dock applicable panels that are not docked =====
   for (const panelId of applicable) {
      if (isPanelDocked(nextLayout, panelId)) {
         delete nextClosed[panelId]   // it is shown, so drop any stale memory
         continue
      }
      const memory = nextClosed[panelId]
      if (memory && !memory.auto) continue   // user closed it deliberately, respect that

      // A default-closed panel with no memory has never been placed: it waits for a deliberate reveal.
      // A panel with an AUTO memory still restores below, regardless of defaultOpen.
      if (!memory && !defaultOpen.has(panelId)) continue

      const side = memory?.side ?? defaultSides[panelId]
      nextLayout = dockRemembered(nextLayout, panelId, memory, side, nextGroupId, defaultAtTop.has(panelId), defaultTabHosts[panelId])
      delete nextClosed[panelId]
   }

   return { layout: nextLayout, closed: nextClosed }
}

// #####################
// # FLOATING WINDOWS  #
// #####################

/**
 * Closes any floating panel no longer applicable to the current document, remembering it as
 * auto-closed so the dock reconcile can bring it back later. Floating position is not preserved across
 * an applicability cycle; the panel returns docked instead. Applicable floating panels are untouched.
 */
export function reconcileFloating(
   floating:     FloatingPanels,
   closed:       ClosedPanels,
   applicable:   PanelId[],
   defaultSides: Record<PanelId, DockSide>,
): { floating: FloatingPanels; closed: ClosedPanels } {
   const nextFloating: FloatingPanels = { ...floating }
   const nextClosed: ClosedPanels     = { ...closed }

   for (const panelId of Object.keys(floating) as PanelId[]) {
      if (applicable.includes(panelId)) continue
      delete nextFloating[panelId]
      nextClosed[panelId] = { side: defaultSides[panelId], auto: true }
   }

   return { floating: nextFloating, closed: nextClosed }
}
