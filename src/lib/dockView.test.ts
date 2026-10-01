import { describe, it, expect } from 'vitest'

import type { DockLayout, PanelId } from './dockLayout'
import { dockView, shownFloatingPanels, shownGroups } from './dockView'

// Left: a hidden-only group between two shown ones; right: nothing shown.
const LAYOUT: DockLayout = {
   left: {
      width: 300,
      groups: [
         { id: 'group-top', panels: ['blocks', 'structure', 'outline'], activePanel: 'blocks', flex: 0.4 },
         { id: 'group-typst', panels: ['data', 'conditionals'], activePanel: 'data', flex: 0.2, collapsed: true },
         { id: 'group-anchors', panels: ['anchors'], activePanel: 'anchors', flex: 0.4 },
      ],
   },
   right: { width: 260, groups: [{ id: 'group-block', panels: ['block'], activePanel: 'block', flex: 1 }] },
}

const DOCUMINT_PANELS = new Set<PanelId>(['structure', 'anchors', 'pages'])
const isDocumintPanel = (panelId: PanelId): boolean => DOCUMINT_PANELS.has(panelId)

describe('dockView', () => {
   it('shows only the applicable tabs of a group, in saved order', () => {
      const view = dockView(LAYOUT, isDocumintPanel)
      expect(view.left?.groups[0].panels).toEqual(['structure'])
   })

   it('falls back to the first shown tab when the saved front tab is hidden, without touching the saved one', () => {
      const saved = JSON.stringify(LAYOUT)
      const view = dockView(LAYOUT, isDocumintPanel)
      expect(view.left?.groups[0].activePanel).toBe('structure')
      expect(view.left?.groups[0].group.activePanel).toBe('blocks')
      expect(JSON.stringify(LAYOUT)).toBe(saved)
   })

   it('leaves out a group with no shown tab but keeps the saved index of the groups around it', () => {
      const view = dockView(LAYOUT, isDocumintPanel)
      expect(view.left?.groups.map(groupView => [groupView.group.id, groupView.index])).toEqual([['group-top', 0], ['group-anchors', 2]])
   })

   it('leaves out a column with no shown group, its width kept in the layout', () => {
      const view = dockView(LAYOUT, isDocumintPanel)
      expect(view.right).toBeNull()
      expect(LAYOUT.right?.width).toBe(260)
   })

   it('shows the hidden group again with its weight, collapsed state and tab order when its panels apply', () => {
      const view = dockView(LAYOUT, () => true)
      const typstGroup = view.left?.groups.find(groupView => groupView.group.id === 'group-typst')
      expect(typstGroup?.panels).toEqual(['data', 'conditionals'])
      expect(typstGroup?.group.flex).toBe(0.2)
      expect(typstGroup?.group.collapsed).toBe(true)
      expect(view.right?.groups[0].panels).toEqual(['block'])
   })

   it('lists every shown group, left first, for the merge targets', () => {
      expect(shownGroups(dockView(LAYOUT, () => true)).map(groupView => groupView.group.id)).toEqual(['group-top', 'group-typst', 'group-anchors', 'group-block'])
   })
})

describe('shownFloatingPanels', () => {
   it('keeps only the windows of applicable panels', () => {
      const placement = { top: 10, left: 20, width: 300, height: 400 }
      expect(shownFloatingPanels({ data: placement, pages: placement }, isDocumintPanel)).toEqual({ pages: placement })
   })
})
