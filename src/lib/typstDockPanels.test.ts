import { describe, it, expect } from 'vitest'

import { createDefaultDockLayout, setActiveTab, type DockLayout, type PanelId } from './dockLayout'
import { dockNeverPlacedPanels, togglePanelVisibility, type ClosedPanels } from './dockPolicy'
import { dockView } from './dockView'
import {
   applicablePanels, DEFAULT_PANEL_TAB_HOSTS, PANEL_PLACEMENT_RULES, PANEL_REGISTRY, PANELS_DEFAULT_OPEN, type PanelContext,
} from './panelRegistry'

function makeIdFactory() {
   let count = 0
   return () => `group-${count++}`
}

const TYPST: PanelContext = { documentKind: 'typst', formatKind: 'a4-portrait', readOnly: false }
const DOCUMINT: PanelContext = { documentKind: 'documint', formatKind: 'a4-portrait', readOnly: false }
const DOCUMINT_INFINITE: PanelContext = { documentKind: 'documint', formatKind: 'infinite', readOnly: false }

function place(layout: DockLayout, closed: ClosedPanels, context: PanelContext, idFactory: () => string): DockLayout {
   return dockNeverPlacedPanels({ layout, floating: {}, hidden: closed }, applicablePanels(context), PANEL_PLACEMENT_RULES[context.documentKind], idFactory)
}

function shown(layout: DockLayout, context: PanelContext) {
   const applicable = applicablePanels(context)
   return dockView(layout, panelId => applicable.includes(panelId))
}

function columnPanels(layout: DockLayout, side: 'left' | 'right'): PanelId[][] {
   return layout[side]?.groups.map(group => group.panels) ?? []
}

function shownPanels(layout: DockLayout, context: PanelContext, side: 'left' | 'right'): PanelId[][] {
   return shown(layout, context)[side]?.groups.map(groupView => groupView.panels) ?? []
}

function shownFronts(layout: DockLayout, context: PanelContext, side: 'left' | 'right'): PanelId[] {
   return shown(layout, context)[side]?.groups.map(groupView => groupView.activePanel) ?? []
}

describe('the dock panels of a Typst document', () => {
   it('registers the block catalog on the left and the Block panel on the right, both open by default', () => {
      expect(PANEL_REGISTRY.blocks.defaultSide).toBe('left')
      expect(PANEL_REGISTRY.block.defaultSide).toBe('right')
      expect(PANELS_DEFAULT_OPEN.typst.has('blocks')).toBe(true)
      expect(PANELS_DEFAULT_OPEN.typst.has('block')).toBe(true)
      expect(PANEL_REGISTRY.blocks.canFloat && PANEL_REGISTRY.block.canFloat).toBe(true)
   })

   it('registers the Outline open by default, floatable, tabbed in with Structure', () => {
      expect(PANEL_REGISTRY.outline.defaultSide).toBe('left')
      expect(PANELS_DEFAULT_OPEN.typst.has('outline')).toBe(true)
      expect(PANEL_REGISTRY.outline.canFloat).toBe(true)
      expect(DEFAULT_PANEL_TAB_HOSTS).toEqual({ outline: 'structure', data: 'blocks', conditionals: 'structure', styles: 'block' })
   })

   it('offers the Typst-only panels to no Documint document, nor any while a Typst document is previewed', () => {
      for (const panelId of ['block', 'outline', 'data', 'conditionals', 'styles'] as const) {
         expect(applicablePanels(DOCUMINT)).not.toContain(panelId)
      }
      expect(applicablePanels({ ...TYPST, readOnly: true })).toEqual(['structure'])
   })

   it('offers the block catalog to a Documint document, kept while previewing', () => {
      expect(applicablePanels(DOCUMINT)).toContain('blocks')
      expect(applicablePanels({ ...DOCUMINT, readOnly: true })).toContain('blocks')
   })

   it('opens the block catalog by default on a Typst document and not on a Documint one', () => {
      expect(PANELS_DEFAULT_OPEN.typst.has('blocks')).toBe(true)
      expect(PANELS_DEFAULT_OPEN.documint.has('blocks')).toBe(false)
      expect(PANELS_DEFAULT_OPEN.documint.has('structure')).toBe(true)
   })

   it('never docks the block catalog on a first visit of a Documint document', () => {
      const layout = place(createDefaultDockLayout('group-structure'), {}, DOCUMINT, makeIdFactory())
      expect(columnPanels(layout, 'left').flat()).not.toContain('blocks')
   })

   it('first docks Blocks above Structure with Data behind it, the Outline as a background tab of Structure, the Block panel on the right', () => {
      const layout = place(createDefaultDockLayout('group-structure'), {}, TYPST, makeIdFactory())
      expect(columnPanels(layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(shownFronts(layout, TYPST, 'left')).toEqual(['blocks', 'structure'])
      expect(columnPanels(layout, 'right')).toEqual([['block']])
   })

   it('keeps Styles closed until it is asked for, then shows it in front of the Block panel', () => {
      const layout = place(createDefaultDockLayout('group-structure'), {}, TYPST, makeIdFactory())
      expect(PANELS_DEFAULT_OPEN.typst.has('styles')).toBe(false)
      const shownOnce = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'styles', 'right', makeIdFactory(), false, DEFAULT_PANEL_TAB_HOSTS.styles)
      expect(columnPanels(shownOnce.layout, 'right')).toEqual([['block', 'styles']])
      expect(shownFronts(shownOnce.layout, TYPST, 'right')).toEqual(['styles'])
   })

   it('docks the Outline alone at the bottom of the left dock when Structure is hidden', () => {
      const hidden: ClosedPanels = { structure: { side: 'left', auto: false } }
      const layout = place({ left: null, right: null }, hidden, TYPST, makeIdFactory())
      expect(columnPanels(layout, 'left')).toEqual([['blocks', 'data'], ['outline'], ['conditionals']])
   })

   it('shows only the Documint panels and the catalog on a Documint tab and brings every Typst panel back exactly where it was', () => {
      const idFactory = makeIdFactory()
      const typst = place(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const documint = place(typst, {}, DOCUMINT, idFactory)
      expect(shownPanels(documint, DOCUMINT, 'left')).toEqual([['blocks'], ['structure'], ['anchors']])
      expect(shownPanels(documint, DOCUMINT, 'right')).toEqual([['pages']])
      // Back on Typst: the saved Typst groups never moved, so the view is the one it was.
      const back = place(documint, {}, TYPST, idFactory)
      expect(back).toBe(documint)
      expect(shownPanels(back, TYPST, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(shownFronts(back, TYPST, 'left')).toEqual(['blocks', 'structure'])
      expect(shownPanels(back, TYPST, 'right')).toEqual([['block']])
   })

   it('never changes the saved layout while switching Documint and Typst tabs back and forth', () => {
      const idFactory = makeIdFactory()
      // The first visit of each kind places its default panels; from then on nothing is left to place.
      let layout = place(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      layout = place(layout, {}, DOCUMINT, idFactory)
      layout = setActiveTab(layout, 'group-structure', 'outline')
      const saved = JSON.stringify(layout)
      for (const context of [TYPST, DOCUMINT, DOCUMINT_INFINITE, { ...TYPST, readOnly: true }, TYPST, DOCUMINT, TYPST]) {
         layout = place(layout, {}, context, idFactory)
      }
      expect(JSON.stringify(layout)).toBe(saved)
   })

   it('shows Structure in front on a Documint tab without forgetting that the Outline is the saved front tab', () => {
      const idFactory = makeIdFactory()
      const typst = place(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const outlineInFront = setActiveTab(typst, 'group-structure', 'outline')
      expect(shownFronts(outlineInFront, DOCUMINT, 'left')[1]).toBe('structure')
      expect(shownFronts(outlineInFront, TYPST, 'left')).toEqual(['blocks', 'outline'])
   })

   it('shows a hidden panel again where it was, not at the bottom of its column', () => {
      const idFactory = makeIdFactory()
      const layout = place(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const hidden = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'structure', 'left', idFactory, false)
      expect(columnPanels(hidden.layout, 'left')).toEqual([['blocks', 'data'], ['outline', 'conditionals']])
      const shownAgain = togglePanelVisibility(hidden, 'structure', 'left', idFactory, false)
      expect(columnPanels(shownAgain.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
   })

   it('shows the Outline, hidden by hand, back in the Structure group and in front', () => {
      const idFactory = makeIdFactory()
      const layout = place(createDefaultDockLayout('group-structure'), {}, TYPST, idFactory)
      const hidden = togglePanelVisibility({ layout, floating: {}, hidden: {} }, 'outline', 'left', idFactory, false, 'structure')
      expect(columnPanels(hidden.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'conditionals']])
      const shownAgain = togglePanelVisibility(hidden, 'outline', 'left', idFactory, false, 'structure')
      expect(columnPanels(shownAgain.layout, 'left')).toEqual([['blocks', 'data'], ['structure', 'outline', 'conditionals']])
      expect(shownFronts(shownAgain.layout, TYPST, 'left')).toEqual(['blocks', 'outline'])
   })
})
