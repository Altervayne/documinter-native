import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { PANE_SHORTCUT_KEYS } from '../workspacePanes'
import { SHORTCUTS, SHORTCUT_GROUPS, shortcutById } from './shortcutRegistry'

// The registry is data: these tests hold its shape, its order (the Settings list shows it as it stands) and the
// words it points at.

const GROUP_ORDER = ['app', 'page', 'clipboard', 'zoom', 'guides', 'sample', 'binder']

const IDS_BY_GROUP: Record<string, string[]> = {
   app: [
      'newDocument', 'settings', 'backToDocuments', 'save', 'export', 'undo', 'redo',
      'toggleWysiwyg', 'toggleMarkdown', 'toggleTypstCanvas', 'toggleTypstSource',
   ],
   page: ['nodeMenu', 'editInWindow', 'duplicate', 'moveUp', 'moveDown', 'bringForward', 'sendBackward', 'bringToFront', 'sendToBack', 'delete', 'rulers', 'penTool', 'pickStacked', 'nextField', 'previousField', 'bold', 'italic', 'link'],
   clipboard: ['cut', 'copy', 'paste'],
   zoom: ['zoomIn', 'zoomOut', 'zoomFitWidth', 'zoomActual'],
   guides: ['guides', 'guideDelete', 'guideNudge', 'guideNudgeTen', 'guideLetGo'],
   sample: ['sampleAddBelow', 'sampleIndent', 'sampleOutdent', 'sampleMoveUp', 'sampleMoveDown', 'sampleDelete', 'sampleNewLine', 'sampleRevert'],
   binder: ['openBinder', 'switchBinder', 'folderConfirm', 'folderCancel'],
}

describe('the registry', () => {
   it('names each shortcut once, in a group that exists, with at least one binding', () => {
      expect(new Set(SHORTCUTS.map(definition => definition.id)).size).toBe(SHORTCUTS.length)
      const groups = SHORTCUT_GROUPS.map(group => group.id)
      for (const definition of SHORTCUTS) {
         expect(groups, definition.id).toContain(definition.group)
         expect(definition.bindings.length, definition.id).toBeGreaterThan(0)
      }
   })

   it('lists the groups and the rows of each in the order of the Settings list', () => {
      expect(SHORTCUT_GROUPS.map(group => group.id)).toEqual(GROUP_ORDER)
      for (const group of SHORTCUT_GROUPS) {
         expect(SHORTCUTS.filter(definition => definition.group === group.id).map(definition => definition.id), group.id).toEqual(IDS_BY_GROUP[group.id])
      }
      expect(SHORTCUTS.map(definition => definition.group)).toEqual([...SHORTCUTS.map(definition => definition.group)].sort((first, second) => GROUP_ORDER.indexOf(first) - GROUP_ORDER.indexOf(second)))
   })

   it('points every action, hint and title at a string both languages have', () => {
      const keys = [
         ...SHORTCUTS.flatMap(definition => [definition.actionKey, ...definition.hintKey === undefined ? [] : [definition.hintKey]]),
         ...SHORTCUT_GROUPS.flatMap(group => [group.titleKey, ...group.hintKey === undefined ? [] : [group.hintKey]]),
      ]
      for (const key of keys) {
         expect(translations.en[key], key).not.toBe('')
         expect(translations.fr[key], key).not.toBe('')
      }
   })

   it('marks only the Binder switcher as desktop-only', () => {
      expect(SHORTCUTS.filter(definition => definition.nativeOnly === true).map(definition => definition.id)).toEqual(['switchBinder'])
   })

   it('finds a shortcut by id', () => {
      expect(shortcutById('redo').bindings).toHaveLength(2)
   })

   it('gives every workspace pane a shortcut', () => {
      for (const id of Object.values(PANE_SHORTCUT_KEYS)) expect(shortcutById(id).id).toBe(id)
   })
})
