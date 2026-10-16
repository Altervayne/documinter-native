import { describe, expect, it } from 'vitest'

import { buildSampleCellsDocument } from '../pressGate/sampleCellsDocument'
import { pickerHexOf, sampleColorsOf, writtenColor } from './sampleColors'

// How the Sample data window's color cells read a value for the picker, write a pick back, and offer the colors
// the sample already holds.

describe('pickerHexOf', () => {
   it('gives the eight digit form the picker works in, in lower case, whatever form the value is written in', () => {
      expect(pickerHexOf('#2F6B4F')).toBe('#2f6b4fff')
      expect(pickerHexOf('2f6b4f')).toBe('#2f6b4fff')
      expect(pickerHexOf('abc')).toBe('#aabbccff')
      expect(pickerHexOf('#fc0a')).toBe('#ffcc00aa')
      expect(pickerHexOf(' #e66100 ')).toBe('#e66100ff')
      expect(pickerHexOf('#2f6b4f80')).toBe('#2f6b4f80')
   })

   it('opens a value that is no color on opaque black', () => {
      for (const value of ['nope', '#12345', '', null, 42, undefined]) expect(pickerHexOf(value), String(value)).toBe('#000000ff')
   })
})

describe('writtenColor', () => {
   it('writes #rrggbb when opaque and #rrggbbaa otherwise, in lower case', () => {
      expect(writtenColor('#2F6B4FFF')).toBe('#2f6b4f')
      expect(writtenColor('#2f6b4f80')).toBe('#2f6b4f80')
      expect(writtenColor('#2f6b4ffe')).toBe('#2f6b4ffe')
      expect(writtenColor('#000000ff')).toBe('#000000')
   })

   it('reads back as the color it was', () => {
      for (const picked of ['#1a5fb4ff', '#c01c2880', '#00000000']) expect(pickerHexOf(writtenColor(picked))).toBe(picked)
   })
})

describe('sampleColorsOf', () => {
   it('lists the colors the sample holds, each once, in order, a value that is no color left out', () => {
      const sheet = buildSampleCellsDocument({ brand: 'nope' })
      expect(sampleColorsOf(sheet.press!, sheet.press!.samples[0].json)).toEqual(['#2f6b4f', '#c01c2880', '#1a5fb4'])
      const same = buildSampleCellsDocument({ brand: '#2F6B4F' })
      expect(sampleColorsOf(same.press!, same.press!.samples[0].json)).toEqual(['#2f6b4f', '#c01c2880', '#1a5fb4'])
   })

   it('lists none for text that is not a JSON object', () => {
      const sheet = buildSampleCellsDocument()
      expect(sampleColorsOf(sheet.press!, '[1, 2')).toEqual([])
   })
})
