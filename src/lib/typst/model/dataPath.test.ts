import { describe, it, expect } from 'vitest'
import {
   arrayAncestors, canonicalPath, childPath, fieldAt, formatDataPath, isDataKey, isPathAtOrUnder, isRowNumberPath, itemValueArray, parentOf,
   parseDataPath, replacePathPrefix, rowNumberArray, walkFields,
} from './dataPath'
import { INVOICE_FIELDS } from './fixtures'
import type { DataField } from './types'

describe('data paths', () => {
   it('parses keys, array steps and the row number, and formats them back', () => {
      expect(parseDataPath('items[].qty')).toEqual([{ key: 'items', array: true }, { key: 'qty', array: false }])
      expect(parseDataPath('items[].#')).toEqual([{ key: 'items', array: true }, { key: '#', array: false }])
      for (const path of ['client.name', 'sections[].rows[].amount', 'a_b-c.d9']) expect(formatDataPath(parseDataPath(path)!)).toBe(path)
   })

   it('refuses what does not split back into keys', () => {
      for (const path of ['', 'a..b', '[]', 'a.[]', '#', 'a.#', 'items[].#.x', 'items[].#[]', '9lives', 'a b', 'a.__proto__']) {
         expect(parseDataPath(path)).toBeNull()
      }
      expect(isDataKey('__proto__')).toBe(false)
      expect(isDataKey('issue_date')).toBe(true)
   })

   it('reads the item itself of an array of plain values with a trailing []', () => {
      expect(parseDataPath('tags[]')).toEqual([{ key: 'tags', array: true }])
      expect(itemValueArray('tags[]')).toBe('tags')
      expect(itemValueArray('client.tags[]')).toBe('client.tags')
      expect(itemValueArray('tags')).toBeNull()
      expect(arrayAncestors('tags[]')).toEqual(['tags'])
      expect(isPathAtOrUnder('tags[]', 'tags')).toBe(true)
      expect(replacePathPrefix('tags[]', 'tags', 'labels')).toBe('labels[]')
      expect(fieldAt([{ key: 'tags', type: 'array', itemType: 'string' }], 'tags[]')).toBeNull()
   })

   it('matches and rewrites a prefix through an object or an array only at a key boundary', () => {
      expect(isPathAtOrUnder('items[].qty', 'items')).toBe(true)
      expect(isPathAtOrUnder('client.name', 'client')).toBe(true)
      expect(isPathAtOrUnder('clientele', 'client')).toBe(false)
      expect(replacePathPrefix('items[].#', 'items', 'lines')).toBe('lines[].#')
      expect(replacePathPrefix('itemsTotal', 'items', 'lines')).toBe('itemsTotal')
   })

   it('names the arrays a path steps into and the array a row number counts', () => {
      expect(arrayAncestors('sections[].rows[].amount')).toEqual(['sections', 'sections[].rows'])
      expect(arrayAncestors('client.name')).toEqual([])
      expect(rowNumberArray('items[].#')).toBe('items')
      expect(isRowNumberPath('items.#')).toBe(false)
      expect(childPath('items', true, 'qty')).toBe('items[].qty')
      expect(childPath(null, false, 'total')).toBe('total')
      expect(parentOf('items[].qty')).toEqual({ path: 'items', isArray: true })
      expect(parentOf('total')).toBeNull()
   })

   it('finds fields through objects and arrays, and walks them in order', () => {
      expect(fieldAt(INVOICE_FIELDS, 'items[].amount')?.format).toBe('money')
      expect(fieldAt(INVOICE_FIELDS, 'items')?.type).toBe('array')
      expect(fieldAt(INVOICE_FIELDS, 'items.amount')).toBeNull()
      expect(fieldAt(INVOICE_FIELDS, 'client[].name')).toBeNull()
      expect(fieldAt(INVOICE_FIELDS, 'items[].#')).toBeNull()
      const paths: string[] = []
      walkFields(INVOICE_FIELDS, (_field, path) => paths.push(path))
      expect(paths.slice(0, 5)).toEqual(['invoice', 'invoice.number', 'invoice.issueDate', 'invoice.purchaseOrder', 'client'])
      expect(paths).toContain('items[].unitPrice')
   })
})

// ##################
// # RECURSIVE TREE #
// ##################

/** Lines whose sub-lines are lines again, beside sections whose rows are a plain nested array. */
const TREE_FIELDS: DataField[] = [
   { key: 'title', type: 'string' },
   { key: 'lines', type: 'array', itemType: 'object', fields: [
      { key: 'label', type: 'string' },
      { key: 'qty', type: 'number' },
      { key: 'meta', type: 'object', fields: [{ key: 'children', type: 'array', itemType: 'object', recursive: true }] },
      { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
   ] },
   { key: 'sections', type: 'array', itemType: 'object', fields: [
      { key: 'rows', type: 'array', itemType: 'object', fields: [{ key: 'amount', type: 'number' }] },
   ] },
]

describe('a recursive field', () => {
   it.each([
      ['long form', 'lines[].sub_lines[].label', 'lines[].label'],
      ['long form at depth 3', 'lines[].sub_lines[].sub_lines[].qty', 'lines[].qty'],
      ['mixed, through an object', 'lines[].meta.children[].sub_lines[].label', 'lines[].label'],
      ['the child array itself', 'lines[].sub_lines', 'lines[].sub_lines'],
      ['the child array named in long form', 'lines[].sub_lines[].sub_lines', 'lines[].sub_lines'],
      ['a row number in long form', 'lines[].sub_lines[].#', 'lines[].#'],
      ['already canonical', 'lines[].label', 'lines[].label'],
      ['a root field', 'title', 'title'],
      ['through a non-recursive array', 'sections[].rows[].amount', 'sections[].rows[].amount'],
      ['an undeclared key past the fold', 'lines[].sub_lines[].note', 'lines[].note'],
      ['not a path', 'lines[]..x', 'lines[]..x'],
   ])('folds a path to its canonical form: %s', (_case, path, canonical) => {
      expect(canonicalPath(TREE_FIELDS, path)).toBe(canonical)
   })

   it('hands back the same string when nothing folds', () => {
      const path = 'sections[].rows[].amount'
      expect(canonicalPath(TREE_FIELDS, path)).toBe(path)
      expect(canonicalPath(INVOICE_FIELDS, 'items[].qty')).toBe('items[].qty')
   })

   it('names through the flag the field the canonical path names', () => {
      expect(fieldAt(TREE_FIELDS, 'lines[].sub_lines[].label')).toBe(fieldAt(TREE_FIELDS, 'lines[].label'))
      expect(fieldAt(TREE_FIELDS, 'lines[].sub_lines[].sub_lines[].qty')?.type).toBe('number')
      expect(fieldAt(TREE_FIELDS, 'lines[].sub_lines')?.recursive).toBe(true)
      expect(fieldAt(TREE_FIELDS, 'lines[].sub_lines[].missing')).toBeNull()
   })

   it('ends every structural walk: the flag has no children', () => {
      const paths: string[] = []
      walkFields(TREE_FIELDS, (_field, path) => paths.push(path))
      expect(paths).toEqual([
         'title', 'lines', 'lines[].label', 'lines[].qty', 'lines[].meta', 'lines[].meta.children', 'lines[].sub_lines',
         'sections', 'sections[].rows', 'sections[].rows[].amount',
      ])
   })
})
