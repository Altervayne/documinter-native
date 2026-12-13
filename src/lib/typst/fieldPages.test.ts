import { describe, expect, it, vi } from 'vitest'

// A fresh module per test: the pages near the view live in module state.
async function freshModule() {
   vi.resetModules()
   return import('./fieldPages')
}

describe('fieldPagesWanted', () => {
   it('asks for the pages near the view, the caret page and the crossed-to page, ascending', async () => {
      const { fieldPagesWanted, noteCrossingPage, noteFieldPageNear } = await freshModule()
      noteFieldPageNear('tab', 5, true)
      noteFieldPageNear('tab', 3, true)
      noteFieldPageNear('tab', 5, false)
      expect(fieldPagesWanted('tab', 9)).toEqual([3, 9])
      expect(fieldPagesWanted('tab', null)).toEqual([3])
      noteCrossingPage('tab', 40)
      expect(fieldPagesWanted('tab', null)).toEqual([3, 40])
      noteCrossingPage('tab', null)
      expect(fieldPagesWanted('tab', null)).toEqual([3])
   })

   it('keeps each document to its own pages, two panes on one document adding up', async () => {
      const { fieldPagesWanted, noteFieldPageNear } = await freshModule()
      noteFieldPageNear('first', 2, true)
      noteFieldPageNear('first', 7, true)
      noteFieldPageNear('second', 4, true)
      expect(fieldPagesWanted('first', null)).toEqual([2, 7])
      expect(fieldPagesWanted('second', null)).toEqual([4])
   })
})

describe('onFieldPagesMissing', () => {
   it('calls once for the pages coming near together, and not for a page already walked', async () => {
      const { noteFieldPageNear, noteFieldPagesWalked, onFieldPagesMissing } = await freshModule()
      const listener = vi.fn()
      onFieldPagesMissing(listener)
      noteFieldPagesWalked('tab', new Set([0]))
      noteFieldPageNear('tab', 0, true)
      await Promise.resolve()
      expect(listener).not.toHaveBeenCalled()
      noteFieldPageNear('tab', 1, true)
      noteFieldPageNear('tab', 2, true)
      await Promise.resolve()
      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener).toHaveBeenCalledWith('tab')
   })

   it('names a page missing in its own document, whatever another document walked', async () => {
      const { noteFieldPageNear, noteFieldPagesWalked, onFieldPagesMissing } = await freshModule()
      const listener = vi.fn()
      onFieldPagesMissing(listener)
      noteFieldPagesWalked('first', new Set([3]))
      noteFieldPageNear('second', 3, true)
      await Promise.resolve()
      expect(listener).toHaveBeenCalledWith('second')
   })
})
