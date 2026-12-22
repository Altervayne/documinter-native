// ###############################################################################################
// # DOCK POLICY                                                                                 #
// #                                                                                             #
// # Pure policy over the structural dock model (lib/dockLayout.ts): where a panel goes the      #
// # first time it applies, and where it returns when the user shows it again. Split from the    #
// # structural transforms so it is testable with no React and no registry coupling (inputs      #
// # injected by useDockState).                                                                  #
// #                                                                                             #
// # Three rules:                                                                                #
// #  - Applicability never edits the layout: a panel that does not apply to the current         #
// #    document keeps its slot and is only hidden at render (lib/dockView.ts).                  #
// #  - First placement: a default-open panel with no place yet docks the first time it applies. #
// #  - Deliberate close: a panel the user closed stays closed until the user shows it again.    #
// ###############################################################################################

// -- Type Imports --
import type { DockLayout, DockSide, PanelId, FloatingPanels, WindowPlacement } from './dockLayout'

// -- Lib Imports --
import {
   addPanel, removePanel, isPanelDocked, locatePanel, toggleGroupCollapsed, groupExists, mergePanelIntoGroup,
   splitPanelToNewGroup, setActiveTab,
} from './dockLayout'

// #########
// # TYPES #
// #########

/**
 * Where a panel the user closed last lived, so showing it again puts it back there.
 *  - `auto: false` the user closed it on purpose; it stays closed until the user shows it again.
 *  - `auto: true`  written only by older builds, which undocked a panel that stopped applying.
 *                  `migrateAutoClosedPanels` docks those back once on load.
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

/** The registry's first-placement defaults, in the shape the policy reads. */
export interface FirstPlacementRules {
   defaultSides:    Record<PanelId, DockSide>
   /** Panels that dock by themselves the first time they apply; the others wait for a reveal. */
   defaultOpen:     ReadonlySet<PanelId>
   /** Panels that first dock above the groups already in their column. */
   defaultAtTop:    ReadonlySet<PanelId>
   /** Panels that first join their host's group as a background tab, when the host is docked. */
   defaultTabHosts: Partial<Record<PanelId, PanelId>>
}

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

/** Where every placed panel is: docked (in `layout`), floating (in `floating`), or closed by the user
 *  (remembered in `hidden`). Every panel is in at most one of the three; a panel in none has never been
 *  placed. Applicability is not part of it: a docked or floating panel that does not apply stays put. */
export interface VisibilityState {
   layout:   DockLayout
   floating: FloatingPanels
   hidden:   ClosedPanels
}

/** A panel is visible when it is docked or floating (and, at render, applicable). */
export function isPanelVisible(layout: DockLayout, floating: FloatingPanels, panelId: PanelId): boolean {
   return isPanelDocked(layout, panelId) || panelId in floating
}

/**
 * Toggles a panel between visible and hidden, remembering enough to restore it exactly. Showing
 * restores it the way it was hidden (floating at its geometry, or docked at its side), or docks it at
 * its default side the first time. All hides are deliberate (auto: false), so first placement leaves
 * them alone until the user shows them again. `defaultAtTop` docks a never-placed panel
 * above the column's groups rather than below them; `defaultTabHost` tabs it in with that panel, in front, instead.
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
   const docked = dockRemembered(layout, panelId, memory, side, nextGroupId, defaultAtTop, defaultTabHost)
   // Asked for by name, a panel that never had a place comes to the front of its host's group.
   const location = memory === undefined ? locatePanel(docked, panelId) : null
   return {
      layout: location === null ? docked : setActiveTab(docked, location.groupId, panelId),
      floating,
      hidden: nextHidden,
   }
}


// #####################
// # FIRST PLACEMENT   #
// #####################

/** Whether a panel already has a place: docked, floating, or closed by the user with where it was. */
export function isPanelPlaced(state: VisibilityState, panelId: PanelId): boolean {
   return isPanelDocked(state.layout, panelId) || panelId in state.floating || panelId in state.hidden
}

/**
 * Docks the applicable default-open panels that have no place yet, following the first-placement
 * defaults (top of the column, or a background tab of a host). This only ever adds: a panel that is
 * placed, inapplicable or closed by the user is left as it is. Returns the same layout object when
 * nothing was placed, so a document switch that places nothing writes nothing.
 */
export function dockNeverPlacedPanels(
   state:       VisibilityState,
   applicable:  readonly PanelId[],
   rules:       FirstPlacementRules,
   nextGroupId: GroupIdFactory,
): DockLayout {
   let layout = state.layout
   for (const panelId of applicable) {
      if (!rules.defaultOpen.has(panelId)) continue
      if (isPanelPlaced({ ...state, layout }, panelId)) continue
      layout = dockRemembered(
         layout, panelId, undefined, rules.defaultSides[panelId], nextGroupId, rules.defaultAtTop.has(panelId), rules.defaultTabHosts[panelId],
      )
   }
   return layout
}

/**
 * Brings back the panels an older build undocked because they stopped applying (the `auto: true`
 * memories), in `order`, each to its remembered group and tab when that group is still there, else to
 * its remembered position, exactly as that build would have restored it. Deliberate closes stay closed.
 * A panel that is already docked or floating only loses its stale memory.
 */
export function migrateAutoClosedPanels(
   state:       VisibilityState,
   order:       readonly PanelId[],
   rules:       FirstPlacementRules,
   nextGroupId: GroupIdFactory,
): VisibilityState {
   let { layout, floating } = state
   const hidden: ClosedPanels = { ...state.hidden }
   for (const panelId of order) {
      const memory = hidden[panelId]
      if (memory === undefined || !memory.auto) continue
      delete hidden[panelId]
      if (isPanelDocked(layout, panelId) || panelId in floating) continue
      if (memory.placement) {
         floating = { ...floating, [panelId]: memory.placement }
         continue
      }
      layout = dockRemembered(layout, panelId, memory, memory.side, nextGroupId, rules.defaultAtTop.has(panelId), rules.defaultTabHosts[panelId])
   }
   return { layout, floating, hidden }
}
