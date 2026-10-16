/*
 * Rules in their one written form: fixed key orders at every level and nothing absent written, so one rule
 * always saves to the same bytes and two equal conditions have one text. The payload writer and the emitter's
 * condition names both read it.
 */

// -- Type Imports --
import type {
   CellRules, Comparison, ComparisonOperand, Condition, ConditionTerm, StyleEffects, StyleRule, TargetRules,
   TextRange, Visibility,
} from './ruleTypes'

const EFFECT_ORDER = ['bold', 'italic', 'underline', 'strikethrough', 'color', 'background'] as const

function canonicalOperand(operand: ComparisonOperand): ComparisonOperand {
   if ('values' in operand) return { values: [...operand.values] }
   if ('field' in operand) return { field: operand.field }
   return { value: operand.value }
}

function canonicalComparison(comparison: Comparison): Comparison {
   const written: Comparison = { path: comparison.path, operator: comparison.operator }
   if (comparison.operand !== undefined) written.operand = canonicalOperand(comparison.operand)
   return written
}

function canonicalTerm(term: ConditionTerm): ConditionTerm {
   if ('comparisons' in term) return { join: term.join, comparisons: term.comparisons.map(canonicalComparison) }
   return canonicalComparison(term)
}

export function canonicalCondition(condition: Condition): Condition {
   return { join: condition.join, terms: condition.terms.map(canonicalTerm) }
}

function canonicalEffects(effects: StyleEffects): StyleEffects {
   const written: Record<string, unknown> = {}
   for (const key of EFFECT_ORDER) if (effects[key] !== undefined) written[key] = effects[key]
   return written as StyleEffects
}

export function canonicalVisibility(visibility: Visibility): Visibility {
   const written: Visibility = { mode: visibility.mode, condition: canonicalCondition(visibility.condition) }
   return visibility.name === undefined ? written : { name: visibility.name, ...written }
}

function canonicalStyleRule(rule: StyleRule): StyleRule {
   const written: StyleRule = { condition: canonicalCondition(rule.condition), effects: canonicalEffects(rule.effects) }
   return rule.name === undefined ? written : { name: rule.name, ...written }
}

export function canonicalTargetRules(rules: TargetRules): TargetRules {
   const written: TargetRules = {}
   if (rules.visibility !== undefined) written.visibility = canonicalVisibility(rules.visibility)
   if (rules.styles !== undefined) written.styles = rules.styles.map(canonicalStyleRule)
   return written
}

export function canonicalCellRules(entry: CellRules): CellRules {
   return { row: entry.row, column: entry.column, rules: canonicalTargetRules(entry.rules) }
}

export function canonicalTextRange(range: TextRange): TextRange {
   return { id: range.id, rules: canonicalTargetRules(range.rules) }
}

/** The text two equal conditions share. */
export function conditionText(condition: Condition): string {
   return JSON.stringify(canonicalCondition(condition))
}
