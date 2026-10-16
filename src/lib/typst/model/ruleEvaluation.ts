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
 *
 * A tree range (treeBinding.ts) prints its items flattened, the way the emitted Typst walks them: in pre-order, each
 * item followed by its children, the keep test (the range's items filter, then its visibility) run on an item before
 * it is numbered, with its level known. An item the test drops takes its whole subtree with it, and the items that
 * print are numbered among their printed siblings, so a hidden row renumbers the rows after it as a filtered one does.
 * A flat range runs the same keep test on each of its items.
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, arrayAncestors, fieldAt, itemValueArray, reservedFieldOf } from './dataPath'
import { isJsonObject, readJsonText } from './jsonText'
import { findNode } from './nodeIndex'
import { isPresentValue } from './pressData'
import { plainItemType, valueTypeAt } from './pressFields'
import { ownRepeatSource, repeatSourcesOfNode, rowRepeatSource } from './pressScope'
import { comparisonProblem, isConditionWellFormed, isRuleComplete } from './ruleChecks'
import { negatedOperator } from './ruleOperators'
import { documentRuleSites } from './ruleSites'
import { nestedChildKey } from './treeBinding'

// -- Type Imports --
import type { JsonValue } from './jsonText'
import type { RepeatSource } from './pressScope'
import type { RuleScope } from './ruleChecks'
import type { RuleSite } from './ruleSites'
import type { Comparison, ComparisonOperand, Condition, StyleRule, Visibility } from './ruleTypes'
import type { DataField, DataFieldType, DataPath, ItemRepeat, TableRowBinding, TreeNumbering, TypstDocument } from './types'

// #########
// # TYPES #
// #########

/** What a condition reads: the data root, and inside a repeat the array, the item and its 1-based number among
 *  the items that print (absent while the items are being filtered; in a tree, among its printed siblings). */
export interface EvaluationContext {
   root:        JsonValue
   array?:      DataPath
   item?:       JsonValue
   itemNumber?: number
   /** Inside a repeat: the item's index in each array of the chain, outermost first, counted in the data before any
    *  filter (the copy label's trail); in a tree, one entry per level down to the item. One entry while repeats do not
    *  nest. */
   trail?:      readonly number[]
   /** Inside a repeat: how many repeats enclose the one this item belongs to (0 for an outermost repeat); in a tree,
    *  how many levels are above the item (its level is one more). */
   depth?:      number
   /** In a tree, once numbered: the item's number after its parent's, written in the tree's numbering ('1.2.1'). */
   outline?:    string
   /** In a tree, once numbered: how many of the item's children print. */
   childCount?: number
}

/** A repeat whose items may nest, as a table's tree range reads it; `filter` is a table range's items filter, tested
 *  with the item visibility. */
type TreeRepeat = ItemRepeat & { nested?: DataPath; numbering?: TreeNumbering; filter?: Visibility }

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

/** The raw value a path reads where `context` stands. Outside a tree an item's level is 1 and its outline its
 *  number. */
function rawValue(path: DataPath, context: EvaluationContext): JsonValue | null {
   const reserved = reservedFieldOf(path)
   if (reserved !== null) {
      if (reserved.key === LEVEL_KEY) return context.depth === undefined ? null : context.depth + 1
      if (reserved.key === OUTLINE_KEY) return context.outline ?? (context.itemNumber === undefined ? null : String(context.itemNumber))
      return context.itemNumber ?? null
   }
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
function bindingRepeat(binding: TableRowBinding): TreeRepeat | null {
   if (binding.repeat === undefined) return null
   const repeat: TreeRepeat = { array: binding.repeat, ...(binding.rules === undefined ? {} : { itemRules: binding.rules }) }
   if (binding.nested !== undefined) repeat.nested = binding.nested
   if (binding.nested !== undefined && binding.numbering !== undefined) repeat.numbering = binding.numbering
   if (binding.filter !== undefined) repeat.filter = binding.filter
   return repeat
}

/** Whether one part of a keep test lets an item through: none set, or one whose condition is not well formed, keeps
 *  every item. */
function passes(fields: readonly DataField[], visibility: Visibility | undefined, context: EvaluationContext): boolean {
   return visibility === undefined || !isConditionWellFormed(visibility.condition) || isShown(fields, visibility, context)
}

/** The key a tree's items hold their children under, or null for a flat repeat. */
function childKeyOf(repeat: TreeRepeat): string | null {
   return nestedChildKey(repeat.array, repeat.nested)
}

// Typst's own table (0.15.1): from 4000 up a numeral takes a combining overline (U+0305) per letter, and only 4000 has a
// subtractive pair (9000 is v + iv, 40000 is four x).
const OVERLINE = '\u0305'
const ROMAN_NUMERALS: readonly [number, string][] = [
   [1000000, `m${OVERLINE}`], [500000, `d${OVERLINE}`], [100000, `c${OVERLINE}`], [50000, `l${OVERLINE}`], [10000, `x${OVERLINE}`],
   [5000, `v${OVERLINE}`], [4000, `i${OVERLINE}v${OVERLINE}`],
   [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
]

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

/** An item's outline from its number and those of its ancestors, outermost first, the way Typst's numbering
 *  patterns write it: '1.2.3' for numbers, '1.a.i' for letters (numbers on the first level, letters on the second,
 *  roman numerals below). */
export function outlineText(numbers: readonly number[], numbering: TreeNumbering = 'numbers'): string {
   if (numbering === 'numbers') return numbers.join('.')
   return numbers.map((value, level) => (level === 0 ? String(value) : level === 1 ? letterNumber(value) : romanNumber(value))).join('.')
}

/** The items of a tree as the walk meets them: `tested` every item the keep test runs on (the children of an item it
 *  drops are never reached), unnumbered; `printed` the items that print, in pre-order, numbered among their printed
 *  siblings, with their outline and how many of their children print. A child array that is missing, null or not an
 *  array makes its item a leaf. */
function walkTree(fields: readonly DataField[], repeat: TreeRepeat, childKey: string, root: JsonValue): { tested: EvaluationContext[]; printed: EvaluationContext[]; dropped: DroppedTreeItem[] } {
   const visibility = repeat.itemRules?.visibility
   const tested: EvaluationContext[] = []
   const printed: EvaluationContext[] = []
   const dropped: DroppedTreeItem[] = []
   const visit = (items: readonly JsonValue[], parentTrail: readonly number[], depth: number, parentNumbers: readonly number[]): number => {
      let number = 0
      items.forEach((item, index) => {
         const trail = [...parentTrail, index]
         const context: EvaluationContext = { root, array: repeat.array, item, trail, depth }
         tested.push(context)
         // The items filter leaves no mark; the visibility does (hiddenTreeRows).
         if (!passes(fields, repeat.filter, context)) return
         if (!passes(fields, visibility, context)) {
            dropped.push({ context, after: printed.length === 0 ? null : printed[printed.length - 1].trail ?? null })
            return
         }
         number += 1
         const numbers = [...parentNumbers, number]
         const shown: EvaluationContext = { ...context, itemNumber: number, outline: outlineText(numbers, repeat.numbering) }
         printed.push(shown)
         const children = isJsonObject(item) && Object.hasOwn(item, childKey) ? item[childKey] : null
         shown.childCount = visit(Array.isArray(children) ? children : [], trail, depth + 1, numbers)
      })
      return number
   }
   visit(itemsAt(root, repeat.array), [], 0, [])
   return { tested, printed, dropped }
}

/** An item the range's visibility keeps out of a tree (the items filter does not count), the first of its branch the walk
 *  meets (its children are never reached), with the trail of the last line printed before it. */
interface DroppedTreeItem {
   context: EvaluationContext
   after:   readonly number[] | null
}

/** A row a tree's hide rule keeps off the page: where it would have printed, and what goes with it. */
export interface HiddenTreeRow {
   trail:    readonly number[]
   depth:    number
   item:     JsonValue
   /** The trail of the line printed right before the place it would have held; null when it would have headed the table. */
   after:    readonly number[] | null
   /** Every item below it in the data, at every level: the rows that go with it. */
   subItems: number
}

function itemsBelow(item: JsonValue, childKey: string): number {
   const children = isJsonObject(item) && Object.hasOwn(item, childKey) ? item[childKey] : null
   if (!Array.isArray(children)) return 0
   return children.reduce<number>((total, child) => total + 1 + itemsBelow(child, childKey), 0)
}

/** The rows a tree range's row rule (its visibility, "Hide when") keeps off the page, in the order the walk meets them.
 *  The items filter ("Only items where") leaves no mark, so the rows it drops are not listed. Empty for a range that
 *  does not nest. */
export function hiddenTreeRows(fields: readonly DataField[], source: TreeRepeat | TableRowBinding, root: JsonValue): HiddenTreeRow[] {
   const repeat = 'array' in source ? source : bindingRepeat(source)
   const childKey = repeat === null ? null : childKeyOf(repeat)
   if (repeat === null || childKey === null) return []
   return walkTree(fields, repeat, childKey, root).dropped.map(({ context, after }) => ({
      trail:    context.trail ?? [],
      depth:    context.depth ?? 0,
      item:     context.item ?? null,
      after,
      subItems: itemsBelow(context.item ?? null, childKey),
   }))
}

/** The items of a repeat that print, numbered from 1, filtered by its item visibility: a Repeat, a repeated grid
 *  row, or a table's repeated row range (its items filter and its own visibility, together). Each keeps its trail, its index in the data
 *  taken before the filter, so a copy is named the same whatever prints around it, and its depth. A tree range's
 *  items come flattened (walkTree). A static range prints no item. */
export function printedItems(fields: readonly DataField[], source: TreeRepeat | TableRowBinding, root: JsonValue): EvaluationContext[] {
   const repeat = 'array' in source ? source : bindingRepeat(source)
   if (repeat === null) return []
   const childKey = childKeyOf(repeat)
   if (childKey !== null) return walkTree(fields, repeat, childKey, root).printed
   const visibility = repeat.itemRules?.visibility
   return everyItem(root, repeat.array)
      .filter(context => passes(fields, repeat.filter, context) && passes(fields, visibility, context))
      .map((context, index) => ({ ...context, itemNumber: index + 1 }))
}

/** The items a repeat's keep test runs on, unnumbered: every item of a flat repeat, the items a tree's walk reaches. */
function testedItems(fields: readonly DataField[], source: TreeRepeat, root: JsonValue): EvaluationContext[] {
   const childKey = childKeyOf(source)
   return childKey === null ? everyItem(root, source.array) : walkTree(fields, source, childKey, root).tested
}

/** The repeat a site's numbered scope reads: the target's own (a repeat's items, a table cell's or row's row
 *  range) first, else the innermost source over the scope's array among those around the target's node. */
function sourceOfSite(document: TypstDocument, site: RuleSite, array: DataPath): RepeatSource | null {
   const target = site.target
   const node = findNode(document, target.nodeId)?.node
   const row = target.kind === 'rows' || target.kind === 'filter' || target.kind === 'cell' ? target.row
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

/** The contexts a site's rules are tested in: the root, each item the keep test of the repeat in scope runs on, or
 *  each printed item of that repeat. */
export function siteInstances(document: TypstDocument, fields: readonly DataField[], site: RuleSite, scope: RuleScope, root: JsonValue): EvaluationContext[] {
   if (scope.array === null) return [{ root }]
   const source = sourceOfSite(document, site, scope.array)
   if (!scope.numbered) return source === null ? everyItem(root, scope.array) : testedItems(fields, source, root)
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
