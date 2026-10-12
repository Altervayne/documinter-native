import { describe, expect, it } from 'vitest'

import { translations, type T } from '../i18n'
import { FIT_WIDTH, percentZoom } from './canvasZoom'
import { zoomFitItems, zoomPresetItems, zoomStepItems } from './zoomMenu'

const en = translations.en as T
const fr = translations.fr as T

describe('the zoom menu', () => {
   it('lists zoom in and out with their keys', () => {
      expect(zoomStepItems(en).map(item => [item.label, item.shortcut])).toEqual([['Zoom in', 'Ctrl+='], ['Zoom out', 'Ctrl+-']])
   })

   it('checks Fit width by default, and names the actual size', () => {
      const items = zoomFitItems(FIT_WIDTH, en)
      expect(items.map(item => [item.label, item.checked])).toEqual([['Fit width', true], ['Fit page', false], ['Actual size (100%)', false]])
      expect(items.map(item => item.shortcut)).toEqual(['Ctrl+0', undefined, 'Ctrl+1'])
   })

   it('checks Actual size and the 100% preset at 100%', () => {
      expect(zoomFitItems(percentZoom(100), en).find(item => item.id === 'zoom-actual')?.checked).toBe(true)
      expect(zoomPresetItems(percentZoom(100), en).filter(item => item.checked).map(item => item.label)).toEqual(['100%'])
   })

   it('offers the presets from 50% to 300%, the current one checked', () => {
      const items = zoomPresetItems(percentZoom(200), en)
      expect(items.map(item => item.label)).toEqual(['50%', '75%', '100%', '150%', '200%', '300%'])
      expect(items.filter(item => item.checked).map(item => item.id)).toEqual(['zoom-200'])
      expect(items[5].command).toEqual({ kind: 'set', zoom: { kind: 'percent', percent: 300 } })
   })

   it('reads in French, a space before the percent sign', () => {
      expect(zoomFitItems(FIT_WIDTH, fr).map(item => item.label)).toEqual(['Ajuster à la largeur', 'Page entière', 'Taille réelle (100\u00a0%)'])
   })
})
