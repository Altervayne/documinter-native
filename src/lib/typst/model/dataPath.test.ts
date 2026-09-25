import { describe, it, expect } from 'vitest'
import {
   arrayAncestors, childPath, fieldAt, formatDataPath, isDataKey, isPathAtOrUnder, isRowNumberPath, itemValueArray, parentOf,
   parseDataPath, replacePathPrefix, rowNumberArray, walkFields,
} from './dataPath'
import { INVOICE_FIELDS } from './fixtures'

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
