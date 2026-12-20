import { describe, it, expect } from 'vitest'

import { normalizeDockStorage } from './dockStorage'
import { ALL_PANEL_IDS, PANEL_PLACEMENT_RULES } from './panelRegistry'
import { MAX_COLUMN_WIDTH } from './dockLayout'

function makeIdFactory() {
   let count = 0
   return () => `fresh-${count++}`
}

function normalize(raw: unknown) {
   return normalizeDockStorage(raw, ALL_PANEL_IDS, PANEL_PLACEMENT_RULES.typst, makeIdFactory())
}

const VALID = {
   activeLayout: {
      left: {
         width: 300,
         groups: [
            { id: 'group-a', panels: ['blocks', 'data'], activePanel: 'data', flex: 0.4 },
            { id: 'group-b', panels: ['structure', 'outline'], activePanel: 'structure', flex: 0.6, collapsed: true },
         ],
      },
      right: null,
   },
   floatingPanels: { block: { top: 80, left: 400, width: 320, height: 440 } },
   closedPanels: { pages: { side: 'right', auto: false, groupId: 'group-x', tabIndex: 0, groupIndex: 0 } },
}

describe('normalizeDockStorage', () => {
   it('keeps a valid stored dock as it is', () => {
      const state = normalize(JSON.parse(JSON.stringify(VALID)))
      expect(state).toEqual({ layout: VALID.activeLayout, floating: VALID.floatingPanels, hidden: VALID.closedPanels })
   })

   it('returns null when there is nothing to rebuild from', () => {
      expect(normalize(null)).toBeNull()
      expect(normalize('layout')).toBeNull()
      expect(normalize({ closedPanels: {} })).toBeNull()
   })

   it('drops unknown panel ids, a panel stored twice, and the groups and columns they empty', () => {
      const state = normalize({
         activeLayout: {
            left:  { width: 300, groups: [{ id: 'group-a', panels: ['retired', 'structure'], activePanel: 'retired', flex: 1 }] },
            right: { width: 300, groups: [{ id: 'group-b', panels: ['structure', 'retired'], activePanel: 'structure', flex: 1 }] },
         },
         floatingPanels: { structure: { top: 0, left: 0, width: 300, height: 300 }, retired: { top: 0, left: 0, width: 300, height: 300 } },
         closedPanels: { structure: { side: 'left', auto: false }, retired: { side: 'left', auto: false } },
      })
      expect(state?.layout).toEqual({ left: { width: 300, groups: [{ id: 'group-a', panels: ['structure'], activePanel: 'structure', flex: 1 }] }, right: null })
      expect(state?.floating).toEqual({})
      expect(state?.hidden).toEqual({})
   })

   it('repairs bad values: width, weight, group id, front tab, window geometry and memory side', () => {
      const state = normalize({
         activeLayout: {
            left: {
               width: 9000,
               groups: [
                  { id: 'twin', panels: ['blocks'], activePanel: 'blocks', flex: -2 },
                  { id: 'twin', panels: ['structure'], activePanel: 'outline', flex: 'wide' },
                  { panels: [], activePanel: 'anchors', flex: 1 },
                  'not a group',
               ],
            },
            right: { groups: 'none' },
         },
         floatingPanels: { block: { top: 0, left: 0, width: 0, height: 300 } },
         closedPanels: { pages: { side: 'up', auto: 'no' } },
      })
      expect(state?.layout.left).toEqual({
         width: MAX_COLUMN_WIDTH,
         groups: [
            { id: 'twin', panels: ['blocks'], activePanel: 'blocks', flex: 1 },
            { id: 'fresh-0', panels: ['structure'], activePanel: 'structure', flex: 1 },
         ],
      })
      expect(state?.layout.right).toBeNull()
      expect(state?.floating).toEqual({})
      expect(state?.hidden).toEqual({ pages: { side: 'right', auto: false } })
   })

   it('docks back, once, the panels an older build undocked because they stopped applying', () => {
      // Saved on a Documint tab by an older build: the Typst panels were taken out and remembered as auto.
      const legacy = {
         activeLayout: {
            left:  { width: 300, groups: [{ id: 'group-structure', panels: ['structure', 'anchors'], activePanel: 'structure', flex: 1 }] },
            right: { width: 300, groups: [{ id: 'group-pages', panels: ['pages'], activePanel: 'pages', flex: 1 }] },
         },
         floatingPanels: {},
         closedPanels: {
            blocks:       { side: 'left', auto: true, groupId: 'group-catalog', tabIndex: 0, groupIndex: 0 },
            data:         { side: 'left', auto: true, groupId: 'group-catalog', tabIndex: 0, groupIndex: 0, background: true },
            outline:      { side: 'left', auto: true, groupId: 'group-structure', tabIndex: 1, groupIndex: 1, background: true },
            conditionals: { side: 'left', auto: true, groupId: 'group-structure', tabIndex: 1, groupIndex: 1, background: true },
            block:        { side: 'right', auto: true, groupId: 'group-inspector', tabIndex: 0, groupIndex: 0 },
            pagesetup:    { side: 'right', auto: false },
         },
      }
      const state = normalize(legacy)
      expect(state?.layout.left?.groups.map(group => group.panels)).toEqual([['blocks', 'data'], ['structure', 'conditionals', 'outline', 'anchors']])
      expect(state?.layout.left?.groups.map(group => group.activePanel)).toEqual(['blocks', 'structure'])
      expect(state?.layout.right?.groups.map(group => group.panels)).toEqual([['block'], ['pages']])
      expect(state?.hidden).toEqual({ pagesetup: { side: 'right', auto: false } })
      // A second load of what the first one saved changes nothing more.
      const again = normalize({ activeLayout: state?.layout, floatingPanels: state?.floating, closedPanels: state?.hidden })
      expect(again).toEqual(state)
   })
})
