import { describe, expect, it } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { canIndentItem, indentItem } from './listIndent'
import { findNode } from './nodeIndex'
import type { ListItem } from '../../../types'
import type { TypstDocument } from './types'

function item(id: string, children: ListItem[] = []): ListItem {
   return { id, richText: [{ text: id }], children }
}

function itemsOf(document: TypstDocument, nodeId: string): ListItem[] {
   const node = findNode(document, nodeId)?.node
   return node?.kind === 'block' ? node.items ?? [] : []
}

describe('indentItem', () => {
   const document = flowDocument([
      leaf('checks', 'checklist', { items: [item('a'), item('b', [item('c')])] }),
      leaf('text', 'p', { richText: [{ text: 'x' }] }),
   ])

   it('takes a checklist item in under the one before it, its own items with it, and back out', () => {
      const indented = indentItem(document, 'checks', 'b', 1)
      expect(indented.touched).toEqual(['checks'])
      expect(itemsOf(indented.document, 'checks')).toEqual([item('a', [item('b', [item('c')])])])
      expect(itemsOf(indentItem(indented.document, 'checks', 'b', -1).document, 'checks')).toEqual(itemsOf(document, 'checks'))
   })

   it('touches nothing for the first item of a level going in, a top level item going out, an unknown item or a node that is no list', () => {
      expect(canIndentItem(document, 'checks', 'a', 1)).toBe(false)
      expect(canIndentItem(document, 'checks', 'c', 1)).toBe(false)
      expect(canIndentItem(document, 'checks', 'b', -1)).toBe(false)
      expect(canIndentItem(document, 'checks', 'c', -1)).toBe(true)
      for (const result of [indentItem(document, 'checks', 'a', 1), indentItem(document, 'checks', 'gone', 1), indentItem(document, 'text', 'a', 1)]) {
         expect(result).toEqual({ document, touched: [] })
      }
   })
})
