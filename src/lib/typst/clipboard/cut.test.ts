import { describe, expect, it } from 'vitest'

import { flowDocument, leaf } from '../emitTestDocuments'
import { buildTypstFixture, sequentialIds } from '../model/fixtures'
import { findNode } from '../model/nodeIndex'
import { planCut } from './cut'
import { parseNodesText, serializeNodesPayload, verifyPayloadAssets } from './payload'
import { pasteNodes } from './paste'
import type { FlowNode, TypstDocument } from '../model/types'

// Cut is copy, then the removal Delete does, with Delete's refusals.

const placed = (id: string): FlowNode => ({ kind: 'placed', id, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [leaf(`${id}-text`, 'p')] })

describe('planCut', () => {
   it('removes exactly the nodes the payload carries, the anchored items included', () => {
      const document = flowDocument([leaf('first', 'p'), placed('badge'), placed('seal'), leaf('target', 'p'), leaf('last', 'p')])
      const plan = planCut(document, 'target', 'content')
      expect(plan?.payload.nodes.map(node => node.id)).toEqual(['badge', 'seal', 'target'])
      const removal = plan?.remove(document)
      expect(removal?.document.flow.map(node => node.id)).toEqual(['first', 'last'])
      expect(removal?.touched).toEqual(['target', 'badge', 'seal'])
      expect(removal?.carried).toEqual(['badge', 'seal'])
   })

   it('removes against the document as it is when the clipboard write resolves', () => {
      const document = flowDocument([leaf('a', 'p'), leaf('target', 'p')])
      const plan = planCut(document, 'target', 'content')
      const later = flowDocument([leaf('a', 'p'), leaf('target', 'p'), leaf('typed-meanwhile', 'p')])
      expect(plan?.remove(later).document.flow.map(node => node.id)).toEqual(['a', 'typed-meanwhile'])
   })

   it('is refused where Delete is: template content in content mode, the flow in template mode', () => {
      const document = buildTypstFixture()
      expect(planCut(document, 'footer-text', 'content')).toBeNull()
      expect(planCut(document, 'stamp', 'content')).toBeNull()
      expect(planCut(document, 'paragraph', 'template')).toBeNull()
      expect(planCut(document, 'ghost', 'content')).toBeNull()
   })

   it('is allowed on template content in template mode', () => {
      const document = buildTypstFixture()
      const plan = planCut(document, 'footer-text', 'template')
      expect(plan?.payload.source.region).toBe('footer')
      expect(findNode(plan!.remove(document).document, 'footer-text')).toBeNull()
   })

   it('leaves the document alone until the removal runs', () => {
      const document = buildTypstFixture()
      const before = JSON.stringify(document)
      planCut(document, 'paragraph', 'content')
      expect(JSON.stringify(document)).toBe(before)
   })

   it('can be pasted back where it was, and again, with fresh ids each time', async () => {
      const document = buildTypstFixture()
      const plan = planCut(document, 'grid', 'content')!
      const cut: TypstDocument = plan.remove(document).document
      const read = parseNodesText(serializeNodesPayload(plan.payload))
      if (read.status !== 'ok') throw new Error('refused')
      const payload = await verifyPayloadAssets(read.payload)
      const newId = sequentialIds('back')
      const once = pasteNodes(cut, payload, { kind: 'flowIndex', index: 3 }, newId)
      const twice = pasteNodes(once.document, payload, { kind: 'flowIndex', index: 3 }, newId)
      expect(twice.touched).toHaveLength(1)
      expect(twice.touched[0]).not.toBe(once.touched[0])
      expect(Object.keys(twice.document.assets)).toEqual(Object.keys(document.assets))
   })
})
