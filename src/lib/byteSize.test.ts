import { describe, it, expect } from 'vitest'
import { formatByteSize } from './byteSize'

const ENGLISH = { kilobytes: 'KB', megabytes: 'MB', decimalSeparator: '.' }
const FRENCH  = { kilobytes: 'Ko', megabytes: 'Mo', decimalSeparator: ',' }
const NO_BREAK_SPACE = String.fromCodePoint(0xa0)

describe('formatByteSize', () => {
   it('writes whole kilobytes under a megabyte, never zero', () => {
      expect(formatByteSize(48 * 1024, ENGLISH)).toBe(`48${NO_BREAK_SPACE}KB`)
      expect(formatByteSize(67, ENGLISH)).toBe(`1${NO_BREAK_SPACE}KB`)
   })

   it('writes megabytes to one decimal with the language separator', () => {
      expect(formatByteSize(2.4 * 1024 * 1024, ENGLISH)).toBe(`2.4${NO_BREAK_SPACE}MB`)
      expect(formatByteSize(2.4 * 1024 * 1024, FRENCH)).toBe(`2,4${NO_BREAK_SPACE}Mo`)
      expect(formatByteSize(48 * 1024, FRENCH)).toBe(`48${NO_BREAK_SPACE}Ko`)
   })
})
