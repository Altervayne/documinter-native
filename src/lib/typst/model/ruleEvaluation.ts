/*
 * The rules evaluated in TypeScript, for the builder's live answers ("true for 6 of 18 items"), with exactly
 * the semantics the emitted Typst has: the same typed readers, the same guards, the same order of work. A
 * value is read by the type its declared field gives it: a string only as a string, a number only as a JSON
 * number ("12" is text), a date only as an ISO date that exists (a time part dropped), a boolean as it is. A
 * positive test on a missing or mistyped value, left or right, is false and its negation true, and a comparison
 * flagged incomplete where it sits reads exactly so: as data lacking the value. An incomplete visibility still
 * decides whether its target prints; an incomplete style rule never fires. A repeat's own visibility filters its
 * items before they are numbered, and every other rule inside the repeat sees the numbered items that print. A
 * parity test compiles the emitted Typst over the same cases and holds the two to the same answers.
 */

// -- Utils Imports --
import { arrayAncestors, fieldAt, itemValueArray, rowNumberArray } from './dataPath'
import { isJsonObject, readJsonText } from './jsonText'
import { findNode } from './nodeIndex'
import { isPresentValue } from './pressData'
import { plainItemType, valueTypeAt } from './pressFields'
import { ownRepeatSource, repeatSourcesOfNode, rowRepeatSource } from './pressScope'
import { comparisonProblem, isConditionWellFormed, isRuleComplete } from './ruleChecks'
import { negatedOperator } from './ruleOperators'
import { documentRuleSites } from './ruleSites'

// -- Type Imports --
import type { JsonValue } from './jsonText'
import type { RepeatSource } from './pressScope'
import type { RuleScope } from './ruleChecks'
import type { RuleSite } from './ruleSites'
import type { Comparison, ComparisonOperand, Condition, StyleRule, Visibility } from './ruleTypes'
import type { DataField, DataFieldType, DataPath, ItemRepeat, TableRowBinding, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** What a condition reads: the data root, and inside a repeat the array, the item and its 1-based number among
 *  the items that print (absent while the items are being filtered). */
export interface EvaluationContext {
   root:        JsonValue
   array?:      DataPath
   item?:       JsonValue
   itemNumber?: number
   /** Inside a repeat: the item's index in each array of the chain, outermost first, counted in the data before any
    *  filter (the copy label's trail). One entry while repeats do not nest. */
   trail?:      readonly number[]
   /** Inside a repeat: how many repeats enclose the one this item belongs to (0 for an outermost repeat). */
   depth?:      number
}

/** How often a rule holds: `matches` of `of` instances (1 outside a repeat, one per item inside one), and
 *  whether it is flagged incomplete where it sits. For a visibility, `matches` counts the instances that print;
 *  an incomplete style rule matches none. */
export interface RuleOutcome {
   matches:    number
   of:         number
   incomplete: boolean
}

export interface SiteOutcome {
   site:       RuleSite
   visibility: RuleOutcome | null
   styles:     RuleOutcome[]
}

// ###########
// # READERS #
// ###########

/** The value at a dotted path from an object, or null as soon as a step is missing. */
function valueIn(from: JsonValue | undefined, relative: string): JsonValue | null {
   let value: JsonValue | undefined = from
   for (const key of relative.split('.')) {
      value = isJsonObject(value) && Object.hasOwn(value, key) ? value[key] : undefined
   }
   return value ?? null
}

/** The raw value a path reads where `context` stands. */
function rawValue(path: DataPath, context: EvaluationContext): JsonValue | null {
   if (rowNumberArray(path) !== null) return context.itemNumber ?? null
   if (itemValueArray(path) !== null) return context.item ?? null
   const arrays = arrayAncestors(path)
   if (arrays.length === 0) return valueIn(context.root, path)
   return valueIn(context.item ?? null, path.slice(`${arrays[0]}[].`.length))
}

/** A value as a calendar date, 'YYYY-MM-DD' with any time part dropped, or null when its first ten characters
 *  are not a date that exists. */
export function dateOf(value: JsonValue | null): string | null {
   if (typeof value !== 'string') return null
   const found = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(value)
   if (found === null) return null
   const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3])]
   const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
   const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
   return month < 1 || month > 12 || day < 1 || day > days[month - 1] ? null : found[0]
}

/** A value read the way a field of `type` is read: a string as a string, a number as a JSON number, a date as
 *  a date; null for anything else. Booleans and containers are read as they are. */
function typedValue(value: JsonValue | null, type: DataFieldType): JsonValue | null {
   switch (type) {
      case 'string': return typeof value === 'string' ? value : null
      case 'number': return typeof value === 'number' ? value : null
      case 'date':   return dateOf(value)
      default:       return value
   }
}

function same(first: JsonValue | null, second: JsonValue | null): boolean {
   return first !== null && first === second
}

/** Whether both sides are numbers or both are strings (dates), the only pairs that order. */
function comparable(first: JsonValue | null, second: JsonValue | null): boolean {
   return (typeof first === 'number' && typeof second === 'number') || (typeof first === 'string' && typeof second === 'string')
}

// ###############
// # COMPARISONS #
// ###############

function operandValue(operand: ComparisonOperand, type: DataFieldType, context: EvaluationContext): JsonValue | null {
   if ('values' in operand) return null
   if ('value' in operand) return operand.value
   return typedValue(rawValue(operand.field, context), type)
}

function positiveTest(fields: readonly DataField[], comparison: Comparison, context: EvaluationContext): boolean {
   const leftType = valueTypeAt(fields, comparison.path) ?? 'string'
   const raw = rawValue(comparison.path, context)
   const left = typedValue(raw, leftType)
   const operand = comparison.operand
   switch (comparison.operator) {
      case 'present':
      case 'absent':
         return isPresentValue(raw ?? undefined)
      case 'isTrue':
         return raw === true
      case 'isFalse':
         return raw === false
      case 'oneOf':
      case 'notOneOf':
         return typeof left === 'string' && operand !== undefined && 'values' in operand && operand.values.includes(left)
      case 'contains':
      case 'notContains': {
         const array = fieldAt(fields, comparison.path)
         const itemType = array === null ? null : plainItemType(array)
         if (itemType === null || operand === undefined || !Array.isArray(raw)) return false
         const part = operandValue(operand, itemType, context)
         if (part === null) return false
         return raw.some(item => (itemType === 'date' ? dateOf(item) : item) === part)
      }
      default: {
         if (operand === undefined) return false
         const right = operandValue(operand, leftType, context)
         switch (comparison.operator) {
            case 'equals':
            case 'notEquals':
            case 'on':
            case 'notOn':
               return same(left, right)
            case 'greater':
            case 'after':
               return comparable(left, right) && (left as number) > (right as number)
            case 'greaterOrEqual':
            case 'onOrAfter':
               return comparable(left, right) && (left as number) >= (right as number)
            case 'less':
            case 'before':
               return comparable(left, right) && (left as number) < (right as number)
            case 'lessOrEqual':
            case 'onOrBefore':
               return comparable(left, right) && (left as number) <= (right as number)
            default:
               return false
         }
      }
   }
}

const NEGATED: ReadonlySet<Comparison['operator']> = new Set(['absent', 'notEquals', 'notOneOf', 'notOn', 'notContains'])

/** Whether one comparison holds. A negated operator is exactly not its positive twin. A comparison flagged
 *  incomplete where the context stands holds as on data lacking the value. */
export function evaluateComparison(fields: readonly DataField[], comparison: Comparison, context: EvaluationContext): boolean {
   const scope: RuleScope = { array: context.array ?? null, numbered: context.itemNumber !== undefined }
   if (comparisonProblem(fields, comparison, scope) !== null) return negatedOperator(comparison.operator) !== null
   const positive = positiveTest(fields, comparison, context)
   return NEGATED.has(comparison.operator) ? !positive : positive
}

/** Whether a condition holds, its flagged comparisons read as missing data. */
export function evaluateCondition(fields: readonly DataField[], condition: Condition, context: EvaluationContext): boolean {
   const holds = (comparisons: readonly Comparison[], join: Condition['join']): boolean => join === 'all'
      ? comparisons.every(comparison => evaluateComparison(fields, comparison, context))
      : comparisons.some(comparison => evaluateComparison(fields, comparison, context))
   const results = condition.terms.map(term => ('comparisons' in term ? holds(term.comparisons, term.join) : evaluateComparison(fields, term, context)))
   return condition.join === 'all' ? results.every(Boolean) : results.some(Boolean)
}

/** Whether a target with this visibility prints. */
export function isShown(fields: readonly DataField[], visibility: Visibility, context: EvaluationContext): boolean {
   const holds = evaluateCondition(fields, visibility.condition, context)
   return visibility.mode === 'showWhen' ? holds : !holds
}

// ############
// # OUTCOMES #
// ############

let cachedSample: { text: string; value: JsonValue | null } | null = null

/** The sample's JSON value, or null when the text is not JSON; the last text read is kept. */
function sampleValue(text: string): JsonValue | null {
   if (cachedSample?.text !== text) {
      const read = readJsonText(text)
      cachedSample = { text, value: read.ok ? read.value : null }
   }
   return cachedSample.value
}

function itemsAt(root: JsonValue, array: DataPath): JsonValue[] {
   const value = valueIn(root, array)
   return Array.isArray(value) ? value : []
}

/** Every item of an outermost repeat's array, unfiltered and unnumbered, each with its trail: the contexts its
 *  item filter is tested in. */
function everyItem(root: JsonValue, array: DataPath): EvaluationContext[] {
   return itemsAt(root, array).map((item, index) => ({ root, array, item, trail: [index], depth: 0 }))
}

/** The repeat a row range stands for, or null for a static range. */
function bindingRepeat(binding: TableRowBinding): ItemRepeat | null {
   if (binding.repeat === undefined) return null
   return { array: binding.repeat, ...(binding.rules === undefined ? {} : { itemRules: binding.rules }) }
}

/** The items of a repeat that print, numbered from 1, filtered by its item visibility: a Repeat, a repeated grid
 *  row, or a table's repeated row range (its own visibility filters). Each keeps its trail, its index in the data
 *  taken before the filter, so a copy is named the same whatever prints around it, and its depth. A static range
 *  prints no item. */
export function printedItems(fields: readonly DataField[], source: ItemRepeat | TableRowBinding, root: JsonValue): EvaluationContext[] {
   const repeat = 'array' in source ? source : bindingRepeat(source)
   if (repeat === null) return []
   const visibility = repeat.itemRules?.visibility
   const filtering = visibility !== undefined && isConditionWellFormed(visibility.condition)
   return everyItem(root, repeat.array)
      .filter(context => !filtering || isShown(fields, visibility, context))
      .map((context, index) => ({ ...context, itemNumber: index + 1 }))
}

/** The repeat a site's numbered scope reads: the target's own (a repeat's items, a table cell's or row's row
 *  range) first, else the innermost source over the scope's array among those around the target's node. */
function sourceOfSite(document: TypstDocument, site: RuleSite, array: DataPath): RepeatSource | null {
   const target = site.target
   const node = findNode(document, target.nodeId)?.node
   const row = target.kind === 'rows' || target.kind === 'cell' ? target.row
      : target.kind === 'chip' && target.field.kind === 'tableCell' ? target.field.row
      : null
   const own = node === undefined ? null
      : target.kind === 'items' ? ownRepeatSource(node)
      : row === null ? null
      : rowRepeatSource({ id: target.nodeId, rowBindings: node.kind === 'block' ? node.rowBindings : undefined }, row)
   if (own !== null) return own.array === array ? own : null
   const sources = repeatSourcesOfNode(document, target.nodeId)
   for (let index = sources.length - 1; index >= 0; index -= 1) if (sources[index].array === array) return sources[index]
   return null
}

/** The contexts a site's rules are tested in: the root, or each printed item of the repeat in scope. */
export function siteInstances(document: TypstDocument, fields: readonly DataField[], site: RuleSite, scope: RuleScope, root: JsonValue): EvaluationContext[] {
   if (scope.array === null) return [{ root }]
   if (!scope.numbered) return everyItem(root, scope.array)
   const source = sourceOfSite(document, site, scope.array)
   return source === null ? [] : printedItems(fields, source, root)
}

/** How often a rule holds over the given instances, where `scope` is in force. */
export function ruleOutcome(fields: readonly DataField[], rule: Visibility | StyleRule, scope: RuleScope, instances: readonly EvaluationContext[]): RuleOutcome {
   const incomplete = !isRuleComplete(fields, rule, scope)
   if ('mode' in rule) {
      const shown = isConditionWellFormed(rule.condition) ? instances.filter(context => isShown(fields, rule, context)).length : instances.length
      return { matches: shown, of: instances.length, incomplete }
   }
   const matches = incomplete ? 0 : instances.filter(context => evaluateCondition(fields, rule.condition, context)).length
   return { matches, of: instances.length, incomplete }
}

/** Every rule site of the document with how often each of its rules holds on a sample, or null when the sample
 *  is not JSON (the compile fails on it too). */
export function targetOutcomes(document: TypstDocument, sampleJson: string): SiteOutcome[] | null {
   const root = sampleValue(sampleJson)
   if (root === null) return null
   const fields = document.press?.fields ?? []
   return documentRuleSites(document).map(site => {
      const visibility = site.rules.visibility
      return {
         site,
         visibility: visibility === undefined ? null : ruleOutcome(fields, visibility, site.visibilityScope, siteInstances(document, fields, site, site.visibilityScope, root)),
         styles:     (site.rules.styles ?? []).map(rule => ruleOutcome(fields, rule, site.scope, siteInstances(document, fields, site, site.scope, root))),
      }
   })
}
