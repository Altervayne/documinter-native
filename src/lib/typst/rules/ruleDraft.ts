/*
 * A rule as the Rule window holds it while it is built: the model's shape with every part allowed to be missing
 * (a comparison with no field yet, no operator, no operand). The model only ever stores complete rules, so the
 * window edits a draft and writes it back each time it reads as one. A comparison whose field was deleted keeps
 * its old path here, so the rule still reads as the model flags it and re-picking that field is one click.
 */

// -- Utils Imports --
import { operandKind } from '../model/ruleOperators'

// -- Type Imports --
import type {
   Comparison, ComparisonOperand, ComparisonOperator, Condition, ConditionJoin, ConditionTerm, StyleEffects, StyleRule,
   Visibility, VisibilityMode,
} from '../model/ruleTypes'
import type { DataPath } from '../model/types'

// #########
// # TYPES #
// #########

export interface DraftComparison {
   path:          DataPath | null
   operator:      ComparisonOperator | null
   operand:       ComparisonOperand | null
   /** The operand is another field, not picked yet. */
   comparesField: boolean
}

export interface DraftGroup {
   join:        ConditionJoin
   comparisons: DraftComparison[]
}

export type DraftTerm = DraftComparison | DraftGroup

export interface RuleDraft {
   kind:    'visibility' | 'style'
   /** The developer's name as typed, '' for a generated one. */
   name:    string
   mode:    VisibilityMode
   join:    ConditionJoin
   terms:   DraftTerm[]
   effects: StyleEffects
}

/** Where a comparison sits: a top-level term, or a comparison of the group at `term`. */
export interface TermAddress {
   term:        number
   comparison?: number
}

// ###########
// # READING #
// ###########

export function isDraftGroup(term: DraftTerm): term is DraftGroup {
   return 'comparisons' in term
}

function draftComparison(comparison: Comparison): DraftComparison {
   const operand = comparison.operand ?? null
   return { path: comparison.path, operator: comparison.operator, operand, comparesField: operand !== null && 'field' in operand }
}

function draftTerms(condition: Condition): DraftTerm[] {
   return condition.terms.map(term => ('comparisons' in term
      ? { join: term.join, comparisons: term.comparisons.map(draftComparison) }
      : draftComparison(term)))
}

export function emptyComparison(): DraftComparison {
   return { path: null, operator: null, operand: null, comparesField: false }
}

export function draftFromVisibility(visibility: Visibility): RuleDraft {
   return { kind: 'visibility', name: visibility.name ?? '', mode: visibility.mode, join: visibility.condition.join, terms: draftTerms(visibility.condition), effects: {} }
}

export function draftFromStyleRule(rule: StyleRule): RuleDraft {
   return { kind: 'style', name: rule.name ?? '', mode: 'showWhen', join: rule.condition.join, terms: draftTerms(rule.condition), effects: { ...rule.effects } }
}

/** A new style rule: one comparison waiting for its field, no effect yet. */
export function newStyleDraft(): RuleDraft {
   return { kind: 'style', name: '', mode: 'showWhen', join: 'all', terms: [emptyComparison()], effects: {} }
}

/** The one-line visibility the two-click path sets: the field has a value. */
export function presenceVisibility(mode: VisibilityMode, path: DataPath): Visibility {
   return { mode, condition: { join: 'all', terms: [{ path, operator: 'present' }] } }
}

export function comparisonAt(draft: RuleDraft, address: TermAddress): DraftComparison | null {
   const term = draft.terms[address.term]
   if (term === undefined) return null
   if (address.comparison === undefined) return isDraftGroup(term) ? null : term
   return isDraftGroup(term) ? term.comparisons[address.comparison] ?? null : null
}

/** Every comparison of a draft with its address, groups flattened, in order. */
export function draftComparisons(draft: RuleDraft): { comparison: DraftComparison; address: TermAddress }[] {
   return draft.terms.flatMap((term, termIndex) => (isDraftGroup(term)
      ? term.comparisons.map((comparison, index) => ({ comparison, address: { term: termIndex, comparison: index } }))
      : [{ comparison: term, address: { term: termIndex } }]))
}

// ###########
// # WRITING #
// ###########

/** The model comparison a draft one stands for, or null while a part is missing. */
export function comparisonFromDraft(comparison: DraftComparison): Comparison | null {
   if (comparison.path === null || comparison.operator === null) return null
   const kind = operandKind(comparison.operator)
   if (kind === 'none') return { path: comparison.path, operator: comparison.operator }
   if (comparison.operand === null) return null
   return { path: comparison.path, operator: comparison.operator, operand: comparison.operand }
}

/** The model condition of a draft, or null while any comparison is half built or a group is empty. */
export function conditionFromDraft(draft: RuleDraft): Condition | null {
   if (draft.terms.length === 0) return null
   const terms: ConditionTerm[] = []
   for (const term of draft.terms) {
      if (isDraftGroup(term)) {
         if (term.comparisons.length === 0) return null
         const comparisons = term.comparisons.map(comparisonFromDraft)
         if (comparisons.some(comparison => comparison === null)) return null
         terms.push({ join: term.join, comparisons: comparisons as Comparison[] })
      } else {
         const comparison = comparisonFromDraft(term)
         if (comparison === null) return null
         terms.push(comparison)
      }
   }
   return { join: draft.join, terms }
}

function namePart(draft: RuleDraft): { name?: string } {
   return draft.name === '' ? {} : { name: draft.name }
}

/** The rule a draft stands for, or null while it is half built. A style rule also needs an effect. */
export function ruleFromDraft(draft: RuleDraft): Visibility | StyleRule | null {
   const condition = conditionFromDraft(draft)
   if (condition === null) return null
   if (draft.kind === 'visibility') return { ...namePart(draft), mode: draft.mode, condition }
   if (Object.values(draft.effects).every(value => value === undefined)) return null
   return { ...namePart(draft), condition, effects: { ...draft.effects } }
}

// ##############
// # OPERATIONS #
// ##############

function mapComparison(draft: RuleDraft, address: TermAddress, update: (comparison: DraftComparison) => DraftComparison): RuleDraft {
   const terms = draft.terms.map((term, termIndex) => {
      if (termIndex !== address.term) return term
      if (address.comparison === undefined) return isDraftGroup(term) ? term : update(term)
      if (!isDraftGroup(term)) return term
      return { ...term, comparisons: term.comparisons.map((comparison, index) => (index === address.comparison ? update(comparison) : comparison)) }
   })
   return { ...draft, terms }
}

/** Picks the field a comparison reads. Picking a field makes it "has a value", complete at once; picking again
 *  the field a flagged comparison read (`repairs`) keeps its test. */
export function setComparisonPath(draft: RuleDraft, address: TermAddress, path: DataPath, repairs: boolean): RuleDraft {
   return mapComparison(draft, address, comparison => (repairs && comparison.path === path && comparison.operator !== null
      ? comparison
      : { path, operator: 'present', operand: null, comparesField: false }))
}

/** Changes an operator, keeping what of the operand still fits: a value becomes the one item of a list and
 *  back; an operator with no operand drops it. */
export function setComparisonOperator(draft: RuleDraft, address: TermAddress, operator: ComparisonOperator): RuleDraft {
   return mapComparison(draft, address, comparison => {
      const kind = operandKind(operator)
      const operand = comparison.operand
      if (kind === 'none') return { ...comparison, operator, operand: null, comparesField: false }
      if (kind === 'list') {
         if (operand !== null && 'values' in operand) return { ...comparison, operator }
         const kept = operand !== null && 'value' in operand && typeof operand.value === 'string' && operand.value !== '' ? { values: [operand.value] } : null
         return { ...comparison, operator, operand: kept, comparesField: false }
      }
      if (operand !== null && 'values' in operand) return { ...comparison, operator, operand: operand.values.length > 0 ? { value: operand.values[0] } : null }
      return { ...comparison, operator }
   })
}

export function setComparisonOperand(draft: RuleDraft, address: TermAddress, operand: ComparisonOperand | null): RuleDraft {
   return mapComparison(draft, address, comparison => ({ ...comparison, operand, comparesField: operand !== null && 'field' in operand }))
}

/** Turns "compare with another field" on (the operand waits for a field) or off (back to a literal). */
export function setComparesField(draft: RuleDraft, address: TermAddress, comparesField: boolean): RuleDraft {
   return mapComparison(draft, address, comparison => ({ ...comparison, operand: null, comparesField }))
}

/** Removes a comparison; a group left empty goes with it. */
export function removeComparison(draft: RuleDraft, address: TermAddress): RuleDraft {
   const terms: DraftTerm[] = []
   draft.terms.forEach((term, termIndex) => {
      if (termIndex !== address.term) {
         terms.push(term)
         return
      }
      if (address.comparison === undefined || !isDraftGroup(term)) return
      const comparisons = term.comparisons.filter((_comparison, index) => index !== address.comparison)
      if (comparisons.length > 0) terms.push({ ...term, comparisons })
   })
   return { ...draft, terms }
}

/** Adds an empty comparison at the top level (`group` undefined) or at the end of a group, and its address. */
export function addComparison(draft: RuleDraft, group?: number): { draft: RuleDraft; address: TermAddress } {
   if (group === undefined) {
      return { draft: { ...draft, terms: [...draft.terms, emptyComparison()] }, address: { term: draft.terms.length } }
   }
   const target = draft.terms[group]
   if (target === undefined || !isDraftGroup(target)) return { draft, address: { term: group } }
   const terms = draft.terms.map((term, index) => (index === group && isDraftGroup(term) ? { ...term, comparisons: [...term.comparisons, emptyComparison()] } : term))
   return { draft: { ...draft, terms }, address: { term: group, comparison: target.comparisons.length } }
}

/** Adds a group of one empty comparison. Its join is the opposite of the rule's: a group with the rule's own
 *  join would mean nothing. */
export function addGroup(draft: RuleDraft): { draft: RuleDraft; address: TermAddress } {
   const group: DraftGroup = { join: draft.join === 'all' ? 'any' : 'all', comparisons: [emptyComparison()] }
   return { draft: { ...draft, terms: [...draft.terms, group] }, address: { term: draft.terms.length, comparison: 0 } }
}

/** Sets the rule's join (`group` undefined) or a group's. */
export function setJoin(draft: RuleDraft, join: ConditionJoin, group?: number): RuleDraft {
   if (group === undefined) return { ...draft, join }
   return { ...draft, terms: draft.terms.map((term, index) => (index === group && isDraftGroup(term) ? { ...term, join } : term)) }
}

/** Sets one effect, or removes it (undefined): effects are set, never toggled off. */
export function setEffect<Key extends keyof StyleEffects>(draft: RuleDraft, key: Key, value: StyleEffects[Key] | undefined): RuleDraft {
   const effects: StyleEffects = { ...draft.effects }
   if (value === undefined) delete effects[key]
   else effects[key] = value
   return { ...draft, effects }
}

/** Whether a draft still holds nothing a person chose: no field picked anywhere. */
export function isUntouchedDraft(draft: RuleDraft): boolean {
   return draftComparisons(draft).every(({ comparison }) => comparison.path === null)
}
