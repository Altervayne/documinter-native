import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { PANE_SHORTCUT_KEYS } from '../workspacePanes'
import { SHORTCUTS, SHORTCUT_GROUPS, shortcutById } from './shortcutRegistry'

// The registry is data: these tests hold its shape, its order (the Settings list shows it as it stands) and the
// words it points at.

const GROUP_ORDER = ['app', 'page', 'documint', 'clipboard', 'zoom', 'guides', 'sample', 'binder']

const IDS_BY_GROUP: Record<string, string[]> = {
   app: [
      'newDocument', 'settings', 'backToDocuments', 'save', 'export', 'undo', 'redo',
      'toggleWysiwyg', 'toggleMarkdown', 'toggleTypstCanvas', 'toggleTypstSource',
   ],
   page: ['nodeMenu', 'editInWindow', 'duplicate', 'moveUp', 'moveDown', 'bringForward', 'sendBackward', 'bringToFront', 'sendToBack', 'delete', 'rulers', 'penTool', 'pickStacked', 'nextField', 'previousField', 'bold', 'italic', 'link'],
   documint: ['blockSelectGrip', 'blockSelectFromText', 'blockPrevious', 'blockNext', 'blockEdit', 'blockDelete'],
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

   it('words the Documint canvas group and the shared Clipboard hint in both languages, accents kept', () => {
      const documint = SHORTCUT_GROUPS.find(group => group.id === 'documint')!
      const clipboard = SHORTCUT_GROUPS.find(group => group.id === 'clipboard')!
      expect(translations.en[documint.titleKey]).toBe('Documint canvas')
      expect(translations.fr[documint.titleKey]).toBe('Canevas Documint')
      expect(translations.en[documint.hintKey!]).toBe('Act on the selected block')
      expect(translations.fr[documint.hintKey!]).toBe('Agissent sur le bloc s\u00e9lectionn\u00e9')
      expect(translations.en[clipboard.hintKey!]).toBe('Typst page, selected Documint block and Structure panel')
      expect(translations.fr[clipboard.hintKey!]).toBe('Page Typst, bloc Documint s\u00e9lectionn\u00e9 et panneau Structure')
      const rows = SHORTCUTS.filter(definition => definition.group === 'documint')
      expect(rows.map(row => translations.fr[row.actionKey])).toEqual([
         'S\u00e9lectionner un bloc par sa poign\u00e9e',
         'S\u00e9lectionner le bloc en cours de saisie (encore : son conteneur, puis aucun)',
         'Bloc pr\u00e9c\u00e9dent',
         'Bloc suivant',
         'Saisir dans le bloc s\u00e9lectionn\u00e9',
         'Supprimer le bloc s\u00e9lectionn\u00e9',
      ])
      expect(rows.map(row => translations.en[row.actionKey])).toEqual([
         'Select a block by its handle',
         'Select the block you are typing in (again: its container, then none)',
         'Previous block',
         'Next block',
         'Type in the selected block',
         'Delete the selected block',
      ])
      expect(translations.en[rows[1].hintKey!]).toBe('While typing in a block')
      expect(translations.fr[rows[1].hintKey!]).toBe('En saisie dans un bloc')
   })

   it('keeps the Documint canvas keys on the chords the canvas reads', () => {
      expect(shortcutById('blockSelectGrip').bindings).toEqual([{ key: { kind: 'click' } }])
      expect(shortcutById('blockSelectFromText').bindings).toEqual([{ key: { kind: 'named', name: 'Escape' } }])
      expect(shortcutById('blockPrevious').bindings).toEqual([{ key: { kind: 'named', name: 'ArrowUp' } }])
      expect(shortcutById('blockNext').bindings).toEqual([{ key: { kind: 'named', name: 'ArrowDown' } }])
      expect(shortcutById('blockEdit').bindings).toEqual([{ key: { kind: 'named', name: 'Enter' } }])
      expect(shortcutById('blockDelete').bindings).toEqual([{ key: { kind: 'named', name: 'Delete' } }])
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
