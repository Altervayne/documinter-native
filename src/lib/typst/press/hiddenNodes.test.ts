import { describe, expect, it } from 'vitest'

import { buildPressFixture } from '../model/fixtures'
import { hiddenFlowIndices } from './hiddenNodes'
import type { TypstDocument } from '../model/types'

// The invoice fixture's "paid" callout shows when "payment" has a value: the long sample has one, the short one
// does not.

describe('hiddenFlowIndices', () => {
   it('names the flow index of a block the active sample hides, and none when it prints', () => {
      const document = buildPressFixture()
      const paidIndex = document.flow.findIndex(node => node.id === 'paid')
      expect(hiddenFlowIndices(document).has(paidIndex)).toBe(false)
      const short: TypstDocument = { ...document, press: { ...document.press!, activeSample: 'short' } }
      expect([...hiddenFlowIndices(short)]).toEqual([paidIndex])
   })
})
