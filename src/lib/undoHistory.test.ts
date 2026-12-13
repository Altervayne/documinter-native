import { describe, it, expect } from 'vitest'
import {
   emptyHistory,
   recordEdit,
   applyUndo,
   applyRedo,
   canUndo,
   canRedo,
   historyLimitsOf,
   COALESCE_MS,
   HISTORY_DEPTH_CAP,
   TYPST_HISTORY_DEPTH_CAP,
   TYPST_TEXT_COALESCE_MS,
   type DocSnapshot,
   type UndoHistory,
} from './undoHistory'

// A snapshot tagged by a marker so tests can assert which slice was restored; the reducer treats a
// snapshot as opaque.
function snap(marker: string): DocSnapshot {
   return {
      kind:      'documint',
      meta:      { title: marker, fields: [] },
      sections:  [],
      docTheme:  'light',
      docAccent: '#000000',
   }
}

const COALESCE = 500
const CAP = 50

describe('undoHistory reducer', () => {
   it('starts empty', () => {
      const history = emptyHistory()
      expect(canUndo(history)).toBe(false)
      expect(canRedo(history)).toBe(false)
   })

   it('records a distinct edit as one undo entry', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      expect(history.undo).toHaveLength(1)
      expect(canUndo(history)).toBe(true)
      expect(canRedo(history)).toBe(false)
   })

   it('undo restores the pre-edit slice and enables redo', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('before'), 'sections', 1000, COALESCE, CAP)
      const result = applyUndo(history, snap('after'))
      expect(result).not.toBeNull()
      expect(result!.snapshot.meta.title).toBe('before')
      expect(canUndo(result!.history)).toBe(false)
      expect(canRedo(result!.history)).toBe(true)
   })

   it('redo re-applies the undone slice', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('before'), 'sections', 1000, COALESCE, CAP)
      const undone = applyUndo(history, snap('after'))!
      const redone = applyRedo(undone.history, snap('before'), CAP)
      expect(redone).not.toBeNull()
      expect(redone!.snapshot.meta.title).toBe('after')
      expect(canRedo(redone!.history)).toBe(false)
      expect(canUndo(redone!.history)).toBe(true)
   })

   it('undo on an empty stack returns null', () => {
      expect(applyUndo(emptyHistory(), snap('x'))).toBeNull()
   })

   it('redo on an empty stack returns null', () => {
      expect(applyRedo(emptyHistory(), snap('x'), CAP)).toBeNull()
   })

   it('coalesces consecutive same-kind edits within the window into one entry', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a0'), 'presentation', 1000, COALESCE, CAP)
      history = recordEdit(history, snap('a1'), 'presentation', 1100, COALESCE, CAP)
      history = recordEdit(history, snap('a2'), 'presentation', 1200, COALESCE, CAP)
      expect(history.undo).toHaveLength(1)
      // The kept restore point is the FIRST edit's pre-slice, so one undo reverts the whole burst.
      const undone = applyUndo(history, snap('after'))!
      expect(undone.snapshot.meta.title).toBe('a0')
   })

   it('slides the coalescing window on each merge so a long drag stays one entry', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a0'), 'format', 1000, COALESCE, CAP)
      // Each step is 400ms after the previous: over the 500ms window individually, but the window
      // slides, so the whole gesture merges.
      history = recordEdit(history, snap('a1'), 'format', 1400, COALESCE, CAP)
      history = recordEdit(history, snap('a2'), 'format', 1800, COALESCE, CAP)
      expect(history.undo).toHaveLength(1)
   })

   it('does not coalesce a different kind', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      history = recordEdit(history, snap('b'), 'format', 1050, COALESCE, CAP)
      expect(history.undo).toHaveLength(2)
   })

   it('does not coalesce the same kind past the window', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      history = recordEdit(history, snap('b'), 'sections', 2000, COALESCE, CAP)
      expect(history.undo).toHaveLength(2)
   })

   it('clears the redo stack when a new edit lands', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      const undone = applyUndo(history, snap('after'))!
      expect(canRedo(undone.history)).toBe(true)
      const next = recordEdit(undone.history, snap('c'), 'sections', 3000, COALESCE, CAP)
      expect(canRedo(next)).toBe(false)
   })

   it('does not coalesce across an undo', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      const undone = applyUndo(history, snap('after'))!
      // A same-kind edit right after the undo must start a fresh entry, not merge into the pre-undo one.
      const next = recordEdit(undone.history, snap('c'), 'sections', 1050, COALESCE, CAP)
      expect(next.undo).toHaveLength(1)
      expect(next.undo[0].snapshot.meta.title).toBe('c')
   })

   it('caps the undo depth, dropping the oldest entries', () => {
      let history: UndoHistory = emptyHistory()
      const cap = 3
      for (let index = 0; index < 6; index += 1) {
         // Distinct kinds so nothing coalesces; each is its own entry.
         history = recordEdit(history, snap(`s${index}`), `k${index}`, 1000 + index * 1000, COALESCE, cap)
      }
      expect(history.undo).toHaveLength(3)
      expect(history.undo.map(entry => entry.snapshot.meta.title)).toEqual(['s3', 's4', 's5'])
   })

   it('caps the undo depth on redo too', () => {
      const cap = 2
      const history: UndoHistory = {
         undo:       [{ snapshot: snap('u0'), touched: [] }, { snapshot: snap('u1'), touched: [] }],
         redo:       [{ snapshot: snap('r0'), touched: [] }],
         lastKind:   null,
         lastEditAt: 0,
      }
      const redone = applyRedo(history, snap('current'), cap)!
      expect(redone.history.undo).toHaveLength(2)
      expect(redone.history.undo.map(entry => entry.snapshot.meta.title)).toEqual(['u1', 'current'])
   })

   it('never coalesces a structural edit, and the next like edit opens a fresh entry', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('typing'), 'typst-text:a:richText', 1000, COALESCE, CAP)
      history = recordEdit(history, snap('delete'), 'typst-structure', 1010, COALESCE, CAP, { coalesce: false })
      history = recordEdit(history, snap('delete-again'), 'typst-structure', 1020, COALESCE, CAP, { coalesce: false })
      expect(history.undo.map(entry => entry.snapshot.meta.title)).toEqual(['typing', 'delete', 'delete-again'])
      history = recordEdit(history, snap('typing-2'), 'typst-text:a:richText', 1030, COALESCE, CAP)
      expect(history.undo).toHaveLength(4)
   })

   it('hands back the touched ids on undo and again on redo', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('before'), 'typst-structure', 1000, COALESCE, CAP, { coalesce: false, touched: ['node-1'] })
      const undone = applyUndo(history, snap('after'))!
      expect(undone.touched).toEqual(['node-1'])
      const redone = applyRedo(undone.history, snap('before'), CAP)!
      expect(redone.touched).toEqual(['node-1'])
   })

   it('merges the touched ids of a coalesced burst', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'typst-prop:x:align', 1000, COALESCE, CAP, { touched: ['x'] })
      history = recordEdit(history, snap('b'), 'typst-prop:x:align', 1100, COALESCE, CAP, { touched: ['x', 'y'] })
      expect(history.undo).toHaveLength(1)
      expect(history.undo[0].touched).toEqual(['x', 'y'])
   })

   it('hands back the caret recorded with an edit on undo, and the caret at the undo on redo', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('before'), 'typst-text:a:richText', 1000, COALESCE, CAP, { caret: 'caret-before' })
      const undone = applyUndo(history, snap('after'), 'caret-after')!
      expect(undone.caret).toBe('caret-before')
      const redone = applyRedo(undone.history, snap('before'), CAP, 'caret-before-again')!
      expect(redone.caret).toBe('caret-after')
      expect(redone.history.undo[0].caret).toBe('caret-before-again')
   })

   it('keeps the first caret of a coalesced burst', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'typst-text:a:richText', 1000, COALESCE, CAP, { caret: 'first' })
      history = recordEdit(history, snap('b'), 'typst-text:a:richText', 1100, COALESCE, CAP, { caret: 'second' })
      expect(history.undo).toHaveLength(1)
      expect(history.undo[0].caret).toBe('first')
   })

   it('leaves an entry without a caret when none is given', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'sections', 1000, COALESCE, CAP)
      expect('caret' in history.undo[0]).toBe(false)
      expect(applyUndo(history, snap('after'))!.caret).toBeUndefined()
   })

   it('gives a Typst tab 200 steps and typed text a 1 s window, and leaves Documint at 50 steps and 500 ms', () => {
      expect(historyLimitsOf(true, true)).toEqual({ coalesceMs: TYPST_TEXT_COALESCE_MS, depthCap: TYPST_HISTORY_DEPTH_CAP })
      expect(historyLimitsOf(true, false)).toEqual({ coalesceMs: COALESCE_MS, depthCap: 200 })
      expect(historyLimitsOf(false, false)).toEqual({ coalesceMs: 500, depthCap: 50 })
      expect(historyLimitsOf(false, true)).toEqual({ coalesceMs: 500, depthCap: HISTORY_DEPTH_CAP })
   })

   it('keeps 200 Typst steps and drops the oldest past them', () => {
      let history: UndoHistory = emptyHistory()
      for (let index = 0; index < 205; index += 1) {
         history = recordEdit(history, snap(`s${index}`), `k${index}`, 1000 + index * 10000, COALESCE, TYPST_HISTORY_DEPTH_CAP)
      }
      expect(history.undo).toHaveLength(200)
      expect(history.undo[0].snapshot.meta.title).toBe('s5')
   })

   it('coalesces typed text across a gap a Documint edit would not merge over', () => {
      const typed = (window: number): UndoHistory => {
         let history = emptyHistory()
         history = recordEdit(history, snap('a'), 'typst-text:a:richText', 1000, window, CAP)
         return recordEdit(history, snap('b'), 'typst-text:a:richText', 1800, window, CAP)
      }
      expect(typed(TYPST_TEXT_COALESCE_MS).undo).toHaveLength(1)
      expect(typed(COALESCE_MS).undo).toHaveLength(2)
   })

   it('opens a new entry for a step that opens but lets the next like edit merge into it', () => {
      let history = emptyHistory()
      history = recordEdit(history, snap('a'), 'typst-text:a:richText', 1000, COALESCE, CAP)
      history = recordEdit(history, snap('b'), 'typst-text:a:richText', 1100, COALESCE, CAP, { opensStep: true })
      history = recordEdit(history, snap('c'), 'typst-text:a:richText', 1200, COALESCE, CAP)
      expect(history.undo.map(entry => entry.snapshot.meta.title)).toEqual(['a', 'b'])
   })
})
