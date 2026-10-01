// ###############################################################################################
// # DOCK STORAGE                                                                                #
// #                                                                                             #
// # The one boundary a stored dock goes through on load. It rebuilds the layout, the floating   #
// # windows and the closed-panel memories from whatever the storage holds, keeping every valid  #
// # piece and dropping the rest: unknown panel ids, a panel stored twice, empty groups, bad     #
// # numbers. It then docks back, once, the panels an older build undocked because they stopped  #
// # applying, so a layout saved before panels stayed in place arrives whole.                    #
// ###############################################################################################

// -- Type Imports --
import type { DockColumn, DockGroup, DockLayout, DockSide, FloatingPanels, PanelId, WindowPlacement } from './dockLayout'
import type { ClosedPanels, FirstPlacementRules, GroupIdFactory, PanelMemory, VisibilityState } from './dockPolicy'

// -- Lib Imports --
import { DEFAULT_COLUMN_WIDTH, MAX_COLUMN_WIDTH, MIN_COLUMN_WIDTH } from './dockLayout'
import { migrateAutoClosedPanels } from './dockPolicy'

// ####################
// # INTERNAL HELPERS #
// ####################

function isObject(value: unknown): value is Record<string, unknown> {
   return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
   return typeof value === 'number' && Number.isFinite(value)
}

function isSide(value: unknown): value is DockSide {
   return value === 'left' || value === 'right'
}

/** Reads the panel ids a stored list names, in order, keeping only known ids not claimed elsewhere. */
function claimPanels(value: unknown, known: ReadonlySet<string>, claimed: Set<string>): PanelId[] {
   if (!Array.isArray(value)) return []
   const panels: PanelId[] = []
   for (const candidate of value) {
      if (typeof candidate !== 'string' || !known.has(candidate) || claimed.has(candidate)) continue
      claimed.add(candidate)
      panels.push(candidate as PanelId)
   }
   return panels
}

function readGroup(value: unknown, known: ReadonlySet<string>, claimed: Set<string>, usedIds: Set<string>, nextGroupId: GroupIdFactory): DockGroup | null {
   if (!isObject(value)) return null
   const panels = claimPanels(value.panels, known, claimed)
   if (panels.length === 0) return null
   const storedId = typeof value.id === 'string' && value.id !== '' && !usedIds.has(value.id) ? value.id : null
   const id = storedId ?? nextGroupId()
   usedIds.add(id)
   const activePanel = panels.includes(value.activePanel as PanelId) ? value.activePanel as PanelId : panels[0]
   const flex = isFiniteNumber(value.flex) && value.flex > 0 ? value.flex : 1
   return { id, panels, activePanel, flex, ...(value.collapsed === true ? { collapsed: true } : {}) }
}

function readColumn(value: unknown, known: ReadonlySet<string>, claimed: Set<string>, usedIds: Set<string>, nextGroupId: GroupIdFactory): DockColumn | null {
   if (!isObject(value) || !Array.isArray(value.groups)) return null
   const groups: DockGroup[] = []
   for (const candidate of value.groups) {
      const group = readGroup(candidate, known, claimed, usedIds, nextGroupId)
      if (group !== null) groups.push(group)
   }
   if (groups.length === 0) return null
   const width = isFiniteNumber(value.width) ? Math.max(MIN_COLUMN_WIDTH, Math.min(value.width, MAX_COLUMN_WIDTH)) : DEFAULT_COLUMN_WIDTH
   return { width, groups, ...(value.collapsed === true ? { collapsed: true } : {}) }
}

function readPlacement(value: unknown): WindowPlacement | null {
   if (!isObject(value)) return null
   const { top, left, width, height } = value
   if (!isFiniteNumber(top) || !isFiniteNumber(left) || !isFiniteNumber(width) || !isFiniteNumber(height)) return null
   if (width <= 0 || height <= 0) return null
   return { top, left, width, height }
}

function readMemory(value: unknown, defaultSide: DockSide): PanelMemory | null {
   if (!isObject(value)) return null
   const memory: PanelMemory = { side: isSide(value.side) ? value.side : defaultSide, auto: value.auto === true }
   const placement = readPlacement(value.placement)
   if (placement !== null) memory.placement = placement
   if (value.collapsed === true) memory.collapsed = true
   if (typeof value.groupId === 'string') memory.groupId = value.groupId
   if (isFiniteNumber(value.tabIndex) && value.tabIndex >= 0) memory.tabIndex = Math.floor(value.tabIndex)
   if (isFiniteNumber(value.groupIndex) && value.groupIndex >= 0) memory.groupIndex = Math.floor(value.groupIndex)
   if (value.background === true) memory.background = true
   return memory
}

// #############
// # NORMALIZE #
// #############

/**
 * A stored dock (`activeLayout`, `floatingPanels`, `closedPanels`, as saved) rebuilt into a valid
 * visibility state, or null when there is nothing usable to rebuild from. A panel lives in one place
 * only: the layout wins over a floating window, which wins over a closed memory. `order` is the panel
 * catalog order: it defines the known ids and the order older auto-undocked panels are docked back in.
 */
export function normalizeDockStorage(
   raw:         unknown,
   order:       readonly PanelId[],
   rules:       FirstPlacementRules,
   nextGroupId: GroupIdFactory,
): VisibilityState | null {
   if (!isObject(raw) || !isObject(raw.activeLayout)) return null
   const known   = new Set<string>(order)
   const claimed = new Set<string>()
   const usedIds = new Set<string>()

   const layout: DockLayout = {
      left:  readColumn(raw.activeLayout.left, known, claimed, usedIds, nextGroupId),
      right: readColumn(raw.activeLayout.right, known, claimed, usedIds, nextGroupId),
   }

   const floating: FloatingPanels = {}
   if (isObject(raw.floatingPanels)) {
      for (const [panelId, value] of Object.entries(raw.floatingPanels)) {
         if (!known.has(panelId) || claimed.has(panelId)) continue
         const placement = readPlacement(value)
         if (placement === null) continue
         claimed.add(panelId)
         floating[panelId as PanelId] = placement
      }
   }

   const hidden: ClosedPanels = {}
   if (isObject(raw.closedPanels)) {
      for (const [panelId, value] of Object.entries(raw.closedPanels)) {
         if (!known.has(panelId) || claimed.has(panelId)) continue
         const memory = readMemory(value, rules.defaultSides[panelId as PanelId])
         if (memory === null) continue
         hidden[panelId as PanelId] = memory
      }
   }

   return migrateAutoClosedPanels({ layout, floating, hidden }, order, rules, nextGroupId)
}
