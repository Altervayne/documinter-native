import { describe, it, expect } from 'vitest'
import {
   TYPST_STRUCTURE_UNDO_KIND, typstColumnWidthsUndoKind, typstMasterUndoKind, typstPlacedFrameUndoKind, typstPropertyUndoKind,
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
})
