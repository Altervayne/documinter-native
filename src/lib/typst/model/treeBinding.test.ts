import { describe, it, expect } from 'vitest'
import { fieldChipRun } from '../../inline'
import { declarationsFor } from '../clipboard/fields'
import { pasteNodes } from '../clipboard/paste'
import { buildNodesPayload, parseNodesText, serializeNodesPayload, verifyPayloadAssets } from '../clipboard/payload'
import { flowDocument, leaf } from '../emitTestDocuments'
import {
   nestTableItems, setRowBinding, setTreeIndent, setTreeKeeps, setTreeNumbering, stopNesting, tableAt, treeRangeOf,
} from './bindingOperations'
import { canonicalPath, formatDataPath, isRowNumberPath, parseDataPath, reservedFieldOf, rowNumberArray } from './dataPath'
import { buildPressFixture, compare, sequentialIds, visibility } from './fixtures'
import { readJsonText } from './jsonText'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { pathUsages } from './pressCascade'
import { removeField, renameField } from './pressFieldOperations'
import { applyRetype } from './pressFieldRetype'
import { valueTypeAt } from './pressFields'
import { isChipPath, rowRepeatSource } from './pressScope'
import { comparisonProblem, isRuleComplete } from './ruleChecks'
import { evaluateComparison, outlineText, printedItems, siteInstances } from './ruleEvaluation'
import { operatorsFor, builtInOptions } from './ruleOperators'
import { documentRuleSites } from './ruleSites'
import { serializeTypstDocument } from './serialize'
import { insertTableColumn, removeTableColumn } from './tableShape'
import { customFrom, PRESET_RULES } from './treeNumbering'
import type { JsonValue } from './jsonText'
import type { EvaluationContext } from './ruleEvaluation'
import type { BlockNode, DataField, FlowNode, NumberingRules, TableRowBinding, TypstDocument } from './types'
import type { ValidationNotice } from './validate'

// ############
// # FIXTURES #
// ############

const LINE_FIELDS: DataField[] = [
   { key: 'label', type: 'string' },
   { key: 'qty', type: 'number' },
   { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
]

const TREE_FIELDS: DataField[] = [
   { key: 'title', type: 'string' },
   { key: 'lines', type: 'array', itemType: 'object', fields: LINE_FIELDS },
]

/** An invoice three levels deep: a parent with a leaf and a parent of two, an empty child list, a null one, and a
 *  parent of one. */
const INVOICE = {
   title: 'Quote',
   lines: [
      { label: 'Site works', qty: 1, sub_lines: [
         { label: 'Survey', qty: 2 },
         { label: 'Foundations', qty: 1, sub_lines: [{ label: 'Digging', qty: 3 }, { label: 'Concrete', qty: 5 }] },
      ] },
      { label: 'Materials', qty: 4, sub_lines: [] },
      { label: 'Labour', qty: 6, sub_lines: null },
      { label: 'Finishing', qty: 2, sub_lines: [{ label: 'Paint', qty: 8 }] },
   ],
}

const INVOICE_JSON = JSON.stringify(INVOICE)

const TREE: TableRowBinding = { row: 0, repeat: 'lines', nested: 'lines[].sub_lines' }

/** Every tree key set away from its default. */
const FULL_TREE: TableRowBinding = {
   ...TREE, indent: { unit: 'mm', value: 8 }, indentColumn: 1, numbering: 'letters', keeps: { withFirstChild: false, repeatOpen: true },
}

/** I. / A) / No 1., a dash join and nothing below the third level: set away from every default. */
const CUSTOM_NUMBERING: NumberingRules = {
   levels: [{ style: 'upperRoman', after: '.' }, { style: 'upperAlpha', parents: true, after: ')' }, { style: 'decimal', before: 'No ', after: '.' }],
   deeper: 'none',
   join: '-',
}

function treeTable(binding: TableRowBinding | null = TREE): BlockNode {
   return {
      kind: 'block', id: 'table', type: 'table',
      richHeaders: [[{ text: '#' }], [{ text: 'Item' }], [{ text: 'Qty' }]],
      richRows: [[[fieldChipRun('lines[].#outline')], [fieldChipRun('lines[].label')], [fieldChipRun('lines[].qty')]]],
      ...(binding === null ? {} : { rowBindings: [binding] }),
   }
}

function treeDocument(binding: TableRowBinding | null = TREE, fields: DataField[] = TREE_FIELDS, flow?: FlowNode[]): TypstDocument {
   return {
      styles: { base: 'plain' },
      masters: [{ id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow: flow ?? [treeTable(binding)],
      assets: {},
      press: { fields, samples: [{ id: 'quote', name: 'Quote', json: INVOICE_JSON }], activeSample: 'quote' },
   }
}

function reread(document: TypstDocument): { document: TypstDocument; notices: ValidationNotice[] } {
   const result = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))), { newId: sequentialIds('fresh') })
   if (result.status !== 'ok') throw new Error(`expected a document, got ${JSON.stringify(result)}`)
   return result
}

function bindingsOf(document: TypstDocument, nodeId = 'table'): TableRowBinding[] | undefined {
   return tableAt(document, nodeId)?.rowBindings
}

function root(json: string = INVOICE_JSON): JsonValue {
   const read = readJsonText(json)
   if (!read.ok) throw new Error('not JSON')
   return read.value
}

function labelOf(context: EvaluationContext): string {
   return (context.item as { label: string }).label
}

/** What a printed tree row is: its label, trail, number, outline, level and printed children. */
function rows(contexts: readonly EvaluationContext[]): [string, readonly number[] | undefined, number | undefined, string | undefined, number, number | undefined][] {
   return contexts.map(context => [labelOf(context), context.trail, context.itemNumber, context.outline, (context.depth ?? 0) + 1, context.childCount])
}

/** A sample whose lines nest `depth` levels deep, one item per level. */
function deepSample(depth: number): string {
   let item: Record<string, unknown> = { label: `level ${depth}`, qty: depth }
   for (let level = depth - 1; level >= 1; level -= 1) item = { label: `level ${level}`, qty: level, sub_lines: [item] }
   return JSON.stringify({ title: 'Deep', lines: [item] })
}

// #########
// # MODEL #
// #########

describe('the tree keys in the model', () => {
   it('round-trip through a file in one fixed key order', () => {
      const scrambled = { keeps: { repeatOpen: true, withFirstChild: false }, numbering: 'letters', nested: 'lines[].sub_lines', indentColumn: 1, repeat: 'lines', indent: { value: 8, unit: 'mm' }, row: 0 } as TableRowBinding
      const document = treeDocument(scrambled)
      const stored = serializeTypstDocument(document) as unknown as { flow: { rowBindings: Record<string, unknown>[] }[] }
      const binding = stored.flow[0].rowBindings[0]
      expect(Object.keys(binding)).toEqual(['row', 'repeat', 'nested', 'indent', 'indentColumn', 'numbering', 'keeps'])
      expect(Object.keys(binding.keeps as object)).toEqual(['withFirstChild', 'repeatOpen'])
      expect(Object.keys(binding.indent as object)).toEqual(['unit', 'value'])
      const { document: read, notices } = reread(document)
      expect(notices).toEqual([])
      expect(bindingsOf(read)).toEqual([FULL_TREE])
   })

   it('round-trip custom numbering rules in their canonical form', () => {
      const scrambled = {
         join: '-', deeper: 'none',
         levels: [
            { after: '.', style: 'upperRoman', parents: false, before: '' },
            { after: ')', parents: true, style: 'upperAlpha' },
            { after: '.', before: 'No ', style: 'decimal' },
         ],
      } as NumberingRules
      const document = treeDocument({ ...TREE, numbering: scrambled })
      const stored = serializeTypstDocument(document) as unknown as { flow: { rowBindings: { numbering: unknown }[] }[] }
      expect(JSON.stringify(stored.flow[0].rowBindings[0].numbering)).toBe(JSON.stringify(CUSTOM_NUMBERING))
      const { document: read, notices } = reread(document)
      expect(notices).toEqual([])
      expect(bindingsOf(read)).toEqual([{ ...TREE, numbering: CUSTOM_NUMBERING }])
      expect(JSON.stringify(serializeTypstDocument(read))).toBe(JSON.stringify(serializeTypstDocument(document)))
   })

   it('write a preset as the string it is', () => {
      const stored = serializeTypstDocument(treeDocument({ ...TREE, numbering: 'letters' })) as unknown as { flow: { rowBindings: { numbering: unknown }[] }[] }
      expect(stored.flow[0].rowBindings[0].numbering).toBe('letters')
   })

   it('write nothing new for a document without them, nor for one whose tree stopped', () => {
      const plain = buildPressFixture()
      const text = JSON.stringify(serializeTypstDocument(plain))
      for (const key of ['nested', 'indent', 'indentColumn', 'numbering', 'keeps']) expect(text).not.toContain(`"${key}"`)
      expect(JSON.stringify(serializeTypstDocument(reread(plain).document))).toBe(text)
      const flat = treeDocument({ row: 0, repeat: 'lines' })
      const stopped = stopNesting(treeDocument(FULL_TREE), 'table').document
      expect(JSON.stringify(serializeTypstDocument(stopped))).toBe(JSON.stringify(serializeTypstDocument(flat)))
   })

   it('are refused by the reader when malformed', () => {
      const edits: [string, unknown][] = [
         ['nested', 'lines[]..x'], ['indent', { unit: 'mm', value: -1 }], ['indent', { unit: 'px', value: 2 }], ['indentColumn', -1],
         ['indentColumn', 1.5], ['numbering', 'roman'], ['keeps', {}], ['keeps', { withFirstChild: 'yes' }], ['keeps', { closing: true }],
         ['numbering', {}], ['numbering', { levels: [] }], ['numbering', { levels: [{ style: 'roman' }] }], ['numbering', { levels: [{ style: 'decimal', parents: true }] }],
         ['numbering', { levels: [{ style: 'decimal', before: 3 }] }], ['numbering', { levels: [{ style: 'decimal', width: 2 }] }],
         ['numbering', { levels: [{ style: 'decimal' }], deeper: 'same' }], ['numbering', { levels: [{ style: 'decimal' }], join: 4 }],
         ['numbering', { levels: [{ style: 'decimal' }], extra: true }], ['numbering', null],
      ]
      for (const [key, value] of edits) {
         const raw = JSON.parse(JSON.stringify(serializeTypstDocument(treeDocument(TREE))))
         raw.flow[0].rowBindings[0][key] = value
         expect(parseTypstDocument(raw).status, `${key}: ${JSON.stringify(value)}`).toBe('malformed')
      }
   })

   it('name the path of a fault in numbering rules', () => {
      const raw = JSON.parse(JSON.stringify(serializeTypstDocument(treeDocument(TREE))))
      raw.flow[0].rowBindings[0].numbering = { levels: [{ style: 'decimal' }, { style: 'upperAlpha', parents: 'yes' }] }
      expect(parseTypstDocument(raw)).toMatchObject({ status: 'malformed', path: 'typst.flow[0].rowBindings[0].numbering.levels[1].parents' })
   })
})

// ############
// # VALIDATE #
// ############

describe('validating a tree', () => {
   it('keeps a tree nesting a recursive field directly under the repeated items', () => {
      expect(reread(treeDocument(FULL_TREE)).notices).toEqual([])
   })

   it('clears every tree key of a range that cannot nest, and says so', () => {
      const cases: TableRowBinding[] = [
         { row: 0, nested: 'lines[].sub_lines', rules: visibility('showWhen', compare('title', 'present')) },
         { row: 0, repeat: 'lines', nested: 'lines[].label' },
         { row: 0, repeat: 'lines', nested: 'lines[].missing' },
         { row: 0, repeat: 'lines', nested: 'title' },
         { row: 0, repeat: 'lines', indent: { unit: 'mm', value: 2 }, numbering: 'letters' },
      ]
      for (const binding of cases) {
         const { document, notices } = reread(treeDocument(binding))
         expect(notices, JSON.stringify(binding)).toContainEqual({ kind: 'nestingCleared', nodeId: 'table', row: 0 })
         const kept = bindingsOf(document)?.[0]
         for (const key of ['nested', 'indent', 'indentColumn', 'numbering', 'keeps']) expect(kept).not.toHaveProperty(key)
      }
   })

   it('clears a tree whose field lost its flag', () => {
      const unflagged = TREE_FIELDS.map(field => (field.key === 'lines' ? { ...field, fields: [LINE_FIELDS[0], LINE_FIELDS[1], { key: 'sub_lines', type: 'array', itemType: 'object', fields: [] } as DataField] } : field))
      const { document, notices } = reread(treeDocument(FULL_TREE, unflagged))
      expect(notices).toContainEqual({ kind: 'nestingCleared', nodeId: 'table', row: 0 })
      expect(bindingsOf(document)).toEqual([{ row: 0, repeat: 'lines' }])
   })

   it('folds a long-form child path and clears an indented column past the last one', () => {
      const { document, notices } = reread(treeDocument({ ...FULL_TREE, nested: 'lines[].sub_lines[].sub_lines', indentColumn: 7 }))
      expect(notices).toContainEqual({ kind: 'fieldPathFolded', nodeId: 'table', path: 'lines[].sub_lines[].sub_lines', canonical: 'lines[].sub_lines' })
      expect(notices).toContainEqual({ kind: 'indentColumnCleared', nodeId: 'table', row: 0 })
      const { indentColumn: _cleared, ...rest } = FULL_TREE
      expect(bindingsOf(document)).toEqual([rest])
   })
})

// ###########
// # CASCADE #
// ###########

describe('the cascade on a tree', () => {
   it('renames the array under every tree key, all of them kept', () => {
      const renamed = renameField(treeDocument(FULL_TREE), 'lines', 'rows')
      expect(bindingsOf(renamed.document)).toEqual([{ ...FULL_TREE, repeat: 'rows', nested: 'rows[].sub_lines' }])
      expect(renamed.stoppedNesting).toBeUndefined()
   })

   it('renames the child array', () => {
      const renamed = renameField(treeDocument(FULL_TREE), 'lines[].sub_lines', 'children')
      expect(bindingsOf(renamed.document)).toEqual([{ ...FULL_TREE, nested: 'lines[].children' }])
   })

   it('counts the child array among the uses of the field', () => {
      expect(pathUsages(treeDocument(), path => path === 'lines[].sub_lines')).toEqual([{ nodeId: 'table', kind: 'nested', path: 'lines[].sub_lines' }])
   })

   it('stops the tree when the child array is deleted or retyped, its settings with it, counted', () => {
      const deleted = removeField(treeDocument(FULL_TREE), 'lines[].sub_lines')
      expect(bindingsOf(deleted.document)).toEqual([{ row: 0, repeat: 'lines' }])
      expect(deleted.stoppedNesting).toBe(1)
      const retyped = applyRetype(treeDocument(FULL_TREE), 'lines[].sub_lines', { key: 'sub_lines', type: 'string' })
      expect(bindingsOf(retyped.document)).toEqual([{ row: 0, repeat: 'lines' }])
      expect(retyped.stoppedNesting).toBe(1)
      expect(reread(retyped.document).notices).toEqual([])
   })

   it('drops the whole range when the repeated array goes', () => {
      const deleted = removeField(treeDocument(FULL_TREE), 'lines')
      expect(bindingsOf(deleted.document)).toBeUndefined()
      expect(deleted.stoppedNesting).toBe(1)
   })
})

// ########
// # TWIN #
// ########

describe('the flattened tree', () => {
   const fields = TREE_FIELDS

   it('prints in pre-order with trails, numbers among siblings, outlines, levels and printed children', () => {
      expect(rows(printedItems(fields, TREE, root()))).toEqual([
         ['Site works',  [0],       1, '1',     1, 2],
         ['Survey',      [0, 0],    1, '1.1',   2, 0],
         ['Foundations', [0, 1],    2, '1.2',   2, 2],
         ['Digging',     [0, 1, 0], 1, '1.2.1', 3, 0],
         ['Concrete',    [0, 1, 1], 2, '1.2.2', 3, 0],
         ['Materials',   [1],       2, '2',     1, 0],
         ['Labour',      [2],       3, '3',     1, 0],
         ['Finishing',   [3],       4, '4',     1, 1],
         ['Paint',       [3, 0],    1, '4.1',   2, 0],
      ])
   })

   it('writes the outline in letters and roman numerals below the first level', () => {
      expect(printedItems(fields, { ...TREE, numbering: 'letters' }, root()).map(context => context.outline))
         .toEqual(['1', '1.a', '1.b', '1.b.i', '1.b.ii', '2', '3', '4', '4.a'])
      expect(outlineText([3, 28, 14, 9], 'letters')).toBe('3.ab.xiv.ix')
      expect(outlineText([3, 28, 14], 'numbers')).toBe('3.28.14')
   })

   it('writes the outline in custom rules, one level per rule', () => {
      const custom: TableRowBinding = { ...TREE, numbering: CUSTOM_NUMBERING }
      expect(printedItems(fields, custom, root()).map(context => context.outline))
         .toEqual(['I.', 'I-A)', 'I-B)', 'No 1.', 'No 2.', 'II.', 'III.', 'IV.', 'IV-A)'])
      expect(printedItems(fields, custom, root(deepSample(4))).map(context => context.outline)).toEqual(['I.', 'I-A)', 'No 1.', ''])
   })

   it('tests a rule on the outline against the decimal path, whatever the numbering prints', () => {
      for (const numbering of ['numbers', 'letters', CUSTOM_NUMBERING] as const) {
         const label = JSON.stringify(numbering)
         const digging = printedItems(fields, { ...TREE, numbering }, root()).find(context => labelOf(context) === 'Digging')!
         expect(digging.outlinePath, label).toBe('1.2.1')
         expect(evaluateComparison(fields, compare('lines[].#outline', 'equals', '1.2.1'), digging), label).toBe(true)
         expect(evaluateComparison(fields, compare('lines[].#outline', 'oneOf', ['1.2.1', '9']), digging), label).toBe(true)
      }
      const lettered = printedItems(fields, { ...TREE, numbering: 'letters' }, root()).find(context => labelOf(context) === 'Digging')!
      expect(lettered.outline).toBe('1.b.i')
      expect(evaluateComparison(fields, compare('lines[].#outline', 'equals', '1.b.i'), lettered)).toBe(false)
   })

   it('drops a parent a rule hides with its whole subtree, the survivors renumbered', () => {
      const hidden = printedItems(fields, { ...TREE, rules: visibility('hideWhen', compare('lines[].label', 'equals', 'Site works')) }, root())
      expect(rows(hidden)).toEqual([
         ['Materials', [1],    1, '1',   1, 0],
         ['Labour',    [2],    2, '2',   1, 0],
         ['Finishing', [3],    3, '3',   1, 1],
         ['Paint',     [3, 0], 1, '3.1', 2, 0],
      ])
      const sibling = printedItems(fields, { ...TREE, rules: visibility('hideWhen', compare('lines[].label', 'equals', 'Survey')) }, root())
      expect(rows(sibling).slice(0, 4)).toEqual([
         ['Site works',  [0],       1, '1',     1, 1],
         ['Foundations', [0, 1],    1, '1.1',   2, 2],
         ['Digging',     [0, 1, 0], 1, '1.1.1', 3, 0],
         ['Concrete',    [0, 1, 1], 2, '1.1.2', 3, 0],
      ])
   })

   it('does the same through the item filter of the repeat source a rule site reads', () => {
      const table = treeTable({ ...TREE, rules: visibility('hideWhen', compare('lines[].label', 'equals', 'Site works')) })
      const source = rowRepeatSource(table, 0)
      expect(source).toMatchObject({ array: 'lines', nested: 'lines[].sub_lines' })
      expect(printedItems(fields, source!, root()).map(labelOf)).toEqual(['Materials', 'Labour', 'Finishing', 'Paint'])
   })

   it('reads an empty or a null child list, or none, as a leaf', () => {
      const leaves = printedItems(fields, TREE, root(JSON.stringify({ lines: [{ label: 'A', sub_lines: [] }, { label: 'B', sub_lines: null }, { label: 'C' }, { label: 'D', sub_lines: 'x' }] })))
      expect(rows(leaves)).toEqual([
         ['A', [0], 1, '1', 1, 0], ['B', [1], 2, '2', 1, 0], ['C', [2], 3, '3', 1, 0], ['D', [3], 4, '4', 1, 0],
      ])
   })

   it('flattens a tree 62 levels deep', () => {
      const deep = printedItems(fields, TREE, root(deepSample(62)))
      expect(deep).toHaveLength(62)
      const last = deep[61]
      expect(labelOf(last)).toBe('level 62')
      expect(last.depth).toBe(61)
      expect(last.trail).toEqual(Array.from({ length: 62 }, () => 0))
      expect(last.outline).toBe(Array.from({ length: 62 }, () => '1').join('.'))
   })

   it('filters on the level before numbering, and tests only the items the walk reaches', () => {
      const shallow = { ...TREE, rules: visibility('showWhen', compare('lines[].#level', 'lessOrEqual', 2)) }
      expect(printedItems(fields, shallow, root()).map(labelOf)).toEqual(['Site works', 'Survey', 'Foundations', 'Materials', 'Labour', 'Finishing', 'Paint'])
      const document = treeDocument({ ...TREE, rules: visibility('hideWhen', compare('lines[].label', 'equals', 'Foundations')) })
      const site = documentRuleSites(document).find(entry => entry.target.kind === 'rows')!
      const tested = siteInstances(document, fields, site, site.visibilityScope, root())
      expect(tested.map(labelOf)).toEqual(['Site works', 'Survey', 'Foundations', 'Materials', 'Labour', 'Finishing', 'Paint'])
      expect(tested.every(context => context.itemNumber === undefined)).toBe(true)
   })

   it('reads the level and the outline in a rule, and gives a flat repeat level 1 and its number as the outline', () => {
      const [first, second] = printedItems(fields, TREE, root())
      expect(evaluateComparison(fields, compare('lines[].#level', 'equals', 2), second)).toBe(true)
      expect(evaluateComparison(fields, compare('lines[].#outline', 'equals', '1.1'), second)).toBe(true)
      expect(evaluateComparison(fields, compare('lines[].#outline', 'oneOf', ['1', '2']), first)).toBe(true)
      const flat = printedItems(fields, { row: 0, repeat: 'lines' }, root())
      expect(flat).toHaveLength(4)
      expect(evaluateComparison(fields, compare('lines[].#level', 'equals', 1), flat[3])).toBe(true)
      expect(evaluateComparison(fields, compare('lines[].#outline', 'equals', '4'), flat[3])).toBe(true)
   })
})

// ###################
// # RESERVED FIELDS #
// ###################

describe('the built-in fields of an item', () => {
   it('parse and format only after an array, as the last segment', () => {
      for (const path of ['lines[].#', 'lines[].#level', 'lines[].#outline', 'a.lines[].#level']) {
         const segments = parseDataPath(path)
         expect(segments, path).not.toBeNull()
         expect(formatDataPath(segments!)).toBe(path)
      }
      for (const path of ['#level', 'lines.#level', 'lines[].#level.x', 'lines[].#level[]', 'lines[].#levels', 'lines[].#Outline', 'lines[].level#']) {
         expect(parseDataPath(path), path).toBeNull()
      }
   })

   it('name their array and their key, the row number keeping its helpers', () => {
      expect(reservedFieldOf('lines[].#level')).toEqual({ array: 'lines', key: '#level' })
      expect(reservedFieldOf('lines[].#outline')).toEqual({ array: 'lines', key: '#outline' })
      expect(reservedFieldOf('lines[].#')).toEqual({ array: 'lines', key: '#' })
      expect(reservedFieldOf('lines[].level')).toBeNull()
      expect(isRowNumberPath('lines[].#level')).toBe(false)
      expect(rowNumberArray('lines[].#')).toBe('lines')
      expect(rowNumberArray('lines[].#outline')).toBeNull()
   })

   it('fold to their canonical path at any depth, a data field named level apart', () => {
      expect(canonicalPath(TREE_FIELDS, 'lines[].sub_lines[].#level')).toBe('lines[].#level')
      expect(canonicalPath(TREE_FIELDS, 'lines[].sub_lines[].sub_lines[].#outline')).toBe('lines[].#outline')
      const withLevel = [{ key: 'lines', type: 'array', itemType: 'object', fields: [...LINE_FIELDS, { key: 'level', type: 'string' }] }] as DataField[]
      expect(valueTypeAt(withLevel, 'lines[].level')).toBe('string')
      expect(valueTypeAt(withLevel, 'lines[].#level')).toBe('number')
   })

   it('are typed, chip paths, and take their own operators', () => {
      expect(valueTypeAt(TREE_FIELDS, 'lines[].#outline')).toBe('string')
      expect(valueTypeAt(TREE_FIELDS, 'title[].#level')).toBeNull()
      expect(isChipPath({ fields: TREE_FIELDS, samples: [] }, 'lines[].#level')).toBe(true)
      expect(operatorsFor('number', builtInOptions('lines[].#level'))).not.toContain('present')
      expect(operatorsFor('string', builtInOptions('lines[].#outline'))).toEqual(['equals', 'notEquals', 'oneOf', 'notOneOf'])
   })

   it('let the filter read the level, but not the number or the outline, which wait for the numbering', () => {
      const filter = { array: 'lines', numbered: false }
      const numbered = { array: 'lines', numbered: true }
      expect(comparisonProblem(TREE_FIELDS, compare('lines[].#level', 'greater', 1), filter)).toBeNull()
      expect(comparisonProblem(TREE_FIELDS, compare('lines[].#outline', 'equals', '1.2'), filter)).toBe('rowNumber')
      expect(comparisonProblem(TREE_FIELDS, compare('lines[].#outline', 'equals', '1.2'), numbered)).toBeNull()
      expect(comparisonProblem(TREE_FIELDS, compare('lines[].#outline', 'present'), numbered)).toBe('operator')
      expect(comparisonProblem(TREE_FIELDS, compare('lines[].#level', 'equals', 'two'), numbered)).toBe('operand')
      expect(isRuleComplete(TREE_FIELDS, visibility('showWhen', compare('lines[].#level', 'lessOrEqual', 2)).visibility!, filter)).toBe(true)
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('nesting a table', () => {
   it('makes a static row a tree over the array the field sits under, the indented column written', () => {
      const result = nestTableItems(treeDocument(null), 'table', 0, 'lines[].sub_lines', 1)
      expect(bindingsOf(result.document)).toEqual([{ row: 0, repeat: 'lines', nested: 'lines[].sub_lines', indentColumn: 1 }])
      expect(result.touched).toEqual(['table'])
   })

   it('keeps the settings of a range nesting already, and refuses what cannot nest', () => {
      const document = treeDocument(FULL_TREE)
      expect(bindingsOf(nestTableItems(document, 'table', 0, 'lines[].sub_lines', 2).document)).toEqual([{ ...FULL_TREE, indentColumn: 2 }])
      expect(nestTableItems(document, 'table', 0, 'lines[].sub_lines').document).toBe(document)
      const flat = treeDocument({ row: 0, repeat: 'lines' })
      for (const path of ['lines[].label', 'lines', 'title', 'lines[].sub_lines[].sub_lines[].label']) {
         expect(nestTableItems(flat, 'table', 0, path).document, path).toBe(flat)
      }
      expect(nestTableItems(flat, 'table', 0, 'lines[].sub_lines', 3).document).toBe(flat)
   })

   it('takes the long form of the child array in its canonical form', () => {
      const result = nestTableItems(treeDocument({ row: 0, repeat: 'lines' }), 'table', 0, 'lines[].sub_lines[].sub_lines')
      expect(bindingsOf(result.document)).toEqual([TREE])
   })

   it('refuses a second repeating range in the table', () => {
      const table: BlockNode = { ...treeTable(null), richRows: [...treeTable(null).richRows!, [[], [], []]], rowBindings: [{ row: 1, repeat: 'lines' }] }
      const document = treeDocument(null, TREE_FIELDS, [table])
      expect(nestTableItems(document, 'table', 0, 'lines[].sub_lines').document).toBe(document)
   })

   it('stops nesting with every chip and the repeat kept', () => {
      const document = treeDocument(FULL_TREE)
      const stopped = stopNesting(document, 'table')
      expect(bindingsOf(stopped.document)).toEqual([{ row: 0, repeat: 'lines' }])
      expect(stopped.pruned).toBeUndefined()
      expect(stopped.stoppedNesting).toBe(1)
      expect(tableAt(stopped.document, 'table')?.richRows).toEqual(tableAt(document, 'table')?.richRows)
      expect(stopNesting(stopped.document, 'table').document).toBe(stopped.document)
   })

   it('sets the indent, the numbering and the keeps, each default stored absent', () => {
      const document = treeDocument(TREE)
      const indented = setTreeIndent(document, 'table', { unit: 'pt', value: 12 })
      expect(treeRangeOf(tableAt(indented.document, 'table')!)?.indent).toEqual({ unit: 'pt', value: 12 })
      expect(setTreeIndent(document, 'table', { unit: 'mm', value: 5 }).document).toBe(document)
      expect(setTreeIndent(document, 'table', { unit: 'mm', value: -2 }).document).toBe(document)
      expect(bindingsOf(setTreeIndent(indented.document, 'table', null).document)).toEqual([TREE])
      const lettered = setTreeNumbering(document, 'table', 'letters')
      expect(bindingsOf(lettered.document)).toEqual([{ ...TREE, numbering: 'letters' }])
      expect(bindingsOf(setTreeNumbering(lettered.document, 'table', 'numbers').document)).toEqual([TREE])
      const kept = setTreeKeeps(document, 'table', { repeatOpen: true })
      expect(bindingsOf(kept.document)).toEqual([{ ...TREE, keeps: { repeatOpen: true } }])
      expect(bindingsOf(setTreeKeeps(kept.document, 'table', { withFirstChild: false }).document)).toEqual([{ ...TREE, keeps: { withFirstChild: false, repeatOpen: true } }])
      expect(bindingsOf(setTreeKeeps(kept.document, 'table', { repeatOpen: false }).document)).toEqual([TREE])
      const flat = treeDocument({ row: 0, repeat: 'lines' })
      expect(setTreeNumbering(flat, 'table', 'letters').document).toBe(flat)
   })

   it('sets custom numbering rules stored canonically, then a preset in their place', () => {
      const document = treeDocument(TREE)
      const messy: NumberingRules = { ...CUSTOM_NUMBERING, levels: [{ style: 'upperRoman', parents: true, before: '', after: '.' }, ...CUSTOM_NUMBERING.levels.slice(1)] }
      const custom = setTreeNumbering(document, 'table', messy)
      expect(JSON.stringify(bindingsOf(custom.document))).toBe(JSON.stringify([{ ...TREE, numbering: CUSTOM_NUMBERING }]))
      expect(setTreeNumbering(custom.document, 'table', CUSTOM_NUMBERING).document).toBe(custom.document)
      expect(bindingsOf(setTreeNumbering(custom.document, 'table', 'letters').document)).toEqual([{ ...TREE, numbering: 'letters' }])
      expect(bindingsOf(setTreeNumbering(custom.document, 'table', 'numbers').document)).toEqual([TREE])
      expect(reread(custom.document).notices).toEqual([])
   })

   it('stores the rules a preset stands for as an object that prints the same', () => {
      const opened = setTreeNumbering(treeDocument(TREE), 'table', customFrom('letters'))
      const opening = bindingsOf(opened.document)![0]
      expect(opening.numbering).toEqual(PRESET_RULES.letters)
      const printed = (binding: TableRowBinding) => printedItems(TREE_FIELDS, binding, root()).map(context => context.outline)
      expect(printed(opening)).toEqual(printed({ ...TREE, numbering: 'letters' }))
   })

   it('refuses numbering rules that are not valid', () => {
      const document = treeDocument(TREE)
      const refused: unknown[] = [
         { levels: [] }, { levels: [{ style: 'roman' }] }, { levels: [{ style: 'decimal', before: 3 }] }, { levels: [null] },
         { levels: [{ style: 'decimal' }], deeper: 'same' }, { levels: [{ style: 'decimal' }], join: 2 }, 'roman',
      ]
      for (const numbering of refused) {
         expect(setTreeNumbering(document, 'table', numbering as NumberingRules).document, JSON.stringify(numbering)).toBe(document)
      }
   })

   it('ends the custom numbering with the tree', () => {
      const document = treeDocument({ ...TREE, numbering: CUSTOM_NUMBERING })
      expect(bindingsOf(stopNesting(document, 'table').document)).toEqual([{ row: 0, repeat: 'lines' }])
   })

   it('ends a tree when its range switches array or stops repeating, counted', () => {
      const fields: DataField[] = [...TREE_FIELDS, { key: 'extras', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }] }]
      const switched = setRowBinding(treeDocument(FULL_TREE, fields), 'table', { ...FULL_TREE, repeat: 'extras' })
      expect(bindingsOf(switched.document)).toEqual([{ row: 0, repeat: 'extras' }])
      expect(switched.stoppedNesting).toBe(1)
      expect(switched.pruned).toBe(3)
   })

   it('writes a rule on the level of a tree range, not one on the outline in its filter', () => {
      const document = treeDocument(TREE)
      const level = setRowBinding(document, 'table', { ...TREE, rules: visibility('showWhen', compare('lines[].#level', 'lessOrEqual', 2)) })
      expect(bindingsOf(level.document)?.[0].rules).toBeDefined()
      expect(bindingsOf(level.document)?.[0].nested).toBe('lines[].sub_lines')
      const outline = setRowBinding(document, 'table', { ...TREE, rules: visibility('showWhen', compare('lines[].#outline', 'equals', '1')) })
      expect(outline.document).toBe(document)
   })

   it('moves the indented column with the columns of the table', () => {
      const document = treeDocument({ ...TREE, indentColumn: 1 })
      expect(bindingsOf(insertTableColumn(document, 'table', 0, []).document)?.[0].indentColumn).toBe(2)
      expect(bindingsOf(insertTableColumn(document, 'table', 2, []).document)?.[0].indentColumn).toBe(1)
      expect(bindingsOf(removeTableColumn(document, 'table', 0).document)?.[0].indentColumn).toBe(0)
      expect(bindingsOf(removeTableColumn(document, 'table', 1).document)?.[0]).toEqual(TREE)
   })
})

// #############
// # CLIPBOARD #
// #############

describe('a copied tree', () => {
   async function copied(document: TypstDocument) {
      const payload = buildNodesPayload(document, 'table')
      if (payload === null) throw new Error('no table')
      const result = parseNodesText(serializeNodesPayload(payload))
      if (result.status !== 'ok') throw new Error(`refused: ${JSON.stringify(result)}`)
      return verifyPayloadAssets(result.payload)
   }

   it('carries its child array and its settings through the clipboard', async () => {
      const source = treeDocument(FULL_TREE)
      expect(declarationsFor(source.flow, source.press)).toEqual([{ key: 'lines', type: 'array', itemType: 'object', fields: LINE_FIELDS }])
      const payload = await copied(source)
      const pasted = pasteNodes(source, payload, { kind: 'after', nodeId: 'table' }, sequentialIds('n'))
      const copy = findNode(pasted.document, 'n-1')?.node as BlockNode
      expect(copy.rowBindings).toEqual([FULL_TREE])
      expect(pasted.unknownFields).toEqual([])
   })

   it('loses its nesting, with the notice, where the recursive field does not exist', async () => {
      const payload = await copied(treeDocument(FULL_TREE))
      const target = flowDocument([leaf('start', 'p', { richText: [{ text: 'start' }] })])
      const pasted = pasteNodes(target, payload, { kind: 'after', nodeId: 'start' }, sequentialIds('n'))
      expect(pasted.unknownFields).toContain('lines[].sub_lines')
      expect((findNode(pasted.document, 'n-1')?.node as BlockNode).rowBindings).toEqual([FULL_TREE])
      const { document, notices } = reread(pasted.document)
      expect(notices).toContainEqual({ kind: 'nestingCleared', nodeId: 'n-1', row: 0 })
      expect((findNode(document, 'n-1')?.node as BlockNode).rowBindings).toEqual([{ row: 0, repeat: 'lines' }])
   })
})
