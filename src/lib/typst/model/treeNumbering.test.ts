import { describe, it, expect } from 'vitest'
import {
   ancestorsAllNone, anyParentsPrinted, counterText, customFrom, firstOutline, isValidNumbering, levelRuleAt, numberedOutline, numberingProblem,
   outlinePathText, PRESET_RULES, progressionText, rulesOfNumbering, storedNumbering, withLevelAdded, withLevelRemoved,
} from './treeNumbering'
import { outlineText } from './ruleEvaluation'
import type { NumberingLevel, NumberingRules } from './types'

// ############
// # FIXTURES #
// ############

function level(style: NumberingLevel['style'], extra: Omit<NumberingLevel, 'style'> = {}): NumberingLevel {
   return { style, ...extra }
}

/** I. / A) / 1. */
const OUTLINE_FORM: NumberingRules = { levels: [level('upperRoman', { after: '.' }), level('upperAlpha', { after: ')' }), level('decimal', { after: '.' })] }

/** Art. 1 / 1.1 / 1.1.a) */
const ARTICLES: NumberingRules = { levels: [level('decimal', { before: 'Art. ' }), level('decimal', { parents: true }), level('lowerAlpha', { parents: true, after: ')' })] }

/** Counters of an item `depth` levels down under parents numbered 1, its own counter `own`. */
function counters(depth: number, own: number): number[] {
   return [...Array.from({ length: depth }, () => 1), own]
}

// ############
// # COUNTING #
// ############

describe('a counter in each style', () => {
   it('writes decimal, letters (past z as Typst counts), roman numerals and nothing', () => {
      expect(counterText('decimal', 12)).toBe('12')
      expect([1, 26, 27, 28, 52, 53, 702, 703].map(value => counterText('lowerAlpha', value))).toEqual(['a', 'z', 'aa', 'ab', 'az', 'ba', 'zz', 'aaa'])
      expect(counterText('upperAlpha', 28)).toBe('AB')
      expect([1, 4, 9, 14, 40, 1994, 3999].map(value => counterText('lowerRoman', value))).toEqual(['i', 'iv', 'ix', 'xiv', 'xl', 'mcmxciv', 'mmmcmxcix'])
      expect(counterText('upperRoman', 14)).toBe('XIV')
      expect(counterText('lowerRoman', 4000)).toBe('i\u0305v\u0305')
      expect(counterText('none', 5)).toBe('')
   })
})

// ###########
// # NUMBERS #
// ###########

describe('the number an item prints', () => {
   it('follows the rule of its level, before and after wrapping that level alone', () => {
      expect(numberedOutline(OUTLINE_FORM, [2])).toBe('II.')
      expect(numberedOutline(OUTLINE_FORM, [2, 3])).toBe('C)')
      expect(numberedOutline(OUTLINE_FORM, [2, 3, 4])).toBe('4.')
      expect(numberedOutline(ARTICLES, [1])).toBe('Art. 1')
      expect(numberedOutline(ARTICLES, [1, 2])).toBe('1.2')
      expect(numberedOutline(ARTICLES, [1, 2, 3])).toBe('1.2.c)')
   })

   it('repeats the last rule past the list, or prints nothing when deeper says none', () => {
      expect(numberedOutline(OUTLINE_FORM, [1, 1, 1, 7])).toBe('7.')
      expect(numberedOutline({ ...OUTLINE_FORM, deeper: 'none' }, [1, 1, 1, 7])).toBe('')
      expect(numberedOutline({ ...OUTLINE_FORM, deeper: 'none' }, [1, 1, 7])).toBe('7.')
      expect(levelRuleAt(OUTLINE_FORM, 9)).toEqual(level('decimal', { after: '.' }))
      expect(levelRuleAt({ ...OUTLINE_FORM, deeper: 'none' }, 3)).toBeNull()
   })

   it('prints nothing at a level set to none and keeps counting its rows for the levels below', () => {
      const rules: NumberingRules = { levels: [level('decimal', { after: '.' }), level('lowerAlpha', { after: ')' }), level('none')] }
      expect(numberedOutline(rules, [1, 1, 5])).toBe('')
      const below: NumberingRules = { levels: [level('decimal'), level('none'), level('upperAlpha', { parents: true })] }
      expect(numberedOutline(below, [3, 9, 2])).toBe('3.B')
   })

   it('skips an ancestor level that prints no number, down to the first level', () => {
      const rules: NumberingRules = { levels: [level('none'), level('upperAlpha', { after: ')' }), level('decimal', { parents: true })] }
      expect(numberedOutline(rules, [4])).toBe('')
      expect(numberedOutline(rules, [4, 2])).toBe('B)')
      expect(numberedOutline(rules, [4, 2, 3])).toBe('B.3')
   })

   it('numbers five levels and repeats the fifth at the sixth', () => {
      const rules: NumberingRules = { levels: [level('upperRoman', { after: '.' }), level('upperAlpha', { after: ')' }), level('decimal', { after: '.' }), level('lowerAlpha', { after: ')' }), level('lowerRoman', { after: ')' })] }
      expect([1, 2, 3, 4, 5, 6].map(depth => numberedOutline(rules, counters(depth - 1, 2)))).toEqual(['II.', 'B)', '2.', 'b)', 'ii)', 'ii)'])
   })

   it('joins the parts with the join text, the empty text included, only for a level printing its parents', () => {
      expect(numberedOutline({ ...ARTICLES, join: '-' }, [2, 2, 1])).toBe('2-2-a)')
      expect(numberedOutline({ ...ARTICLES, join: '' }, [2, 12, 1])).toBe('212a)')
      expect(numberedOutline({ ...ARTICLES, join: '-' }, [2])).toBe('Art. 2')
      expect(numberedOutline({ ...ARTICLES, join: '-' }, [2, 2, 1, 1, 1, 1])).toBe('2-2-a-a-a-a)')
   })

   it('has no number for no counters', () => {
      expect(numberedOutline(OUTLINE_FORM, [])).toBe('')
   })
})

describe('the built-in forms as rule sets', () => {
   it('print what the preset patterns print', () => {
      const cases: [number[], string, string][] = [
         [[3, 28, 14, 9], '3.28.14.9', '3.ab.xiv.ix'],
         [[1, 1, 3999], '1.1.3999', '1.a.mmmcmxcix'],
         [[2], '2', '2'],
         [[1, 26, 4001, 2], '1.26.4001.2', `1.z.i\u0305v\u0305i.ii`],
      ]
      for (const [numbers, expectedNumbers, expectedLetters] of cases) {
         expect(numberedOutline(PRESET_RULES.numbers, numbers)).toBe(expectedNumbers)
         expect(numberedOutline(PRESET_RULES.letters, numbers)).toBe(expectedLetters)
         expect(outlineText(numbers, 'numbers')).toBe(expectedNumbers)
         expect(outlineText(numbers, 'letters')).toBe(expectedLetters)
         expect(outlineText(numbers)).toBe(expectedNumbers)
         expect(outlinePathText(numbers)).toBe(expectedNumbers)
      }
   })

   it('are what a numbering stands for, rules standing for themselves', () => {
      expect(rulesOfNumbering()).toBe(PRESET_RULES.numbers)
      expect(rulesOfNumbering('letters')).toBe(PRESET_RULES.letters)
      expect(rulesOfNumbering(OUTLINE_FORM)).toBe(OUTLINE_FORM)
   })
})

// ###########
// # PREVIEW #
// ###########

describe('what the panel previews', () => {
   it('gives the first number and the progression of each level, "no number" being empty and null', () => {
      expect([0, 1, 2, 3].map(depth => firstOutline(OUTLINE_FORM, depth))).toEqual(['I.', 'A)', '1.', '1.'])
      expect([0, 1, 2, 3].map(depth => progressionText(OUTLINE_FORM, depth))).toEqual(['I., II., ...', 'A), B), ...', '1., 2., ...', '1., 2., ...'])
      expect(progressionText(ARTICLES, 2)).toBe('1.1.a), 1.1.b), ...')
      const none = { ...OUTLINE_FORM, deeper: 'none' as const }
      expect(firstOutline(none, 3)).toBe('')
      expect(progressionText(none, 3)).toBeNull()
      expect(progressionText({ levels: [level('none')] }, 0)).toBeNull()
   })

   it('knows when every level above prints nothing, and when a level prints its parents', () => {
      const rules: NumberingRules = { levels: [level('none'), level('upperAlpha', { parents: true }), level('decimal', { parents: true })] }
      expect([0, 1, 2, 3].map(depth => ancestorsAllNone(rules, depth))).toEqual([false, true, false, false])
      expect(anyParentsPrinted(rules)).toBe(true)
      expect(anyParentsPrinted({ levels: [level('none'), level('upperAlpha', { parents: true })] })).toBe(true)
      expect(anyParentsPrinted({ levels: [level('none'), level('upperAlpha', { parents: true })], deeper: 'none' })).toBe(false)
      expect(anyParentsPrinted(OUTLINE_FORM)).toBe(false)
      expect(anyParentsPrinted({ levels: [level('decimal'), level('none', { parents: true })] })).toBe(false)
      expect(anyParentsPrinted(PRESET_RULES.numbers)).toBe(true)
   })
})

// ##########
// # STORED #
// ##########

describe('the stored form', () => {
   it('keeps a preset as it is and writes rules in one fixed key order without a default', () => {
      expect(storedNumbering('letters')).toBe('letters')
      const scrambled = {
         join: '-', deeper: 'none',
         levels: [{ after: '', parents: false, before: 'Art. ', style: 'decimal' }, { after: ')', parents: true, style: 'upperAlpha', before: '' }],
      } as NumberingRules
      const stored = storedNumbering(scrambled) as NumberingRules
      expect(Object.keys(stored)).toEqual(['levels', 'deeper', 'join'])
      expect(stored.levels.map(entry => Object.keys(entry))).toEqual([['style', 'before'], ['style', 'parents', 'after']])
      expect(JSON.stringify(storedNumbering(stored))).toBe(JSON.stringify(stored))
      expect(storedNumbering({ levels: [level('decimal')], join: '.' })).toEqual({ levels: [{ style: 'decimal' }] })
      expect(storedNumbering({ levels: [level('decimal')], join: '' })).toEqual({ levels: [{ style: 'decimal' }], join: '' })
   })

   it('strips the parents of the first level and leaves what is not rules to be refused', () => {
      expect(storedNumbering({ levels: [level('decimal', { parents: true })] })).toEqual({ levels: [{ style: 'decimal' }] })
      const junk = { levels: [null] } as unknown as NumberingRules
      expect(storedNumbering(junk)).toBe(junk)
      expect(isValidNumbering(storedNumbering(junk))).toBe(false)
   })

   it('is valid for a preset, and for rules read the way the parser reads them', () => {
      expect(isValidNumbering('numbers')).toBe(true)
      expect(isValidNumbering('letters')).toBe(true)
      expect(isValidNumbering(OUTLINE_FORM)).toBe(true)
      expect(isValidNumbering({ levels: [level('none')], deeper: 'none', join: '' })).toBe(true)
      expect(isValidNumbering({ levels: [{ style: 'decimal', parents: false }] })).toBe(true)
   })

   it('is refused at the path of its first fault', () => {
      const cases: [unknown, string][] = [
         ['roman', ''], [null, ''], [[], ''], [5, ''],
         [{}, '.levels'], [{ levels: [] }, '.levels'], [{ levels: 'x' }, '.levels'],
         [{ levels: [{ style: 'decimal' }], extra: 1 }, '.extra'],
         [{ levels: [3] }, '.levels[0]'], [{ levels: [{ style: 'roman' }] }, '.levels[0].style'], [{ levels: [{}] }, '.levels[0].style'],
         [{ levels: [{ style: 'decimal', color: 'red' }] }, '.levels[0].color'],
         [{ levels: [{ style: 'decimal', parents: 'yes' }] }, '.levels[0].parents'],
         [{ levels: [{ style: 'decimal', parents: true }] }, '.levels[0].parents'],
         [{ levels: [{ style: 'decimal' }, { style: 'decimal', parents: 1 }] }, '.levels[1].parents'],
         [{ levels: [{ style: 'decimal', before: 4 }] }, '.levels[0].before'], [{ levels: [{ style: 'decimal' }, { style: 'decimal', after: null }] }, '.levels[1].after'],
         [{ levels: [{ style: 'decimal' }], deeper: 'same' }, '.deeper'], [{ levels: [{ style: 'decimal' }], join: 1 }, '.join'],
      ]
      for (const [value, path] of cases) {
         expect(numberingProblem(value)?.path, JSON.stringify(value)).toBe(path)
         expect(isValidNumbering(value)).toBe(false)
      }
      expect(numberingProblem(OUTLINE_FORM)).toBeNull()
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('editing the levels', () => {
   it('starts Custom from a copy of the active numbering that prints the same', () => {
      const copy = customFrom('letters')
      expect(copy).toEqual(PRESET_RULES.letters)
      expect(copy).not.toBe(PRESET_RULES.letters)
      expect(copy.levels[1]).not.toBe(PRESET_RULES.letters.levels[1])
      copy.levels[1].after = ')'
      expect(PRESET_RULES.letters.levels[1].after).toBeUndefined()
      expect(customFrom(undefined)).toEqual(PRESET_RULES.numbers)
      expect(numberedOutline(customFrom('letters'), [3, 28, 14, 9])).toBe(numberedOutline(PRESET_RULES.letters, [3, 28, 14, 9]))
      expect(customFrom(OUTLINE_FORM)).toEqual(OUTLINE_FORM)
   })

   it('adds a copy of the last level, the rules untouched', () => {
      const added = withLevelAdded(ARTICLES)
      expect(added.levels).toHaveLength(4)
      expect(added.levels[3]).toEqual(ARTICLES.levels[2])
      expect(added.levels[3]).not.toBe(ARTICLES.levels[2])
      expect(ARTICLES.levels).toHaveLength(3)
      expect(withLevelAdded({ ...ARTICLES, join: '-', deeper: 'none' })).toMatchObject({ join: '-', deeper: 'none' })
   })

   it('removes a level below the first, the levels under it moving up, and keeps the first', () => {
      const removed = withLevelRemoved(OUTLINE_FORM, 1)
      expect(removed.levels).toEqual([OUTLINE_FORM.levels[0], OUTLINE_FORM.levels[2]])
      expect(OUTLINE_FORM.levels).toHaveLength(3)
      expect(withLevelRemoved(OUTLINE_FORM, 2).levels).toEqual([OUTLINE_FORM.levels[0], OUTLINE_FORM.levels[1]])
      for (const index of [0, -1, 3, 1.5]) expect(withLevelRemoved(OUTLINE_FORM, index)).toBe(OUTLINE_FORM)
      expect(withLevelRemoved({ levels: [level('decimal')] }, 0).levels).toHaveLength(1)
   })
})
