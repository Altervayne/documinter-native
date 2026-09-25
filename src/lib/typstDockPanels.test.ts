import { describe, it, expect } from 'vitest'

import { createDefaultDockLayout, setActiveTab, type DockLayout, type PanelId } from './dockLayout'
import { reconcileDock, togglePanelVisibility, type ClosedPanels } from './dockPolicy'
import {
   applicablePanels, DEFAULT_PANEL_SIDES, DEFAULT_PANEL_TAB_HOSTS, PANEL_REGISTRY, PANELS_DEFAULT_AT_TOP, PANELS_DEFAULT_OPEN,
   type PanelContext,
} from './panelRegistry'

function makeIdFactory() {
   let count = 0
   return () => `group-${count++}`
}

const TYPST: PanelContext = { documentKind: 'typst', formatKind: 'a4-portrait', readOnly: false }
const DOCUMINT: PanelContext = { documentKind: 'documint', formatKind: 'a4-portrait', readOnly: false }

function reconcile(layout: DockLayout, closed: ClosedPanels, context: PanelContext, idFactory: () => string) {
   return reconcileDock(
      layout, closed, applicablePanels(context), DEFAULT_PANEL_SIDES, PANELS_DEFAULT_OPEN, idFactory, PANELS_DEFAULT_AT_TOP,
      DEFAULT_PANEL_TAB_HOSTS,
   )
}

function columnPanels(layout: DockLayout, side: 'left' | 'right'): PanelId[][] {
   return layout[side]?.groups.map(group => group.panels) ?? []
}

function activeTabs(layout: DockLayout, side: 'left' | 'right'): PanelId[] {
   return layout[side]?.groups.map(group => group.activePanel) ?? []
}

describe('the dock panels of a Typst document', () => {
   it('registers the block catalog on the left and the Block panel on the right, both open by default', () => {
      expect(PANEL_REGISTRY.blocks.defaultSide).toBe('left')
      expect(PANEL_REGISTRY.block.defaultSide).toBe('right')
      expect(PANELS_DEFAULT_OPEN.has('blocks')).toBe(true)
      expect(PANELS_DEFAULT_OPEN.has('block')).toBe(true)
      expect(PANEL_REGISTRY.blocks.canFloat && PANEL_REGISTRY.block.canFloat).toBe(true)
   })

   it('registers the Outline open by default, floatable, tabbed in with Structure', () => {
      expect(PANEL_REGISTRY.outline.defaultSide).toBe('left')
      expect(PANELS_DEFAULT_OPEN.has('outline')).toBe(true)
      expect(PANEL_REGISTRY.outline.canFloat).toBe(true)
      expect(DEFAULT_PANEL_TAB_HOSTS).toEqual({ outline: 'structure', data: 'blocks', conditionals: 'structure' })
   })

   it('offers none of them to a Documint document, nor while previewing', () => {
      for (const panelId of ['blocks', 'block', 'outline', 'data', 'conditionals'] as const) {
         expect(applicablePanels(DOCUMINT)).not.toContain(panelId)
      }
      expect(applicablePanels({ ...TYPST, readOnly: true })).toEqual(['structure'])
   })

   it('first docks Blocks above Structure with Data behind it, the Outline as a background tab of Structure, the Block panel on the right', () => {
      const { layout } = reconcile(createDefaultDockLayout('group-structure'), {}, TYPST, makeIdFactory())
      expect(columnPanels(layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(activeTabs(layout, 'left')).toEqual(['blocks', 'structure'])
      expect(columnPanels(layout, 'right')).toEqual([['block']])
   })

   it('docks the Outline alone at the bottom of the left dock when Structure is hidden', () => {
      const hidden: ClosedPanels = { structure: { side: 'left', auto: false } }
      const { layout } = reconcile({ left: null, right: null }, hidden, TYPST, makeIdFactory())
      expect(columnPanels(layout, 'left')).toEqual([['blocks', 'data'], ['outline'], ['conditionals']])
   })

   it('keeps Blocks above Structure and the Outline behind Structure across a Documint tab and back', () => {
      const idFactory = makeIdFactory()
      const typst = reconcile(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const documint = reconcile(typst.layout, typst.closed, DOCUMINT, idFactory)
      expect(columnPanels(documint.layout, 'left')).toEqual([['structure'], ['anchors']])
      expect(columnPanels(documint.layout, 'right')).toEqual([['pages']])
      const back = reconcile(documint.layout, documint.closed, TYPST, idFactory)
      expect(columnPanels(back.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'conditionals', 'outline']])
      expect(activeTabs(back.layout, 'left')).toEqual(['blocks', 'structure'])
      expect(columnPanels(back.layout, 'right')).toEqual([['block']])
   })

   it('brings the Outline back as the front tab when it was the front tab', () => {
      const idFactory = makeIdFactory()
      const typst = reconcile(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const outlineInFront = setActiveTab(typst.layout, 'group-structure', 'outline')
      const documint = reconcile(outlineInFront, typst.closed, DOCUMINT, idFactory)
      const back = reconcile(documint.layout, documint.closed, TYPST, idFactory)
      expect(activeTabs(back.layout, 'left')).toEqual(['blocks', 'outline'])
   })

   it('shows a hidden panel again where it was, not at the bottom of its column', () => {
      const idFactory = makeIdFactory()
      const { layout } = reconcile(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const hidden = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'structure', 'left', idFactory, false)
      expect(columnPanels(hidden.layout, 'left')).toEqual([['blocks', 'data'], ['outline', 'conditionals']])
      const shown = togglePanelVisibility(hidden, 'structure', 'left', idFactory, false)
      expect(columnPanels(shown.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
   })

   it('shows the Outline, hidden by hand, back in the Structure group and in front', () => {
      const idFactory = makeIdFactory()
      const { layout } = reconcile(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const hidden = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'outline', 'left', idFactory, false, 'structure')
      expect(columnPanels(hidden.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'conditionals']])
      const shown = togglePanelVisibility(hidden, 'outline', 'left', idFactory, false, 'structure')
      expect(columnPanels(shown.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(activeTabs(shown.layout, 'left')).toEqual(['blocks', 'outline'])
   })
})
