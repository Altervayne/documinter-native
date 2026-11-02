import { describe, expect, it } from 'vitest'

import { translations } from '../../../lib/i18n'
import { SHORTCUTS } from '../../../lib/shortcuts/shortcutRegistry'
import {
   SETTINGS_CATEGORIES, SETTINGS_INDEX, foldForSearch, hitsByCategory, searchSettings, settingsMatchRange,
} from './settingsIndex'

// The Settings search: a pure function over the static index, in both languages, blind to accents and letter case.
// The test that every row of the page is in the index is Settings.dom.test.ts.

const ids = (query: string, native = true): string[] => searchSettings(query, { native }).map(match => match.entry.id)

describe('the index', () => {
   it('names each row once, in a category that exists, under a label both languages have', () => {
      expect(new Set(SETTINGS_INDEX.map(entry => entry.id)).size).toBe(SETTINGS_INDEX.length)
      const categories = SETTINGS_CATEGORIES.map(category => category.id)
      for (const entry of SETTINGS_INDEX) {
         expect(categories, entry.id).toContain(entry.category)
         expect(translations.en[entry.labelKey], entry.id).not.toBe('')
         expect(translations.fr[entry.labelKey], entry.id).not.toBe('')
      }
      for (const category of SETTINGS_CATEGORIES) {
         expect(SETTINGS_INDEX.some(entry => entry.category === category.id), category.id).toBe(true)
      }
   })
})

describe('the folding', () => {
   it('drops letter case and accents one character for one', () => {
      expect(foldForSearch('Préférences Général')).toBe('preferences general')
      expect(foldForSearch('Édition')).toHaveLength('Édition'.length)
   })

   it('finds the range of a query in the original text, accents and case ignored', () => {
      expect(settingsMatchRange('Barre de titre et onglets', 'ONGLETS')).toEqual({ start: 18, end: 25 })
      expect(settingsMatchRange('Thème de l\'application', 'theme')).toEqual({ start: 0, end: 5 })
      expect(settingsMatchRange('Tabs at launch', 'xyz')).toBeNull()
      expect(settingsMatchRange('Tabs at launch', '  ')).toBeNull()
   })
})

describe('the shortcut rows', () => {
   const shortcutIds = (query: string, native = true): string[] => ids(query, native).filter(id => id.startsWith('shortcut:')).sort()
   const guideRows = ['shortcut:guideDelete', 'shortcut:guideLetGo', 'shortcut:guideNudge', 'shortcut:guideNudgeTen', 'shortcut:guides']

   it('carries one row for every registered shortcut, in the Keyboard shortcuts category', () => {
      const rows = SETTINGS_INDEX.filter(entry => entry.category === 'shortcuts')
      expect(rows.map(entry => entry.id)).toEqual(SHORTCUTS.map(definition => `shortcut:${definition.id}`))
   })

   it('finds the five guide rows by "guide" and by "repère", accents ignored', () => {
      expect(shortcutIds('guide')).toEqual(guideRows)
      expect(shortcutIds('repère')).toEqual(guideRows)
      expect(shortcutIds('REPERE')).toEqual(guideRows)
   })

   it('finds a row by its keys, written in either language', () => {
      expect(shortcutIds('Suppr')).toContain('shortcut:delete')
      expect(shortcutIds('Delete')).toContain('shortcut:delete')
      expect(shortcutIds('Ctrl+;')).toEqual(['shortcut:guides'])
      expect(shortcutIds('Ctrl+Maj+Z')).toEqual(['shortcut:redo'])
      expect(shortcutIds('Ctrl+Shift+Z')).toEqual(['shortcut:redo'])
   })

   it('finds a row by where it applies', () => {
      expect(shortcutIds('main menu')).toEqual(['shortcut:backToDocuments'])
      expect(shortcutIds('menu principal')).toEqual(['shortcut:backToDocuments'])
   })

   it('leaves out the desktop-only row when it is not the desktop app', () => {
      expect(shortcutIds('switch binder', true)).toEqual(['shortcut:switchBinder'])
      expect(shortcutIds('switch binder', false)).toEqual([])
   })
})

describe('searchSettings', () => {
   it('finds the two rows the mockup finds for "tabs" and for "onglets", in both languages at once', () => {
      expect(ids('tabs').sort()).toEqual(['colorsBandMode', 'launchTabs'])
      expect(ids('onglets').sort()).toEqual(['colorsBandMode', 'launchTabs'])
   })

   it('finds a row by its other language, and without accents or case', () => {
      expect(ids('langue')).toContain('language')
      expect(ids('LANGUAGE')).toContain('language')
      expect(ids('theme')).toContain('appTheme')
      expect(ids('thème')).toContain('appTheme')
      expect(ids('regles')).toContain('rulers')
      expect(ids('reperes')).toContain('guides')
   })

   it('ranks a label above a keyword, and a keyword above nothing', () => {
      const results = searchSettings('tint', { native: true })
      expect(results.map(match => match.entry.id).slice(0, 3)).toEqual(['colorsTint', 'colorsAccentTint', 'colorsStrength'])
      expect(results[1].score).toBeGreaterThan(results[2].score)
   })

   it('finds the accent tint row under App colors by its label and its French names', () => {
      expect(ids('tint fields')).toEqual(['colorsAccentTint'])
      expect(ids('tonalite')).toContain('colorsAccentTint')
      expect(ids('teinter les champs')).toEqual(['colorsAccentTint'])
      expect(ids("couleurs de l'application")).toContain('colorsAccentTint')
   })

   it('lists the best first and keeps the page order on a tie', () => {
      const results = searchSettings('launch', { native: true })
      expect(results.map(match => match.entry.id).slice(0, 2)).toEqual(['binderLaunch', 'launchTabs'])
      const scores = results.map(match => match.score)
      expect(scores).toEqual([...scores].sort((first, second) => second - first))
   })

   it('needs every word of the query', () => {
      expect(ids('app theme')).toContain('appTheme')
      expect(ids('app theme zzz')).toEqual([])
      expect(ids('title tabs')).toEqual(['colorsBandMode'])
   })

   it('finds the App colors rows by the group name', () => {
      const found = ids('app colors')
      for (const id of ['colorsPresets', 'colorsAccent', 'colorsBandMode', 'colorsTint', 'colorsStrength', 'colorsContrast', 'colorsPreview', 'colorsShare', 'colorsReset']) {
         expect(found, id).toContain(id)
      }
   })

   it('matches nothing for a blank query or a word nobody uses', () => {
      expect(ids('')).toEqual([])
      expect(ids('   ')).toEqual([])
      expect(ids('qqqqqq')).toEqual([])
   })

   it('leaves out the rows only the desktop app has when it is not the desktop app', () => {
      expect(ids('binder', true)).toContain('binders')
      expect(ids('binder', false)).not.toContain('binders')
      expect(ids('binder', false)).not.toContain('binderLaunch')
   })

   it('counts the hits of each category', () => {
      const hits = hitsByCategory(searchSettings('tabs', { native: true }))
      expect(hits).toEqual({ general: 0, appearance: 1, editing: 0, shortcuts: 0, newExport: 0, launch: 1, binders: 0 })
   })
})
