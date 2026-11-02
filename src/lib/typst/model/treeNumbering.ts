/*
 * The numbering of a tree table, one rule per level: how a number is formed from the counters of an item and its
 * ancestors, the two built-in forms written as rule sets, and the canonical stored form. Every reader of a printed
 * number (the status line, the sample outline, the preview and level cards of the panel) calls these functions,
 * so the page and its previews cannot disagree. Counting follows Typst's own numbering symbols.
 */

// -- Type Imports --
import type { CounterStyle, NumberingLevel, NumberingPreset, NumberingRules, TreeNumbering } from './types'

// #############
// # CONSTANTS #
// #############

export const COUNTER_STYLES: readonly CounterStyle[] = ['decimal', 'lowerAlpha', 'upperAlpha', 'lowerRoman', 'upperRoman', 'none']

export const NUMBERING_PRESETS: readonly NumberingPreset[] = ['numbers', 'letters']

export const DEFAULT_JOIN = '.'

/** The built-in forms as rule sets: both repeat their last level. */
export const PRESET_RULES: Readonly<Record<NumberingPreset, NumberingRules>> = {
   numbers: { levels: [{ style: 'decimal' }, { style: 'decimal', parents: true }, { style: 'decimal', parents: true }] },
   letters: { levels: [{ style: 'decimal' }, { style: 'lowerAlpha', parents: true }, { style: 'lowerRoman', parents: true }] },
}

// Typst's own table (0.15.1): from 4000 up a numeral takes a combining overline (U+0305) per letter, and only 4000 has a
// subtractive pair (9000 is v + iv, 40000 is four x).
const OVERLINE = '\u0305'
const ROMAN_NUMERALS: readonly [number, string][] = [
   [1000000, `m${OVERLINE}`], [500000, `d${OVERLINE}`], [100000, `c${OVERLINE}`], [50000, `l${OVERLINE}`], [10000, `x${OVERLINE}`],
   [5000, `v${OVERLINE}`], [4000, `i${OVERLINE}v${OVERLINE}`],
   [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
]

// ############
// # COUNTING #
// ############

/** A positive number in letters as Typst's 'a' counts: a to z, then aa, ab... */
function letterNumber(value: number): string {
   let rest = value
   let text = ''
   while (rest > 0) {
      rest -= 1
      text = String.fromCharCode(97 + (rest % 26)) + text
      rest = Math.floor(rest / 26)
   }
   return text
}

function romanNumber(value: number): string {
   let rest = value
   let text = ''
   for (const [amount, symbol] of ROMAN_NUMERALS) {
      while (rest >= amount) {
         text += symbol
         rest -= amount
      }
   }
   return text
}

/** One counter written in a style; the empty string for 'none'. */
export function counterText(style: CounterStyle, value: number): string {
   switch (style) {
      case 'decimal':    return String(value)
      case 'lowerAlpha': return letterNumber(value)
      case 'upperAlpha': return letterNumber(value).toUpperCase()
      case 'lowerRoman': return romanNumber(value)
      case 'upperRoman': return romanNumber(value).toUpperCase()
      default:           return ''
   }
}

// #########
// # RULES #
// #########

/** The rule set a numbering stands for: a preset's own, or the rules themselves. Absent = numbers. */
export function rulesOfNumbering(numbering: TreeNumbering = 'numbers'): NumberingRules {
   return typeof numbering === 'string' ? PRESET_RULES[numbering] : numbering
}

/** The rule of the level at `depth` (0 for the first level): the last rule past the list, or null ("no number") past
 *  the list when `deeper` says so. */
export function levelRuleAt(rules: NumberingRules, depth: number): NumberingLevel | null {
   if (depth < rules.levels.length) return rules.levels[depth]
   return rules.deeper === 'none' ? null : rules.levels[rules.levels.length - 1]
}

/** The number an item prints, from its counter and those of its ancestors, outermost first. The parents a level prints
 *  are the bare counters of the levels above in their own styles, a level printing no number skipped; before and after
 *  belong to this level alone. */
export function numberedOutline(rules: NumberingRules, numbers: readonly number[]): string {
   const depth = numbers.length - 1
   const own = depth < 0 ? null : levelRuleAt(rules, depth)
   if (own === null || own.style === 'none') return ''
   const parts: string[] = []
   if (own.parents === true) {
      for (let level = 0; level < depth; level += 1) {
         const above = levelRuleAt(rules, level)
         if (above !== null && above.style !== 'none') parts.push(counterText(above.style, numbers[level]))
      }
   }
   parts.push(counterText(own.style, numbers[depth]))
   return `${own.before ?? ''}${parts.join(rules.join ?? DEFAULT_JOIN)}${own.after ?? ''}`
}

/** The dotted decimal path of an item ('1.2.3'), whatever its numbering prints: what a rule on the built-in outline tests. */
export function outlinePathText(numbers: readonly number[]): string {
   return numbers.join('.')
}

/** Whether every level above `depth` prints no number, which leaves "with parents" nothing to add. False for the first level. */
export function ancestorsAllNone(rules: NumberingRules, depth: number): boolean {
   for (let level = 0; level < depth; level += 1) {
      const above = levelRuleAt(rules, level)
      if (above !== null && above.style !== 'none') return false
   }
   return depth > 0
}

/** Whether some level prints its parents' numbers, which is when the join text has an effect. A repeated last level
 *  counts: it prints the last level above it. */
export function anyParentsPrinted(rules: NumberingRules): boolean {
   const last = rules.deeper === 'none' ? rules.levels.length - 1 : rules.levels.length
   for (let depth = 1; depth <= last; depth += 1) {
      const rule = levelRuleAt(rules, depth)
      if (rule !== null && rule.parents === true && rule.style !== 'none' && !ancestorsAllNone(rules, depth)) return true
   }
   return false
}

/** The number of the first item of the level at `depth`, under parents numbered 1: '' when the level prints none. */
export function firstOutline(rules: NumberingRules, depth: number): string {
   return numberedOutline(rules, Array.from({ length: depth + 1 }, () => 1))
}

/** The first two numbers of the level at `depth` and an ellipsis ("I., II., ..."), or null when the level prints none. */
export function progressionText(rules: NumberingRules, depth: number): string | null {
   const first = firstOutline(rules, depth)
   if (first === '') return null
   const counters = Array.from({ length: depth + 1 }, () => 1)
   counters[depth] = 2
   return `${first}, ${numberedOutline(rules, counters)}, ...`
}

// ##########
// # STORED #
// ##########

function storedLevel(level: NumberingLevel, index: number): NumberingLevel {
   const stored: NumberingLevel = { style: level.style }
   if (index > 0 && level.parents === true) stored.parents = true
   if (level.before !== undefined && level.before !== '') stored.before = level.before
   if (level.after !== undefined && level.after !== '')   stored.after = level.after
   return stored
}

/** The numbering in its canonical stored form: a preset as it is; rules with fixed key order (`levels`, `deeper`,
 *  `join`; `style`, `parents`, `before`, `after`), every default left out and no parents on the first level. Input that
 *  is not rules at all comes back untouched, for `isValidNumbering` to refuse. */
export function storedNumbering(numbering: TreeNumbering): TreeNumbering {
   if (typeof numbering === 'string') return numbering
   const { levels, deeper, join } = numbering
   if (!Array.isArray(levels) || levels.some(level => level === null || typeof level !== 'object')) return numbering
   const stored: NumberingRules = { levels: levels.map(storedLevel) }
   if (deeper !== undefined) stored.deeper = deeper
   if (join !== undefined && join !== DEFAULT_JOIN) stored.join = join
   return stored
}

// ##############
// # VALIDATION #
// ##############

/** The first fault of a stored numbering: the path below the numbering ('.levels[1].style') and the reason. */
export interface NumberingProblem {
   path:   string
   reason: string
}

const LEVEL_KEYS = ['style', 'parents', 'before', 'after']
const RULE_KEYS = ['levels', 'deeper', 'join']

function levelProblem(entry: unknown, index: number): NumberingProblem | null {
   const path = `.levels[${index}]`
   if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return { path, reason: 'expected an object' }
   const level = entry as Record<string, unknown>
   for (const key of Object.keys(level)) if (!LEVEL_KEYS.includes(key)) return { path: `${path}.${key}`, reason: 'unknown key' }
   if (typeof level.style !== 'string' || !COUNTER_STYLES.includes(level.style as CounterStyle)) return { path: `${path}.style`, reason: 'expected a counter style' }
   if (level.parents !== undefined && typeof level.parents !== 'boolean') return { path: `${path}.parents`, reason: 'expected a boolean' }
   if (level.parents === true && index === 0) return { path: `${path}.parents`, reason: 'the first level has no parents' }
   for (const key of ['before', 'after']) if (level[key] !== undefined && typeof level[key] !== 'string') return { path: `${path}.${key}`, reason: 'expected a string' }
   return null
}

/** Why a value is not a stored numbering, or null when it is: a preset string, or rules with at least one level, only
 *  the keys of `NumberingRules` and `NumberingLevel`, strings where text goes, and `deeper` only 'none'. */
export function numberingProblem(value: unknown): NumberingProblem | null {
   if (typeof value === 'string') return NUMBERING_PRESETS.includes(value as NumberingPreset) ? null : { path: '', reason: 'expected a numbering preset or rules' }
   if (value === null || typeof value !== 'object' || Array.isArray(value)) return { path: '', reason: 'expected a numbering preset or rules' }
   const rules = value as Record<string, unknown>
   for (const key of Object.keys(rules)) if (!RULE_KEYS.includes(key)) return { path: `.${key}`, reason: 'unknown key' }
   if (!Array.isArray(rules.levels) || rules.levels.length === 0) return { path: '.levels', reason: 'expected at least one level' }
   for (let index = 0; index < rules.levels.length; index += 1) {
      const problem = levelProblem(rules.levels[index], index)
      if (problem !== null) return problem
   }
   if (rules.deeper !== undefined && rules.deeper !== 'none') return { path: '.deeper', reason: 'expected "none"' }
   if (rules.join !== undefined && typeof rules.join !== 'string') return { path: '.join', reason: 'expected a string' }
   return null
}

export function isValidNumbering(value: unknown): value is TreeNumbering {
   return numberingProblem(value) === null
}

// ##############
// # OPERATIONS #
// ##############

/** The rules a numbering stands for as a copy the caller may edit: what "Custom" starts from. */
export function customFrom(numbering: TreeNumbering | undefined): NumberingRules {
   const rules = rulesOfNumbering(numbering)
   return { ...rules, levels: rules.levels.map(level => ({ ...level })) }
}

/** The rules with a copy of the last level appended. */
export function withLevelAdded(rules: NumberingRules): NumberingRules {
   return { ...rules, levels: [...rules.levels, { ...rules.levels[rules.levels.length - 1] }] }
}

/** The rules without the level at `index`, the levels below moving up. The first level stays: the rules come back
 *  unchanged for it and for an index past the list. */
export function withLevelRemoved(rules: NumberingRules, index: number): NumberingRules {
   if (!Number.isInteger(index) || index < 1 || index >= rules.levels.length) return rules
   return { ...rules, levels: rules.levels.filter((_level, position) => position !== index) }
}
