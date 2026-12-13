import { describe, expect, it, vi } from 'vitest'

// A fresh module per test: the pages near the view live in module state.
async function freshModule() {
   vi.resetModules()
   return import('./fieldPages')
}

describe('fieldPagesWanted', () => {
   it('asks for the pages near the view and the caret page, ascending', async () => {
      const { fieldPagesWanted, noteFieldPageNear } = await freshModule()
      noteFieldPageNear(5, true)
      noteFieldPageNear(3, true)
      noteFieldPageNear(5, false)
      expect(fieldPagesWanted(9)).toEqual([3, 9])
      expect(fieldPagesWanted(null)).toEqual([3])
   })
})

describe('onFieldPagesMissing', () => {
   it('calls once for the pages coming near together, and not for a page already walked', async () => {
      const { noteFieldPageNear, noteFieldPagesWalked, onFieldPagesMissing } = await freshModule()
      const listener = vi.fn()
      onFieldPagesMissing(listener)
      noteFieldPagesWalked(new Set([0]))
      noteFieldPageNear(0, true)
      await Promise.resolve()
      expect(listener).not.toHaveBeenCalled()
      noteFieldPageNear(1, true)
      noteFieldPageNear(2, true)
      await Promise.resolve()
      expect(listener).toHaveBeenCalledTimes(1)
   })
})
