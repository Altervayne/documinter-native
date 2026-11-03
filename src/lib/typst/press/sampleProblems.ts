/*
 * A sample's problems against the fields, worded for the Sample data window: what was expected and what was
 * found, with the value path the line links to. A tree adds two warnings, read from the data whatever a rule or a
 * filter keeps off the page, and never in the way of anything: items nested deeper than four levels, and a parent
 * whose amount differs from the sum of its sub-items' (compared exactly at the field's digits). The outlines they
 * name are the numbers the page prints.
 */

// -- Utils Imports --
import { fieldAt, itemPathOf, lastKey } from '../model/dataPath'
import { isJsonObject } from '../model/jsonText'
import { effectiveFormat, recursivePaths } from '../model/pressFields'
import { formatPressNumber, scaledDecimal, scaledDecimalText } from '../model/pressFormat'
import { sampleObjectSteps, sampleSegments } from '../model/sampleReshape'
import { TREE_INDENT_DEPTH_CAP } from '../model/treeBinding'
import { outlinePathText } from '../model/treeNumbering'
import { sampleRoot } from './sampleValues'
import { sampleTreeRows } from './sampleTree'

// -- Type Imports --
import type { T } from '../../i18n'
import type { JsonStep, JsonValue } from '../model/jsonText'
import type { SampleProblem } from '../model/pressData'
import type { PressLocale } from '../model/pressFormat'
import type { DataField, DataPath, PressLayer } from '../model/types'
import type { TreeNumberingFor } from './sampleTree'

type ValueProblem = Extract<SampleProblem, { kind: 'missing' | 'type' | 'unknownImage' }>

export function isValueProblem(problem: SampleProblem): problem is ValueProblem {
   return problem.kind === 'missing' || problem.kind === 'type' || problem.kind === 'unknownImage'
}

function foundText(problem: Extract<SampleProblem, { kind: 'type' }>, t: T): string {
   if (problem.found === 'object') return t.typstDataFoundObject
   if (problem.found === 'array') return t.typstDataFoundArray
   if (typeof problem.value === 'string') return `"${problem.value}"`
   return String(problem.value)
}

export function problemMessage(problem: ValueProblem, t: T): string {
   if (problem.kind === 'missing') return t.typstDataProblemMissing.replace('{path}', () => problem.path)
   if (problem.kind === 'unknownImage') return t.typstUnknownImage.replace('{path}', () => problem.path).replace('{file}', () => problem.file)
   const template = {
      string:  t.typstDataProblemString,
      number:  t.typstDataProblemNumber,
      date:    t.typstDataProblemDate,
      boolean: t.typstDataProblemBoolean,
      color:   t.typstDataProblemColor,
      image:   t.typstDataProblemImage,
      object:  t.typstDataProblemObject,
      array:   t.typstDataProblemArray,
   }[problem.expected]
   return template.replace('{path}', () => problem.path).replace('{found}', () => foundText(problem, t))
}

// ########
// # TREE #
// ########

/** The deepest level a tree's items sit at before the Sample data window warns (level 1 is the array's own items). */
export const TREE_DEEP_WARNING_LEVEL = 4

/** The digits an amount or a money field prints when it does not say. */
const DEFAULT_AMOUNT_DIGITS = 2

export type SampleTreeProblem =
   /** Items of a tree sit deeper than TREE_DEEP_WARNING_LEVEL; `outlines` names them, `steps` and `path` locate the
    *  first. `field` is the recursive field. */
   | { kind: 'treeDeep'; field: DataPath; path: string; steps: JsonStep[]; count: number; outlines: string[] }
   /** A parent's value of an amount or money field differs from the sum of its sub-items' values. `field` is the
    *  field's canonical path, `total` and `sum` decimal texts at `digits`, `name` the item's first text, if any. */
   | { kind: 'treeSum'; field: DataPath; path: string; steps: JsonStep[]; outline: string; name: string | null; label: string; digits: number; total: string; sum: string }

/** A value path as a problem names it: 'lines[0].sub_lines[2].total'. */
function valuePathOf(steps: readonly JsonStep[]): string {
   return steps.reduce<string>((path, step) => typeof step === 'number' ? `${path}[${step}]` : path === '' ? step : `${path}.${step}`, '')
}

function isAmountField(field: DataField): boolean {
   const format = effectiveFormat(field)
   return field.type === 'number' && (format === 'money' || format === 'amount')
}

/** The sum of the children's values of a field, each rounded to `digits`; null when one holds no number. */
function childrenSum(children: readonly JsonValue[], key: string, digits: number): bigint | null {
   let sum = 0n
   for (const child of children) {
      const value = isJsonObject(child) && Object.hasOwn(child, key) ? scaledDecimal(child[key], digits) : null
      if (value === null) return null
      sum += value
   }
   return sum
}

/** The two tree warnings of a sample, for every recursive field held directly by the items of an array of objects:
 *  one per tree whose items go deeper than TREE_DEEP_WARNING_LEVEL, and one per parent and amount or money field
 *  whose value is not the sum of its sub-items' values. The sum is checked only where every sub-item holds a value,
 *  each rounded to the field's digits as it prints. The outlines named are written in the numbering `numberingFor`
 *  gives the array; an item whose level prints no number is named by its decimal path. */
export function sampleTreeProblems(press: PressLayer, json: string, numberingFor: TreeNumberingFor = () => 'numbers'): SampleTreeProblem[] {
   const root = sampleRoot(json)
   if (root === null) return []
   const problems: SampleTreeProblem[] = []
   for (const recursive of recursivePaths(press.fields)) {
      const item = itemPathOf(recursive)
      if (item === null || item.inItem === null || item.inItem.includes('.')) continue
      const childKey = item.inItem
      const itemFields = fieldAt(press.fields, item.array)?.fields ?? []
      const amountFields = itemFields.filter(isAmountField)
      for (const holder of sampleObjectSteps(json, sampleSegments(press.fields, item.array))) {
         const rows = sampleTreeRows(root, { array: [...holder, lastKey(item.array)], childKey }, numberingFor(item.array))
            .map(row => row.outline === '' ? { ...row, outline: outlinePathText(row.trail.map(place => place + 1)) } : row)
         const deep = rows.filter(row => row.depth >= TREE_DEEP_WARNING_LEVEL)
         if (deep.length > 0) {
            problems.push({ kind: 'treeDeep', field: recursive, path: valuePathOf(deep[0].steps), steps: deep[0].steps, count: deep.length, outlines: deep.map(row => row.outline) })
         }
         for (const row of rows) {
            const parent = row.item
            const children = isJsonObject(parent) ? parent[childKey] : null
            if (!isJsonObject(parent) || !Array.isArray(children) || children.length === 0) continue
            for (const field of amountFields) {
               const digits = field.digits ?? DEFAULT_AMOUNT_DIGITS
               const total = Object.hasOwn(parent, field.key) ? scaledDecimal(parent[field.key], digits) : null
               const sum = total === null ? null : childrenSum(children, field.key, digits)
               if (total === null || sum === null || sum === total) continue
               const name = itemFields.map(candidate => candidate.type === 'string' && Object.hasOwn(parent, candidate.key) ? parent[candidate.key] : null)
                  .find((value): value is string => typeof value === 'string' && value !== '') ?? null
               const steps = [...row.steps, field.key]
               problems.push({
                  kind:    'treeSum',
                  field:   `${item.array}[].${field.key}`,
                  path:    valuePathOf(steps),
                  steps,
                  outline: row.outline,
                  name,
                  label:   field.label ?? field.key,
                  digits,
                  total:   scaledDecimalText(total, digits),
                  sum:     scaledDecimalText(sum, digits),
               })
            }
         }
      }
   }
   return problems
}

/** A tree warning as the Sample data window words it, amounts in the document language. */
export function treeProblemMessage(problem: SampleTreeProblem, t: T, locale: PressLocale): string {
   if (problem.kind === 'treeDeep') {
      const template = problem.count === 1 ? t.typstTreeWarnDeepOne : t.typstTreeWarnDeep
      return template
         .replace('{count}', () => String(problem.count))
         .replace('{max}', () => String(TREE_DEEP_WARNING_LEVEL))
         .replace('{cap}', () => String(TREE_INDENT_DEPTH_CAP + 1))
   }
   const amount = (text: string): string => formatPressNumber(text, locale, problem.digits) ?? text
   const template = problem.name === null ? t.typstTreeWarnTotalNoName : t.typstTreeWarnTotal
   return template
      .replace('{name}', () => problem.name ?? '')
      .replace('{outline}', () => problem.outline)
      .replace('{field}', () => problem.label)
      .replace('{total}', () => amount(problem.total))
      .replace('{sum}', () => amount(problem.sum))
}
