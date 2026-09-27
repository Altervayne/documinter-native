import { describe, expect, it } from 'vitest'

import { setTableHeaderRepeat } from './bindingOperations'
import { findNode } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { validateTypstDocument } from './validate'
import { typstDocumentSource } from '../emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from '../emitTestDocuments'
import type { TypstDocument } from './types'

// A table's header row prints on every page it spans unless it is set to the first page only, which is stored as
// `headerRepeat: false` on the table and written as `table.header(repeat: false, ...)`.

const table = leaf('items', 'table', {
   richHeaders: [[{ text: 'Description' }], [{ text: 'Amount' }]],
   richRows: [[[{ text: 'Design' }], [{ text: '1 200' }]]],
})
const document = flowDocument([table])

function reopened(written: TypstDocument): ReturnType<typeof parseTypstDocument> {
   return parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(written))))
}

describe('the header row of a table', () => {
   it('is set to the first page only and back, one change each, stored absent when it repeats', () => {
      const once = setTableHeaderRepeat(document, 'items', false)
      expect(once.touched).toEqual(['items'])
      expect(findNode(once.document, 'items')?.node).toMatchObject({ headerRepeat: false })
      expect(setTableHeaderRepeat(once.document, 'items', false).touched).toEqual([])
      const back = setTableHeaderRepeat(once.document, 'items', true)
      expect(findNode(back.document, 'items')?.node).not.toHaveProperty('headerRepeat')
      expect(setTableHeaderRepeat(document, 'items', true).touched).toEqual([])
   })

   it('leaves a table without a header row alone', () => {
      const bare = flowDocument([leaf('bare', 'table', { richRows: [[[{ text: 'A' }]]] })])
      expect(setTableHeaderRepeat(bare, 'bare', false).touched).toEqual([])
   })

   it('writes the header with repeat: false, and exactly as before when it repeats', () => {
      const once = setTableHeaderRepeat(document, 'items', false).document
      expect(typstDocumentSource(once, TEST_ENVELOPE)).toContain('table.header(repeat: false, [Description], [Amount], table.hline(stroke: 1pt + table-ink))')
      expect(typstDocumentSource(document, TEST_ENVELOPE)).toContain('table.header([Description], [Amount], table.hline(stroke: 1pt + table-ink))')
   })

   it('survives a save and a reopen, and is refused on anything but a table or with any other value', () => {
      const once = setTableHeaderRepeat(document, 'items', false).document
      const result = reopened(once)
      expect(result.status === 'ok' ? findNode(result.document, 'items')?.node : result).toMatchObject({ headerRepeat: false })
      const onParagraph = flowDocument([leaf('text', 'p', { headerRepeat: false })])
      expect(reopened(onParagraph).status).toBe('malformed')
      const payload = JSON.parse(JSON.stringify(serializeTypstDocument(once)))
      payload.flow[0].headerRepeat = true
      expect(parseTypstDocument(payload).status).toBe('malformed')
   })

   it('is dropped from a table that has no header row, with a notice', () => {
      const stale = flowDocument([leaf('bare', 'table', { richRows: [[[{ text: 'A' }]]], headerRepeat: false })])
      const validated = validateTypstDocument(stale, () => 'fresh')
      expect(validated.notices).toEqual([{ kind: 'headerRepeatDropped', nodeId: 'bare' }])
      expect(findNode(validated.document, 'bare')?.node).not.toHaveProperty('headerRepeat')
   })
})
