import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { flowDocument, leaf } from './emitTestDocuments'
import { insertRefusal } from './insertRefusal'
import type { ParentRef, TypstDocument } from './model/types'

// Why the Insert menus refuse a kind at a place: the dry run of the insert itself, then the rule that failed.

const t = translations.en

function guide(): TypstDocument {
   return flowDocument([
      leaf('intro', 'p'),
      { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('in-cell', 'p')] }] },
      { kind: 'placed', id: 'stamp', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [leaf('in-stamp', 'p')] },
      leaf('anchor', 'p'),
      { kind: 'repeat', id: 'cards', array: 'exhibitors', body: [leaf('card', 'p')] },
   ])
}

const cell: ParentRef = { kind: 'cell', gridId: 'grid', cellId: 'cell' }
const placedBody: ParentRef = { kind: 'body', nodeId: 'stamp' }
const repeatBody: ParentRef = { kind: 'body', nodeId: 'cards' }

describe('an insert refusal', () => {
   it('is none where the kind fits', () => {
      expect(insertRefusal(guide(), 'paragraph', { kind: 'flow' }, 1, t)).toBeNull()
      expect(insertRefusal(guide(), 'page-break', { kind: 'flow' }, 1, t)).toBeNull()
      expect(insertRefusal(guide(), 'paragraph', repeatBody, 1, t)).toBeNull()
      expect(insertRefusal(guide(), 'placed', cell, 1, t)).toBeNull()
   })

   it('keeps a page break between top-level blocks: not in a cell, a placed body or a Repeat', () => {
      expect(insertRefusal(guide(), 'page-break', cell, 1, t)).toBe('topLevelOnly')
      expect(insertRefusal(guide(), 'page-break', placedBody, 1, t)).toBe('topLevelOnly')
      expect(insertRefusal(guide(), 'page-break', repeatBody, 1, t)).toBe('topLevelOnly')
   })

   it('keeps a Repeat\'s template from holding a page number', () => {
      expect(insertRefusal(guide(), 'page-number', repeatBody, 1, t)).toBe('insideRepeat')
   })

   it('leaves out what never applies there', () => {
      expect(insertRefusal(guide(), 'page-number', { kind: 'flow' }, 1, t)).toBe('other')
      expect(insertRefusal(guide(), 'page-break', { kind: 'flow' }, 0, t)).toBe('other')
      expect(insertRefusal(guide(), 'paragraph', { kind: 'body', nodeId: 'gone' }, 0, t)).toBe('other')
   })
})
