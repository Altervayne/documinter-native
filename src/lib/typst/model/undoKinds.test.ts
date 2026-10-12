import { describe, it, expect } from 'vitest'
import { COALESCE_MS, emptyHistory, HISTORY_DEPTH_CAP, recordEdit, type DocSnapshot, type RecordOptions } from '../../undoHistory'
import {
   TYPST_STRUCTURE_UNDO_KIND, typstColumnWidthsUndoKind, typstGuideUndoKind, typstMasterUndoKind, typstPlacedFrameUndoKind, typstPropertyUndoKind,
} from './undoKinds'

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
      expect(typstMasterUndoKind('master', 'guides')).not.toBe(typstMasterUndoKind('master', 'guidesLocked'))
      expect(typstMasterUndoKind('master', 'guides')).not.toBe(typstMasterUndoKind('other', 'guides'))
      expect(typstGuideUndoKind('master', 'g1')).toBe(typstGuideUndoKind('master', 'g1'))
      expect(typstGuideUndoKind('master', 'g1')).not.toBe(typstGuideUndoKind('master', 'g2'))
      expect(typstGuideUndoKind('master', 'g1')).not.toBe(typstMasterUndoKind('master', 'guides'))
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
      const lock = typstMasterUndoKind('master', 'guidesLocked')
      const structural = { coalesce: false, touched: [] }
      expect(stepsAfter([[guides, structural], [guides, structural], [guides, structural], [lock, structural], [lock, structural]])).toBe(5)
   })

   it('makes a held arrow key on one guide one step, and a nudge of another guide a step of its own', () => {
      const nudge = typstGuideUndoKind('master', 'g1')
      expect(stepsAfter([[nudge, {}], [nudge, {}], [nudge, {}]])).toBe(1)
      expect(stepsAfter([[nudge, {}], [nudge, {}], [typstGuideUndoKind('master', 'g2'), {}]])).toBe(2)
   })
})
