import { describe, it, expect } from 'vitest'

import {
   canDelete, canEditContent, canMove, canReplaceImage, canResize, canRotate, effectiveLock, insertionTarget,
   movableTargetOf, type CanvasMode,
} from './editPermissions'
import { buildTypstFixture, PNG_KEY } from './model/fixtures'
import type { FlowNode, PlacedLock, PlacedNode, TypstDocument } from './model/types'

// ###########
// # FIXTURE #
// ###########

/** A page item of each lock holding a paragraph, a slot and an image, a header line, and a flow holding a
 *  paragraph and a flow item. */
function permissionsDocument(): TypstDocument {
   const fixture = buildTypstFixture()
   const item = (lock: PlacedLock | null): PlacedNode => {
      const name = lock ?? 'free'
      const body: FlowNode[] = [
         { kind: 'block', id: `${name}-text`, type: 'p', richText: [{ text: name }] },
         { kind: 'slot', id: `${name}-slot`, label: 'Slot', placeholder: '', richText: [] },
         { kind: 'block', id: `${name}-image`, type: 'image', asset: PNG_KEY },
      ]
      const node: PlacedNode = { kind: 'placed', id: name, align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body }
      return lock === null ? node : { ...node, lock }
   }
   return {
      ...fixture,
      masters: [{ ...fixture.masters[0], items: [item('locked'), item('position'), item(null)] }],
      flow: [
         { kind: 'block', id: 'flow-text', type: 'p', richText: [{ text: 'Text' }] },
         {
            kind: 'placed', id: 'flow-item', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
            body: [{ kind: 'block', id: 'flow-item-text', type: 'p', richText: [] }],
         },
         { kind: 'block', id: 'flow-image', type: 'image', asset: PNG_KEY },
      ],
   }
}

// ##########
// # TABLES #
// ##########

type Row = [nodeId: string, move: boolean, resize: boolean, rotate: boolean, type: boolean, replaceImage: boolean, remove: boolean]

const CONTENT_MODE: Row[] = [
   // Locked selects only, its slot stays typeable.
   ['locked',          false, false, false, false, false, false],
   ['locked-text',     false, false, false, false, false, false],
   ['locked-slot',     false, false, false, true,  false, false],
   ['locked-image',    false, false, false, false, false, false],
   // Position locked: type and replace the image, never move the frame.
   ['position',        false, false, false, true,  false, false],
   ['position-text',   false, false, false, true,  false, false],
   ['position-slot',   false, false, false, true,  false, false],
   ['position-image',  false, false, false, true,  true,  false],
   // Free: also move, resize and rotate; still never deleted outside template mode.
   ['free',            true,  true,  true,  true,  false, false],
   ['free-image',      true,  true,  true,  true,  true,  false],
   // Template lines outside a frame: typeable, not moved.
   ['header-text',     false, false, false, true,  false, false],
   // The flow is the writer's own.
   ['flow-text',       true,  true,  false, true,  false, true],
   ['flow-item',       true,  true,  true,  true,  false, true],
   ['flow-item-text',  true,  true,  true,  true,  false, true],
   ['flow-image',      true,  true,  false, true,  true,  true],
]

const TEMPLATE_MODE: Row[] = [
   // Locks do not hold while the template is built.
   ['locked',          true,  true,  true,  true,  false, true],
   ['locked-image',    true,  true,  true,  true,  true,  true],
   ['position-text',   true,  true,  true,  true,  false, true],
   ['header-text',     true,  true,  false, true,  false, true],
   // The flow is inert under the template.
   ['flow-text',       false, false, false, false, false, false],
   ['flow-item',       false, false, false, false, false, false],
   ['flow-image',      false, false, false, false, false, false],
]

function permissionsOf(document: TypstDocument, nodeId: string, mode: CanvasMode): Row {
   return [
      nodeId,
      canMove(document, nodeId, mode),
      canResize(document, nodeId, mode),
      canRotate(document, nodeId, mode),
      canEditContent(document, nodeId, mode),
      canReplaceImage(document, nodeId, mode),
      canDelete(document, nodeId, mode),
   ]
}

describe('what a gesture may do to a node', () => {
   it.each(CONTENT_MODE)('content mode: %s', (...row) => {
      expect(permissionsOf(permissionsDocument(), row[0], 'content')).toEqual(row)
   })

   it.each(TEMPLATE_MODE)('template mode: %s', (...row) => {
      expect(permissionsOf(permissionsDocument(), row[0], 'template')).toEqual(row)
   })

   it('allows nothing on an unknown node', () => {
      expect(permissionsOf(permissionsDocument(), 'ghost', 'template')).toEqual(['ghost', false, false, false, false, false, false])
      expect(permissionsOf(permissionsDocument(), 'ghost', 'content')).toEqual(['ghost', false, false, false, false, false, false])
   })
})

describe('the frame a node moves with and the lock that holds it', () => {
   it('is the node when placed, else its nearest placed ancestor', () => {
      const document = permissionsDocument()
      expect(movableTargetOf(document, 'position-slot')).toBe('position')
      expect(movableTargetOf(document, 'flow-item')).toBe('flow-item')
      expect(movableTargetOf(document, 'flow-text')).toBeNull()
      expect(effectiveLock(document, 'position-slot')).toBe('position')
      expect(effectiveLock(document, 'free-text')).toBeNull()
      expect(effectiveLock(document, 'header-text')).toBeNull()
   })

   it('sends a catalog card to the template being built, else to the flow', () => {
      expect(insertionTarget('template', 'master-main')).toEqual({ kind: 'template', masterId: 'master-main' })
      expect(insertionTarget('content', 'master-main')).toEqual({ kind: 'flow' })
      expect(insertionTarget('template', null)).toEqual({ kind: 'flow' })
   })
})
