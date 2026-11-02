import { describe, expect, it } from 'vitest'

import { BAND_DROPDOWN_ROW_CLASSES } from './MenuEntryRow'

// The band's dropdowns share one row size: the rows FileMenu and ViewMenu draw by hand read the constant that
// MenuEntryRow's dropdown size uses, so no menu keeps the old, taller row.

const SOURCES = import.meta.glob<string>('/src/molecules/*.tsx', { query: '?raw', import: 'default', eager: true })

const HAND_BUILT_MENUS = ['/src/molecules/FileMenu.tsx', '/src/molecules/ViewMenu.tsx', '/src/molecules/ViewMenuFlyout.tsx']

describe('the band dropdown rows', () => {
   it('are 13 px text on 6 px padding', () => {
      expect(BAND_DROPDOWN_ROW_CLASSES).toBe('px-3 py-1.5 text-[13px] leading-[18px]')
   })

   it('are the shared constant in every hand-built band menu', () => {
      for (const path of HAND_BUILT_MENUS) {
         const source = SOURCES[path]
         expect(source, path).toBeDefined()
         expect(source, path).toContain('${BAND_DROPDOWN_ROW_CLASSES}')
         expect(source, path).not.toMatch(/px-3 py-2 text-sm/)
      }
   })

   it('leave the context menus compact', () => {
      const source = SOURCES['/src/molecules/MenuEntryRow.tsx']
      expect(source).toContain("compact:  'px-3 py-1.5 text-xs'")
   })
})
