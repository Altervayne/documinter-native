import { describe, it, expect } from 'vitest'
import { declarationsFor, unknownFieldsIn } from '../clipboard/fields'
import { buildTreeInvoiceDocument, LARGE_ORDERS_TABLE_ID, TREE_SAMPLES, TREE_TABLE_ID } from '../pressGate/invoiceTreeDocument'
import { clearRowBinding, setRowBinding, stopNesting, tableAt } from './bindingOperations'
import { cloneTypstWithFreshIds } from './clone'
import { allOf, compare, sequentialIds, styleRule } from './fixtures'
import { readJsonText } from './jsonText'
import { parseTypstDocument } from './parse'
import { mapDocumentPaths, pathUsages } from './pressCascade'
import { removeField, renameField } from './pressFieldOperations'
import { hiddenTreeRows, printedItems, targetOutcomes } from './ruleEvaluation'
import { insertStyleRule, setRangeFilter, setVisibility } from './ruleOperations'
import { documentRuleSites } from './ruleSites'
import { serializeTypstDocument } from './serialize'
import { withoutRepeat } from './treeBinding'
import { typstRuleUndoKind } from './undoKinds'
import { validateTypstDocument } from './validate'
import type { JsonValue } from './jsonText'
import type { Visibility } from './ruleTypes'
import type { TableRowBinding, TypstDocument } from './types'

// ###########
// # HELPERS #
// ###########

const BILLED: Visibility = { mode: 'showWhen', condition: allOf(compare('lines[].billed', 'isTrue')) }

function binding(document: TypstDocument, tableId: string = TREE_TABLE_ID): TableRowBinding {
   const found = tableAt(document, tableId)?.rowBindings?.[0]
   if (found === undefined) throw new Error('the table holds its binding')
   return found
}

/** The tree invoice of the filter and rule variant: the tree filtered on `billed`, hidden when it bills nothing. */
function filtered(): TypstDocument {
   return buildTreeInvoiceDocument({ filterAndRule: true })
}

/** The same invoice with no filter on either table. */
function unfiltered(): TypstDocument {
   const document = filtered()
   return {
      ...document,
      flow: document.flow.map(node => {
         if (node.kind !== 'block' || node.rowBindings === undefined) return node
         return { ...node, rowBindings: node.rowBindings.map(({ filter: _filter, ...rest }) => rest) }
      }),
   }
}

function sampleOf(document: TypstDocument, id: string): JsonValue {
   const read = readJsonText(document.press?.samples.find(sample => sample.id === id)?.json ?? '')
   if (!read.ok) throw new Error('the sample is JSON')
   return read.value
}

function labels(document: TypstDocument, tableId: string, sample: string): string[] {
   return printedItems(document.press?.fields ?? [], binding(document, tableId), sampleOf(document, sample)).map(context => {
      const item = context.item
      const label = item !== null && typeof item === 'object' && !Array.isArray(item) ? item.label : ''
      return `${context.outline ?? context.itemNumber ?? ''} ${typeof label === 'string' ? label : ''}`
   })
}

function roundTrip(document: TypstDocument): TypstDocument {
   const read = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
   if (read.status !== 'ok') throw new Error('the document reads back')
   return read.document
}

// #########
// # MODEL #
// #########

describe('the items filter of a table range', () => {
   it('saves and reads back, and a range without one saves byte-identical', () => {
      const document = filtered()
      expect(binding(roundTrip(document)).filter).toEqual(binding(document).filter)
      const plain = unfiltered()
      expect(JSON.stringify(serializeTypstDocument(plain))).not.toContain('"filter"')
      expect(JSON.stringify(serializeTypstDocument(roundTrip(plain)))).toBe(JSON.stringify(serializeTypstDocument(plain)))
   })

   it('refuses a filter that is not a visibility', () => {
      const stored = JSON.parse(JSON.stringify(serializeTypstDocument(filtered())))
      const table = stored.flow.find((node: { id: string }) => node.id === TREE_TABLE_ID)
      table.rowBindings[0].filter = { mode: 'keepWhen', condition: table.rowBindings[0].filter.condition }
      expect(parseTypstDocument(stored)).toMatchObject({ status: 'malformed' })
   })

   it('travels with a copy of the document', () => {
      const copy = cloneTypstWithFreshIds(filtered(), sequentialIds('copy'))
      const table = copy.flow.find(node => node.kind === 'block' && node.type === 'table' && node.rowBindings?.[0]?.nested !== undefined)
      expect(table?.kind === 'block' ? table.rowBindings?.[0]?.filter : undefined).toEqual(binding(filtered()).filter)
   })

   it('is cleared, with a notice, on a range that does not repeat', () => {
      const document = filtered()
      const loose: TypstDocument = {
         ...document,
         flow: document.flow.map(node => (node.id === LARGE_ORDERS_TABLE_ID && node.kind === 'block'
            ? { ...node, rowBindings: node.rowBindings?.map(({ repeat: _repeat, ...rest }) => rest) }
            : node)),
      }
      const repaired = validateTypstDocument(loose, sequentialIds('fresh'))
      expect(repaired.notices).toContainEqual({ kind: 'rangeFilterCleared', nodeId: LARGE_ORDERS_TABLE_ID, row: 0 })
      expect(binding(repaired.document, LARGE_ORDERS_TABLE_ID).filter).toBeUndefined()
      expect(validateTypstDocument(document, sequentialIds('fresh')).notices).toEqual([])
   })

   it('is a rule site of its own, tested before the items are numbered', () => {
      const sites = documentRuleSites(filtered()).filter(site => site.target.nodeId === TREE_TABLE_ID)
      expect(sites.map(site => site.target.kind)).toEqual(['filter', 'rows'])
      expect(sites[0].rules).toEqual({ visibility: binding(filtered()).filter })
      expect(sites[0].visibilityScope).toEqual({ array: 'lines', numbered: false })
      expect(typstRuleUndoKind(sites[0].target, 'visibility')).toBe(`typst-rule:${TREE_TABLE_ID}:filter:0:visibility`)
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('setRangeFilter', () => {
   it('sets the filter of the range holding a row, keeping its rule, and clears it', () => {
      const document = unfiltered()
      const set = setRangeFilter(document, TREE_TABLE_ID, 0, BILLED)
      expect(set.touched).toEqual([TREE_TABLE_ID])
      expect(binding(set.document).filter).toEqual(BILLED)
      expect(binding(set.document).rules).toEqual(binding(document).rules)
      const cleared = setRangeFilter(set.document, TREE_TABLE_ID, 0, null)
      expect(binding(cleared.document)).toEqual(binding(document))
      expect(setRangeFilter(document, TREE_TABLE_ID, 0, null).document).toBe(document)
   })

   it('lets the filter read the level, never the row number or the outline', () => {
      const document = unfiltered()
      const level: Visibility = { mode: 'showWhen', condition: allOf(compare('lines[].#level', 'lessOrEqual', 2)) }
      expect(setRangeFilter(document, TREE_TABLE_ID, 0, level).touched).toEqual([TREE_TABLE_ID])
      const number: Visibility = { mode: 'showWhen', condition: allOf(compare('lines[].#', 'equals', 1)) }
      expect(setRangeFilter(document, TREE_TABLE_ID, 0, number).document).toBe(document)
      const outline: Visibility = { mode: 'showWhen', condition: allOf(compare('lines[].#outline', 'equals', '1')) }
      expect(setRangeFilter(document, TREE_TABLE_ID, 0, outline).document).toBe(document)
   })

   it('refuses a row no repeated range holds, a table that is not one, and a style rule', () => {
      const document = unfiltered()
      expect(setRangeFilter(document, 'title', 0, BILLED).document).toBe(document)
      const stopped = setRowBinding(document, TREE_TABLE_ID, withoutRepeat(binding(document))).document
      expect(setRangeFilter(stopped, TREE_TABLE_ID, 0, BILLED).document).toBe(stopped)
      const filteredDocument = filtered()
      const style = styleRule(compare('lines[].billed', 'isTrue'), { bold: true })
      expect(insertStyleRule(filteredDocument, { kind: 'filter', nodeId: TREE_TABLE_ID, row: 0 }, 0, style).document).toBe(filteredDocument)
   })

   it('is the visibility of the filter target, so the rule builder writes it the same way', () => {
      const document = unfiltered()
      expect(binding(setVisibility(document, { kind: 'filter', nodeId: TREE_TABLE_ID, row: 0 }, BILLED).document).filter).toEqual(BILLED)
   })
})

describe('the filter through the table range operations', () => {
   it('goes when the range stops repeating, counted, whether the range stays or goes', () => {
      const document = filtered()
      const kept = setRowBinding(document, TREE_TABLE_ID, withoutRepeat(binding(document)))
      expect(binding(kept.document).filter).toBeUndefined()
      expect(binding(kept.document).rules).toEqual(binding(document).rules)
      expect(kept.clearedFilters).toBe(1)
      const gone = clearRowBinding(document, TREE_TABLE_ID, 0)
      expect(tableAt(gone.document, TREE_TABLE_ID)?.rowBindings).toBeUndefined()
      expect(gone.clearedFilters).toBe(1)
      expect(clearRowBinding(unfiltered(), TREE_TABLE_ID, 0).clearedFilters).toBeUndefined()
   })

   it('stays when the tree stops nesting, and through a change of the range', () => {
      const document = filtered()
      const flat = stopNesting(document, TREE_TABLE_ID)
      expect(binding(flat.document).nested).toBeUndefined()
      expect(binding(flat.document).filter).toEqual(binding(document).filter)
      expect(flat.clearedFilters).toBeUndefined()
      const indented = setRowBinding(document, TREE_TABLE_ID, { ...binding(document), indent: { unit: 'mm', value: 8 } })
      expect(binding(indented.document).filter).toEqual(binding(document).filter)
   })

   it('is refused when a new one is not complete where the range repeats', () => {
      const document = unfiltered()
      const elsewhere: Visibility = { mode: 'showWhen', condition: allOf(compare('customer.name', 'present')) }
      expect(setRowBinding(document, TREE_TABLE_ID, { ...binding(document), filter: elsewhere }).touched).toEqual([TREE_TABLE_ID])
      const unknown: Visibility = { mode: 'showWhen', condition: allOf(compare('lines[].nothing', 'present')) }
      expect(setRowBinding(document, TREE_TABLE_ID, { ...binding(document), filter: unknown }).document).toBe(document)
   })
})

// ##########
// # FIELDS #
// ##########

describe('the filter and the fields it reads', () => {
   it('follows a renamed field', () => {
      const renamed = renameField(filtered(), 'lines[].billed', 'invoiced').document
      expect(binding(renamed).filter?.condition).toEqual(allOf(compare('lines[].invoiced', 'isTrue')))
   })

   it('goes with the repeat when the array goes, and keeps a comparison on a deleted field', () => {
      const document = filtered()
      expect(binding(removeField(document, 'lines[].billed').document).filter).toEqual(binding(document).filter)
      const mapped = mapDocumentPaths(document, path => (path === 'lines' ? 'rows' : path)).document
      expect(binding(mapped).filter).toEqual(binding(document).filter)
      const noArray = mapDocumentPaths(document, path => (path === 'lines' ? null : path)).document
      expect(binding(noArray).filter).toBeUndefined()
      expect(binding(noArray).rules).toEqual(binding(document).rules)
   })

   it('is a usage of the field it reads, under its own target', () => {
      const usages = pathUsages(filtered(), path => path === 'lines[].billed')
      expect(usages).toEqual([{ nodeId: TREE_TABLE_ID, kind: 'visibility', path: 'lines[].billed', target: { kind: 'filter', nodeId: TREE_TABLE_ID, row: 0 } }])
   })

   it('brings the field it reads into a copied table\'s declarations, and counts as a rule when it is unknown', () => {
      const document = filtered()
      const table = tableAt(document, TREE_TABLE_ID)
      if (table === null) throw new Error('the tree table')
      const lines = declarationsFor([table], document.press).find(field => field.key === 'lines')
      expect(lines?.type === 'array' ? lines.fields?.map(field => field.key) : []).toContain('billed')
      const press = document.press
      if (press === undefined) throw new Error('the invoice has a Press')
      const fields = press.fields.map(field => (field.key === 'lines' && field.type === 'array' ? { ...field, fields: field.fields?.filter(child => child.key !== 'billed') } : field))
      const unknown = unknownFieldsIn([table], { ...press, fields })
      expect(unknown).toEqual({ paths: ['lines[].billed'], rules: 1 })
   })
})

// ########
// # TWIN #
// ########

describe('the twin of a filtered range', () => {
   it('drops a filtered line and a hidden one with their sub-lines, the rest numbered again', () => {
      const document = filtered()
      const printed = labels(document, TREE_TABLE_ID, TREE_SAMPLES.march)
      expect(printed).toContain('2.2.1 Stamping run')
      expect(printed.some(line => line.endsWith('Die engraving') || line.includes('Proof'))).toBe(false)
      expect(printed).toContain('3 Delivery, two pickups')
      expect(labels(unfiltered(), TREE_TABLE_ID, TREE_SAMPLES.march)).toContain('2.2.1 Die engraving')
   })

   it('leaves no mark for a filtered line, only for a hidden one', () => {
      const document = filtered()
      const hidden = hiddenTreeRows(document.press?.fields ?? [], binding(document), sampleOf(document, TREE_SAMPLES.march))
      expect(hidden.map(row => row.trail.join('.'))).toEqual(['2'])
   })

   it('filters a flat range on both, numbering what prints', () => {
      expect(labels(filtered(), LARGE_ORDERS_TABLE_ID, TREE_SAMPLES.full)).toEqual(['1 Slipcases', '2 Boxes, made to order', '3 Portfolios', '4 Repairs'])
   })

   it('counts the filter and the rule each over the items the walk reaches', () => {
      const document = filtered()
      const json = document.press?.samples.find(sample => sample.id === TREE_SAMPLES.march)?.json ?? ''
      const outcomes = targetOutcomes(document, json)?.filter(outcome => outcome.site.target.nodeId === TREE_TABLE_ID) ?? []
      // 18 lines, the two under the proofs never reached: the filter keeps all but the die engraving, the rule hides the
      // proofs.
      expect(outcomes.map(outcome => [outcome.site.target.kind, outcome.visibility?.matches, outcome.visibility?.of])).toEqual([
         ['filter', 15, 16],
         ['rows', 15, 16],
      ])
   })
})
