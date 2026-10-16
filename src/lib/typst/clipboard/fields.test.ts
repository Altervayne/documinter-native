import { describe, expect, it } from 'vitest'

import { flowDocument } from '../emitTestDocuments'
import { declareMissingFields, newlyDeclared } from './fields'
import type { DataField, TypstDocument } from '../model/types'

function withFields(fields: DataField[]): TypstDocument {
   return { ...flowDocument([]), press: { fields, samples: [] } }
}

const customer: DataField = { key: 'customer', type: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'city', type: 'string' }] }
const total: DataField = { key: 'total', type: 'number' }

describe('declaring what a paste left unknown', () => {
   it('adds the carried declarations with no sample value and no sample', () => {
      const result = declareMissingFields(flowDocument([]), [customer, total])
      expect(result.document.press?.fields.map(field => field.key)).toEqual(['customer', 'total'])
      expect(result.document.press?.samples).toEqual([])
   })

   it('counts the paths that went from undeclared to declared', () => {
      const before = flowDocument([])
      const after = declareMissingFields(before, [customer, total]).document
      expect(newlyDeclared(before, after, ['customer.name', 'total'])).toBe(2)
   })

   it('does not count a path declared beforehand, or one the copy carried no declaration for', () => {
      const before = withFields([total])
      const after = declareMissingFields(before, [customer, total]).document
      expect(newlyDeclared(before, after, ['total', 'customer.city', 'ghost'])).toBe(1)
   })

   it('counts nothing when nothing was declared', () => {
      const before = withFields([total])
      expect(newlyDeclared(before, declareMissingFields(before, [total]).document, ['total'])).toBe(0)
   })
})
