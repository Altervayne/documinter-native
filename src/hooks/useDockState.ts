// -- React Imports --
import { useEffect, useState } from 'react'

// -- Lib Imports --
import {
   createDefaultDockLayout,
   addPanel as addPanelTransform,
   removePanel as removePanelTransform,
   movePanelToSide as movePanelToSideTransform,
   movePanelAdjacentToGroup as movePanelAdjacentToGroupTransform,
   mergePanelIntoGroup as mergePanelIntoGroupTransform,
   splitPanelToNewGroup as splitPanelToNewGroupTransform,
   setActiveTab as setActiveTabTransform,
   reorderTabInGroup as reorderTabInGroupTransform,
   toggleGroupCollapsed as toggleGroupCollapsedTransform,
   toggleColumnCollapsed as toggleColumnCollapsedTransform,
   setColumnWidth as setColumnWidthTransform,
   setGroupFlex as setGroupFlexTransform,
   type DockLayout,
   type DockSide,
   type PanelId,
   type FloatingPanels,
   type WindowPlacement,
} from '../lib/dockLayout'
import { togglePanelVisibility as togglePanelVisibilityPure, dockNeverPlacedPanels, isPanelVisible, type ClosedPanels } from '../lib/dockPolicy'
import { dockView, shownFloatingPanels, type DockView } from '../lib/dockView'
import { normalizeDockStorage } from '../lib/dockStorage'
import {
   ALL_PANEL_IDS, applicablePanels, DEFAULT_PANEL_SIDES, DEFAULT_PANEL_TAB_HOSTS, PANEL_PLACEMENT_RULES, PANELS_DEFAULT_AT_TOP, type PanelContext,
} from '../lib/panelRegistry'

// ##################
// # STORAGE SCHEMA #
// ##################

interface DockStorage {
   activeLayout: DockLayout
   /** Panels the user closed, with where they last lived. */
   closedPanels: ClosedPanels
   /** Panels currently floating as windows, with their geometry. */
   floatingPanels: FloatingPanels
}

// Default geometry for a freshly popped-out window, cascaded so several do not stack exactly.
const DEFAULT_WINDOW_SIZE = { width: 320, height: 440 }

function defaultWindowPlacement(existingCount: number): WindowPlacement {
   const offset = existingCount * 28
   const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280
   return {
      top:    88 + offset,
      left:   Math.max(48, Math.round(viewportWidth / 2 - DEFAULT_WINDOW_SIZE.width / 2)) + offset,
      width:  DEFAULT_WINDOW_SIZE.width,
      height: DEFAULT_WINDOW_SIZE.height,
   }
}

const STORAGE_KEY = 'documinter-dock-panels'
// The 2.0 key, read once to seed the first load and never written: 2.0 draws a blank window over a stored panel it does
// not know, so an app rolled back to it must find its own layout there.
const VERSION_2_KEY = 'documinter-dock-layout'

// Legacy keys from the pre-dock single Structure panel, read once to migrate the first load.
const LEGACY_OPEN_KEY = 'documinter-panel-open'
const LEGACY_DOCK_KEY = 'documinter-panel-dock'

/** A group id unique across sessions. Stored ids persist, so a reset-prone counter is avoided. */
function newGroupId(): string {
   if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `group-${crypto.randomUUID()}`
   }
   return `group-${Math.random().toString(36).slice(2)}`
}

/** First-load layout from the old Structure panel's stored open + side, so an existing user's dock
 *  starts where their single panel was. */
function migrateFromLegacy(): DockStorage {
   const open = localStorage.getItem(LEGACY_OPEN_KEY) !== 'false'
   const side = localStorage.getItem(LEGACY_DOCK_KEY) === 'right' ? 'right' : 'left'

   let layout = createDefaultDockLayout(newGroupId())               // Structure on the left
   if (side === 'right') layout = movePanelToSideTransform(layout, 'structure', 'right', newGroupId())
   if (!open) layout = toggleColumnCollapsedTransform(layout, side) // the old collapsed rail

   return { activeLayout: layout, closedPanels: {}, floatingPanels: {} }
}

/** The stored dock through the normalization boundary; the legacy single-panel state when there is
 *  none or it is unreadable. */
function loadStorage(): DockStorage {
   try {
      const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(VERSION_2_KEY)
      // Only the sides and hosts of the rules matter here; which panels open by default is read at placement.
      const normalized = raw === null ? null : normalizeDockStorage(JSON.parse(raw), ALL_PANEL_IDS, PANEL_PLACEMENT_RULES.typst, newGroupId)
      if (normalized !== null) {
         return { activeLayout: normalized.layout, closedPanels: normalized.hidden, floatingPanels: normalized.floating }
      }
   } catch {
      // Malformed or unreadable storage: fall through to the legacy migration below.
   }
   try {
      return migrateFromLegacy()
   } catch {
      // A legacy layout that cannot be migrated starts from the default dock.
      return { activeLayout: createDefaultDockLayout(newGroupId()), closedPanels: {}, floatingPanels: {} }
   }
}

function saveStorage(storage: DockStorage): void {
   try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(storage))
   } catch {
      // Storage unavailable or full: the dock keeps working for this session.
   }
}

// ########
// # HOOK #
// ########

export interface DockStateResult {
   /** The saved layout, every placed panel in its slot whatever the document. */
   layout: DockLayout
   /** Panels currently floating as windows, with their geometry, applicable or not. */
   floatingPanels: FloatingPanels
   /** What the docks show for the current document: the saved layout without the inapplicable panels. */
   view: DockView
   /** The floating windows to show for the current document. */
   shownFloatingPanels: FloatingPanels
   /** Show or hide a panel, remembering how it was shown (docked-where or floating-at-geometry) so a
    *  later show restores it exactly. Drives the View-menu panel toggles and the panel close controls.
    *  A no-op for a panel that does not apply to the current document. */
   togglePanelVisibility: (panelId: PanelId) => void
   /** Show a panel if it is hidden; never hides an already-visible one (safe for a reveal-only menu entry).
    *  A no-op for a panel that does not apply to the current document. */
   revealPanel:           (panelId: PanelId) => void
   /** Pop a panel out of the dock into a floating window. */
   floatPanel:            (panelId: PanelId) => void
   /** Return a floating panel to the dock (its remembered or default side). */
   dockPanel:             (panelId: PanelId) => void
   /** The side `dockPanel` returns a panel to. */
   dockSideOf:            (panelId: PanelId) => DockSide
   /** Persist a floating window's moved / resized geometry. */
   setFloatingPlacement:  (panelId: PanelId, placement: WindowPlacement) => void
   movePanelToSide:       (panelId: PanelId, side: DockSide) => void
   movePanelAdjacentToGroup: (panelId: PanelId, targetGroupId: string, position: 'before' | 'after') => void
   mergePanelIntoGroup:   (panelId: PanelId, targetGroupId: string, tabIndex: number) => void
   splitPanelToNewGroup:  (panelId: PanelId, side: DockSide, columnIndex: number) => void
   setActiveTab:          (groupId: string, panelId: PanelId) => void
   reorderTabInGroup:     (groupId: string, fromIndex: number, toIndex: number) => void
   toggleGroupCollapsed:  (groupId: string) => void
   toggleColumnCollapsed: (side: DockSide) => void
   setColumnWidth:        (side: DockSide, width: number) => void
   setGroupFlex:          (groupId: string, flex: number) => void
}

/**
 * Owns the side-panel dock: loads it through the normalization boundary, saves every change at once,
 * generates group ids, and docks a default-open panel the first time it applies. The saved layout is
 * one for every document: switching documents only changes which panels are shown (the view), never
 * the layout, so hidden panels come back where they were. The pure work lives in lib/dockLayout,
 * lib/dockPolicy and lib/dockView; this hook is the thin React shell around them.
 */
export function useDockState(context: PanelContext): DockStateResult {
   const [storage, setStorage] = useState<DockStorage>(loadStorage)

   useEffect(() => {
      saveStorage(storage)
   }, [storage])

   const applicable    = applicablePanels(context)
   const applicableKey = applicable.join(',')
   const documentKind  = context.documentKind

   // First placement whenever the applicable set changes (it differs between the kinds, so a kind switch counts),
   // adjusted during render so a newly applicable panel is docked before the first paint. It only adds panels that
   // have no place yet and leaves the state as it is when there is none, so a document switch never rewrites the
   // saved layout.
   const [placedForKey, setPlacedForKey] = useState<string | null>(null)
   if (placedForKey !== applicableKey) {
      setPlacedForKey(applicableKey)
      const layout = dockNeverPlacedPanels(
         { layout: storage.activeLayout, floating: storage.floatingPanels, hidden: storage.closedPanels },
         applicable, PANEL_PLACEMENT_RULES[documentKind], newGroupId,
      )
      if (layout !== storage.activeLayout) setStorage({ ...storage, activeLayout: layout })
   }
   // Read from the key, so the view and the commands below keep their identity while the applicable set does,
   // however often the caller builds its context anew.
   const isShown = (panelId: PanelId): boolean => applicableKey.split(',').includes(panelId)

   function updateLayout(transform: (layout: DockLayout) => DockLayout): void {
      setStorage(current => ({ ...current, activeLayout: transform(current.activeLayout) }))
   }

   // Land a panel in the dock: apply the transform AND clear any floating entry, so a panel dragged from
   // a window into the dock can't stay both floating and docked. Harmless for a normal tab drag.
   function relocateIntoDock(panelId: PanelId, transform: (layout: DockLayout) => DockLayout): void {
      setStorage(current => {
         const floating = { ...current.floatingPanels }
         delete floating[panelId]
         return { ...current, activeLayout: transform(current.activeLayout), floatingPanels: floating }
      })
   }

   return {
      layout: storage.activeLayout,
      floatingPanels: storage.floatingPanels,
      view: dockView(storage.activeLayout, isShown),
      shownFloatingPanels: shownFloatingPanels(storage.floatingPanels, isShown),

      togglePanelVisibility: panelId => setStorage(current => {
         if (!isShown(panelId)) return current
         const result = togglePanelVisibilityPure(
            { layout: current.activeLayout, floating: current.floatingPanels, hidden: current.closedPanels },
            panelId, DEFAULT_PANEL_SIDES[panelId], newGroupId, PANELS_DEFAULT_AT_TOP.has(panelId), DEFAULT_PANEL_TAB_HOSTS[panelId],
         )
         return { activeLayout: result.layout, floatingPanels: result.floating, closedPanels: result.hidden }
      }),

      revealPanel: panelId => setStorage(current => {
         // Only act when hidden; reuse the toggle's show path, which restores how it was last hidden
         // (floating at its geometry, or docked at its side) or first-time docks to the default side.
         if (!isShown(panelId) || isPanelVisible(current.activeLayout, current.floatingPanels, panelId)) return current
         const result = togglePanelVisibilityPure(
            { layout: current.activeLayout, floating: current.floatingPanels, hidden: current.closedPanels },
            panelId, DEFAULT_PANEL_SIDES[panelId], newGroupId, PANELS_DEFAULT_AT_TOP.has(panelId), DEFAULT_PANEL_TAB_HOSTS[panelId],
         )
         return { activeLayout: result.layout, floatingPanels: result.floating, closedPanels: result.hidden }
      }),

      floatPanel: panelId => setStorage(current => {
         const nextClosed = { ...current.closedPanels }
         delete nextClosed[panelId]
         // Prefer a remembered floating geometry (current or last-hidden), else a cascaded default.
         const placement = current.floatingPanels[panelId]
            ?? current.closedPanels[panelId]?.placement
            ?? defaultWindowPlacement(Object.keys(current.floatingPanels).length)
         return {
            activeLayout:   removePanelTransform(current.activeLayout, panelId),
            closedPanels:   nextClosed,
            floatingPanels: { ...current.floatingPanels, [panelId]: placement },
         }
      }),

      dockSideOf: panelId => storage.closedPanels[panelId]?.side ?? DEFAULT_PANEL_SIDES[panelId],

      dockPanel: panelId => setStorage(current => {
         const side = current.closedPanels[panelId]?.side ?? DEFAULT_PANEL_SIDES[panelId]
         const nextClosed = { ...current.closedPanels }
         delete nextClosed[panelId]
         const nextFloating = { ...current.floatingPanels }
         delete nextFloating[panelId]
         return {
            activeLayout:   addPanelTransform(current.activeLayout, panelId, side, newGroupId()),
            closedPanels:   nextClosed,
            floatingPanels: nextFloating,
         }
      }),

      setFloatingPlacement: (panelId, placement) => setStorage(current => {
         if (!(panelId in current.floatingPanels)) return current
         return { ...current, floatingPanels: { ...current.floatingPanels, [panelId]: placement } }
      }),

      movePanelToSide:      (panelId, side)                 => relocateIntoDock(panelId, layout => movePanelToSideTransform(layout, panelId, side, newGroupId())),
      movePanelAdjacentToGroup: (panelId, targetGroupId, position) => relocateIntoDock(panelId, layout => movePanelAdjacentToGroupTransform(layout, panelId, targetGroupId, position, newGroupId())),
      splitPanelToNewGroup: (panelId, side, columnIndex)    => relocateIntoDock(panelId, layout => splitPanelToNewGroupTransform(layout, panelId, side, columnIndex, newGroupId())),
      mergePanelIntoGroup:  (panelId, targetGroupId, index) => relocateIntoDock(panelId, layout => mergePanelIntoGroupTransform(layout, panelId, targetGroupId, index)),
      setActiveTab:         (groupId, panelId)              => updateLayout(layout => setActiveTabTransform(layout, groupId, panelId)),
      reorderTabInGroup:    (groupId, fromIndex, toIndex)   => updateLayout(layout => reorderTabInGroupTransform(layout, groupId, fromIndex, toIndex)),
      toggleGroupCollapsed: groupId                         => updateLayout(layout => toggleGroupCollapsedTransform(layout, groupId)),
      toggleColumnCollapsed: side                           => updateLayout(layout => toggleColumnCollapsedTransform(layout, side)),
      setColumnWidth:       (side, width)                  => updateLayout(layout => setColumnWidthTransform(layout, side, width)),
      setGroupFlex:         (groupId, flex)                => updateLayout(layout => setGroupFlexTransform(layout, groupId, flex)),
   }
}
