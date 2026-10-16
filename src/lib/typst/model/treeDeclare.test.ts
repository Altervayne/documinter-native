import { describe, expect, it } from 'vitest'

import { translations } from '../../i18n'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../pressGate/invoiceTreeDocument'
import { holdsRecursiveField, fieldPickerModel } from '../press/fieldPicker'
import { retypeMessage, treeStepMessage } from '../press/fieldMoveText'
import { treeFactsOf } from '../press/treeFacts'
import { ruleFieldEntries } from '../rules/ruleFieldEntries'
import { displayPath } from '../rules/ruleText'
import { stopNesting, tableAt, treeRangeOf } from './bindingOperations'
import { fieldAt } from './dataPath'
import { removeField, updateField } from './pressFieldOperations'
import { retypeConsequences } from './pressFieldRetype'
import { canBeRecursive, hasRecursiveField, nestableFieldsOf, otherArraysUnder } from './pressFields'
import type { DataField, TypstDocument } from './types'

// Declaring "Same as lines" (TR7): setting and clearing the recursive flag through updateField as one structural
// step with its cascade counted, what the confirm and the toast say, the lists the doors and the picker draw from.

const t = translations.en
const french = translations.fr

const SUB_LINES = 'lines[].sub_lines'

function treeDocument(): TypstDocument {
   return buildTreeInvoiceDocument()
}

/** The tree invoice with `sub_lines` an array of objects of its own (a label), not yet the same as `lines`. */
function ownTypeDocument(): TypstDocument {
   const document = stopNesting(treeDocument(), TREE_TABLE_ID).document
   const press = document.press
   if (press === undefined) throw new Error('a Press')
   const lines = press.fields.find(field => field.key === 'lines')
   const children = (lines?.fields ?? []).map((child): DataField => (
      child.key === 'sub_lines' ? { key: 'sub_lines', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }, { key: 'qty', type: 'number' }] } : child
   ))
   const fields = press.fields.map(field => (field.key === 'lines' ? { ...field, fields: children } : field))
   return { ...document, press: { ...press, fields } }
}

// #####################
// # SETTING THE FLAG  #
// #####################

describe('declaring the items of an array the same as the enclosing array', () => {
   it('sets the flag and drops the fields the array held of its own, leaving the samples alone', () => {
      const document = ownTypeDocument()
      const before = document.press?.samples.map(sample => sample.json)
      const consequences = retypeConsequences(document, SUB_LINES, { recursive: true })
      expect(consequences).toMatchObject({ removedFields: 2, asks: true, before: 'objects', after: 'objects' })
      const result = updateField(document, SUB_LINES, { recursive: true })
      expect(fieldAt(result.document.press?.fields ?? [], SUB_LINES)).toEqual({ key: 'sub_lines', type: 'array', itemType: 'object', recursive: true })
      expect(result.document.press?.samples.map(sample => sample.json)).toEqual(before)
   })

   it('asks nothing when the array holds no fields of its own', () => {
      const document = ownTypeDocument()
      const emptied = updateField(document, SUB_LINES, { recursive: true }).document
      const bare = updateField(emptied, SUB_LINES, { recursive: undefined }).document
      expect(fieldAt(bare.press?.fields ?? [], SUB_LINES)?.fields).toEqual([])
      expect(retypeConsequences(bare, SUB_LINES, { recursive: true })).toMatchObject({ removedFields: 0, asks: false })
   })

   it('refuses a flag where it cannot stand: on a root array, on a value, on a field that is not in an item', () => {
      const document = treeDocument()
      const root = updateField(document, 'lines', { recursive: true })
      expect(root.document).toBe(document)
      const value = updateField(document, 'lines[].label', { recursive: true })
      expect(value.document).toBe(document)
      expect(canBeRecursive(document.press?.fields ?? [], 'lines')).toBe(false)
      expect(canBeRecursive(document.press?.fields ?? [], 'lines[].label')).toBe(false)
      expect(canBeRecursive(document.press?.fields ?? [], SUB_LINES)).toBe(true)
   })

   it('clears the flag in one step, the table nesting through it stopping nesting and counted', () => {
      const document = treeDocument()
      const table = tableAt(document, TREE_TABLE_ID)
      expect(table !== null && treeRangeOf(table) !== null).toBe(true)
      const consequences = retypeConsequences(document, SUB_LINES, { recursive: undefined })
      expect(consequences).toMatchObject({ stoppedNesting: 1, clearedRecursive: 1, asks: false })
      const result = updateField(document, SUB_LINES, { recursive: undefined })
      expect(result.stoppedNesting).toBe(1)
      expect(result.clearedRecursive).toBe(1)
      const flat = tableAt(result.document, TREE_TABLE_ID)
      expect(flat !== null && treeRangeOf(flat)).toBeFalsy()
      expect(fieldAt(result.document.press?.fields ?? [], SUB_LINES)?.recursive).toBeUndefined()
   })

   it('says nothing about trees when no table nests through the field', () => {
      const flat = stopNesting(treeDocument(), TREE_TABLE_ID).document
      const result = updateField(flat, SUB_LINES, { recursive: undefined })
      expect(result.stoppedNesting).toBeUndefined()
      expect(result.clearedRecursive).toBe(1)
   })
})

// ################
// # RETYPE ASKS  #
// ################

describe('changing the type of a field a tree stands on asks first', () => {
   it('asks for a flagged field changing shape, naming the table that stops and the setting cleared', () => {
      const document = treeDocument()
      const consequences = retypeConsequences(document, SUB_LINES, { type: 'string' })
      expect(consequences).toMatchObject({ asks: true, stoppedNesting: 1, clearedRecursive: 1 })
      if (consequences === null) throw new Error('consequences')
      const message = retypeMessage(consequences, SUB_LINES, 'Text', () => 'Invoice lines', t)
      expect(message.template).toContain('The table nesting through it stops nesting its items.')
      expect(message.template).toContain('A "Same as" setting is cleared.')
      const spoken = retypeMessage(consequences, SUB_LINES, 'Texte', () => 'Lignes', french)
      expect(spoken.template).toContain('imbrique par ce champ')
      expect(spoken.template).toContain('réglage "Comme" est effacé')
   })

   it('asks for a flagged field changing shape even when no table nests through it', () => {
      const flat = stopNesting(treeDocument(), TREE_TABLE_ID).document
      expect(retypeConsequences(flat, SUB_LINES, { type: 'string' })).toMatchObject({ asks: true, stoppedNesting: 0, clearedRecursive: 1 })
   })

   it('counts the table that stops when the enclosing array is deleted', () => {
      const result = removeField(treeDocument(), 'lines')
      expect(result.stoppedNesting).toBe(1)
   })
})

// ###########
// # TOASTS  #
// ###########

describe('what a step says about the trees it touched', () => {
   it('counts the tables that stopped nesting and the settings cleared, and is silent otherwise', () => {
      expect(treeStepMessage({}, t)).toBeNull()
      expect(treeStepMessage({ stoppedNesting: 1 }, t)).toBe('The table no longer nests its items.')
      expect(treeStepMessage({ stoppedNesting: 2, clearedRecursive: 1 }, t)).toBe('2 tables no longer nest their items. A "Same as" setting was cleared.')
      expect(treeStepMessage({ clearedRecursive: 3 }, french)).toBe('3 réglages "Comme" ont été effacés.')
   })
})

// ##########
// # LISTS  #
// ##########

describe('the lists the doors and the Data panel draw from', () => {
   it('lists the recursive fields under the repeated items, canonical, and the arrays that cannot nest', () => {
      const fields = treeDocument().press?.fields ?? []
      expect(nestableFieldsOf(fields, 'lines')).toEqual([SUB_LINES])
      expect(otherArraysUnder(fields, 'lines')).toEqual([])
      const own = ownTypeDocument().press?.fields ?? []
      expect(nestableFieldsOf(own, 'lines')).toEqual([])
      expect(otherArraysUnder(own, 'lines')).toEqual([SUB_LINES])
      expect(nestableFieldsOf(fields, 'nothing')).toEqual([])
      expect(hasRecursiveField(fields)).toBe(true)
      expect(hasRecursiveField(own)).toBe(false)
      expect(holdsRecursiveField(fields, 'lines')).toBe(true)
      expect(holdsRecursiveField(own, 'lines')).toBe(false)
   })

   it('counts the levels, the items and the printed rows of the tree in the sample shown', () => {
      const facts = treeFactsOf(treeDocument(), TREE_TABLE_ID)
      expect(facts).not.toBeNull()
      expect(facts?.levels).toBe(3)
      expect(facts?.items).toBe(18)
      expect(facts?.printed).toBe(18)
      expect(facts?.subItems).toBe(14)
      expect(treeFactsOf(stopNesting(treeDocument(), TREE_TABLE_ID).document, TREE_TABLE_ID)).toBeNull()
   })
})

// ############
// # PICKERS  #
// ############

describe('the field picker of a tree table', () => {
   const labels = { rowNumber: t.typstFieldRowNumber, outline: t.typstTreeChipOutline, level: t.typstTreeChipLevel }
   const fields = treeDocument().press?.fields ?? []

   it('lists the row\'s fields, the array disabled, then the item number, the outline number and the level under Built in', () => {
      const model = fieldPickerModel(fields, '', 'lines', true, 'table', labels)
      const rows = model.entries.filter(entry => entry.section !== 'fields')
      expect(rows.map(entry => [entry.section, entry.kind, entry.path, entry.disabled])).toEqual([
         ['row', 'field', 'lines[].label', false],
         ['row', 'field', 'lines[].qty', false],
         ['row', 'field', 'lines[].total', false],
         ['row', 'field', 'lines[].billed', false],
         ['row', 'array', 'lines[].sub_lines', true],
         ['builtIn', 'rowNumber', 'lines[].#', false],
         ['builtIn', 'outline', 'lines[].#outline', false],
         ['builtIn', 'level', 'lines[].#level', false],
      ])
   })

   it('filters the built-ins by what was typed, by key or by the interface\'s word', () => {
      const typed = (query: string): string[] => fieldPickerModel(fields, query, 'lines', false, 'table', labels).entries
         .filter(entry => entry.section === 'builtIn').map(entry => entry.kind)
      expect(typed('lev')).toEqual(['level'])
      expect(typed('outl')).toEqual(['outline'])
      expect(typed('Outline number')).toEqual(['outline'])
      expect(typed('#')).toEqual(['rowNumber'])
   })

   it('is the old picker where the items hold no recursive field', () => {
      const own = ownTypeDocument().press?.fields ?? []
      const model = fieldPickerModel(own, '', 'lines', true, 'table', labels)
      expect(model.entries.some(entry => entry.section === 'builtIn' || entry.kind === 'outline' || entry.kind === 'level')).toBe(false)
      expect(model.entries.find(entry => entry.kind === 'rowNumber')).toMatchObject({ section: 'row', label: '' })
      const grid = fieldPickerModel(fields, '', 'lines', true, 'grid', labels)
      expect(grid.entries.some(entry => entry.section === 'builtIn')).toBe(false)
   })

   it('offers the outline number and the level to a rule, the outline only where the items are numbered', () => {
      const options = { repeated: 'lines', numbered: true, rowNumberMatches: true, outlineMatches: true, levelMatches: true }
      const numbered = ruleFieldEntries(fields, '', options).filter(entry => entry.section === 'row')
      expect(numbered.map(entry => entry.path)).toContain('lines[].#outline')
      expect(numbered.map(entry => entry.path)).toContain('lines[].#level')
      expect(numbered.find(entry => entry.path === 'lines[].#level')).toMatchObject({ builtIn: 'level', type: 'number' })
      const filter = ruleFieldEntries(fields, '', { ...options, numbered: false }).filter(entry => entry.section === 'row').map(entry => entry.path)
      expect(filter).toContain('lines[].#level')
      expect(filter).not.toContain('lines[].#outline')
      const own = ruleFieldEntries(ownTypeDocument().press?.fields ?? [], '', options).map(entry => entry.path)
      expect(own).not.toContain('lines[].#level')
   })
})

describe('how a rule and a chip name the built-in fields', () => {
   it('shows level and outline by their keys, never the stored #level and #outline', () => {
      expect(displayPath('lines[].#level', t)).toBe('level')
      expect(displayPath('lines[].#outline', french)).toBe('outline')
      expect(displayPath('lines[].#', t)).toBe('Row number')
      expect(displayPath('lines[].label', t)).toBe('label')
   })
})
