import { describe, it, expect } from 'vitest'

import { createDefaultDockLayout, isPanelDocked, locatePanel, addPanel, mergePanelIntoGroup, type DockLayout, type DockGroup, type PanelId, type DockSide } from './dockLayout'
import {
   togglePanelVisibility, isPanelVisible, isPanelPlaced, dockNeverPlacedPanels, migrateAutoClosedPanels, type ClosedPanels, type FirstPlacementRules,
} from './dockPolicy'

// A deterministic id factory for tests: group-0, group-1, ...
function makeIdFactory() {
   let count = 0
   return () => `group-${count++}`
}

const DEFAULT_SIDES: Record<PanelId, DockSide> = {
   structure: 'left', pages: 'right', anchors: 'left', pagesetup: 'right', presentation: 'right', documentnav: 'right', templates: 'right',
   blocks: 'left', block: 'right', outline: 'left', data: 'left', conditionals: 'left', styles: 'right',
}

// The panels that auto-dock the first time they apply. Structure / Pages / Anchors are default-open; the
// settings-editor panels (pagesetup / presentation / documentnav / templates) are default-closed, so they
// are absent.
const DEFAULT_OPEN = new Set<PanelId>(['structure', 'pages', 'anchors'])

const RULES: FirstPlacementRules = { defaultSides: DEFAULT_SIDES, defaultOpen: DEFAULT_OPEN, defaultAtTop: new Set(), defaultTabHosts: {} }

function base(): DockLayout {
   return createDefaultDockLayout('group-structure')
}

describe('togglePanelVisibility', () => {
   const placement = { top: 90, left: 120, width: 320, height: 440 }

   it('hides a docked panel, remembering its side and group', () => {
      const result = togglePanelVisibility({ layout: base(), floating: {}, hidden: {} }, 'structure', 'left', makeIdFactory())
      expect(isPanelDocked(result.layout, 'structure')).toBe(false)
      expect(result.hidden.structure).toEqual({ side: 'left', auto: false, groupId: 'group-structure', tabIndex: 0, groupIndex: 0 })
   })

   it('shows a hidden docked panel back to its remembered side', () => {
      const hidden: ClosedPanels = { pages: { side: 'right', auto: false } }
      const result = togglePanelVisibility({ layout: base(), floating: {}, hidden }, 'pages', 'right', makeIdFactory())
      expect(locatePanel(result.layout, 'pages')?.side).toBe('right')
      expect(result.hidden.pages).toBeUndefined()
   })

   it('hides a floating panel, remembering its placement so it comes back floating', () => {
      const result = togglePanelVisibility({ layout: base(), floating: { pages: placement }, hidden: {} }, 'pages', 'right', makeIdFactory())
      expect(result.floating.pages).toBeUndefined()
      expect(result.hidden.pages).toEqual({ side: 'right', auto: false, placement })
   })

   it('shows a panel hidden while floating back as a floating window at its geometry', () => {
      const hidden: ClosedPanels = { pages: { side: 'right', auto: false, placement } }
      const result = togglePanelVisibility({ layout: base(), floating: {}, hidden }, 'pages', 'right', makeIdFactory())
      expect(result.floating.pages).toEqual(placement)
      expect(isPanelDocked(result.layout, 'pages')).toBe(false)
      expect(result.hidden.pages).toBeUndefined()
   })

   it('shows a never-seen panel on its default side', () => {
      const result = togglePanelVisibility({ layout: base(), floating: {}, hidden: {} }, 'pages', 'right', makeIdFactory())
      expect(locatePanel(result.layout, 'pages')?.side).toBe('right')
   })

   it('hiding then showing a panel tabbed with a sibling rejoins the same group', () => {
      const idFactory = makeIdFactory()
      // Pages tabbed into Document nav's group; Document nav is the sibling that keeps the group alive.
      let layout = addPanel(base(), 'documentnav', 'right', 'group-nav')
      layout = mergePanelIntoGroup(layout, 'pages', 'group-nav', 1)

      const hiddenState = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'pages', 'right', idFactory)
      expect(isPanelDocked(hiddenState.layout, 'pages')).toBe(false)
      expect(locatePanel(hiddenState.layout, 'documentnav')?.groupId).toBe('group-nav')   // sibling untouched

      const shownState = togglePanelVisibility(hiddenState, 'pages', 'right', idFactory)
      expect(locatePanel(shownState.layout, 'pages')?.groupId).toBe('group-nav')
      expect(locatePanel(shownState.layout, 'documentnav')?.groupId).toBe('group-nav')
   })
})

describe('isPanelVisible', () => {
   it('is true when docked or floating, false when neither', () => {
      expect(isPanelVisible(base(), {}, 'structure')).toBe(true)
      expect(isPanelVisible(base(), {}, 'pages')).toBe(false)
      expect(isPanelVisible(base(), { pages: { top: 0, left: 0, width: 1, height: 1 } }, 'pages')).toBe(true)
   })
})

describe('dockNeverPlacedPanels', () => {
   it('first-time-docks an applicable panel to its default side', () => {
      // Pages becomes applicable (paged mode); it has never been placed
      const layout = dockNeverPlacedPanels({ layout: base(), floating: {}, hidden: {} }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(locatePanel(layout, 'pages')?.side).toBe('right')
      expect(isPanelDocked(layout, 'structure')).toBe(true)
   })

   it('does not auto-dock a default-closed panel that has never been placed, but does dock a default-open one', () => {
      const layout = dockNeverPlacedPanels({ layout: base(), floating: {}, hidden: {} }, ['structure', 'anchors', 'pagesetup'], RULES, makeIdFactory())
      expect(isPanelDocked(layout, 'pagesetup')).toBe(false)
      expect(isPanelDocked(layout, 'anchors')).toBe(true)
   })

   it('leaves a deliberately-closed panel closed even while applicable', () => {
      const hidden: ClosedPanels = { pages: { side: 'right', auto: false } }
      const layout = dockNeverPlacedPanels({ layout: base(), floating: {}, hidden }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(isPanelDocked(layout, 'pages')).toBe(false)
   })

   it('does not dock a panel that is floating', () => {
      const floating = { pages: { top: 0, left: 0, width: 300, height: 300 } }
      const layout = dockNeverPlacedPanels({ layout: base(), floating, hidden: {} }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(isPanelDocked(layout, 'pages')).toBe(false)
   })

   it('never removes a panel that stopped applying, and returns the same layout when nothing is placed', () => {
      const paged = dockNeverPlacedPanels({ layout: base(), floating: {}, hidden: {} }, ['structure', 'pages'], RULES, makeIdFactory())
      const infinite = dockNeverPlacedPanels({ layout: paged, floating: {}, hidden: {} }, ['structure'], RULES, makeIdFactory())
      expect(infinite).toBe(paged)
      expect(isPanelDocked(infinite, 'pages')).toBe(true)
      const pagedAgain = dockNeverPlacedPanels({ layout: infinite, floating: {}, hidden: {} }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(pagedAgain).toBe(paged)
   })

   it('keeps a collapsed group, its weight and its tabs through any number of applicability cycles', () => {
      let layout: DockLayout = addPanel(base(), 'documentnav', 'right', 'group-nav')
      layout = mergePanelIntoGroup(layout, 'pages', 'group-nav', 0)
      layout = { ...layout, right: { ...layout.right!, groups: layout.right!.groups.map(group => ({ ...group, collapsed: true, flex: 0.3 })) } }
      const saved = JSON.stringify(layout)
      let current = layout
      for (let cycle = 0; cycle < 5; cycle++) {
         current = dockNeverPlacedPanels({ layout: current, floating: {}, hidden: {} }, ['structure'], RULES, makeIdFactory())
         current = dockNeverPlacedPanels({ layout: current, floating: {}, hidden: {} }, ['structure', 'pages', 'documentnav'], RULES, makeIdFactory())
      }
      expect(JSON.stringify(current)).toBe(saved)
   })

   it('round-trips: user hides Pages in paged mode, and it stays hidden across a format switch', () => {
      const idFactory = makeIdFactory()
      const layout = dockNeverPlacedPanels({ layout: base(), floating: {}, hidden: {} }, ['structure', 'pages'], RULES, idFactory)
      const hiddenState = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'pages', 'right', idFactory)
      let current = dockNeverPlacedPanels(hiddenState, ['structure'], RULES, idFactory)
      current = dockNeverPlacedPanels({ ...hiddenState, layout: current }, ['structure', 'pages'], RULES, idFactory)
      expect(isPanelDocked(current, 'pages')).toBe(false)
      expect(isPanelPlaced({ ...hiddenState, layout: current }, 'pages')).toBe(true)
   })
})

describe('migrateAutoClosedPanels', () => {
   const groupOf = (layout: DockLayout, panelId: PanelId): DockGroup | undefined => {
      const location = locatePanel(layout, panelId)
      return location ? layout[location.side]?.groups[location.groupIndex] : undefined
   }

   it('rejoins a panel the old reconciler undocked into its remembered group, tab and background state', () => {
      // Stored by an older build: Pages was the background second tab of Document nav's group.
      const layout = addPanel(base(), 'documentnav', 'right', 'group-nav')
      const hidden: ClosedPanels = { pages: { side: 'right', auto: true, groupId: 'group-nav', tabIndex: 1, groupIndex: 0, background: true } }
      const migrated = migrateAutoClosedPanels({ layout, floating: {}, hidden }, ['structure', 'pages', 'documentnav'], RULES, makeIdFactory())
      expect(groupOf(migrated.layout, 'pages')?.panels).toEqual(['documentnav', 'pages'])
      expect(groupOf(migrated.layout, 'pages')?.activePanel).toBe('documentnav')
      expect(migrated.hidden).toEqual({})
   })

   it('brings back a panel that took its group with it at its position, collapsed as it was', () => {
      const layout = addPanel(base(), 'documentnav', 'right', 'group-nav')
      const hidden: ClosedPanels = { pages: { side: 'right', auto: true, groupId: 'group-gone', tabIndex: 0, groupIndex: 0, collapsed: true } }
      const migrated = migrateAutoClosedPanels({ layout, floating: {}, hidden }, ['structure', 'pages', 'documentnav'], RULES, makeIdFactory())
      expect(migrated.layout.right?.groups.map(group => group.panels)).toEqual([['pages'], ['documentnav']])
      expect(groupOf(migrated.layout, 'pages')?.collapsed).toBe(true)
   })

   it('leaves deliberate closes closed and drops the stale memory of a panel already placed', () => {
      const hidden: ClosedPanels = {
         pages:     { side: 'right', auto: false },
         structure: { side: 'left', auto: true },
      }
      const migrated = migrateAutoClosedPanels({ layout: base(), floating: {}, hidden }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(migrated.hidden).toEqual({ pages: { side: 'right', auto: false } })
      expect(migrated.layout).toEqual(base())
   })

   it('returns a panel remembered with a window geometry to its floating window', () => {
      const placement = { top: 90, left: 120, width: 320, height: 440 }
      const hidden: ClosedPanels = { pages: { side: 'right', auto: true, placement } }
      const migrated = migrateAutoClosedPanels({ layout: base(), floating: {}, hidden }, ['structure', 'pages'], RULES, makeIdFactory())
      expect(migrated.floating.pages).toEqual(placement)
      expect(isPanelDocked(migrated.layout, 'pages')).toBe(false)
   })
})
