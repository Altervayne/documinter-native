// ###############################################################################################
// # DOCK VIEW                                                                                   #
// #                                                                                             #
// # What the docks show for the current document, projected from the saved layout. The saved    #
// # layout keeps every panel in its slot whatever the document; a panel that does not apply is  #
// # only left out here. A group with no shown panel is left out but keeps its slot and weight   #
// # in the layout, and a column with no shown group is left out but keeps its width, so the     #
// # panels come back exactly where they were once they apply again.                             #
// ###############################################################################################

// -- Type Imports --
import type { DockColumn, DockGroup, DockLayout, FloatingPanels, PanelId } from './dockLayout'

// #########
// # TYPES                                                                                       #
// #########

/** One group as shown: its shown tabs and the tab in front, with the saved group beside them. */
export interface DockGroupView {
   group:       DockGroup
   /** The group's saved position in its column, for the transforms that take a column index. */
   index:       number
   /** The shown tabs, in saved order. Never empty. */
   panels:      PanelId[]
   /** The saved front tab when it is shown, else the first shown tab. The saved one is not rewritten. */
   activePanel: PanelId
}

export interface DockColumnView {
   column: DockColumn
   /** The shown groups, in saved order. Never empty. */
   groups: DockGroupView[]
}

export interface DockView {
   left:  DockColumnView | null
   right: DockColumnView | null
}

// ##############
// # PROJECTION #
// ##############

function columnView(column: DockColumn | null, isShown: (panelId: PanelId) => boolean): DockColumnView | null {
   if (column === null) return null
   const groups: DockGroupView[] = []
   column.groups.forEach((group, index) => {
      const panels = group.panels.filter(isShown)
      if (panels.length === 0) return
      const activePanel = panels.includes(group.activePanel) ? group.activePanel : panels[0]
      groups.push({ group, index, panels, activePanel })
   })
   return groups.length === 0 ? null : { column, groups }
}

export function dockView(layout: DockLayout, isShown: (panelId: PanelId) => boolean): DockView {
   return { left: columnView(layout.left, isShown), right: columnView(layout.right, isShown) }
}

/** The floating windows to show; the others keep their geometry for when they apply again. */
export function shownFloatingPanels(floating: FloatingPanels, isShown: (panelId: PanelId) => boolean): FloatingPanels {
   return Object.fromEntries(Object.entries(floating).filter(([panelId]) => isShown(panelId as PanelId))) as FloatingPanels
}

/** Every shown group of both docks, left first, for the config menu's merge targets. */
export function shownGroups(view: DockView): DockGroupView[] {
   return [...(view.left?.groups ?? []), ...(view.right?.groups ?? [])]
}
