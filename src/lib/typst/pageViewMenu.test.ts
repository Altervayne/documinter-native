import { describe, expect, it, vi } from 'vitest'

import { translations, type T } from '../i18n'
import { FIT_WIDTH } from './canvasZoom'
import { pageViewGroup } from './pageViewMenu'

const t = translations.en as T

describe('View > Page view', () => {
   it('lists Rulers and Guides first with their shortcuts and state, then the zoom items each in their run', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {}, showGuides: true, onToggleGuides: () => {} }, t)
      expect(group.header).toBe('Page view')
      expect(group.items.map(item => item.label)).toEqual(['Rulers', 'Guides', 'Zoom in', 'Zoom out', 'Fit width', 'Fit page', 'Actual size (100%)'])
      expect(group.items[0]).toMatchObject({ shortcut: 'Ctrl+R', checked: true, disabled: false })
      expect(group.items[1]).toMatchObject({ id: 'guides', shortcut: 'Ctrl+;', checked: true, disabled: false })
      expect(group.items.filter(item => item.separatorBefore).map(item => item.id)).toEqual(['zoom-in', 'zoom-fit-width'])
   })

   it('toggles the rulers, unchecked while they are hidden', () => {
      const toggle = vi.fn()
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: false, onToggleRulers: toggle, showGuides: true, onToggleGuides: () => {} }, t)
      expect(group.items[0].checked).toBe(false)
      group.items[0].onSelect()
      expect(toggle).toHaveBeenCalledOnce()
   })

   it('toggles the guides on their own, unchecked while they are hidden', () => {
      const rulers = vi.fn()
      const guides = vi.fn()
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: true, onToggleRulers: rulers, showGuides: false, onToggleGuides: guides }, t)
      expect([group.items[0].checked, group.items[1].checked]).toEqual([true, false])
      group.items[1].onSelect()
      expect([rulers.mock.calls.length, guides.mock.calls.length]).toEqual([0, 1])
   })

   it('disables its items while the page is not shown', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: true, onToggleRulers: null, showGuides: true, onToggleGuides: null }, t)
      expect(group.items.every(item => item.disabled)).toBe(true)
   })

   it('reads in French', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: true, onToggleRulers: null, showGuides: true, onToggleGuides: null }, translations.fr as T)
      expect(group.header).toBe('Vue de la page')
      expect(group.items[0].label).toBe('Règles')
      expect(group.items[1].label).toBe('Repères')
   })
})
