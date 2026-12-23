/*
 * Rules as Typst. Every rule's condition is defined once, by name, in a Conditions section after the helpers:
 * the developer's name for it, or a generated `rule-N`, never a Typst keyword or a name the source already uses;
 * a condition reading an item of an array is a function of the item (and of its number, level or outline when it
 * reads them). Equal conditions under one name share one definition. A comparison flagged incomplete where it sits
 * (a deleted or retyped field, a repeat changed under it) is written as what it gives on data lacking the value:
 * false for a positive test, true for its negation. So an incomplete visibility still decides (a Show when on a
 * deleted field hides its target), while an incomplete style rule never fires and is left out. Every test is
 * total over any JSON value: typed readers turn a missing or mistyped value into none, and none never matches a
 * positive test.
 *
 * The looks of a rule are the `when` helper around text, a spread `fill` on a table cell, and a spread `fill` on
 * an outset block around a node, so neither a color nor a fill ever moves the page. Inline visibility is
 * `when(..., hide: true)`, never a bare `#if`, which would swallow a following word "else".
 */

// -- Utils Imports --
import { LEVEL_KEY, OUTLINE_KEY, ROW_NUMBER_KEY, arrayAncestors, fieldAt, itemValueArray, reservedFieldOf } from './model/dataPath'
import { plainItemType, valueTypeAt } from './model/pressFields'
import { conditionText } from './model/ruleCanonical'
import { conditionComparisons, conditionProblems, isConditionWellFormed, isRuleComplete } from './model/ruleChecks'
import { negatedOperator } from './model/ruleOperators'
import { typstStringLiteral } from './inlineTypst'

// -- Type Imports --
import type { RuleScope } from './model/ruleChecks'
import type { RuleSite } from './model/ruleSites'
import type { Comparison, Condition, StyleEffects, StyleRule, Visibility, VisibilityMode } from './model/ruleTypes'
import type { DataField, DataFieldType, DataPath } from './model/types'

// #########
// # TYPES #
// #########

/** The helpers a test or a look calls; each is written only when something calls it. */
export type RuleHelper =
   | 'item-itself' | 'present' | 'text-at' | 'number-at' | 'date-of' | 'date-at' | 'same'
   | 'above' | 'below' | 'at-least' | 'at-most' | 'includes' | 'when'

/** Where a test is written: the array whose item is bound (and under which names), or none. */
export interface TestScope {
   array:  DataPath | null
   /** The name the item is bound to. */
   item:   string
   /** The name its 1-based number is bound to, or null while the items are being filtered. */
   number: string | null
   /** The expression of its level (1 outside a tree), or null outside every repeat. */
   level:   string | null
   /** The expression of its outline (its number outside a tree), or null while the items are being filtered and
    *  outside every repeat. */
   outline: string | null
}

/** One named condition of the Conditions section. */
export interface ConditionDefinition {
   name:       string
   parameters: readonly string[]
   expression: string
}

export interface RuleEmitter {
   /** The test of a rule where `scope` is in force (a name, or a call of the item), or null when the rule does
    *  not apply there (an incomplete style rule). */
   test:        (rule: Visibility | StyleRule, scope: TestScope) => string | null
   definitions: readonly ConditionDefinition[]
   helpers:     ReadonlySet<RuleHelper>
   /** Every definition key with the name it is written under: two emitters with the same `names` write every test
    *  alike. */
   names:       string
}

// #############
// # CONSTANTS #
// #############

// The parameter names of a condition on an item.
const ITEM_PARAMETER = 'item'
const NUMBER_PARAMETER = 'number'
const LEVEL_PARAMETER = 'level'
const OUTLINE_PARAMETER = 'outline'

/** The parameter each built-in field of an item is passed in, in the order a definition takes them. */
const BUILT_IN_PARAMETERS: readonly (readonly [string, string])[] = [
   [ROW_NUMBER_KEY, NUMBER_PARAMETER],
   [LEVEL_KEY, LEVEL_PARAMETER],
   [OUTLINE_KEY, OUTLINE_PARAMETER],
]

// Names a condition may never take: Typst keywords, the helpers and bindings the source defines, and the
// standard library names the source calls. A rule named "table" would otherwise break every table after it.
const RESERVED_NAMES: ReadonlySet<string> = new Set([
   'none', 'auto', 'true', 'false', 'not', 'and', 'or', 'let', 'set', 'show', 'context', 'if', 'else', 'for', 'in',
   'while', 'break', 'continue', 'return', 'import', 'include', 'as',
   'data', 'locale', 'value-at', 'rows', 'present', 'field', 'text-at', 'number-at', 'date-of', 'date-at', 'same',
   'comparable', 'above', 'below', 'at-least', 'at-most', 'includes', 'when', 'to-decimal', 'format-number',
   'format-money', 'format-percent', 'format-date', 'format-short-date', 'number-marks', 'currency-marks', 'month-names',
   'short-month-names', 'row',
   'row-number', 'item', 'number', 'accent', 'row-index', 'printed-rows', 'row-copy', 'label',
   'tree-rows', 'entry', 'depth', 'level', 'outline', 'row-level', 'row-outline', 'numbering', 'pad',
   'row-outline-path', 'tree-number', 'contents-list',
   'table', 'text', 'block', 'grid', 'rgb', 'strong', 'emph', 'underline', 'strike', 'highlight', 'image', 'align',
   'str', 'int', 'float', 'decimal', 'counter', 'page', 'place', 'box', 'rotate', 'columns', 'raw', 'link', 'line',
   'enum', 'list', 'heading', 'par', 'linebreak', 'parbreak', 'pagebreak', 'colbreak', 'json', 'bytes', 'sys',
   'type', 'calc', 'regex', 'dictionary', 'array', 'std', 'eval', 'h', 'v', 'hide', 'color', 'datetime', 'math',
])

const GENERATED_PREFIX = 'rule'

const ORDER_HELPERS: Partial<Record<Comparison['operator'], RuleHelper>> = {
   greater: 'above', after: 'above',
   greaterOrEqual: 'at-least', onOrAfter: 'at-least',
   less: 'below', before: 'below',
   lessOrEqual: 'at-most', onOrBefore: 'at-most',
}

// ############
// # LITERALS #
// ############

/** A JSON number as a Typst literal of the same value: an integer while a double holds it exactly, else a
 *  float in the shortest text that reads back as the same double. */
export function typstNumberLiteral(value: number): string {
   if (Number.isSafeInteger(value)) return String(value)
   const text = String(value).replace('e+', 'e')
   return /[.e]/.test(text) ? text : `${text}.0`
}

function literal(value: string | number | boolean): string {
   if (typeof value === 'string') return typstStringLiteral(value)
   if (typeof value === 'number') return typstNumberLiteral(value)
   return value ? 'true' : 'false'
}

export function typstColor(hex: string): string {
   return `rgb(${typstStringLiteral(hex)})`
}

// ##########
// # SHAPES #
// ##########

function comparisonPaths(comparison: Comparison): DataPath[] {
   const paths = [comparison.path]
   if (comparison.operand !== undefined && 'field' in comparison.operand) paths.push(comparison.operand.field)
   return paths
}

/** The comparisons of a condition flagged incomplete at a scope, each written as its missing-value result. */
function flaggedComparisons(fields: readonly DataField[], condition: Condition, scope: RuleScope): ReadonlySet<Comparison> {
   return new Set(conditionProblems(fields, condition, scope).map(problem => problem.comparison))
}

/** The parameters a condition's definition takes: the item when a comparison it reads one, then its number, its
 *  level and its outline, each when it reads it. A flagged comparison reads nothing. */
function conditionParameters(condition: Condition, flagged: ReadonlySet<Comparison>): string[] {
   const paths = conditionComparisons(condition).filter(comparison => !flagged.has(comparison)).flatMap(comparisonPaths)
   const builtIn = new Set<string | undefined>(paths.map(path => reservedFieldOf(path)?.key))
   const reads = BUILT_IN_PARAMETERS.filter(([key]) => builtIn.has(key)).map(([, parameter]) => parameter)
   if (reads.length > 0) return [ITEM_PARAMETER, ...reads]
   return paths.some(path => arrayAncestors(path).length > 0) ? [ITEM_PARAMETER] : []
}

// #############
// # COMPILING #
// #############

class ConditionCompiler {
   readonly helpers = new Set<RuleHelper>()
   private readonly fields: readonly DataField[]

   constructor(fields: readonly DataField[]) {
      this.fields = fields
   }

   /** The lookup arguments of a path read inside a definition: relative to the item when it reads one. */
   private lookup(path: DataPath): string {
      const itself = itemValueArray(path)
      if (itself !== null) {
         this.helpers.add('item-itself')
         return `none, from: ${ITEM_PARAMETER}`
      }
      const arrays = arrayAncestors(path)
      if (arrays.length === 0) return typstStringLiteral(path)
      return `${typstStringLiteral(path.slice(`${arrays[0]}[].`.length))}, from: ${ITEM_PARAMETER}`
   }

   /** The value a path reads, as its type reads it. */
   private read(path: DataPath, type: DataFieldType): string {
      const builtIn = reservedFieldOf(path)?.key
      const parameter = BUILT_IN_PARAMETERS.find(([key]) => key === builtIn)
      if (parameter !== undefined) return parameter[1]
      switch (type) {
         case 'string':
            this.helpers.add('text-at')
            return `text-at(${this.lookup(path)})`
         case 'number':
            this.helpers.add('number-at')
            return `number-at(${this.lookup(path)})`
         case 'date':
            this.helpers.add('date-of')
            this.helpers.add('date-at')
            return `date-at(${this.lookup(path)})`
         default:
            return `value-at(${this.lookup(path)})`
      }
   }

   private operand(comparison: Comparison, type: DataFieldType): string {
      const operand = comparison.operand
      if (operand === undefined || 'values' in operand) return 'none'
      if ('field' in operand) return this.read(operand.field, type)
      return literal(operand.value)
   }

   /** One comparison as a boolean expression; a flagged one as its result on data lacking the value. */
   comparison(comparison: Comparison, flagged: ReadonlySet<Comparison>): string {
      if (flagged.has(comparison)) return negatedOperator(comparison.operator) === null ? 'false' : 'true'
      const type = valueTypeAt(this.fields, comparison.path) ?? 'string'
      const isField = comparison.operand !== undefined && 'field' in comparison.operand
      switch (comparison.operator) {
         case 'present':
         case 'absent': {
            this.helpers.add('present')
            const test = `present(${this.lookup(comparison.path)})`
            return comparison.operator === 'present' ? test : `not ${test}`
         }
         case 'isTrue':
            return `${this.read(comparison.path, 'boolean')} == true`
         case 'isFalse':
            return `${this.read(comparison.path, 'boolean')} == false`
         case 'oneOf':
         case 'notOneOf': {
            const operand = comparison.operand
            const values = operand !== undefined && 'values' in operand ? operand.values : []
            const set = `(${values.map(value => typstStringLiteral(value)).join(', ')},)`
            return `${this.read(comparison.path, type)} ${comparison.operator === 'oneOf' ? 'in' : 'not in'} ${set}`
         }
         case 'equals':
         case 'notEquals':
         case 'on':
         case 'notOn': {
            const negated = comparison.operator === 'notEquals' || comparison.operator === 'notOn'
            const left = this.read(comparison.path, type)
            const right = this.operand(comparison, type)
            if (!isField) return `${left} ${negated ? '!=' : '=='} ${right}`
            this.helpers.add('same')
            return `${negated ? 'not ' : ''}same(${left}, ${right})`
         }
         case 'contains':
         case 'notContains': {
            const array = fieldAt(this.fields, comparison.path)
            const itemType = array === null ? 'string' : plainItemType(array) ?? 'string'
            this.helpers.add('includes')
            const read = itemType === 'date' ? ', read: date-of' : ''
            if (itemType === 'date') this.helpers.add('date-of')
            const test = `includes(${this.read(comparison.path, 'array')}, ${this.operand(comparison, itemType)}${read})`
            return comparison.operator === 'contains' ? test : `not ${test}`
         }
         default: {
            const helper = ORDER_HELPERS[comparison.operator] ?? 'above'
            this.helpers.add(helper)
            return `${helper}(${this.read(comparison.path, type)}, ${this.operand(comparison, type)})`
         }
      }
   }

   /** A whole condition: its terms joined by `and` or `or`, a group of several comparisons in parentheses. */
   condition(condition: Condition, flagged: ReadonlySet<Comparison>): string {
      const joiner = (join: Condition['join']): string => (join === 'all' ? ' and ' : ' or ')
      const terms = condition.terms.map(term => {
         if (!('comparisons' in term)) return this.comparison(term, flagged)
         const inner = term.comparisons.map(comparison => this.comparison(comparison, flagged)).join(joiner(term.join))
         return term.comparisons.length > 1 && condition.terms.length > 1 ? `(${inner})` : inner
      })
      return terms.join(joiner(condition.join))
   }
}

// #########
// # NAMES #
// #########

/** A developer's name as a Typst identifier: lowercase ASCII words joined by '-', starting with a letter, never a
 *  keyword or a name the source defines. */
export function conditionIdentifier(name: string): string {
   const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
   const named = slug === '' ? GENERATED_PREFIX : /^[a-z]/.test(slug) ? slug : `${GENERATED_PREFIX}-${slug}`
   return RESERVED_NAMES.has(named) ? `${named}-rule` : named
}

/** What one definition is: the rule's name, its condition, and which of its comparisons are flagged. */
function definitionKey(rule: Visibility | StyleRule, flagged: ReadonlySet<Comparison>): string {
   const mask = conditionComparisons(rule.condition).map(comparison => (flagged.has(comparison) ? '1' : '0')).join('')
   return `${rule.name ?? ''}\u0000${conditionText(rule.condition)}\u0000${mask}`
}

/** Whether a rule is written where `scope` is in force: a visibility whenever its condition has its shape (its
 *  flagged comparisons folded), a style rule only when complete. */
function isWritten(fields: readonly DataField[], rule: Visibility | StyleRule, scope: RuleScope): boolean {
   return 'mode' in rule ? isConditionWellFormed(rule.condition) : isRuleComplete(fields, rule, scope)
}

// ###########
// # EMITTER #
// ###########

function ruleScope(site: RuleSite, rule: Visibility | StyleRule): RuleScope {
   return rule === site.rules.visibility ? site.visibilityScope : site.scope
}

/** The emitter of a document's rules: every rule of `sites` written where it sits gets its definition, in site
 *  order, developer names first claimed in that order too. */
export function ruleEmitter(fields: readonly DataField[], sites: readonly RuleSite[]): RuleEmitter {
   const compiler = new ConditionCompiler(fields)
   // Each distinct definition once, in the order the document first uses it, with its flagged comparisons.
   const distinct = new Map<string, { rule: Visibility | StyleRule; flagged: ReadonlySet<Comparison> }>()
   for (const site of sites) {
      const rules: (Visibility | StyleRule)[] = [...(site.rules.visibility === undefined ? [] : [site.rules.visibility]), ...(site.rules.styles ?? [])]
      const isText = site.target.kind === 'chip' || site.target.kind === 'range'
      for (const rule of rules) {
         const scope = ruleScope(site, rule)
         if (!isWritten(fields, rule, scope)) continue
         const flagged = flaggedComparisons(fields, rule.condition, scope)
         const key = definitionKey(rule, flagged)
         if (!distinct.has(key)) distinct.set(key, { rule, flagged })
         const wrapsInline = 'mode' in rule ? isText || site.target.kind === 'cell' : looksOpening('', rule.effects, isText) !== null
         if (wrapsInline) compiler.helpers.add('when')
      }
   }

   const taken = new Set<string>()
   const names = new Map<string, string>()
   for (const [key, { rule }] of distinct) {
      if (rule.name === undefined) continue
      const name = conditionIdentifier(rule.name)
      let candidate = name
      for (let suffix = 2; taken.has(candidate); suffix += 1) candidate = `${name}-${suffix}`
      taken.add(candidate)
      names.set(key, candidate)
   }
   let generated = 0
   for (const key of distinct.keys()) {
      if (names.has(key)) continue
      let name: string
      do {
         generated += 1
         name = `${GENERATED_PREFIX}-${generated}`
      } while (taken.has(name))
      taken.add(name)
      names.set(key, name)
   }
   const definitions: ConditionDefinition[] = [...distinct].map(([key, { rule, flagged }]) => ({
      name:       names.get(key) ?? '',
      parameters: conditionParameters(rule.condition, flagged),
      expression: compiler.condition(rule.condition, flagged),
   }))

   return {
      definitions,
      helpers: compiler.helpers,
      names:   JSON.stringify([...names]),
      test: (rule, scope) => {
         const where: RuleScope = { array: scope.array, numbered: scope.number !== null }
         if (!isWritten(fields, rule, where)) return null
         const flagged = flaggedComparisons(fields, rule.condition, where)
         const name = names.get(definitionKey(rule, flagged))
         if (name === undefined) return null
         const parameters = conditionParameters(rule.condition, flagged)
         if (parameters.length === 0) return name
         const values: Readonly<Record<string, string | null>> = {
            [ITEM_PARAMETER]:    scope.item,
            [NUMBER_PARAMETER]:  scope.number,
            [LEVEL_PARAMETER]:   scope.level,
            [OUTLINE_PARAMETER]: scope.outline,
         }
         // A built-in field the scope does not bind is flagged there, so it is never a parameter; kept total anyway.
         const written = parameters.map(parameter => values[parameter]).filter(value => value !== null && value !== undefined)
         return `${name}(${written.join(', ')})`
      },
   }
}

/** The Conditions section, or '' without a condition. */
export function conditionsSection(definitions: readonly ConditionDefinition[]): string {
   if (definitions.length === 0) return ''
   const lines = definitions.map(definition => {
      const parameters = definition.parameters.length === 0 ? '' : `(${definition.parameters.join(', ')})`
      return `#let ${definition.name}${parameters} = ${definition.expression}`
   })
   const readsTree = definitions.some(definition => definition.parameters.includes(LEVEL_PARAMETER) || definition.parameters.includes(OUTLINE_PARAMETER))
   const reads = readsTree ? 'number, level or outline when it reads them' : 'number when it reads the row number'
   return `// Conditions over the data, each defined once. One that reads an item of an array takes the item, and its\n// ${reads}.\n${lines.join('\n')}`
}

// ############
// # WRAPPERS #
// ############

/** The `when` opening applying a style rule's text looks (and its background as a highlight, for text), or
 *  null when the rule sets none of them. */
export function looksOpening(test: string, effects: StyleEffects, withBackground: boolean): string | null {
   const settings: string[] = []
   if (effects.color !== undefined) settings.push(`fill: ${typstColor(effects.color)}`)
   if (withBackground && effects.background !== undefined) settings.push(`background: ${typstColor(effects.background)}`)
   if (effects.bold) settings.push('bold: true')
   if (effects.italic) settings.push('italic: true')
   if (effects.underline) settings.push('underline: true')
   if (effects.strikethrough) settings.push('strike: true')
   return settings.length === 0 ? null : `#when(${test}, ${settings.join(', ')})[`
}

/** The `when` opening hiding inline content or a cell's content by a visibility. */
export function hideOpening(test: string, mode: VisibilityMode): string {
   return `#when(${mode === 'showWhen' ? `not ${test}` : test}, hide: true)[`
}

/** The expression a visibility prints its target under. */
export function shownTest(test: string, mode: VisibilityMode): string {
   return mode === 'showWhen' ? test : `not ${test}`
}

/** A spread setting `fill` while a test holds. */
export function fillSpread(test: string, color: string): string {
   return `..if ${test} { (fill: ${typstColor(color)}) }`
}

/** The outset block drawing a node's background by its rules: the same size whether a rule holds or not. */
export function frameOpening(fills: readonly string[], fullWidth: boolean): string {
   return `#block(${fullWidth ? 'width: 100%, ' : ''}outset: (x: 4pt, y: 3pt), radius: 2pt, ${fills.join(', ')})[`
}
