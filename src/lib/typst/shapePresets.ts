/*
 * The Shape library's presets: sixteen ready-made shapes, each landing as a Polygon, a Star or a Path. A polygon and
 * a star keep their sides or points, so they stay editable by number; a path preset is authored as SVG path data in
 * a 100 by 100 box and stored as nodes renormalized to the curve's tight bounds on the stored grid. Every preset
 * drops with its longest side at the same length and keeps the proportions it is drawn in.
 */

// -- Utils Imports --
import { pathSegments, renormalizePath } from './model/pathModel'
import { lengthToPt } from './pageContentArea'
import { regularPolygonAspect, regularPolygonPoints, starAspect, starPoints } from './shapeGeometry'
import { STARTING_FILL } from './shapeDefaults'

// -- Type Imports --
import type { ShapeCardKind } from './blockKinds'
import type { OrientedFrame } from './compilePreview'
import type { Length, NodeId, PathNode, PathPoint, PathShape, PlacedNode, PlacedShape } from './model/types'
import type { ShapePoint } from './shapeGeometry'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

export type ShapePresetNameKey =
   | 'typstShapePresetTriangle' | 'typstShapePresetDiamond' | 'typstShapePresetPentagon' | 'typstShapePresetHexagon'
   | 'typstShapePresetOctagon' | 'typstShapePresetStar' | 'typstShapePresetStarSix' | 'typstShapePresetBurst'
   | 'typstShapePresetHeart' | 'typstShapePresetDrop' | 'typstShapePresetLeaf' | 'typstShapePresetCloud'
   | 'typstShapePresetBubble' | 'typstShapePresetArrow' | 'typstShapePresetChevron' | 'typstShapePresetWave'

/** What a preset lands as: the shape its item draws. */
export type PresetShape = Extract<PlacedShape, { kind: 'polygon' | 'star' | 'path' }>

export interface ShapePreset {
   /** Stable across versions and languages. */
   id:      string
   nameKey: ShapePresetNameKey
   shape:   PresetShape
   /** Height over width of the shape as drawn. */
   aspect:  number
}

// #############
// # CONSTANTS #
// #############

// The longest side of a dropped preset, in millimetres.
const LONG_SIDE_MM = 30

// The box a path preset is authored in, as a frame in the units of its data.
const AUTHORING_BOX = 100
const AUTHORING_FRAME: OrientedFrame = { centerX: AUTHORING_BOX / 2, centerY: AUTHORING_BOX / 2, width: AUTHORING_BOX, height: AUTHORING_BOX, rotation: 0 }

// Two handles opposite each other within this fraction of their lengths' product are in line.
const COLLINEAR_TOLERANCE = 1e-6

// ###########
// # HELPERS #
// ###########

function samePoint(first: PathPoint, second: PathPoint): boolean {
   return first.x === second.x && first.y === second.y
}

/** A handle that sits on its own node is no handle. */
function handleOf(node: PathPoint, handle: PathPoint): PathPoint | undefined {
   return samePoint(node, handle) ? undefined : handle
}

function isStraightThrough(node: PathNode): boolean {
   if (node.in === undefined || node.out === undefined) return false
   const inward = { x: node.in.x - node.x, y: node.in.y - node.y }
   const outward = { x: node.out.x - node.x, y: node.out.y - node.y }
   const cross = inward.x * outward.y - inward.y * outward.x
   const dot = inward.x * outward.x + inward.y * outward.y
   return dot < 0 && Math.abs(cross) <= COLLINEAR_TOLERANCE * Math.hypot(inward.x, inward.y) * Math.hypot(outward.x, outward.y)
}

/**
 * The nodes of SVG path data made of M, L, H, V, C and Z, every command written out, in fractions of the authoring
 * box. A cubic's first control point is the `out` handle of the node it leaves and its second the `in` handle of the
 * node it reaches. A closing node back on the first is merged into it. A node whose two handles are in line is smooth.
 */
function pathFromData(data: string): PathShape {
   const tokens = data.match(/[A-Za-z]|-?\d+(?:\.\d+)?/g) ?? []
   const nodes: PathNode[] = []
   let isClosed = false
   let cursor = 0
   const take = (): number => Number(tokens[cursor++]) / AUTHORING_BOX
   const takePoint = (): PathPoint => ({ x: take(), y: take() })
   while (cursor < tokens.length) {
      const command = tokens[cursor++]
      const last = nodes[nodes.length - 1]
      switch (command) {
         case 'M':
         case 'L': nodes.push(takePoint()); break
         case 'H': nodes.push({ x: take(), y: last.y }); break
         case 'V': nodes.push({ x: last.x, y: take() }); break
         case 'C': {
            const out = handleOf(last, takePoint())
            const inward = takePoint()
            const end = takePoint()
            if (out !== undefined) last.out = out
            const handle = handleOf(end, inward)
            nodes.push(handle === undefined ? end : { ...end, in: handle })
            break
         }
         case 'Z': isClosed = true; break
         default: throw new Error(`Unsupported path command ${command}`)
      }
   }
   const first = nodes[0]
   const closing = nodes[nodes.length - 1]
   if (isClosed && nodes.length > 2 && samePoint(first, closing)) {
      if (closing.in !== undefined) first.in = closing.in
      nodes.pop()
   }
   return { kind: 'path', closed: isClosed, nodes: nodes.map(node => (isStraightThrough(node) ? { ...node, smooth: true as const } : node)) }
}

function pathPreset(id: string, nameKey: ShapePresetNameKey, data: string): ShapePreset {
   const drawn = pathFromData(data)
   const { frame, closed, nodes } = renormalizePath({ frame: AUTHORING_FRAME, closed: drawn.closed, nodes: drawn.nodes })
   return { id, nameKey, shape: { kind: 'path', closed, nodes }, aspect: frame.height / frame.width }
}

function polygonPreset(id: string, nameKey: ShapePresetNameKey, sides: number): ShapePreset {
   return { id, nameKey, shape: { kind: 'polygon', sides }, aspect: regularPolygonAspect(sides) }
}

function starPreset(id: string, nameKey: ShapePresetNameKey, points: number, innerRatio: number): ShapePreset {
   return { id, nameKey, shape: { kind: 'star', points, innerRatio }, aspect: starAspect(points, innerRatio) }
}

function millimetres(value: number): Length {
   return { unit: 'mm', value: Math.round(value * 100) / 100 }
}

function pointsData(points: readonly ShapePoint[], width: number, height: number): string {
   return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'}${(point.x * width).toFixed(2)} ${(point.y * height).toFixed(2)}`).join(' ')} Z`
}

// ###########
// # PRESETS #
// ##########

/** The library in display order: polygons, stars, then paths. */
export const SHAPE_PRESETS: readonly ShapePreset[] = [
   polygonPreset('triangle', 'typstShapePresetTriangle', 3),
   polygonPreset('diamond', 'typstShapePresetDiamond', 4),
   polygonPreset('pentagon', 'typstShapePresetPentagon', 5),
   polygonPreset('hexagon', 'typstShapePresetHexagon', 6),
   polygonPreset('octagon', 'typstShapePresetOctagon', 8),
   starPreset('star', 'typstShapePresetStar', 5, 0.45),
   starPreset('star-six', 'typstShapePresetStarSix', 6, 0.58),
   starPreset('burst', 'typstShapePresetBurst', 12, 0.7),
   pathPreset('heart', 'typstShapePresetHeart', 'M50 90 C18 66 6 48 6 32 C6 18 17 10 28 10 C38 10 46 16 50 25 C54 16 62 10 72 10 C83 10 94 18 94 32 C94 48 82 66 50 90 Z'),
   pathPreset('drop', 'typstShapePresetDrop', 'M50 6 C50 6 80 40 80 62 C80 80 66 94 50 94 C34 94 20 80 20 62 C20 40 50 6 50 6 Z'),
   pathPreset('leaf', 'typstShapePresetLeaf', 'M12 88 C10 42 42 12 90 10 C90 58 58 90 12 88 Z'),
   pathPreset('cloud', 'typstShapePresetCloud', 'M26 80 C10 80 4 66 12 56 C14 46 24 42 32 46 C34 28 54 20 66 32 C74 24 92 30 92 46 C100 52 98 80 80 80 Z'),
   pathPreset('bubble', 'typstShapePresetBubble', 'M10 14 H90 V66 H46 L26 90 V66 H10 Z'),
   pathPreset('arrow', 'typstShapePresetArrow', 'M6 38 H56 V14 L94 50 L56 86 V62 H6 Z'),
   pathPreset('chevron', 'typstShapePresetChevron', 'M8 14 H46 L92 50 L46 86 H8 L54 50 Z'),
   pathPreset('wave', 'typstShapePresetWave', 'M4 56 C20 24 36 24 50 54 C64 84 80 84 96 52 V90 H4 Z'),
]

// ##############
// # PUBLIC API #
// ##############

/** The Shapes card a preset's drop is routed as. There is no Path card among them: the preset's own size sets the
 *  frame, so a path routes as any shape would. */
export function presetCardKind(preset: ShapePreset): ShapeCardKind {
   return preset.shape.kind === 'star' ? 'star' : 'polygon'
}

/** The width and height a preset drops at: its longest side at the library's length, its proportions kept. */
export function presetDropSizeMm(preset: ShapePreset): { width: Length; height: Length } {
   const isTall = preset.aspect > 1
   return {
      width:  millimetres(isTall ? LONG_SIDE_MM / preset.aspect : LONG_SIDE_MM),
      height: millimetres(isTall ? LONG_SIDE_MM : LONG_SIDE_MM * preset.aspect),
   }
}

export function presetDropSizePt(preset: ShapePreset): { widthPt: number; heightPt: number } {
   const { width, height } = presetDropSizeMm(preset)
   return { widthPt: lengthToPt(width), heightPt: lengthToPt(height) }
}

/** The item a preset inserts: behind the text, at its drop size and starting fill, holding nothing. Where it lands
 *  sets its offsets, its list and its lock. */
export function newPresetNode(preset: ShapePreset, newId: () => NodeId): PlacedNode {
   const { width, height } = presetDropSizeMm(preset)
   return {
      kind:  'placed',
      id:    newId(),
      dx:    { unit: 'mm', value: 0 },
      dy:    { unit: 'mm', value: 0 },
      width,
      height,
      layer: 'background',
      frame: { fill: STARTING_FILL },
      shape: structuredClone(preset.shape),
      body:  [],
   }
}

/** What the preset lands as, for its tile: "Polygon, 5 sides", "Star, 5 points" or "Path". */
export function presetLandingText(preset: ShapePreset, t: T): string {
   const { shape } = preset
   if (shape.kind === 'polygon') return t.typstShapeLibraryLandsPolygon.replace('{count}', String(shape.sides))
   if (shape.kind === 'star') return t.typstShapeLibraryLandsStar.replace('{count}', String(shape.points))
   return t.typstCatalogPath
}

/** The sentence that spells out what the preset lands as, with its count filled in and `{name}` left for the caller
 *  to set in bold. */
export function presetHoverTemplate(preset: ShapePreset, t: T): string {
   const { shape } = preset
   if (shape.kind === 'polygon') return t.typstShapeLibraryHoverPolygon.replace('{count}', String(shape.sides))
   if (shape.kind === 'star') return t.typstShapeLibraryHoverStar.replace('{count}', String(shape.points))
   return t.typstShapeLibraryHoverPath
}

/** The preset's drawing box inside a square of side `size`: its longest side `size`, its proportions kept. */
export function presetFitBox(preset: ShapePreset, size: number): { width: number; height: number } {
   const isTall = preset.aspect > 1
   return { width: isTall ? size / preset.aspect : size, height: isTall ? size : size * preset.aspect }
}

/** The preset's outline as SVG path data in a box of `width` by `height`: straight runs for a polygon or a star,
 *  cubics for a path. */
export function presetOutlineData(preset: ShapePreset, width: number, height: number): string {
   const { shape } = preset
   if (shape.kind === 'polygon') return pointsData(regularPolygonPoints(shape.sides), width, height)
   if (shape.kind === 'star') return pointsData(starPoints(shape.points, shape.innerRatio), width, height)
   const at = (point: PathPoint): string => `${(point.x * width).toFixed(2)} ${(point.y * height).toFixed(2)}`
   const segments = pathSegments(shape.nodes, shape.closed)
   const curves = segments.map(segment => (segment.isStraight ? `L${at(segment.end)}` : `C${at(segment.controlStart)} ${at(segment.controlEnd)} ${at(segment.end)}`))
   return `M${at(shape.nodes[0])} ${curves.join(' ')}${shape.closed ? ' Z' : ''}`
}
