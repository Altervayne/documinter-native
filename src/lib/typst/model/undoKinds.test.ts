import { describe, it, expect } from 'vitest'
import { COALESCE_MS, emptyHistory, HISTORY_DEPTH_CAP, recordEdit, type DocSnapshot, type RecordOptions } from '../../undoHistory'
import {
   TYPST_ACCENT_UNDO_KIND, TYPST_CAPTION_NUMBERS_UNDO_KIND, TYPST_GUIDE_CATEGORIES_UNDO_KIND, TYPST_HEADING_NUMBERING_UNDO_KIND, TYPST_STRUCTURE_UNDO_KIND, typstBodyStyleUndoKind, typstNamedStyleUndoKind, typstColumnWidthsUndoKind, typstGuideCategoryUndoKind, typstGuideColorUndoKind,
   isTypstTextUndoKind, typstGuideUndoKind, typstMasterUndoKind, typstPlacedFrameUndoKind, typstPropertyUndoKind, typstTextUndoKind,
} from './undoKinds'

describe('telling typed text from other kinds', () => {
   it('knows a text kind from a property or structure kind', () => {
      expect(isTypstTextUndoKind(typstTextUndoKind('a', { kind: 'richText' }))).toBe(true)
      expect(isTypstTextUndoKind(typstPropertyUndoKind('a', 'align'))).toBe(false)
      expect(isTypstTextUndoKind(TYPST_STRUCTURE_UNDO_KIND)).toBe(false)
   })
})

describe('undo kinds of text', () => {
   it('keys typing in a quote source apart from its passage, and the same source of one node alike', () => {
      const source = typstTextUndoKind('quote', { kind: 'attribution' })
      expect(source).toBe(typstTextUndoKind('quote', { kind: 'attribution' }))
      expect(source).not.toBe(typstTextUndoKind('quote', { kind: 'richText' }))
      expect(source).not.toBe(typstTextUndoKind('other', { kind: 'attribution' }))
   })
})

describe('undo kinds of placed items, columns and page templates', () => {
   it('gives a drag, a resize, a rotation and a nudge of one frame one key, apart from its other fields', () => {
      expect(typstPlacedFrameUndoKind('seal')).toBe(typstPlacedFrameUndoKind('seal'))
      expect(typstPlacedFrameUndoKind('seal')).not.toBe(typstPlacedFrameUndoKind('logo'))
      expect(typstPlacedFrameUndoKind('seal')).not.toBe(typstPropertyUndoKind('seal', 'lock'))
      expect(typstPlacedFrameUndoKind('seal')).not.toBe(TYPST_STRUCTURE_UNDO_KIND)
   })

   it('keys column widths per grid or table, and page template settings per master and setting', () => {
      expect(typstColumnWidthsUndoKind('grid')).not.toBe(typstColumnWidthsUndoKind('table'))
      expect(typstMasterUndoKind('master', 'margins')).not.toBe(typstMasterUndoKind('master', 'firstContentTop'))
      expect(typstMasterUndoKind('master', 'margins')).not.toBe(typstPropertyUndoKind('master', 'margins'))
   })

   it('keys guide edits per template, and a nudge per guide apart from every template setting', () => {
      expect(typstMasterUndoKind('master', 'guides')).not.toBe(typstMasterUndoKind('other', 'guides'))
      expect(typstGuideUndoKind('master', 'g1')).toBe(typstGuideUndoKind('master', 'g1'))
      expect(typstGuideUndoKind('master', 'g1')).not.toBe(typstGuideUndoKind('master', 'g2'))
      expect(typstGuideUndoKind('master', 'g1')).not.toBe(typstMasterUndoKind('master', 'guides'))
   })

   it('keys a guide\'s own color per guide, and each category setting per category, Uncategorized apart', () => {
      expect(typstGuideColorUndoKind('master', 'g1')).toBe(typstGuideColorUndoKind('master', 'g1'))
      expect(typstGuideColorUndoKind('master', 'g1')).not.toBe(typstGuideColorUndoKind('master', 'g2'))
      expect(typstGuideColorUndoKind('master', 'g1')).not.toBe(typstGuideUndoKind('master', 'g1'))
      expect(typstGuideCategoryUndoKind('columns', 'color')).not.toBe(typstGuideCategoryUndoKind('columns', 'locked'))
      expect(typstGuideCategoryUndoKind('columns', 'color')).not.toBe(typstGuideCategoryUndoKind('frame', 'color'))
      expect(typstGuideCategoryUndoKind(null, 'locked')).not.toBe(typstGuideCategoryUndoKind('columns', 'locked'))
      expect(TYPST_GUIDE_CATEGORIES_UNDO_KIND).not.toBe(typstGuideCategoryUndoKind(null, 'name'))
   })
})

describe('guide edits in the undo history', () => {
   const before = {} as DocSnapshot

   function stepsAfter(edits: [string, RecordOptions][]): number {
      let history = emptyHistory()
      edits.forEach(([kind, options], index) => {
         history = recordEdit(history, before, kind, 1000 + index * 100, COALESCE_MS, HISTORY_DEPTH_CAP, options)
      })
      return history.undo.length
   }

   it('records each add, move, delete, clear and lock as its own step, however quickly they follow', () => {
      const guides = typstMasterUndoKind('master', 'guides')
      const lock = typstGuideCategoryUndoKind(null, 'locked')
      const structural = { coalesce: false, touched: [] }
      expect(stepsAfter([[guides, structural], [guides, structural], [guides, structural], [lock, structural], [lock, structural]])).toBe(5)
   })

   it('makes a held arrow key on one guide one step, and a nudge of another guide a step of its own', () => {
      const nudge = typstGuideUndoKind('master', 'g1')
      expect(stepsAfter([[nudge, {}], [nudge, {}], [nudge, {}]])).toBe(1)
      expect(stepsAfter([[nudge, {}], [nudge, {}], [typstGuideUndoKind('master', 'g2'), {}]])).toBe(2)
   })

   it('makes a color drag on one guide or one category one step, and each category add or delete its own', () => {
      expect(stepsAfter([[typstGuideColorUndoKind('master', 'g1'), {}], [typstGuideColorUndoKind('master', 'g1'), {}]])).toBe(1)
      expect(stepsAfter([[typstGuideCategoryUndoKind('columns', 'color'), {}], [typstGuideCategoryUndoKind('columns', 'color'), {}]])).toBe(1)
      const structural = { coalesce: false, touched: [] }
      expect(stepsAfter([[TYPST_GUIDE_CATEGORIES_UNDO_KIND, structural], [TYPST_GUIDE_CATEGORIES_UNDO_KIND, structural]])).toBe(2)
   })
})

describe('undo kinds of styles', () => {
   it('keys each field of each style apart, and the accent and the numbering from all of them', () => {
      const kinds = [
         typstBodyStyleUndoKind('sizePt'), typstBodyStyleUndoKind('color'), typstNamedStyleUndoKind('h1', 'sizePt'), typstNamedStyleUndoKind('h1', 'color'),
         typstNamedStyleUndoKind('h2', 'sizePt'), TYPST_ACCENT_UNDO_KIND, TYPST_HEADING_NUMBERING_UNDO_KIND, TYPST_CAPTION_NUMBERS_UNDO_KIND,
      ]
      expect(new Set(kinds).size).toBe(kinds.length)
      expect(typstNamedStyleUndoKind('h1', 'sizePt')).toBe(typstNamedStyleUndoKind('h1', 'sizePt'))
      expect(kinds.some(isTypstTextUndoKind)).toBe(false)
   })
})
