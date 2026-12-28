/*
 * Operations on placed items: their geometry (offsets, frame size, rotation, a page item's alignment), the look
 * of their frame, their layer and lock, where they live (on the page or anchored to a node, moved in one step
 * with the geometry that keeps them where they are drawn), a new page item made from nodes dropped on a
 * template, a new shape on the page or anchored to a node, and an image frame's shape: with no height it follows its picture's shape, with one the picture fills
 * it by its fit, and it goes back to following when a picture first lands in it or on Fit frame to image. A
 * shape item keeps its size through every change, a line its width alone, a path a zero size on an axis it is flat
 * along; a path's frame follows its curve after an edit of its nodes. Like every node operation they return
 * the input document when nothing changes or when the change would break an invariant, and each is one undo step.
 */

// -- Utils Imports --
import { FALLBACK_IMAGE_ASPECT, imageDataUrlDimensions } from '../imageDimensions'
import { lengthToPt, PT_PER_MM } from '../pageContentArea'
import { placedFractions } from '../placedGeometry'
import { BODY_TEXT_SIZE_PT } from '../documintStyle'
import { POLYGON_SIDES_MAX, POLYGON_SIDES_MIN, STAR_POINTS_MAX, STAR_POINTS_MIN } from '../shapeGeometry'
import { findMaster, findNode, masterRegionParent, walkDocument } from './nodeIndex'
import { withPruned } from './operations'
import { unchanged } from './pressLayer'
import { innermostArray, pruneNodesForScope, repeatSourcesAround } from './pressScope'
import { TILING_PRESETS } from './placedPaint'
import { canAnchor } from './placedAnchors'
import { placedTakesLayer } from './placedLayer'
import { idsAreFresh, nodesFitParent, resolveParent, updateNodeById, updateParentList } from './treeUpdate'
import { isPathOnGrid, isSoundPath, pathFromPolygon, pathFromStar, renormalizePath } from './pathModel'

// -- Type Imports --
import type {
   BlockNode, FlowNode, ImageFit, Length, MasterPages, NodeId, OperationResult, ParentRef, PathNode, PlaceAlign,
   PlacedFrame, PlacedGradient, PlacedLock, PlacedNode, PlacedPaint, PlacedShape, PlacedStroke, TypstDocument,
} from './types'
import type { FramedPath } from './pathModel'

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

/** A new shape item: what it draws, where, its size, its paint and the lock it starts with (none when left out). */
export interface NewShape {
   shape:   PlacedShape
   at:      PlacedPosition
   width:   Length
   /** Every shape's but a line's, which has none. */
   height?: Length
   frame?:  PlacedFrame
   lock?:   PlacedLock
}

// #############
// # CONSTANTS #
// #############

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/
const STROKE_DASHES: readonly string[] = ['dashed', 'dotted']
const STROKE_CAPS:   readonly string[] = ['round', 'square']
const STROKE_JOINS:  readonly string[] = ['round', 'bevel']
const GRADIENT_TYPES: readonly string[] = ['linear', 'radial', 'conic']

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

/** Whether a placed item holds one image and nothing else. With no height it follows its picture's shape at its
 *  width; with one the picture fills it by its fit. */
export function isImageFrame(node: PlacedNode): boolean {
   return node.body.length === 1 && node.body[0].kind === 'block' && node.body[0].type === 'image'
}

/** The image frame a node is, or holds alone as its image, or null. */
export function imageFrameHolding(document: TypstDocument, nodeId: NodeId): PlacedNode | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   if (location.node.kind === 'placed') return isImageFrame(location.node) ? location.node : null
   if (location.parent.kind !== 'body') return null
   const holder = findNode(document, location.parent.nodeId)?.node
   return holder?.kind === 'placed' && isImageFrame(holder) ? holder : null
}

/** An image frame's picture's width over its height, from its asset's pixel size, or null when the frame holds no
 *  picture whose size is known. */
export function imageFrameAspect(document: TypstDocument, node: PlacedNode): number | null {
   if (!isImageFrame(node)) return null
   const key = (node.body[0] as BlockNode).asset
   const asset = key === undefined ? undefined : document.assets[key]
   if (asset === undefined) return null
   const dimensions = asset.widthPx !== undefined && asset.heightPx !== undefined
      ? { width: asset.widthPx, height: asset.heightPx }
      : imageDataUrlDimensions(asset.src)
   if (dimensions === null || !(dimensions.width > 0) || !(dimensions.height > 0)) return null
   return dimensions.width / dimensions.height
}

/** The shape an image frame with no height takes: its picture's, or the fallback shape while it has no file or its
 *  file gives no size. */
function followedAspect(document: TypstDocument, node: PlacedNode): number {
   return imageFrameAspect(document, node) ?? FALLBACK_IMAGE_ASPECT
}

function pointsPerUnit(unit: Length['unit']): number {
   return unit === 'mm' ? PT_PER_MM : unit === 'em' ? BODY_TEXT_SIZE_PT : 1
}

/** A length moved by `points`, in its own unit, to the hundredth. */
export function shiftedLength(length: Length, points: number): Length {
   return { unit: length.unit, value: Math.round((length.value + points / pointsPerUnit(length.unit)) * 100) / 100 }
}

/** `points` in `unit`, to the ten-thousandth: fine enough that a path's frame moves by less than 0.001 pt. */
function pathLength(points: number, unit: Length['unit']): Length {
   const value = Math.round(points / pointsPerUnit(unit) * 10000) / 10000
   return { unit, value: value === 0 ? 0 : value }
}

function isValidStroke(stroke: PlacedStroke): boolean {
   return Number.isFinite(stroke.widthPt) && stroke.widthPt > 0 && COLOR_PATTERN.test(stroke.color)
      && (stroke.dash === undefined || STROKE_DASHES.includes(stroke.dash))
      && (stroke.cap === undefined || STROKE_CAPS.includes(stroke.cap))
      && (stroke.join === undefined || STROKE_JOINS.includes(stroke.join))
}

/** A stroke as stored: its parts in their fixed order, the absent ones left out. */
function storedStroke(stroke: PlacedStroke): PlacedStroke {
   let stored: PlacedStroke = { widthPt: stroke.widthPt, color: stroke.color }
   if (stroke.dash !== undefined) stored = { ...stored, dash: stroke.dash }
   if (stroke.cap !== undefined) stored = { ...stored, cap: stroke.cap }
   if (stroke.join !== undefined) stored = { ...stored, join: stroke.join }
   return stored
}

/** Whether a fill holds sound values: a color, a gradient of two or more stops sorted in [0, 1] with an angle on a
 *  linear or conic one only, or a tiling of a known preset in a color with a positive spacing. */
function isValidPaint(paint: PlacedPaint): boolean {
   if (typeof paint === 'string') return COLOR_PATTERN.test(paint)
   if (paint.kind === 'tiling') return TILING_PRESETS.includes(paint.preset) && COLOR_PATTERN.test(paint.color) && isPositiveLength(paint.spacing)
   if (!GRADIENT_TYPES.includes(paint.type) || paint.stops.length < 2) return false
   if (paint.angle !== undefined && (paint.type === 'radial' || !Number.isFinite(paint.angle))) return false
   return paint.stops.every((stop, index) => COLOR_PATTERN.test(stop.color) && stop.at >= 0 && stop.at <= 1 && (index === 0 || stop.at >= paint.stops[index - 1].at))
}

/** A fill as stored: a gradient's or a tiling's parts in their fixed order, a gradient's zero angle left out. */
function storedPaint(paint: PlacedPaint): PlacedPaint {
   if (typeof paint === 'string') return paint
   if (paint.kind === 'tiling') return { kind: 'tiling', preset: paint.preset, color: paint.color, spacing: { unit: paint.spacing.unit, value: paint.spacing.value } }
   const gradient: PlacedGradient = { kind: 'gradient', type: paint.type, stops: paint.stops.map(stop => ({ color: stop.color, at: stop.at })) }
   return paint.angle === undefined || paint.angle === 0 ? gradient : { ...gradient, angle: paint.angle }
}

function isWholeIn(value: number, minimum: number, maximum: number): boolean {
   return Number.isInteger(value) && value >= minimum && value <= maximum
}

export function isValidShape(shape: PlacedShape): boolean {
   switch (shape.kind) {
      case 'polygon': return isWholeIn(shape.sides, POLYGON_SIDES_MIN, POLYGON_SIDES_MAX)
      case 'star':    return isWholeIn(shape.points, STAR_POINTS_MIN, STAR_POINTS_MAX) && shape.innerRatio > 0 && shape.innerRatio < 1
      case 'path':    return isSoundPath(shape) && isPathOnGrid(shape.nodes)
      default:        return true
   }
}

/** Whether a shape item of `shape` takes `size` on an axis: a positive one, or zero for a path, flat along it. */
function isShapeSize(shape: PlacedShape, size: Length): boolean {
   return shape.kind === 'path' ? isFiniteLength(size) && size.value >= 0 : isPositiveLength(size)
}

/** A geometry change as a shape item takes it, or null when it would take its size away: a shape keeps its width and
 *  height, a line its width and no height (a zero height reads as none), a path flat along an axis its zero size
 *  there (a zero size on that axis reads as no change). */
function shapeSized(node: PlacedNode, geometry: PlacedGeometry): PlacedGeometry | null {
   if (node.shape === undefined) return geometry
   if (geometry.width === null) return null
   if (node.shape.kind === 'path') {
      if (geometry.height === null) return null
      let sized = geometry
      for (const key of ['width', 'height'] as const) {
         if (geometry[key]?.value === 0 && node[key]?.value === 0) sized = withField(sized, key, undefined)
      }
      return sized
   }
   if (node.shape.kind !== 'line') return geometry.height === null ? null : geometry
   if (geometry.height == null) return geometry
   return geometry.height.value === 0 ? { ...geometry, height: null } : null
}

function replacePlaced(document: TypstDocument, current: PlacedNode, next: PlacedNode, touched: NodeId[] = [current.id]): OperationResult {
   if (next === current) return unchanged(document)
   return { document: updateNodeById(document, current.id, () => next), touched }
}

// ############
// # GEOMETRY #
// ############

/** Moves, resizes or rotates a placed item. A rotation of 0 clears it; a frame size must be positive, and a shape
 *  item keeps its size. A new width on an image frame clears its image's own size in the same step: a frame
 *  following its picture draws the picture at the frame's width. */
export function setPlacedGeometry(document: TypstDocument, id: NodeId, change: PlacedGeometry): OperationResult {
   const found = placedAt(document, id)
   if (found === null) return unchanged(document)
   const { node, isPageItem } = found
   const geometry = shapeSized(node, change)
   if (geometry === null) return unchanged(document)
   if (geometry.align !== undefined && !isPageItem) return unchanged(document)
   if (geometry.dx !== undefined && !isFiniteLength(geometry.dx)) return unchanged(document)
   if (geometry.dy !== undefined && !isFiniteLength(geometry.dy)) return unchanged(document)
   if (geometry.width != null && !isPositiveLength(geometry.width)) return unchanged(document)
   if (geometry.height != null && !isPositiveLength(geometry.height)) return unchanged(document)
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

/** Whether a frame change holds only sound values: a positive stroke width, a known dash, cap and join, a radius or
 *  padding of zero or more, colors `#rrggbb` or `#rrggbbaa`, a sound gradient or tiling. */
function isValidFramePatch(patch: PlacedFramePatch): boolean {
   const { stroke, radius, fill, inset } = patch
   if (stroke != null && !isValidStroke(stroke)) return false
   for (const length of [radius, inset]) {
      if (length != null && (!isFiniteLength(length) || length.value < 0)) return false
   }
   return fill == null || isValidPaint(fill)
}

/** Changes the look of a placed item's frame, which is a shape item's paint; a shape item takes no padding, and only
 *  a shape item takes a gradient or a tiling. A frame left with nothing is removed. */
export function setPlacedFrame(document: TypstDocument, id: NodeId, patch: PlacedFramePatch): OperationResult {
   const found = placedAt(document, id)
   if (found === null || !isValidFramePatch(patch)) return unchanged(document)
   const { stroke, radius, fill, inset } = patch
   if (inset != null && found.node.shape !== undefined) return unchanged(document)
   if (typeof fill === 'object' && fill !== null && found.node.shape === undefined) return unchanged(document)

   const current = found.node.frame ?? {}
   let frame: PlacedFrame = current
   if (stroke !== undefined) frame = withField(frame, 'stroke', stroke === null ? undefined : storedStroke(stroke))
   if (radius !== undefined) frame = withField(frame, 'radius', radius === null ? undefined : { ...radius })
   if (fill !== undefined) frame = withField(frame, 'fill', fill === null ? undefined : storedPaint(fill))
   if (inset !== undefined) frame = withField(frame, 'inset', inset === null ? undefined : { ...inset })
   if (JSON.stringify(frame) === JSON.stringify(current)) return unchanged(document)
   const next = withField(found.node, 'frame', Object.keys(frame).length === 0 ? undefined : frame)
   return replacePlaced(document, found.node, next)
}

/** Puts a placed item behind the text or in front of it (the default, stored absent). Refused where its layer
 *  takes no effect: inside a placed body, in a header or a footer. */
export function setPlacedLayer(document: TypstDocument, id: NodeId, layer: 'background' | 'foreground'): OperationResult {
   const found = placedAt(document, id)
   if (found === null || !placedTakesLayer(document, id)) return unchanged(document)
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
 * its alignment behind (and its lock, in the main flow). It keeps its layer either way.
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
   moved = withField(moved, 'align', undefined)
   if (anchor.region === 'flow') moved = withField(moved, 'lock', undefined)
   return placeInto(document, withoutNode, anchor.parent, anchor.index, moved)
}

/** Inserts the moved item at `index` of `parent` (the end when null) in the document it has left, pruned of the
 *  item chips it cannot read there (out of a repeat's template), counted. */
function placeInto(document: TypstDocument, withoutNode: TypstDocument, parent: ParentRef, index: number | null, moved: PlacedNode): OperationResult {
   const context = resolveParent(withoutNode, parent)
   if (context === null) return unchanged(document)
   const landed = pruneNodesForScope([moved], innermostArray(repeatSourcesAround(withoutNode, context.ancestors)))
   if (!nodesFitParent(withoutNode, landed.nodes, context)) return unchanged(document)
   const at = index ?? context.list.length
   const next = updateParentList(withoutNode, parent, list => [...list.slice(0, at), ...landed.nodes, ...list.slice(at)])
   return withPruned({ document: next, touched: [moved.id] }, landed.pruned)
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
   if (at.height !== undefined) item = { ...item, height: { ...at.height } }
   if (!idsAreFresh(document, [item])) return unchanged(document)
   const parent = masterRegionParent(masterId, 'items', pages)
   return placeInto(document, document, parent, null, item)
}

/** The item a new shape makes, behind the text and with no body, without the alignment only a page item has; null
 *  for a shape, a size or a paint that cannot be stored, or an id the document already uses. */
function newShapeItem(document: TypstDocument, id: NodeId, drop: NewShape): PlacedNode | null {
   const { shape, at, width, height, frame, lock } = drop
   if (!isValidShape(shape)) return null
   if (!isFiniteLength(at.dx) || !isFiniteLength(at.dy) || !isShapeSize(shape, width)) return null
   if (shape.kind === 'line' ? height !== undefined : height === undefined || !isShapeSize(shape, height)) return null
   if (frame !== undefined && (Object.keys(frame).length === 0 || frame.inset !== undefined || !isValidFramePatch(frame))) return null
   let item: PlacedNode = { kind: 'placed', id, dx: { ...at.dx }, dy: { ...at.dy }, width: { ...width }, layer: 'background', body: [] }
   if (height !== undefined) item = { ...item, height: { ...height } }
   if (lock !== undefined) item = { ...item, lock }
   if (frame !== undefined) {
      const stroke = frame.stroke === undefined ? {} : { stroke: storedStroke(frame.stroke) }
      const fill = frame.fill === undefined ? {} : { fill: storedPaint(frame.fill) }
      item = { ...item, frame: { ...frame, ...stroke, ...fill } }
   }
   item = { ...item, shape: storedShape(shape) }
   return idsAreFresh(document, [item]) ? item : null
}

/** A new shape item on a template, behind the text and with no body: last on the named list of the master (every
 *  page when `pages` is null). Its id must be new to the document. */
export function insertMasterShape(document: TypstDocument, masterId: NodeId, pages: MasterPages | null, id: NodeId, drop: NewShape): OperationResult {
   const item = newShapeItem(document, id, drop)
   if (item === null || findMaster(document, masterId) === null) return unchanged(document)
   return placeInto(document, document, masterRegionParent(masterId, 'items', pages), null, { ...item, align: drop.at.align ?? 'top-left' })
}

/** A new shape item anchored to a node of the main flow, behind the text and with no body: right before that node, in
 *  front of the items already anchored to it. Its id must be new to the document. */
export function insertAnchoredShape(document: TypstDocument, anchorId: NodeId, id: NodeId, drop: Omit<NewShape, 'lock'>): OperationResult {
   const item = newShapeItem(document, id, drop)
   const anchor = findNode(document, anchorId)
   if (item === null || anchor === null || anchor.region !== 'flow' || !canAnchor(anchor.node)) return unchanged(document)
   return placeInto(document, document, anchor.parent, anchor.index, item)
}

// ##########
// # SHAPES #
// ##########

/** A shape as stored: a copy, a path's nodes with their parts in a fixed order. */
function storedShape(shape: PlacedShape): PlacedShape {
   if (shape.kind !== 'path') return { ...shape }
   return {
      kind:   'path',
      closed: shape.closed,
      nodes:  shape.nodes.map(node => {
         let stored: PathNode = { x: node.x, y: node.y }
         if (node.in !== undefined) stored = { ...stored, in: { x: node.in.x, y: node.in.y } }
         if (node.out !== undefined) stored = { ...stored, out: { x: node.out.x, y: node.out.y } }
         if (node.smooth === true) stored = { ...stored, smooth: true }
         return stored
      }),
   }
}

/** Switches a shape item between a rectangle, an ellipse, a polygon and a star, or changes the sides, points or
 *  inner ratio of its own kind. Its paint and opacity stay. A line neither becomes nor stops being one: it has no
 *  height to give or take. A path is reached by Convert to path alone, and is never switched back. */
export function setPlacedShape(document: TypstDocument, id: NodeId, shape: PlacedShape): OperationResult {
   const found = placedAt(document, id)
   const current = found?.node.shape
   if (found === null || current === undefined || !isValidShape(shape)) return unchanged(document)
   if (current.kind === 'line' || shape.kind === 'line' || current.kind === 'path' || shape.kind === 'path') return unchanged(document)
   if (JSON.stringify(current) === JSON.stringify(shape)) return unchanged(document)
   return replacePlaced(document, found.node, { ...found.node, shape: { ...shape } })
}

/** Convert to path: a polygon or a star becomes the closed path of its corners, one way. Its frame, paint and opacity
 *  stay, and so does what it draws: the points already fill the frame. */
export function convertShapeToPath(document: TypstDocument, id: NodeId): OperationResult {
   const found = placedAt(document, id)
   const shape = found?.node.shape
   if (found === null || shape === undefined) return unchanged(document)
   if (shape.kind === 'polygon') return replacePlaced(document, found.node, { ...found.node, shape: pathFromPolygon(shape.sides) })
   if (shape.kind === 'star') return replacePlaced(document, found.node, { ...found.node, shape: pathFromStar(shape.points, shape.innerRatio) })
   return unchanged(document)
}

/** A path item's path in its own frame, in points from the unrotated frame's top left, turned as the item is: the
 *  frame `setPlacedPath` reads an edit in. Null for an item that draws no path. */
export function placedPathOf(node: PlacedNode): FramedPath | null {
   if (node.shape?.kind !== 'path' || node.width === undefined || node.height === undefined) return null
   const width = lengthToPt(node.width)
   const height = lengthToPt(node.height)
   return {
      frame:  { centerX: width / 2, centerY: height / 2, width, height, rotation: node.rotation ?? 0 },
      closed: node.shape.closed,
      nodes:  node.shape.nodes,
   }
}

/**
 * Sets a path item's nodes from an edit made in `edited.frame`, a frame in the item's own points as `placedPathOf`
 * gives it (pathModel.ts editablePath may widen an axis of no size), in one step. The path is renormalized: the item's
 * frame takes its curve's tight bounds and its offsets move so that every point stays where it is drawn on the page,
 * whatever the item's rotation and alignment. Refused for an item that draws no path and for an unsound path.
 */
export function setPlacedPath(document: TypstDocument, id: NodeId, edited: FramedPath): OperationResult {
   const found = placedAt(document, id)
   const current = found === null ? null : placedPathOf(found.node)
   if (found === null || current === null) return unchanged(document)
   const node = found.node
   const { centerX, centerY, width, height } = edited.frame
   if (![centerX, centerY, width, height].every(value => Number.isFinite(value)) || width < 0 || height < 0) return unchanged(document)
   if (edited.nodes.length === 0) return unchanged(document)
   const result = renormalizePath({ ...edited, frame: { ...edited.frame, rotation: current.frame.rotation } })
   const shape: PlacedShape = { kind: 'path', closed: result.closed, nodes: result.nodes }
   if (!isValidShape(shape)) return unchanged(document)

   // The new frame's top left in the old frame's points; the offsets count from a reference point the alignment
   // places at `fractions` of the frame.
   const [fractionX, fractionY] = placedFractions(document, id) ?? [0, 0]
   const moveX = result.frame.centerX - result.frame.width / 2 + fractionX * (result.frame.width - current.frame.width)
   const moveY = result.frame.centerY - result.frame.height / 2 + fractionY * (result.frame.height - current.frame.height)
   const next: PlacedNode = {
      ...node,
      dx:     pathLength(lengthToPt(node.dx) + moveX, node.dx.unit),
      dy:     pathLength(lengthToPt(node.dy) + moveY, node.dy.unit),
      width:  pathLength(result.frame.width, node.width?.unit ?? 'mm'),
      height: pathLength(result.frame.height, node.height?.unit ?? 'mm'),
      shape:  storedShape(shape),
   }
   if (JSON.stringify(next) === JSON.stringify(node)) return unchanged(document)
   return replacePlaced(document, node, next)
}

/** Sets how opaque a shape item is, in (0, 1]; 1 or null clears it (opaque). */
export function setPlacedOpacity(document: TypstDocument, id: NodeId, opacity: number | null): OperationResult {
   const found = placedAt(document, id)
   if (found === null || found.node.shape === undefined) return unchanged(document)
   if (opacity !== null && !(opacity > 0 && opacity <= 1)) return unchanged(document)
   const stored = opacity === null || opacity === 1 ? undefined : opacity
   if (stored === found.node.opacity) return unchanged(document)
   return replacePlaced(document, found.node, withField(found.node, 'opacity', stored))
}

// ################
// # IMAGE FRAMES #
// ################

/** Why Fit frame to image does nothing on an image frame, or null when it reshapes it: `noFile` while its image has
 *  no file, `follows` while it has no height and so already has its picture's shape. */
export function frameFitRefusal(node: PlacedNode): 'noFile' | 'follows' | null {
   if (!isImageFrame(node) || (node.body[0] as BlockNode).asset === undefined) return 'noFile'
   return node.height === undefined ? 'follows' : null
}

/**
 * An image frame made to follow its picture's shape: its height cleared, its layout box's top-left corner kept. The
 * height it will take is the picture's shape at the width inside its padding, plus the padding (a border takes no
 * room in Typst), and a page item aligned by its middle or bottom moves by the difference. A frame with no width
 * takes the width its height gives it.
 */
function followPicture(document: TypstDocument, node: PlacedNode): OperationResult {
   if (node.height === undefined) return unchanged(document)
   const aspect = followedAspect(document, node)
   const insetPt = node.frame?.inset === undefined ? 0 : lengthToPt(node.frame.inset)
   const heightPt = lengthToPt(node.height)
   if (node.width === undefined) {
      const widthPt = Math.max(0, heightPt - 2 * insetPt) * aspect + 2 * insetPt
      return setPlacedGeometry(document, node.id, { width: { unit: 'mm', value: Math.round(widthPt / PT_PER_MM * 100) / 100 }, height: null })
   }
   const followedPt = Math.max(0, lengthToPt(node.width) - 2 * insetPt) / aspect + 2 * insetPt
   const fractionY = placedFractions(document, node.id)?.[1] ?? 0
   const moveY = fractionY * (followedPt - heightPt)
   return setPlacedGeometry(document, node.id, moveY === 0 ? { height: null } : { height: null, dy: shiftedLength(node.dy, moveY) })
}

/** Fit frame to image: the frame takes its picture's shape again and follows it, keeping its width and top-left
 *  corner. Unchanged for a frame whose image has no file, or that follows its picture already. */
export function fitFrameToImage(document: TypstDocument, id: NodeId): OperationResult {
   const found = placedAt(document, id)
   if (found === null || frameFitRefusal(found.node) !== null) return unchanged(document)
   return followPicture(document, found.node)
}

/** Sets how an image fills the placed frame it is alone in. Cover, the default, is stored absent. */
export function setImageFit(document: TypstDocument, id: NodeId, fit: ImageFit): OperationResult {
   const location = findNode(document, id)
   if (location === null || location.node.kind !== 'block' || location.node.type !== 'image') return unchanged(document)
   const image = location.node
   const stored = fit === 'cover' ? undefined : fit
   if (stored === image.fit) return unchanged(document)
   return { document: updateNodeById(document, id, () => withField(image, 'fit', stored)), touched: [id] }
}

/** Whether a picture has just landed in `after`, an image frame that was `before`: it held something else (an image
 *  dropped or moved into it), or its image had no file and has one now (the first file chosen). */
function pictureLanded(before: PlacedNode, after: PlacedNode): boolean {
   if (!isImageFrame(before)) return true
   return (before.body[0] as BlockNode).asset === undefined && (after.body[0] as BlockNode).asset !== undefined
}

/**
 * An edit's result with every placed item a picture has just landed in made to follow the picture's shape, in the
 * same step: an item already in `before` that now holds one image alone where it held something else, or whose
 * image gets its first file. It keeps its width and top-left corner and loses its height. A frame that follows its
 * picture takes a replaced picture's shape by itself, and one given a height keeps it when its file is replaced; an
 * item new to the document keeps the size it came with, so a duplicate or a paste keeps its shape.
 */
export function settleImageFrames(before: TypstDocument, result: OperationResult): OperationResult {
   if (result.document === before) return result
   const landed: NodeId[] = []
   walkDocument(result.document, ({ node }) => {
      if (node.kind !== 'placed' || !isImageFrame(node) || node.height === undefined) return
      const previous = findNode(before, node.id)?.node
      if (previous?.kind === 'placed' && pictureLanded(previous, node)) landed.push(node.id)
   })
   let document = result.document
   const touched = [...result.touched]
   for (const id of landed) {
      const found = placedAt(document, id)
      const followed = found === null ? unchanged(document) : followPicture(document, found.node)
      if (followed.document === document) continue
      document = followed.document
      if (!touched.includes(id)) touched.push(id)
   }
   return document === result.document ? result : { document, touched }
}
