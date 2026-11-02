import { describe, expect, it, vi } from 'vitest'

import { translations, type T } from '../i18n'
import { FIT_WIDTH } from './canvasZoom'
import { pageViewGroup, type PageViewInput } from './pageViewMenu'
import type { ResolvedGuideCategory } from './model/guideCategories'
import type { ViewMenuAction, ViewMenuSubmenu } from '../../molecules/ViewMenu'

const t = translations.en as T

const COLUMNS: ResolvedGuideCategory = { id: 'columns', name: 'Columns', color: '#be185d', isShown: true, isLocked: true }
const LETTER: ResolvedGuideCategory = { id: 'letter', name: 'Letter', color: '#0e7490', isShown: false, isLocked: false }
const UNCATEGORIZED: ResolvedGuideCategory = { id: null, name: null, color: '#1d4ed8', isShown: true, isLocked: false }

function input(overrides: Partial<PageViewInput> = {}): PageViewInput {
   return {
      zoom: FIT_WIDTH, onZoomCommand: () => {}, showRulers: true, onToggleRulers: () => {}, showGuides: true, onToggleGuides: () => {},
      guideCategories: [COLUMNS, LETTER, UNCATEGORIZED], onToggleGuideCategory: () => {}, onNewGuide: () => {},
      ...overrides,
   }
}

function guidesOf(group: ReturnType<typeof pageViewGroup>): ViewMenuSubmenu {
   const guides = group.items.find(item => item.id === 'guides')
   if (guides === undefined || !('kind' in guides)) throw new Error('Guides is not a submenu')
   return guides
}

function actionsOf(submenu: ViewMenuSubmenu): ViewMenuAction[] {
   return submenu.entries.filter((entry): entry is ViewMenuAction => 'id' in entry)
}

describe('View > Page view', () => {
   it('lists Rulers and Guides first, then the zoom items each in their run', () => {
      const group = pageViewGroup(input(), t)
      expect(group.header).toBe('Page view')
      expect(group.items.map(item => item.label)).toEqual(['Rulers', 'Guides', 'Zoom in', 'Zoom out', 'Fit width', 'Fit page', 'Actual size (100%)'])
      expect(group.items[0]).toMatchObject({ shortcut: 'Ctrl+R', checked: true, disabled: false })
      expect(group.items.filter(item => item.separatorBefore).map(item => item.id)).toEqual(['zoom-in', 'zoom-fit-width'])
   })

   it('toggles the rulers, unchecked while they are hidden', () => {
      const toggle = vi.fn()
      const group = pageViewGroup(input({ onZoomCommand: null, showRulers: false, onToggleRulers: toggle }), t)
      const rulers = group.items[0] as ViewMenuAction
      expect(rulers.checked).toBe(false)
      rulers.onSelect()
      expect(toggle).toHaveBeenCalledOnce()
   })

   it('disables its items while the page is not shown', () => {
      const group = pageViewGroup(input({ onZoomCommand: null, onToggleRulers: null, onToggleGuides: null, onToggleGuideCategory: null, onNewGuide: null }), t)
      expect(group.items.every(item => item.disabled)).toBe(true)
      expect(actionsOf(guidesOf(group)).every(action => action.disabled)).toBe(true)
   })

   it('reads in French', () => {
      const group = pageViewGroup(input({ onZoomCommand: null }), translations.fr as T)
      expect(group.header).toBe('Vue de la page')
      expect(group.items[0].label).toBe('Règles')
      expect(group.items[1].label).toBe('Repères')
      const labels = actionsOf(guidesOf(group)).map(action => action.label)
      expect(labels).toEqual(['Afficher les repères', 'Columns', 'Letter', 'Non classés', 'Nouveau repère...'])
   })
})

describe('View > Page view > Guides', () => {
   it('lists Show guides, a separator, one entry per category with Uncategorized last, a separator, then New guide', () => {
      const entries = guidesOf(pageViewGroup(input(), t)).entries
      expect(entries.map(entry => ('kind' in entry ? '---' : entry.label))).toEqual(['Show guides', '---', 'Columns', 'Letter', 'Uncategorized', '---', 'New guide...'])
   })

   it('checks Show guides with its shortcut, and runs the guides toggle', () => {
      const toggle = vi.fn()
      const [show] = actionsOf(guidesOf(pageViewGroup(input({ showGuides: false, onToggleGuides: toggle }), t)))
      expect(show).toMatchObject({ id: 'show-guides', shortcut: 'Ctrl+;', checked: false, disabled: false })
      show.onSelect()
      expect(toggle).toHaveBeenCalledOnce()
   })

   it('shows each category with its color, lock and check, and toggles it by id (null for Uncategorized)', () => {
      const toggle = vi.fn()
      const [, columns, letter, uncategorized] = actionsOf(guidesOf(pageViewGroup(input({ onToggleGuideCategory: toggle }), t)))
      expect(columns).toMatchObject({ swatch: '#be185d', locked: true, checked: true, disabled: false })
      expect(letter).toMatchObject({ swatch: '#0e7490', locked: false, checked: false })
      columns.onSelect()
      uncategorized.onSelect()
      expect(toggle.mock.calls).toEqual([['columns'], [null]])
   })

   it('greys the categories while Show guides is off and keeps their checks', () => {
      const [, columns, letter, uncategorized, newGuide] = actionsOf(guidesOf(pageViewGroup(input({ showGuides: false }), t)))
      expect([columns, letter, uncategorized].map(action => action.disabled)).toEqual([true, true, true])
      expect([columns, letter, uncategorized].map(action => action.checked)).toEqual([true, false, true])
      expect(newGuide.disabled).toBe(false)
   })

   it('opens the New guide window from its last entry', () => {
      const open = vi.fn()
      const entries = actionsOf(guidesOf(pageViewGroup(input({ onNewGuide: open }), t)))
      entries[entries.length - 1].onSelect()
      expect(open).toHaveBeenCalledOnce()
   })
})
