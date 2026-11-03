import { describe, expect, it } from 'vitest'
import { levelNote, numberingPreviewLines } from './numberingPreview'
import { PRESET_RULES } from '../model/treeNumbering'
import type { NumberingLevel, NumberingRules } from '../model/types'

function level(style: NumberingLevel['style'], extra: Omit<NumberingLevel, 'style'> = {}): NumberingLevel {
   return { style, ...extra }
}

/** I. / A) / 1. */
const OUTLINE_FORM: NumberingRules = { levels: [level('upperRoman', { after: '.' }), level('upperAlpha', { after: ')' }), level('decimal', { after: '.' })] }

describe('the preview lines', () => {
   it('has one line per defined level and one for the levels past the last', () => {
      const lines = numberingPreviewLines(OUTLINE_FORM)
      expect(lines.map(line => line.level)).toEqual([1, 2, 3, 4])
      expect(lines.map(line => line.isDeeper)).toEqual([false, false, false, true])
   })

   it('shows each level as a progression that restarts under its parents', () => {
      expect(numberingPreviewLines(OUTLINE_FORM).map(line => line.text)).toEqual(['I., II., ...', 'A), B), ...', '1., 2., ...', '1., 2., ...'])
      expect(numberingPreviewLines(PRESET_RULES.letters).map(line => line.text)).toEqual(['1, 2, ...', '1.a, 1.b, ...', '1.a.i, 1.a.ii, ...', '1.a.i.i, 1.a.i.ii, ...'])
   })

   it('says no number for a level set to none and for the levels past the last when deeper is none', () => {
      const none: NumberingRules = { levels: [level('decimal', { after: '.' }), level('lowerAlpha', { after: ')' }), level('none')] }
      expect(numberingPreviewLines(none).map(line => line.text)).toEqual(['1., 2., ...', 'a), b), ...', null, null])
      const stops: NumberingRules = { ...OUTLINE_FORM, deeper: 'none' }
      expect(numberingPreviewLines(stops).map(line => line.text)).toEqual(['I., II., ...', 'A), B), ...', '1., 2., ...', null])
   })

   it('follows the join and the parents of a level', () => {
      const joined: NumberingRules = { levels: [level('decimal', { before: 'Art. ' }), level('decimal', { parents: true })], join: '-' }
      expect(numberingPreviewLines(joined).map(line => line.text)).toEqual(['Art. 1, Art. 2, ...', '1-1, 1-2, ...', '1-1-1, 1-1-2, ...'])
   })
})

describe('the note under a level card', () => {
   it('is none for a level that prints no number, whatever sits above it', () => {
      const rules: NumberingRules = { levels: [level('none'), level('none')] }
      expect(levelNote(rules, 0)).toBe('none')
      expect(levelNote(rules, 1)).toBe('none')
   })

   it('is noParents when every level above prints none, and nothing otherwise', () => {
      const rules: NumberingRules = { levels: [level('none'), level('upperAlpha', { after: ')' }), level('decimal', { parents: true })] }
      expect(levelNote(rules, 0)).toBe('none')
      expect(levelNote(rules, 1)).toBe('noParents')
      expect(levelNote(rules, 2)).toBeNull()
      expect(levelNote(OUTLINE_FORM, 1)).toBeNull()
   })
})
