import { describe, expect, it } from 'vitest'

import { readPercentText } from './numberText'

// A typed percent: a number with one optional percent sign after it.

describe('reading a typed percent', () => {
   it('takes the number alone or followed by a percent sign, spaced or not', () => {
      for (const text of ['50', '50 %', '50%', ' 50  % ']) expect(readPercentText(text)).toEqual({ kind: 'number', value: 50 })
      expect(readPercentText('33,3333 %')).toEqual({ kind: 'number', value: 33.3333 })
   })

   it('reads nothing as empty and anything else as invalid', () => {
      expect(readPercentText('')).toEqual({ kind: 'empty' })
      expect(readPercentText(' % ')).toEqual({ kind: 'empty' })
      expect(readPercentText('5 % 0')).toEqual({ kind: 'invalid' })
      expect(readPercentText('%50')).toEqual({ kind: 'invalid' })
      expect(readPercentText('abc')).toEqual({ kind: 'invalid' })
   })
})
