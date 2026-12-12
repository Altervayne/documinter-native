import { describe, it, expect } from 'vitest'

import {
   canDelete, canEditContent, canMove, canMoveInto, canPlaceItems, canReplaceImage, canResize, canRotate, effectiveLock, insertionTarget,
   isBandContent, movableTargetOf, type CanvasMode,
} from './editPermissions'
import { buildTypstFixture, PNG_KEY } from './model/fixtures'
import type { FlowNode, PlacedLock, PlacedNode, TypstDocument } from './model/types'

// ###########
// # FIXTURE #
// ###########

/** A page item of each lock holding a paragraph, a slot and an image; a header grid whose cells hold a text, a
 *  slot and a page number; a footer holding a paragraph, a page number, a slot and an image; and a flow holding a
 *  paragraph, a flow item and an image. */
function permissionsDocument(): TypstDocument {
   const fixture = buildTypstFixture()
   const item = (lock: PlacedLock | null): PlacedNode => {
      const name = lock ?? 'free'
      const body: FlowNode[] = [
         { kind: 'block', id: `${name}-text`, type: 'p', richText: [{ text: name }] },
         { kind: 'block', id: `${name}-slot`, type: 'p', richText: [], slot: { label: 'Slot', placeholder: '' } },
         { kind: 'block', id: `${name}-image`, type: 'image', asset: PNG_KEY },
      ]
      const node: PlacedNode = { kind: 'placed', id: name, align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body }
      return lock === null ? node : { ...node, lock }
   }
   return {
      ...fixture,
      masters: [{
         ...fixture.masters[0],
         header: [{
            kind: 'grid', id: 'header-grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
            cells: [
               { id: 'header-cell-text', body: [{ kind: 'block', id: 'header-text', type: 'p', richText: [{ text: 'Header' }] }] },
               { id: 'header-cell-slot', body: [{ kind: 'block', id: 'header-slot', type: 'h4', richText: [], slot: { label: 'Slot', placeholder: '' } }] },
               { id: 'header-cell-number', body: [{ kind: 'pageNumber', id: 'header-page-number', style: 'plain' }] },
            ],
         }],
         footer: [
            { kind: 'block', id: 'footer-text', type: 'p', richText: [{ text: 'Footer' }] },
            { kind: 'pageNumber', id: 'footer-page-number', style: 'pageOf' },
            { kind: 'block', id: 'footer-slot', type: 'callout', richText: [], slot: { label: 'Slot', placeholder: '' } },
            { kind: 'block', id: 'footer-image', type: 'image', asset: PNG_KEY },
         ],
         items: [item('locked'), item('position'), item(null)],
      }],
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
   ['locked',             false, false, false, false, false, false],
   ['locked-text',        false, false, false, false, false, false],
   ['locked-slot',        false, false, false, true,  false, false],
   ['locked-image',       false, false, false, false, false, false],
   // Position locked: type and replace the image, never move the frame.
   ['position',           false, false, false, true,  false, false],
   ['position-text',      false, false, false, true,  false, false],
   ['position-slot',      false, false, false, true,  false, false],
   ['position-image',     false, false, false, true,  true,  false],
   // Free: also move, resize and rotate; still never deleted outside template mode.
   ['free',               true,  true,  true,  true,  false, false],
   ['free-text',          true,  true,  true,  true,  false, false],
   ['free-slot',          true,  true,  true,  true,  false, false],
   ['free-image',         true,  true,  true,  true,  true,  false],
   // Header and footer content outside a frame is read-only; only its slots are typed.
   ['header-grid',        false, false, false, false, false, false],
   ['header-text',        false, false, false, false, false, false],
   ['header-slot',        false, false, false, true,  false, false],
   ['header-page-number', false, false, false, false, false, false],
   ['footer-text',        false, false, false, false, false, false],
   ['footer-page-number', false, false, false, false, false, false],
   ['footer-slot',        false, false, false, true,  false, false],
   ['footer-image',       false, false, false, false, false, false],
   // The flow is the writer's own.
   ['flow-text',          true,  true,  false, true,  false, true],
   ['flow-item',          true,  true,  true,  true,  false, true],
   ['flow-item-text',     true,  true,  true,  true,  false, true],
   ['flow-image',         true,  true,  false, true,  true,  true],
]

const TEMPLATE_MODE: Row[] = [
   // Locks do not hold while the template is built.
   ['locked',             true,  true,  true,  true,  false, true],
   ['locked-text',        true,  true,  true,  true,  false, true],
   ['locked-slot',        true,  true,  true,  true,  false, true],
   ['locked-image',       true,  true,  true,  true,  true,  true],
   ['position',           true,  true,  true,  true,  false, true],
   ['position-text',      true,  true,  true,  true,  false, true],
   ['free',               true,  true,  true,  true,  false, true],
   ['free-text',          true,  true,  true,  true,  false, true],
   // Header and footer content is typed here.
   ['header-grid',        true,  true,  false, true,  false, true],
   ['header-text',        true,  true,  false, true,  false, true],
   ['header-slot',        true,  true,  false, true,  false, true],
   ['header-page-number', true,  true,  false, true,  false, true],
   ['footer-text',        true,  true,  false, true,  false, true],
   ['footer-page-number', true,  true,  false, true,  false, true],
   ['footer-slot',        true,  true,  false, true,  false, true],
   ['footer-image',       true,  true,  false, true,  true,  true],
   // The flow is inert under the template.
   ['flow-text',          false, false, false, false, false, false],
   ['flow-item',          false, false, false, false, false, false],
   ['flow-item-text',     false, false, false, false, false, false],
   ['flow-image',         false, false, false, false, false, false],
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

   it('tells header and footer content outside a frame from slots, page items and the flow', () => {
      const document = permissionsDocument()
      for (const nodeId of ['header-grid', 'header-text', 'header-page-number', 'footer-text', 'footer-page-number', 'footer-image']) {
         expect(isBandContent(document, nodeId)).toBe(true)
      }
      for (const nodeId of ['header-slot', 'footer-slot', 'position', 'position-text', 'locked-text', 'free-text', 'flow-text', 'flow-item-text', 'ghost']) {
         expect(isBandContent(document, nodeId)).toBe(false)
      }
   })

   it('sends a catalog card to the template being built, else to the flow', () => {
      expect(insertionTarget('template', 'master-main')).toEqual({ kind: 'template', masterId: 'master-main' })
      expect(insertionTarget('content', 'master-main')).toEqual({ kind: 'flow' })
      expect(insertionTarget('template', null)).toEqual({ kind: 'flow' })
   })
})

describe('the lists a block may be moved into by its grip', () => {
   const document = buildTypstFixture()
   const flowCell = { kind: 'cell', gridId: 'grid', cellId: 'cell-right' } as const
   const headerCell = { kind: 'cell', gridId: 'header-grid', cellId: 'header-cell-right' } as const
   const wideHeader = { kind: 'masterRegion', masterId: 'master-wide', region: 'header', pages: 'first' } as const

   it('keeps a flow block to the flow in content mode, cells and bodies included', () => {
      expect(canMoveInto(document, 'paragraph', flowCell, 'content')).toBe(true)
      expect(canMoveInto(document, 'cell-text', { kind: 'flow' }, 'content')).toBe(true)
      expect(canMoveInto(document, 'paragraph', { kind: 'body', nodeId: 'placed' }, 'content')).toBe(true)
      expect(canMoveInto(document, 'paragraph', headerCell, 'content')).toBe(false)
      expect(canMoveInto(document, 'header-text', { kind: 'flow' }, 'content')).toBe(false)
   })

   it('keeps a template block to its own template in template mode', () => {
      expect(canMoveInto(document, 'header-text', headerCell, 'template')).toBe(true)
      expect(canMoveInto(document, 'footer-text', { kind: 'body', nodeId: 'stamp' }, 'template')).toBe(true)
      expect(canMoveInto(document, 'header-text', wideHeader, 'template')).toBe(false)
      expect(canMoveInto(document, 'header-text', flowCell, 'template')).toBe(false)
      expect(canMoveInto(document, 'paragraph', flowCell, 'template')).toBe(false)
   })
})

describe('the density level', () => {
   const standard = permissionsDocument()
   const focused: TypstDocument = { ...standard, density: 'focused' }
   const pro: TypstDocument = { ...standard, density: 'pro' }

   it('lets Standard and Pro move, resize and rotate a Free page item, as an absent level does', () => {
      for (const document of [standard, pro]) {
         expect(canMove(document, 'free', 'content')).toBe(true)
         expect(canResize(document, 'free', 'content')).toBe(true)
         expect(canRotate(document, 'free', 'content')).toBe(true)
         expect(canPlaceItems(document)).toBe(true)
      }
   })

   it('refuses Focused every move, resize and rotate of a page item, even one the template left Free', () => {
      for (const id of ['free', 'position', 'locked', 'free-text', 'free-slot']) {
         expect(canMove(focused, id, 'content'), id).toBe(false)
         expect(canResize(focused, id, 'content'), id).toBe(false)
         expect(canRotate(focused, id, 'content'), id).toBe(false)
      }
      expect(canMoveInto(focused, 'free-text', { kind: 'body', nodeId: 'free' }, 'content')).toBe(false)
      expect(canPlaceItems(focused)).toBe(false)
   })

   it('keeps Focused typing into a slot and filling an image, and leaves a flow node as it was', () => {
      expect(canEditContent(focused, 'locked-slot', 'content')).toBe(true)
      expect(canEditContent(focused, 'free-text', 'content')).toBe(true)
      expect(canReplaceImage(focused, 'free-image', 'content')).toBe(true)
      expect(canResize(focused, 'flow-image', 'content')).toBe(true)
      expect(canMove(focused, 'flow-item', 'content')).toBe(true)
   })
})
