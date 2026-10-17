import { describe, expect, it } from 'vitest'

import { isPressDocument } from './isPressDocument'
import { buildPressFixture, buildTypstFixture } from '../model/fixtures'
import { buildDocumentRecord } from '../../documentRecord'
import type { DataField } from '../model/types'

function withFields(fields: DataField[]) {
   const typst = buildTypstFixture()
   typst.press = { fields, samples: [] }
   return typst
}

describe('isPressDocument', () => {
   it('is true when at least one field holds a value of its own, at any depth', () => {
      expect(isPressDocument(buildPressFixture())).toBe(true)
      expect(isPressDocument(withFields([{ key: 'client', type: 'object', fields: [{ key: 'name', type: 'string' }] }]))).toBe(true)
   })

   it('is false with no data layer, no field, or only groups', () => {
      expect(isPressDocument(buildTypstFixture())).toBe(false)
      expect(isPressDocument(withFields([]))).toBe(false)
      expect(isPressDocument(withFields([{ key: 'client', type: 'object', fields: [] }, { key: 'items', type: 'array', itemType: 'object', fields: [] }]))).toBe(false)
   })

   it('is the rule the stored record states, so the tab and the lists cannot disagree', () => {
      for (const typst of [buildPressFixture(), buildTypstFixture(), withFields([{ key: 'client', type: 'object', fields: [] }]), withFields([{ key: 'total', type: 'number' }])]) {
         const record = buildDocumentRecord({
            id: 'doc', content: { kind: 'typst', typst }, meta: { title: 'Doc', fields: [] }, docTheme: 'light', docAccent: '#2dcea8',
            createdAt: '', updatedAt: '', lastOpenedAt: undefined, folderId: '0', sortOrder: 0,
         })
         expect(record.press).toBe(isPressDocument(typst))
      }
   })
})
