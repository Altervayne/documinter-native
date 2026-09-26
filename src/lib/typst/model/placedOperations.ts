/*
 * Operations on placed items: their geometry (offsets, frame size, rotation, a page item's alignment), the look
 * of their frame, their layer and lock, where they live (on the page or anchored to a node, moved in one step
 * with the geometry that keeps them where they are drawn), and a new page item made from nodes dropped on a
 * template. Like every node operation they return the input document when nothing changes or when the change
 * would break an invariant, and each is one undo step.
 */

// -- Utils Imports --
import { findMaster, findNode, masterRegionParent } from './nodeIndex'
import { unchanged } from './pressLayer'
import { canAnchor } from './placedAnchors'
import { idsAreFresh, nodesFitParent, resolveParent, updateNodeById, updateParentList } from './treeUpdate'

// -- Type Imports --
import type {
   BlockNode, FlowNode, Length, MasterPages, NodeId, OperationResult, ParentRef, PlaceAlign, PlacedFrame, PlacedLock,
   PlacedNode, TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

/** A change to a placed item's geometry. A field left out keeps its value; null clears it. `align` is a page
 *  item's only. */
export interface PlacedGeometry {
   align?:    PlaceAlign
   dx?:       Length
   dy?:       Length
   width?:    Length | null
   height?:   Length | null
   rotation?: number | null
}

/** A change to a frame's look. A field left out keeps its value; null clears it. */
export type PlacedFramePatch = { [Key in keyof PlacedFrame]?: PlacedFrame[Key] | null }

/** Where a placed item goes: anchored right before a node, or last on a page list of a master (every page when
 *  `pages` is null), in front of the items already there. */
export type PlacedTarget =
   | { kind: 'anchor'; anchorId: NodeId }
   | { kind: 'page'; masterId: NodeId; pages: MasterPages | null }

/** Offsets from the new reference point, and a page item's alignment (top-left when left out). */
export interface PlacedPosition {
   align?: PlaceAlign
   dx:     Length
   dy:     Length
}

// #############
// # CONSTANTS #
// #############

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

// ###########
// # HELPERS #
// ###########

function placedAt(document: TypstDocument, id: NodeId): { node: PlacedNode; isPageItem: boolean } | null {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'placed') return null
   const isPageItem = location.parent.kind === 'masterRegion' && location.parent.region === 'items'
   return { node: location.node, isPageItem }
}

function isFiniteLength(length: Length): boolean {
   return Number.isFinite(length.value)
}

function isPositiveLength(length: Length): boolean {
   return isFiniteLength(length) && length.value > 0
}

function sameLength(first: Length | undefined, second: Length | undefined): boolean {
   return first === second || (first !== undefined && second !== undefined && first.unit === second.unit && first.value === second.value)
}

/** The node with `key` set to `value`, or without it when `value` is undefined. */
function withField<Node extends object, Key extends keyof Node>(node: Node, key: Key, value: Node[Key] | undefined): Node {
   if (value !== undefined) return { ...node, [key]: value }
   const { [key]: _removed, ...rest } = node
   return rest as Node
}

/** An angle in degrees brought into (-180, 180]. */
export function normalizedRotation(degrees: number): number {
   const turned = ((degrees % 360) + 360) % 360
   return turned > 180 ? turned - 360 : turned
}

/** Whether a placed item holds one image and nothing else: its frame is sized by its width only, and the image
 *  keeps no size of its own. */
export function isImageFrame(node: PlacedNode): boolean {
   return node.body.length === 1 && node.body[0].kind === 'block' && node.body[0].type === 'image'
}

function replacePlaced(document: TypstDocument, current: PlacedNode, next: PlacedNode, touched: NodeId[] = [current.id]): OperationResult {
   if (next === current) return unchanged(document)
   return { document: updateNodeById(document, current.id, () => next), touched }
}

// ############
// # GEOMETRY #
// ############

/** Moves, resizes or rotates a placed item. A rotation of 0 clears it; a frame size must be positive. An image
 *  frame takes a width only, and a new width clears its image's own size in the same step. */
export function setPlacedGeometry(document: TypstDocument, id: NodeId, geometry: PlacedGeometry): OperationResult {
   const found = placedAt(document, id)
   if (found === null) return unchanged(document)
   const { node, isPageItem } = found
   if (geometry.align !== undefined && !isPageItem) return unchanged(document)
   if (geometry.dx !== undefined && !isFiniteLength(geometry.dx)) return unchanged(document)
   if (geometry.dy !== undefined && !isFiniteLength(geometry.dy)) return unchanged(document)
   if (geometry.width != null && !isPositiveLength(geometry.width)) return unchanged(document)
   if (geometry.height != null && !isPositiveLength(geometry.height)) return unchanged(document)
   if (geometry.height != null && isImageFrame(node)) return unchanged(document)
   if (geometry.rotation != null && !Number.isFinite(geometry.rotation)) return unchanged(document)

   let next = node
   if (geometry.align !== undefined && geometry.align !== node.align) next = { ...next, align: geometry.align }
   if (geometry.dx !== undefined && !sameLength(geometry.dx, node.dx)) next = { ...next, dx: { ...geometry.dx } }
   if (geometry.dy !== undefined && !sameLength(geometry.dy, node.dy)) next = { ...next, dy: { ...geometry.dy } }
   for (const key of ['width', 'height'] as const) {
      const value = geometry[key]
      if (value === undefined || sameLength(value ?? undefined, node[key])) continue
      next = withField(next, key, value === null ? undefined : { ...value })
   }
   if (geometry.rotation !== undefined) {
      const rotation = geometry.rotation === null ? 0 : normalizedRotation(geometry.rotation)
      const stored = rotation === 0 ? undefined : rotation
      if (stored !== node.rotation) next = withField(next, 'rotation', stored)
   }

   const image = isImageFrame(node) ? node.body[0] as BlockNode : null
   if (next !== node && image !== null && next.width !== undefined && !sameLength(next.width, node.width)
      && (image.blockWidth !== undefined || image.imageHeight !== undefined)) {
      const { blockWidth: _width, imageHeight: _height, ...unsized } = image
      next = { ...next, body: [unsized as BlockNode] }
      return replacePlaced(document, node, next, [id, image.id])
   }
   return replacePlaced(document, node, next)
}

/** Changes the look of a placed item's frame. A stroke width must be positive, a radius or padding zero or
 *  more, a color `#rrggbb`. A frame left with nothing is removed. */
export function setPlacedFrame(document: TypstDocument, id: NodeId, patch: PlacedFramePatch): OperationResult {
   const found = placedAt(document, id)
   if (found === null) return unchanged(document)
   const { stroke, radius, fill, inset } = patch
   if (stroke != null && (!Number.isFinite(stroke.widthPt) || stroke.widthPt <= 0 || !COLOR_PATTERN.test(stroke.color))) return unchanged(document)
   for (const length of [radius, inset]) {
      if (length != null && (!isFiniteLength(length) || length.value < 0)) return unchanged(document)
   }
   if (fill != null && !COLOR_PATTERN.test(fill)) return unchanged(document)

   const current = found.node.frame ?? {}
   let frame: PlacedFrame = current
   if (stroke !== undefined) frame = withField(frame, 'stroke', stroke === null ? undefined : { widthPt: stroke.widthPt, color: stroke.color })
   if (radius !== undefined) frame = withField(frame, 'radius', radius === null ? undefined : { ...radius })
   if (fill !== undefined) frame = withField(frame, 'fill', fill ?? undefined)
   if (inset !== undefined) frame = withField(frame, 'inset', inset === null ? undefined : { ...inset })
   if (JSON.stringify(frame) === JSON.stringify(current)) return unchanged(document)
   const next = withField(found.node, 'frame', Object.keys(frame).length === 0 ? undefined : frame)
   return replacePlaced(document, found.node, next)
}

/** Puts a page item behind the text or in front of it (the default, stored absent). A flow item always prints
 *  in front and is refused. */
export function setPlacedLayer(document: TypstDocument, id: NodeId, layer: 'background' | 'foreground'): OperationResult {
   const found = placedAt(document, id)
   if (found === null || !found.isPageItem) return unchanged(document)
   const stored = layer === 'background' ? 'background' : undefined
   if (stored === found.node.layer) return unchanged(document)
   return replacePlaced(document, found.node, withField(found.node, 'layer', stored))
}

/** Sets or clears (null) the lock of a placed item of the page template. A flow item takes no lock. */
export function setPlacedLock(document: TypstDocument, id: NodeId, lock: PlacedLock | null): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'placed' || location.region === 'flow') return unchanged(document)
   const stored = lock ?? undefined
   if (stored === location.node.lock) return unchanged(document)
   return replacePlaced(document, location.node, withField(location.node, 'lock', stored))
}

// #########
// # PLACE #
// #########

/**
 * Moves a placed item to the page or anchors it to a node, with the offsets that keep it where it is drawn, in
 * one step (Stay on page, Move with text, a drop that re-anchors it, a change of the pages it shows on). On the
 * page it goes last on the named list with its alignment; an item new to the template starts position locked.
 * Anchored, it goes right before its anchor, which must be a node that can anchor outside the item, and leaves
 * its alignment and layer behind (and its lock, in the main flow).
 */
export function repositionPlaced(document: TypstDocument, id: NodeId, target: PlacedTarget, position: PlacedPosition): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'placed') return unchanged(document)
   if (!isFiniteLength(position.dx) || !isFiniteLength(position.dy)) return unchanged(document)
   const node = location.node
   let moved: PlacedNode = { ...node, dx: { ...position.dx }, dy: { ...position.dy } }

   const withoutNode = updateParentList(document, location.parent, list => list.filter(entry => entry.id !== id))
   if (target.kind === 'page') {
      if (findMaster(withoutNode, target.masterId) === null) return unchanged(document)
      moved = { ...moved, align: position.align ?? 'top-left' }
      if (location.region === 'flow' && moved.lock === undefined) moved = { ...moved, lock: 'position' }
      const parent = masterRegionParent(target.masterId, 'items', target.pages)
      return placeInto(document, withoutNode, parent, null, moved)
   }

   const anchor = findNode(withoutNode, target.anchorId)
   if (anchor === null || !canAnchor(anchor.node) || anchor.ancestors.includes(id)) return unchanged(document)
   if (anchor.parent.kind === 'masterRegion' && anchor.parent.region === 'items') return unchanged(document)
   moved = withField(withField(moved, 'align', undefined), 'layer', undefined)
   if (anchor.region === 'flow') moved = withField(moved, 'lock', undefined)
   return placeInto(document, withoutNode, anchor.parent, anchor.index, moved)
}

/** Inserts the moved item at `index` of `parent` (the end when null) in the document it has left. */
function placeInto(document: TypstDocument, withoutNode: TypstDocument, parent: ParentRef, index: number | null, moved: PlacedNode): OperationResult {
   const context = resolveParent(withoutNode, parent)
   if (context === null || !nodesFitParent(withoutNode, [moved], context)) return unchanged(document)
   const at = index ?? context.list.length
   const next = updateParentList(withoutNode, parent, list => [...list.slice(0, at), moved, ...list.slice(at)])
   return { document: next, touched: [moved.id] }
}

/** A new page item holding `body`, dropped on a template: last on the named list of the master (every page when
 *  `pages` is null), position locked. Its id and every id in the body must be new to the document. */
export function insertMasterItem(
   document: TypstDocument,
   masterId: NodeId,
   pages:    MasterPages | null,
   id:       NodeId,
   body:     readonly FlowNode[],
   at:       PlacedPosition & { width?: Length; height?: Length },
): OperationResult {
   if (findMaster(document, masterId) === null || body.length === 0) return unchanged(document)
   if (!isFiniteLength(at.dx) || !isFiniteLength(at.dy)) return unchanged(document)
   for (const size of [at.width, at.height]) {
      if (size !== undefined && !isPositiveLength(size)) return unchanged(document)
   }
   let item: PlacedNode = {
      kind: 'placed', id, align: at.align ?? 'top-left', dx: { ...at.dx }, dy: { ...at.dy }, lock: 'position', body: [...body],
   }
   if (at.width !== undefined) item = { ...item, width: { ...at.width } }
   if (at.height !== undefined && !isImageFrame(item)) item = { ...item, height: { ...at.height } }
   if (!idsAreFresh(document, [item])) return unchanged(document)
   const parent = masterRegionParent(masterId, 'items', pages)
   return placeInto(document, document, parent, null, item)
}
