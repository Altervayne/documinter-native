/*
 * Rules in words, for the cards, the titles, the Conditionals panel and the indicator tooltips: one condition as
 * one line ("invoice.status is one of "overdue", "disputed""), a rule as one sentence ("Bold, text color #b83232
 * when ..."), its effects read out. Paths inside a repeat read relative to the item, as their chips do.
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, arrayAncestors, isRowNumberPath, itemValueArray, lastKey, reservedFieldOf } from '../model/dataPath'
import { valueTypeAt } from '../model/pressFields'
import { operandKind } from '../model/ruleOperators'
import { operatorFamily, operatorShort } from './ruleOperatorMenu'

// -- Type Imports --
import type { Comparison, ComparisonOperand, Condition, StyleEffects, StyleRule, Visibility } from '../model/ruleTypes'
import type { DataField, DataPath } from '../model/types'
import type { T } from '../../i18n'

// #########
// # TYPES #
// #########

/** One line of a condition card: a comparison, or the head of a group. */
export type ConditionLine =
   | { kind: 'comparison'; comparison: Comparison; depth: 0 | 1 }
   | { kind: 'group'; join: Condition['join']; count: number }

export interface ConditionCard {
   /** The join of a condition of several terms ("All of 3 conditions"), or null for a single comparison. */
   head:  { join: Condition['join']; count: number } | null
   lines: ConditionLine[]
   /** Terms not shown. */
   more:  number
}

// #############
// # CONSTANTS #
// #############

const CARD_TERMS = 3
const CARD_GROUP_COMPARISONS = 2

const EFFECT_FLAGS = ['bold', 'italic', 'underline', 'strikethrough'] as const

// #########
// # PATHS #
// #########

/** A path as a person reads it: relative to the item inside a repeat, the row number by its name. */
export function displayPath(path: DataPath, t: T): string {
   if (isRowNumberPath(path)) return t.typstFieldRowNumber
   // A tree's level and outline number are named by their keys, like the picker lists them.
   const reserved = reservedFieldOf(path)
   if (reserved?.key === LEVEL_KEY) return 'level'
   if (reserved?.key === OUTLINE_KEY) return 'outline'
   const itself = itemValueArray(path)
   if (itself !== null) return lastKey(itself)
   const arrays = arrayAncestors(path)
   return arrays.length === 0 ? path : path.slice(`${arrays[arrays.length - 1]}[].`.length)
}

/** Whether no declared field gives a path a type: its field was deleted, retyped away or never declared. */
export function isMissingPath(fields: readonly DataField[], path: DataPath): boolean {
   return valueTypeAt(fields, path) === null
}

// ##########
// # VALUES #
// ##########

/** An operand as a line shows it: texts quoted, numbers, dates and booleans as they are, a field by its path. */
export function operandText(operand: ComparisonOperand | undefined, t: T): string {
   if (operand === undefined) return ''
   if ('values' in operand) return operand.values.map(value => `"${value}"`).join(', ')
   if ('field' in operand) return displayPath(operand.field, t)
   return typeof operand.value === 'string' ? `"${operand.value}"` : String(operand.value)
}

// ##############
// # CONDITIONS #
// ##############

/** One comparison in words: the path, the operator (a number test by its symbol), the operand. */
export function comparisonWords(fields: readonly DataField[], comparison: Comparison, t: T): string {
   if (isMissingPath(fields, comparison.path)) return t.typstCondNoField
   const family = operatorFamily(fields, comparison.path)
   const operator = operatorShort(comparison.operator, family, t)
   const operand = operandKind(comparison.operator) === 'none' ? '' : ` ${operandText(comparison.operand, t)}`
   return `${displayPath(comparison.path, t)} ${operator}${operand}`
}

/** A condition in words: its one comparison, or "all of 3 conditions". */
export function conditionWords(fields: readonly DataField[], condition: Condition, t: T): string {
   if (condition.terms.length === 1) {
      const term = condition.terms[0]
      if (!('comparisons' in term)) return comparisonWords(fields, term, t)
      if (term.comparisons.length === 1) return comparisonWords(fields, term.comparisons[0], t)
      return (term.join === 'any' ? t.typstRuleSentenceAny : t.typstRuleSentenceAll).replace('{count}', String(term.comparisons.length))
   }
   return (condition.join === 'any' ? t.typstRuleSentenceAny : t.typstRuleSentenceAll).replace('{count}', String(condition.terms.length))
}

/** The lines a card shows: a single comparison as one line; several under their join, three at most, a group
 *  with its first two comparisons. */
export function conditionCard(condition: Condition): ConditionCard {
   if (condition.terms.length === 1 && !('comparisons' in condition.terms[0])) {
      return { head: null, lines: [{ kind: 'comparison', comparison: condition.terms[0], depth: 0 }], more: 0 }
   }
   const lines: ConditionLine[] = []
   for (const term of condition.terms.slice(0, CARD_TERMS)) {
      if (!('comparisons' in term)) {
         lines.push({ kind: 'comparison', comparison: term, depth: 0 })
         continue
      }
      lines.push({ kind: 'group', join: term.join, count: term.comparisons.length })
      for (const comparison of term.comparisons.slice(0, CARD_GROUP_COMPARISONS)) lines.push({ kind: 'comparison', comparison, depth: 1 })
   }
   return { head: { join: condition.join, count: condition.terms.length }, lines, more: Math.max(0, condition.terms.length - CARD_TERMS) }
}

// ###########
// # EFFECTS #
// ###########

function effectWord(key: keyof StyleEffects, t: T, inline: boolean): string {
   switch (key) {
      case 'bold':          return t.typstEffectBold
      case 'italic':        return t.typstEffectItalic
      case 'underline':     return t.typstEffectUnderline
      case 'strikethrough': return t.typstEffectStrike
      case 'color':         return t.typstEffectColor
      case 'background':    return inline ? t.typstEffectHighlight : t.typstEffectFill
   }
}

/** The effects read out ("Bold, text color #b83232"), '' for none. `inline` names a background a highlight (a
 *  chip, a range of text) rather than a fill. */
export function effectsWords(effects: StyleEffects, inline: boolean, t: T): string {
   const words: string[] = []
   for (const key of EFFECT_FLAGS) if (effects[key]) words.push(effectWord(key, t, inline).toLowerCase())
   if (effects.color !== undefined) words.push(`${effectWord('color', t, inline).toLowerCase()} ${effects.color}`)
   if (effects.background !== undefined) words.push(`${effectWord('background', t, inline).toLowerCase()} ${effects.background}`)
   const text = words.join(', ')
   return text === '' ? '' : text.charAt(0).toUpperCase() + text.slice(1)
}

/** Another style rule of the same target setting a look this one sets: "Rule 1 also sets text color. When both
 *  apply, the later rule wins." Null when none does. */
export function conflictHint(styles: readonly StyleRule[], index: number, effects: StyleEffects, inline: boolean, t: T): string | null {
   const keys = (Object.keys(effects) as (keyof StyleEffects)[]).filter(key => effects[key] !== undefined)
   for (let other = 0; other < styles.length; other += 1) {
      if (other === index) continue
      const shared = keys.find(key => styles[other].effects[key] !== undefined)
      if (shared === undefined) continue
      return t.typstRuleConflict.replace('{index}', String(other + 1)).replace('{effect}', () => effectWord(shared, t, inline).toLowerCase())
   }
   return null
}

// #########
// # RULES #
// #########

/** A rule as one sentence: "Shown when ...", "Hidden when ...", "Bold, text color #b83232 when ...". */
export function ruleSentence(fields: readonly DataField[], rule: Visibility | StyleRule, inline: boolean, t: T): string {
   const condition = conditionWords(fields, rule.condition, t)
   if ('mode' in rule) return (rule.mode === 'hideWhen' ? t.typstRuleSentenceHidden : t.typstRuleSentenceShown).replace('{condition}', () => condition)
   const effects = effectsWords(rule.effects, inline, t)
   return t.typstRuleSentenceStyle.replace('{effects}', () => (effects === '' ? t.typstRuleNoEffect : effects)).replace('{condition}', () => condition)
}
