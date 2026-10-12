import { describe, expect, it, vi } from 'vitest'

import { translations, type T } from '../i18n'
import { FIT_WIDTH } from './canvasZoom'
import { pageViewGroup } from './pageViewMenu'

const t = translations.en as T

describe('View > Page view', () => {
   it('lists Rulers first with Ctrl+R and its state, then the zoom items each in their run', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {} }, t)
      expect(group.header).toBe('Page view')
      expect(group.items.map(item => item.label)).toEqual(['Rulers', 'Zoom in', 'Zoom out', 'Fit width', 'Fit page', 'Actual size (100%)'])
      expect(group.items[0]).toMatchObject({ shortcut: 'Ctrl+R', checked: true, disabled: false })
      expect(group.items.filter(item => item.separatorBefore).map(item => item.id)).toEqual(['zoom-in', 'zoom-fit-width'])
   })

   it('toggles the rulers, unchecked while they are hidden', () => {
      const toggle = vi.fn()
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: false, onToggleRulers: toggle }, t)
      expect(group.items[0].checked).toBe(false)
      group.items[0].onSelect()
      expect(toggle).toHaveBeenCalledOnce()
   })

   it('disables its items while the page is not shown', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: true, onToggleRulers: null }, t)
      expect(group.items.every(item => item.disabled)).toBe(true)
   })

   it('reads in French', () => {
      const group = pageViewGroup({ zoom: FIT_WIDTH, onZoomCommand: null, showRulers: true, onToggleRulers: null }, translations.fr as T)
      expect(group.header).toBe('Vue de la page')
      expect(group.items[0].label).toBe('Règles')
   })
})
