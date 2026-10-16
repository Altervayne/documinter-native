import { describe, it, expect } from 'vitest'
import { fieldChipRun } from '../../inline'
import { declarationsFor, declareMissingFields } from '../clipboard/fields'
import { dataFieldRows, fieldCount, valueFieldCount } from '../press/dataPanelRows'
import { firstValueAt, itemCountAt, sampleRoot, stepsOfValuePath, treeStats } from '../press/sampleValues'
import { cloneTypstWithFreshIds } from './clone'
import { fieldAt } from './dataPath'
import { buildPressFixture, compare, sequentialIds, visibility } from './fixtures'
import { readJsonObject } from './jsonText'
import { parseTypstDocument } from './parse'
import { jsonSchema, resolveFields, unknownSampleKeys, validateSample } from './pressData'
import { reparentField } from './pressFieldMoves'
import { seededSampleJson } from './pressSampleImport'
import { addField, removeField, renameField, updateField } from './pressFieldOperations'
import { retypeConsequences } from './pressFieldRetype'
import { clearMisplacedRecursion } from './pressFields'
import { inferFields, mergeFields, proposeRecursion } from './pressInference'
import { setVisibility } from './ruleOperations'
import { typedValues } from './sampleTypedValues'
import { serializeTypstDocument } from './serialize'
import { insertFieldChip } from './textEdits'
import type { JsonObject } from './jsonText'
import type { ResolvedField } from './pressData'
import type { BlockNode, DataField, FlowNode, TypstDocument } from './types'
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

/** Two lines, the first with two sub-lines, the second of which holds one more: three levels, five items. */
const TREE_JSON = JSON.stringify({
   title: 'Quote',
   lines: [
      { label: 'Site', qty: 1, sub_lines: [{ label: 'Survey', qty: 2 }, { label: 'Plans', qty: 1, sub_lines: [{ label: 'Draft', qty: 3 }] }] },
      { label: 'Build', qty: 4 },
   ],
})

function treeDocument(fields: DataField[] = TREE_FIELDS, flow?: FlowNode[]): TypstDocument {
   const table: BlockNode = {
      kind: 'block', id: 'table', type: 'table',
      richHeaders: [[{ text: 'Item' }], [{ text: 'Qty' }]],
      richRows: [[[fieldChipRun('lines[].label')], [fieldChipRun('lines[].qty')]]],
      rowBindings: [{ row: 0, repeat: 'lines' }],
   }
   return {
      styles: { base: 'plain' },
      masters: [{ id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow: flow ?? [table],
      assets: {},
      press: { fields, samples: [{ id: 'quote', name: 'Quote', json: TREE_JSON }], activeSample: 'quote' },
   }
}

/** The payload as a file holds it: serialized, then through JSON text and back. */
function reread(document: TypstDocument): { document: TypstDocument; notices: ValidationNotice[] } {
   const result = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))), { newId: sequentialIds('fresh') })
   if (result.status !== 'ok') throw new Error(`expected a document, got ${JSON.stringify(result)}`)
   return result
}

function pressOfTree(json: string = TREE_JSON, fields: DataField[] = TREE_FIELDS) {
   return { fields, samples: [{ id: 'sample', name: 'Sample', json }], activeSample: 'sample' }
}

/** A sample whose lines nest `depth` levels deep, one item per level, the deepest item's quantity set to `qty`. */
function deepSample(depth: number, qty: unknown): string {
   let item: Record<string, unknown> = { label: `level ${depth}`, qty }
   for (let level = depth - 1; level >= 1; level -= 1) item = { label: `level ${level}`, qty: level, sub_lines: [item] }
   return JSON.stringify({ title: 'Deep', lines: [item] })
}

function requiredByPath(fields: readonly ResolvedField[]): Record<string, boolean> {
   const result: Record<string, boolean> = {}
   for (const resolved of fields) {
      result[resolved.path] = resolved.required
      Object.assign(result, requiredByPath(resolved.fields ?? []))
   }
   return result
}

// #########
// # MODEL #
// #########

describe('the recursive flag in the model', () => {
   it('round-trips through a file, written only where it is set', () => {
      const document = treeDocument()
      const stored = serializeTypstDocument(document)
      expect(JSON.stringify(stored)).toContain('"recursive":true')
      const { document: read, notices } = reread(document)
      expect(notices).toEqual([])
      expect(read.press?.fields).toEqual(TREE_FIELDS)
      expect(fieldAt(read.press!.fields, 'lines[].sub_lines')).toEqual({ key: 'sub_lines', type: 'array', itemType: 'object', recursive: true })
   })

   it('writes nothing new for a document without it', () => {
      const document = buildPressFixture()
      expect(JSON.stringify(serializeTypstDocument(document))).not.toContain('recursive')
      expect(jsonSchema(document.press!)).not.toHaveProperty('$defs')
   })

   it('refuses a flag that is not true', () => {
      for (const value of [false, 'yes', 1]) {
         const raw = JSON.parse(JSON.stringify(serializeTypstDocument(treeDocument())))
         raw.press.fields[1].fields[2].recursive = value
         const result = parseTypstDocument(raw)
         expect(result.status).toBe('malformed')
      }
   })

   it('clears a flag where it may not stand, with a notice for each', () => {
      const fields: DataField[] = [
         { key: 'title', type: 'string', recursive: true },
         { key: 'roots', type: 'array', itemType: 'object', recursive: true },
         { key: 'lines', type: 'array', itemType: 'object', fields: [
            { key: 'label', type: 'string' },
            { key: 'qty', type: 'number' },
            { key: 'tags', type: 'array', itemType: 'string', recursive: true },
            { key: 'parts', type: 'array', itemType: 'object', recursive: true, fields: [{ key: 'name', type: 'string' }] },
            { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
         ] },
      ]
      const { document, notices } = reread(treeDocument(fields))
      expect(notices).toEqual([
         { kind: 'recursiveFlagCleared', path: 'title' },
         { kind: 'recursiveFlagCleared', path: 'roots' },
         { kind: 'recursiveFlagCleared', path: 'lines[].tags' },
         { kind: 'recursiveFlagCleared', path: 'lines[].parts' },
      ])
      const read = document.press!.fields
      expect(fieldAt(read, 'title')).toEqual({ key: 'title', type: 'string' })
      expect(fieldAt(read, 'roots')).toEqual({ key: 'roots', type: 'array', itemType: 'object', fields: [] })
      expect(fieldAt(read, 'lines[].parts')).toEqual({ key: 'parts', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }] })
      expect(fieldAt(read, 'lines[].sub_lines')?.recursive).toBe(true)
   })

   it('folds a path stored in its long form to its canonical form on read, with a notice', () => {
      const table = treeDocument().flow[0] as BlockNode
      const long: BlockNode = { ...table, richRows: [[[fieldChipRun('lines[].sub_lines[].label')], [fieldChipRun('lines[].qty')]]] }
      const { document, notices } = reread(treeDocument(TREE_FIELDS, [long]))
      expect(notices).toEqual([{ kind: 'fieldPathFolded', nodeId: 'table', path: 'lines[].sub_lines[].label', canonical: 'lines[].label' }])
      expect((document.flow[0] as BlockNode).richRows?.[0][0][0].field).toBe('lines[].label')
   })

   it('keeps the flag through a copy of the document', () => {
      expect(cloneTypstWithFreshIds(treeDocument(), sequentialIds('copy')).press?.fields).toEqual(TREE_FIELDS)
   })

   it('repairs nothing in a valid tree, handing the list back', () => {
      const repaired = clearMisplacedRecursion(TREE_FIELDS)
      expect(repaired.fields).toBe(TREE_FIELDS)
      expect(repaired.cleared).toEqual([])
   })
})

// ########
// # DATA #
// ########

describe('the data walks over a recursive field', () => {
   it('settles the required flags over the items of every depth', () => {
      expect(requiredByPath(resolveFields(pressOfTree()))).toEqual({
         'title': true, 'lines': true, 'lines[].label': true, 'lines[].qty': true, 'lines[].sub_lines': false,
      })
      const missingDeep = JSON.stringify({ title: 'T', lines: [{ label: 'A', qty: 1, sub_lines: [{ label: 'B' }] }] })
      expect(requiredByPath(resolveFields(pressOfTree(missingDeep)))['lines[].qty']).toBe(false)
   })

   it('checks a sample at every depth, naming the value by its indices and the field by its canonical path', () => {
      const wrong = JSON.stringify({ title: 'T', lines: [{ label: 'A', qty: 1, sub_lines: [{ label: 'B', qty: 1 }, { label: 'C', qty: 'two' }] }] })
      expect(validateSample(pressOfTree(wrong), wrong)).toEqual([
         { kind: 'type', path: 'lines[0].sub_lines[1].qty', fieldPath: 'lines[].qty', expected: 'number', found: 'string', value: 'two' },
      ])
      expect(validateSample(pressOfTree(), TREE_JSON)).toEqual([])
   })

   it('validates a sample twenty levels deep', () => {
      const press = pressOfTree(deepSample(20, 7))
      expect(validateSample(press, deepSample(20, 7))).toEqual([])
      const wrongPath = `lines[0]${'.sub_lines[0]'.repeat(19)}.qty`
      expect(validateSample(press, deepSample(20, 'seven'))).toEqual([
         { kind: 'type', path: wrongPath, fieldPath: 'lines[].qty', expected: 'number', found: 'string', value: 'seven' },
      ])
   })

   it('names a key no field declares by its canonical path, whatever its depth', () => {
      const extra = JSON.stringify({ title: 'T', lines: [{ label: 'A', qty: 1, sub_lines: [{ label: 'B', qty: 1, note: 'n', sub_lines: [{ label: 'C', qty: 1, unit: 'h' }] }] }] })
      expect(unknownSampleKeys(pressOfTree(extra), extra)).toEqual(['lines[].note', 'lines[].unit'])
   })

   it('writes the enclosing item once under $defs for both arrays to name', () => {
      expect(jsonSchema(pressOfTree(), 'Quote')).toEqual({
         $schema: 'https://json-schema.org/draft/2020-12/schema',
         title: 'Quote',
         type: 'object',
         properties: {
            title: { type: 'string' },
            lines: { type: 'array', items: { $ref: '#/$defs/lines_item' } },
         },
         required: ['title', 'lines'],
         $defs: {
            lines_item: {
               type: 'object',
               properties: {
                  label: { type: 'string' },
                  qty: { type: 'number' },
                  sub_lines: { type: ['array', 'null'], items: { $ref: '#/$defs/lines_item' } },
               },
               required: ['label', 'qty'],
            },
         },
      })
   })

   it('writes the same schema as before for a tree without the flag', () => {
      const plain: DataField[] = [TREE_FIELDS[0], { ...TREE_FIELDS[1], fields: [LINE_FIELDS[0], LINE_FIELDS[1]] }]
      const schema = jsonSchema(pressOfTree(TREE_JSON, plain))
      expect(schema).not.toHaveProperty('$defs')
      expect(schema.properties).toEqual({
         title: { type: 'string' },
         lines: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, qty: { type: 'number' } }, required: ['label', 'qty'] } },
      })
   })

   it('names the item of a nested enclosing array by its path', () => {
      const fields: DataField[] = [{ key: 'sections', type: 'array', itemType: 'object', fields: [
         { key: 'rows', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'children', type: 'array', itemType: 'object', recursive: true }] },
      ] }]
      const schema = jsonSchema({ fields, samples: [] })
      expect(Object.keys(schema.$defs as JsonObject)).toEqual(['sections.rows_item'])
      expect(JSON.stringify(schema)).toContain('"items":{"$ref":"#/$defs/sections.rows_item"}')
   })

   it('starts a blank sample with every recursive field a leaf, and it validates', () => {
      const json = seededSampleJson(TREE_FIELDS, '2026-10-16')
      expect(JSON.parse(json).lines[0].sub_lines).toEqual([])
      expect(validateSample(pressOfTree(json), json)).toEqual([])
   })

   it('finds the images a tree holds at every depth', () => {
      const fields: DataField[] = [{ key: 'lines', type: 'array', itemType: 'object', fields: [
         { key: 'icon', type: 'image' },
         { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
      ] }]
      const data = readJsonObject(JSON.stringify({ lines: [{ icon: 'samples/a.png', sub_lines: [{ icon: 'samples/b.png' }] }] }))!.value
      expect(typedValues('image', fields, data).map(found => [found.path, found.fieldPath])).toEqual([
         ['lines[0].icon', 'lines[].icon'],
         ['lines[0].sub_lines[0].icon', 'lines[].icon'],
      ])
   })

   it('lists a recursive field as one row with nothing under it', () => {
      const rows = dataFieldRows(TREE_FIELDS, new Set(), '')
      expect(rows.map(row => row.path)).toEqual(['title', 'lines', 'lines[].label', 'lines[].qty', 'lines[].sub_lines'])
      expect(valueFieldCount(TREE_FIELDS)).toBe(3)
      expect(fieldCount(TREE_FIELDS)).toBe(5)
   })
})

// #############
// # INFERENCE #
// #############

describe('reading fields from a tree', () => {
   function roots(...texts: string[]): JsonObject[] {
      return texts.map(text => readJsonObject(text)!.value)
   }

   it('folds keys found at any depth into the one shape once flagged', () => {
      const deep = JSON.stringify({ title: 'T', lines: [{ label: 'A', qty: 1, sub_lines: [{ label: 'B', note: 'n', sub_lines: [{ label: 'C', unit: 'h' }] }] }] })
      const merge = mergeFields(TREE_FIELDS, inferFields(roots(deep)).fields)
      expect(merge.added).toEqual(['lines[].note', 'lines[].unit'])
      expect(merge.conflicts).toEqual([])
      expect(fieldAt(merge.fields, 'lines[].sub_lines')).toEqual(LINE_FIELDS[2])
      expect(fieldAt(merge.fields, 'lines[].unit')).toEqual({ key: 'unit', type: 'string' })
      expect(mergeFields(TREE_FIELDS, inferFields(roots(TREE_JSON)).fields).fields).toBe(TREE_FIELDS)
   })

   it('proposes a recursion the data shows, and never applies it', () => {
      const data = roots(TREE_JSON)
      const inferred = inferFields(data).fields
      expect(proposeRecursion(inferred, data)).toEqual(['lines[].sub_lines'])
      expect(JSON.stringify(inferred)).not.toContain('recursive')
      expect(proposeRecursion(TREE_FIELDS, data)).toEqual([])
   })

   it('proposes nothing for a nested array of another shape, or one never holding its key again', () => {
      const other = roots(JSON.stringify({ lines: [{ label: 'A', parts: [{ sku: 'x', parts: [] }] }] }))
      expect(proposeRecursion(inferFields(other).fields, other)).toEqual([])
      const shallow = roots(JSON.stringify({ lines: [{ label: 'A', sub_lines: [{ label: 'B' }] }] }))
      expect(proposeRecursion(inferFields(shallow).fields, shallow)).toEqual([])
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('field operations around a recursive field', () => {
   it('clears the flag when the flagged field is retyped, counted in the same step', () => {
      const document = treeDocument()
      expect(retypeConsequences(document, 'lines[].sub_lines', { type: 'object' })?.clearedRecursive).toBe(1)
      const result = updateField(document, 'lines[].sub_lines', { type: 'object' })
      expect(result.clearedRecursive).toBe(1)
      expect(fieldAt(result.document.press!.fields, 'lines[].sub_lines')).toEqual({ key: 'sub_lines', type: 'object', fields: [] })
   })

   it('clears the flag the enclosing array strands when it stops being a list, counted', () => {
      const result = updateField(treeDocument(), 'lines', { type: 'object' })
      expect(result.clearedRecursive).toBe(1)
      expect(fieldAt(result.document.press!.fields, 'lines.sub_lines')).toEqual({ key: 'sub_lines', type: 'array', itemType: 'object', fields: [] })
   })

   it('clears the flag of a field moved out of every array, counted', () => {
      const result = reparentField(treeDocument(), 'lines[].sub_lines', null, 2)
      expect(result.clearedRecursive).toBe(1)
      expect(fieldAt(result.document.press!.fields, 'sub_lines')).toEqual({ key: 'sub_lines', type: 'array', itemType: 'object', fields: [] })
   })

   it('counts the flag a delete of the enclosing array takes with it', () => {
      const result = removeField(treeDocument(), 'lines')
      expect(result.clearedRecursive).toBe(1)
      expect(result.document.press!.fields).toEqual([TREE_FIELDS[0]])
      expect(removeField(treeDocument(), 'lines[].sub_lines').clearedRecursive).toBeUndefined()
   })

   it('keeps the flag through a rename of the enclosing array and an edit of its own label', () => {
      const renamed = renameField(treeDocument(), 'lines', 'rows')
      expect(renamed.clearedRecursive).toBeUndefined()
      expect(fieldAt(renamed.document.press!.fields, 'rows[].sub_lines')?.recursive).toBe(true)
      expect(fieldAt(renamed.document.press!.fields, 'rows[].sub_lines[].label')?.type).toBe('string')
      const labelled = updateField(treeDocument(), 'lines[].sub_lines', { label: 'Sub-lines' })
      expect(fieldAt(labelled.document.press!.fields, 'lines[].sub_lines')).toEqual({ ...LINE_FIELDS[2], label: 'Sub-lines' })
   })

   it('reads a field path given in its long form as its canonical form', () => {
      const result = updateField(treeDocument(), 'lines[].sub_lines[].qty', { format: 'amount' })
      expect(fieldAt(result.document.press!.fields, 'lines[].qty')?.format).toBe('amount')
   })

   it('adds no field under a recursive field, and no flag where it may not stand', () => {
      const document = treeDocument()
      expect(addField(document, 'lines[].sub_lines', 0, { key: 'extra', type: 'string' }).document).toBe(document)
      expect(addField(document, null, 0, { key: 'roots', type: 'array', itemType: 'object', recursive: true }).document).toBe(document)
      const added = addField(document, 'lines', 3, { key: 'children', type: 'array', itemType: 'object', recursive: true })
      expect(fieldAt(added.document.press!.fields, 'lines[].children')?.recursive).toBe(true)
   })

   it('writes a chip and a rule given in their long form in the canonical form', () => {
      const chipped = insertFieldChip(treeDocument(), 'table', { kind: 'tableCell', row: 0, column: 1 }, 0, 'lines[].sub_lines[].qty')
      expect((chipped.document.flow[0] as BlockNode).richRows?.[0][1][0].field).toBe('lines[].qty')
      const rule = visibility('showWhen', compare('lines[].sub_lines[].qty', 'greater', 1)).visibility!
      const ruled = setVisibility(treeDocument(), { kind: 'rows', nodeId: 'table', row: 0 }, rule)
      const binding = (ruled.document.flow[0] as BlockNode).rowBindings?.[0]
      expect(JSON.stringify(binding?.rules)).toContain('"path":"lines[].qty"')
      expect(JSON.stringify(binding?.rules)).not.toContain('sub_lines')
   })
})

// #################
// # SAMPLE VALUES #
// #################

describe('the sample readers on a tree', () => {
   const root = sampleRoot(TREE_JSON)

   it('reads the first item of every array a path steps into', () => {
      expect(firstValueAt(root, 'lines[].label')).toBe('Site')
      expect(firstValueAt(root, 'lines[].sub_lines[].label')).toBe('Survey')
      expect(firstValueAt(root, 'title')).toBe('Quote')
      expect(firstValueAt(root, 'lines[].sub_lines[].sub_lines[].label')).toBeUndefined()
   })

   it('counts the items of a nested array in the first line', () => {
      expect(itemCountAt(TREE_JSON, 'lines')).toBe(2)
      expect(itemCountAt(TREE_JSON, 'lines[].sub_lines')).toBe(2)
   })

   it('reads the steps of a value path at any depth', () => {
      expect(stepsOfValuePath('lines[0].sub_lines[2].qty')).toEqual(['lines', 0, 'sub_lines', 2, 'qty'])
   })

   it('measures a tree: items, levels and the items deeper than a level', () => {
      expect(treeStats(root, 'lines', 'sub_lines', 1)).toEqual({ items: 5, levels: 3, deeper: 3 })
      expect(treeStats(root, 'lines', 'sub_lines', 2)).toEqual({ items: 5, levels: 3, deeper: 1 })
      expect(treeStats(sampleRoot(deepSample(20, 1)), 'lines', 'sub_lines', 6)).toEqual({ items: 20, levels: 20, deeper: 14 })
      expect(treeStats(root, 'missing', 'sub_lines', 1)).toEqual({ items: 0, levels: 0, deeper: 0 })
   })
})

// #############
// # CLIPBOARD #
// #############

describe('a recursive field on the clipboard', () => {
   it('keeps the flag in the declarations a copy carries, and declares it intact', () => {
      const shown: BlockNode = { kind: 'block', id: 'shown', type: 'p', richText: [{ text: 'x' }], rules: visibility('showWhen', compare('lines[].sub_lines', 'present')) }
      const declared = declarationsFor([...treeDocument().flow, shown], treeDocument().press)
      expect(declared).toEqual([TREE_FIELDS[1]])
      const bare = treeDocument([TREE_FIELDS[0], { ...TREE_FIELDS[1], fields: [LINE_FIELDS[0]] }])
      const result = declareMissingFields(bare, declared)
      expect(result.document.press!.fields).toEqual(TREE_FIELDS)
      const full = treeDocument()
      expect(declareMissingFields(full, declared).document).toBe(full)
   })
})
