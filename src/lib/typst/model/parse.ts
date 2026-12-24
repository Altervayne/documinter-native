/*
 * The one reader of a stored Typst payload. It checks the structure strictly and refuses anything malformed
 * instead of guessing (an unknown key, a wrong type, a page break inside a container, a page number outside
 * the page templates, a page item without its alignment, a leaf still carrying `src` or container fields, a
 * slot setting on a leaf that is not a text leaf, a quote's source on any other leaf, a shape item holding a body, a
 * gradient or a tiling off a shape item, or a node kind it does not know), naming the path of the first fault.
 * A payload from a newer version is reported as such, so the app can say "made with a newer Documinter"
 * rather than hide the file. What is sound but inconsistent (a duplicate id, a dangling master switch) is
 * repaired by validation afterwards. Leaf fields the block editors own (graphs, diagrams, markup) pass
 * through with their shape unchecked, as the Documint reader does.
 *
 * Version 2 adds the Press (data fields and samples), chips in rich text, a title stored as rich text, rules
 * on nodes, row ranges, cells, chips and text ranges, a table's row bindings and column alignment, and the array
 * and item rules of a Repeat or a repeated grid row; a version 1 payload carrying any of them is malformed, and a
 * version 2 payload without a Press is too. A sample's JSON nested deeper than the compiler reads is malformed, and so is
 * a sample image list that is empty, names a path outside `samples/` or names one path twice. Version
 * 2 also checks every run key, which version 1 never did. A rule is checked for its shape only (a join, terms,
 * operators with the operand they take, valid effects); whether it fits the fields is flagged on read, never
 * refused, so a file whose field was deleted still opens. A title is read into its in-memory rich text whichever
 * form it is stored in.
 *
 * The same checks read the clipboard's envelope of nodes (`parseTypstNodes`): its nodes are held to a file's rules, and
 * anything refused refuses the whole payload.
 */

// -- Utils Imports --
import { foldForSearch } from '../../foldForSearch'
import { FIELD_CHIP_TEXT } from '../../inline'
import { CUSTOM_PAPER_MAX_MM, isCustomSide, isNamedPaper } from '../paperCatalog'
import { POLYGON_SIDES_MAX, POLYGON_SIDES_MIN, STAR_POINTS_MAX, STAR_POINTS_MIN } from '../shapeGeometry'
import { withoutSchemaIds } from '../schemas/fieldIds'
import { PATH_GRID, PATH_NODES_MIN } from './pathModel'
import { isDataKey, isDataPath, isRootRepeatPath } from './dataPath'
import { isJsonObject, JSON_MAX_DEPTH, readJsonText } from './jsonText'
import { DATA_LEAF_KEYS, JUSTIFIABLE_LEAF_TYPES } from './leafBlock'
import {
   MAX_CUSTOM_STYLES, MAX_DIVIDER_WEIGHT_PT, MAX_STYLE_NAME_LENGTH, MIN_DIVIDER_WEIGHT_PT, MIN_LINE_SPACING, NAMED_STYLE_IDS, namedStyleFields,
   STYLE_FONTS, STYLE_WEIGHTS, TEXT_LOOK_FIELDS,
} from './styleFields'
import { upgradeStoredPayload } from './storedPayloadUpgrade'
import {
   CELL_PROPERTIES, LEAF_PROPERTIES, leafTakesProperty, PLACED_PROPERTIES, ROW_PROPERTIES, STYLES_PROPERTIES, TITLE_PROPERTIES,
} from './propertyFrom'
import { SLOT_LEAF_TYPES } from './slotSetting'
import { isIsoDate } from './pressData'
import { isSampleImagePath } from './sampleImages'
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN } from './sampleTables'
import { ARRAY_ITEM_TYPES, DATA_FIELD_FORMATS, DATA_FIELD_TYPES, holdsFields, isFieldShapeValid } from './pressFields'
import { COMPARISON_OPERATORS, isDateOperator, isOrderOperator, operandKind } from './ruleOperators'
import { TYPST_NODES_FORMAT, TYPST_NODES_VERSION } from './nodesPayload'
import { numberingProblem } from './treeNumbering'
import { mapEveryNode } from './treeUpdate'
import { TILING_PRESETS } from './placedPaint'
import { TYPST_DOCUMENT_VERSION } from './types'
import { repairRanges, repairTable, validateTypstDocument } from './validate'

// -- Type Imports --
import type { TypstNodesParseResult } from './nodesPayload'
import type { ComparisonOperator } from './ruleTypes'
import type { ArrayItemType, CustomStyle, DataField, DataFieldType, FlowNode, LeafType, NamedStyleId, NodeId, PageMaster, PressLayer, RegionKind, TitleNode, TypstDocument, TypstStyles } from './types'
import type { ValidationNotice } from './validate'

// #########
// # TYPES #
// #########

export type TypstParseResult =
   | { status: 'ok'; document: TypstDocument; notices: ValidationNotice[] }
   | { status: 'newer'; version: number }
   | { status: 'malformed'; path: string; reason: string }

export interface TypstParseOptions {
   /** Replaces duplicate ids. Default: crypto.randomUUID. */
   newId?: () => NodeId
}

type JsonObject = Record<string, unknown>

type PayloadVersion = 1 | 2

interface NodeContext {
   region:    RegionKind
   topOfFlow: boolean
   version:   PayloadVersion
}

// #############
// # CONSTANTS #
// #############

const ASSET_KEY_PATTERN = /^[0-9a-f]{32}$/

const LEAF_TYPES: ReadonlySet<string> = new Set([
   'p', 'h2', 'h3', 'h4', 'callout', 'quote', 'code', 'math', 'graph', 'diagram', 'list', 'checklist', 'table', 'image', 'hr',
])
// A leaf never carries these: an image names an asset, and a grid replaces the container.
const FORBIDDEN_LEAF_KEYS = ['src', 'left', 'right', 'ratio', 'paragraphFragment', 'spaceAbove', 'spaceBelow'] as const

const DIVIDER_FORMS:     ReadonlySet<string> = new Set(['double', 'ornament'])
const DIVIDER_DASHES:    ReadonlySet<string> = new Set(['dashed', 'dotted'])
const DIVIDER_ORNAMENTS: ReadonlySet<string> = new Set(['diamond', 'stars'])

const STYLE_BASES:     ReadonlySet<string> = new Set(['documint', 'plain'])
const NUMBERINGS:      ReadonlySet<string> = new Set(['none', 'documint-sections', 'all'])
const LENGTH_UNITS:    ReadonlySet<string> = new Set(['mm', 'pt', 'em'])
const ALIGNS:          ReadonlySet<string> = new Set(['left', 'center', 'right'])
const LEAF_ALIGNS:     ReadonlySet<string> = new Set([...ALIGNS, 'justify'])
const STORED_DENSITIES: ReadonlySet<string> = new Set(['focused', 'pro'])
const PLACE_ALIGNS:    ReadonlySet<string> = new Set([
   'top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right',
])
const LAYERS:          ReadonlySet<string> = new Set(['background', 'foreground'])
const LOCKS:           ReadonlySet<string> = new Set(['locked', 'position'])
const BREAK_KINDS:     ReadonlySet<string> = new Set(['page', 'column'])
const OVERFLOWS:       ReadonlySet<string> = new Set(['shrink', 'clip', 'warn'])
const VERTICAL_ALIGNS: ReadonlySet<string> = new Set(['horizon', 'bottom'])
const CONTENT_VERTICALS: ReadonlySet<string> = new Set(['top', 'horizon', 'bottom'])
const TREE_KEEPS = ['withFirstChild', 'repeatOpen']
const NUMBER_STYLES:   ReadonlySet<string> = new Set(['plain', 'page', 'slash', 'pageOf', 'dashes'])
const TABLE_LINES:     ReadonlySet<string> = new Set(['all', 'header', 'none', 'custom'])
const GUIDE_AXES:      ReadonlySet<string> = new Set(['vertical', 'horizontal'])
const GUIDE_UNITS:     ReadonlySet<string> = new Set(['mm', 'pt', 'percent'])
const GUIDE_CATEGORY_FLAGS = ['hidden', 'locked'] as const
const IMAGE_FITS:      ReadonlySet<string> = new Set(['cover', 'contain', 'stretch'])
const LINE_WEIGHTS:    ReadonlySet<string> = new Set(['thin', 'medium', 'thick'])
const LINE_COLORS:     ReadonlySet<string> = new Set(['rule', 'text', 'accent', 'custom'])
const NAMED_BOUNDARIES: ReadonlySet<string> = new Set(['top', 'head', 'between'])
const RUN_FLAGS   = ['bold', 'italic', 'underline', 'strikethrough'] as const
const RUN_STRINGS = ['color', 'highlight', 'link'] as const
// Keys a version 1 payload never carries on a run.
const DATA_RUN_KEYS = ['field', 'rules', 'range'] as const
const RUN_KEYS    = ['text', ...RUN_FLAGS, ...RUN_STRINGS, ...DATA_RUN_KEYS]
const FIELD_TYPES:      ReadonlySet<string> = new Set(DATA_FIELD_TYPES)
const ITEM_TYPES:       ReadonlySet<string> = new Set(ARRAY_ITEM_TYPES)
const FIELD_FORMATS:    ReadonlySet<string> = new Set(DATA_FIELD_FORMATS)
const JOINS:            ReadonlySet<string> = new Set(['all', 'any'])
const VISIBILITY_MODES: ReadonlySet<string> = new Set(['showWhen', 'hideWhen'])
const OPERATORS:        ReadonlySet<string> = new Set(COMPARISON_OPERATORS)
const EFFECT_FLAGS  = ['bold', 'italic', 'underline', 'strikethrough'] as const
const EFFECT_COLORS = ['color', 'background'] as const
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
// A frame's paint may carry its own alpha.
const PAINT_COLOR_PATTERN = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/
const SHAPE_KINDS:     ReadonlySet<string> = new Set(['rectangle', 'ellipse', 'line', 'polygon', 'star', 'path'])
const STROKE_DASHES:   ReadonlySet<string> = new Set(['dashed', 'dotted'])
const STROKE_CAPS:     ReadonlySet<string> = new Set(['round', 'square'])
const STROKE_JOINS:    ReadonlySet<string> = new Set(['round', 'bevel'])
const PAINT_KINDS:     ReadonlySet<string> = new Set(['gradient', 'tiling'])
const GRADIENT_TYPES:  ReadonlySet<string> = new Set(['linear', 'radial', 'conic'])
const TILING_NAMES:    ReadonlySet<string> = new Set(TILING_PRESETS)

// ##############
// # PRIMITIVES #
// ##############

class MalformedPayloadError extends Error {
   readonly path: string

   constructor(path: string, reason: string) {
      super(reason)
      this.path = path
   }
}

function fail(path: string, reason: string): never {
   throw new MalformedPayloadError(path, reason)
}

function expectObject(value: unknown, path: string): JsonObject {
   if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(path, 'expected an object')
   return value as JsonObject
}

function expectKeys(object: JsonObject, path: string, allowed: readonly string[]): void {
   for (const key of Object.keys(object)) {
      if (!allowed.includes(key)) fail(`${path}.${key}`, 'unknown key')
   }
}

function expectArray(value: unknown, path: string): unknown[] {
   if (!Array.isArray(value)) fail(path, 'expected an array')
   return value
}

function expectString(value: unknown, path: string): string {
   if (typeof value !== 'string') fail(path, 'expected a string')
   return value
}

function expectId(value: unknown, path: string): string {
   if (expectString(value, path).trim() === '') fail(path, 'expected a non-empty id')
   return value as string
}

function expectNumber(value: unknown, path: string): number {
   if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'expected a finite number')
   return value
}

function expectPositiveInteger(value: unknown, path: string): number {
   if (!Number.isInteger(value) || (value as number) < 1) fail(path, 'expected a positive integer')
   return value as number
}

function expectPositiveNumber(value: unknown, path: string): number {
   if (expectNumber(value, path) <= 0) fail(path, 'expected a positive number')
   return value as number
}

function expectOneOf(value: unknown, path: string, allowed: ReadonlySet<string>): string {
   if (typeof value !== 'string' || !allowed.has(value)) fail(path, 'unexpected value')
   return value
}

function expectBoolean(value: unknown, path: string): void {
   if (typeof value !== 'boolean') fail(path, 'expected a boolean')
}

function expectTrue(value: unknown, path: string): void {
   if (value !== true) fail(path, 'expected true')
}

/** A name in the chrome as the operations store it: trimmed and never empty. */
function expectTrimmedName(value: unknown, path: string): void {
   const text = expectString(value, path)
   if (text === '' || text !== text.trim()) fail(path, 'expected a trimmed, non-empty name')
}

/** Runs `check` on the field when the object has it. */
function optional(object: JsonObject, key: string, path: string, check: (value: unknown, path: string) => unknown): void {
   if (key in object) check(object[key], `${path}.${key}`)
}

// ##########
// # VALUES #
// ##########

function checkLength(value: unknown, path: string): void {
   const length = expectObject(value, path)
   expectKeys(length, path, ['unit', 'value'])
   expectOneOf(length.unit, `${path}.unit`, LENGTH_UNITS)
   expectNumber(length.value, `${path}.value`)
}

function checkPositiveLength(value: unknown, path: string): void {
   checkLength(value, path)
   if ((value as { value: number }).value <= 0) fail(`${path}.value`, 'expected a positive length')
}

function checkNonNegativeLength(value: unknown, path: string): void {
   checkLength(value, path)
   if ((value as { value: number }).value < 0) fail(`${path}.value`, 'expected a length of zero or more')
}

function checkColor(value: unknown, path: string): void {
   if (typeof value !== 'string' || !COLOR_PATTERN.test(value)) fail(path, 'expected a #rrggbb color')
}

function checkPaintColor(value: unknown, path: string): void {
   if (typeof value !== 'string' || !PAINT_COLOR_PATTERN.test(value)) fail(path, 'expected a #rrggbb or #rrggbbaa color')
}

function checkPlacedFrame(value: unknown, path: string): void {
   const frame = expectObject(value, path)
   expectKeys(frame, path, ['stroke', 'radius', 'fill', 'inset'])
   if (Object.keys(frame).length === 0) fail(path, 'expected at least one frame property')
   optional(frame, 'stroke', path, (strokeValue, strokePath) => {
      const stroke = expectObject(strokeValue, strokePath)
      expectKeys(stroke, strokePath, ['widthPt', 'color', 'dash', 'cap', 'join'])
      expectPositiveNumber(stroke.widthPt, `${strokePath}.widthPt`)
      checkPaintColor(stroke.color, `${strokePath}.color`)
      optional(stroke, 'dash', strokePath, (dash, dashPath) => expectOneOf(dash, dashPath, STROKE_DASHES))
      optional(stroke, 'cap', strokePath, (cap, capPath) => expectOneOf(cap, capPath, STROKE_CAPS))
      optional(stroke, 'join', strokePath, (join, joinPath) => expectOneOf(join, joinPath, STROKE_JOINS))
   })
   optional(frame, 'radius', path, checkNonNegativeLength)
   optional(frame, 'fill', path, checkFill)
   optional(frame, 'inset', path, checkNonNegativeLength)
}

/** Two or more stops, each at a position from 0 to 1 and none before the one ahead of it; an angle on a linear or a
 *  conic gradient only. */
function checkGradient(gradient: JsonObject, path: string): void {
   expectKeys(gradient, path, ['kind', 'type', 'stops', 'angle'])
   const type = expectOneOf(gradient.type, `${path}.type`, GRADIENT_TYPES)
   const stops = expectArray(gradient.stops, `${path}.stops`)
   if (stops.length < 2) fail(`${path}.stops`, 'expected two or more stops')
   let previous = 0
   stops.forEach((stopValue, index) => {
      const stopPath = `${path}.stops[${index}]`
      const stop = expectObject(stopValue, stopPath)
      expectKeys(stop, stopPath, ['color', 'at'])
      checkPaintColor(stop.color, `${stopPath}.color`)
      const at = expectNumber(stop.at, `${stopPath}.at`)
      if (at < previous || at > 1) fail(`${stopPath}.at`, 'expected a position from 0 to 1, sorted')
      previous = at
   })
   optional(gradient, 'angle', path, (angle, anglePath) => {
      if (type === 'radial') fail(anglePath, 'a radial gradient has no angle')
      expectNumber(angle, anglePath)
   })
}

/** A frame's fill: a color, or a gradient or a tiling, which only a shape item takes (checked with the item). */
function checkFill(value: unknown, path: string): void {
   if (value === null || typeof value !== 'object') {
      checkPaintColor(value, path)
      return
   }
   const paint = value as JsonObject
   if (expectOneOf(paint.kind, `${path}.kind`, PAINT_KINDS) === 'gradient') {
      checkGradient(paint, path)
      return
   }
   expectKeys(paint, path, ['kind', 'preset', 'color', 'spacing'])
   expectOneOf(paint.preset, `${path}.preset`, TILING_NAMES)
   checkPaintColor(paint.color, `${path}.color`)
   checkPositiveLength(paint.spacing, `${path}.spacing`)
}

function checkCount(value: unknown, path: string, minimum: number, maximum: number): void {
   if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) fail(path, `expected a whole number from ${minimum} to ${maximum}`)
}

function checkPlacedShape(value: unknown, path: string): void {
   const shape = expectObject(value, path)
   switch (expectOneOf(shape.kind, `${path}.kind`, SHAPE_KINDS)) {
      case 'polygon':
         expectKeys(shape, path, ['kind', 'sides'])
         checkCount(shape.sides, `${path}.sides`, POLYGON_SIDES_MIN, POLYGON_SIDES_MAX)
         return
      case 'star': {
         expectKeys(shape, path, ['kind', 'points', 'innerRatio'])
         checkCount(shape.points, `${path}.points`, STAR_POINTS_MIN, STAR_POINTS_MAX)
         const ratio = expectNumber(shape.innerRatio, `${path}.innerRatio`)
         if (ratio <= 0 || ratio >= 1) fail(`${path}.innerRatio`, 'expected a ratio between 0 and 1')
         return
      }
      case 'path': {
         expectKeys(shape, path, ['kind', 'closed', 'nodes'])
         if (typeof shape.closed !== 'boolean') fail(`${path}.closed`, 'expected a boolean')
         const nodes = expectArray(shape.nodes, `${path}.nodes`)
         if (nodes.length < PATH_NODES_MIN) fail(`${path}.nodes`, 'expected two or more nodes')
         nodes.forEach((node, index) => checkPathNode(node, `${path}.nodes[${index}]`))
         return
      }
      default:
         expectKeys(shape, path, ['kind'])
   }
}

/** A path coordinate on the stored grid; a point's, unlike a handle's, from 0 to 1. */
function checkPathCoordinate(value: unknown, path: string, isPoint: boolean): void {
   const coordinate = expectNumber(value, path)
   if (isPoint && (coordinate < 0 || coordinate > 1)) fail(path, 'expected a point from 0 to 1')
   const steps = coordinate / PATH_GRID
   if (Math.abs(steps - Math.round(steps)) > 1e-6) fail(path, 'expected a coordinate on a grid of 0.0001')
}

function checkPathNode(value: unknown, path: string): void {
   const node = expectObject(value, path)
   expectKeys(node, path, ['x', 'y', 'in', 'out', 'smooth'])
   checkPathCoordinate(node.x, `${path}.x`, true)
   checkPathCoordinate(node.y, `${path}.y`, true)
   for (const side of ['in', 'out']) {
      optional(node, side, path, (handleValue, handlePath) => {
         const handle = expectObject(handleValue, handlePath)
         expectKeys(handle, handlePath, ['x', 'y'])
         checkPathCoordinate(handle.x, `${handlePath}.x`, false)
         checkPathCoordinate(handle.y, `${handlePath}.y`, false)
      })
   }
   optional(node, 'smooth', path, expectTrue)
}

function checkOpacity(value: unknown, path: string): void {
   const opacity = expectNumber(value, path)
   if (opacity <= 0 || opacity >= 1) fail(path, 'expected an opacity between 0 and 1')
}

/** A shape item draws its frame: it holds no body and nothing that sets a body in its frame, and it has a size, a
 *  line a width alone, a path flat along an axis a zero size there. Runs once the shape and the frame are checked. */
function checkShapeItem(node: JsonObject, path: string): void {
   if (expectArray(node.body, `${path}.body`).length > 0) fail(`${path}.body`, 'a shape item holds no body')
   for (const key of ['clip', 'contentAlign']) {
      if (key in node) fail(`${path}.${key}`, 'a shape item has no content to clip or align')
   }
   if (node.frame !== undefined && 'inset' in (node.frame as JsonObject)) fail(`${path}.frame.inset`, 'a shape item has no content to pad')
   if (!('width' in node)) fail(`${path}.width`, 'a shape item has a width')
   const isLine = (node.shape as JsonObject).kind === 'line'
   if (isLine && 'height' in node) fail(`${path}.height`, 'a line has no height')
   if (!isLine && !('height' in node)) fail(`${path}.height`, 'a shape item has a height')
}

function checkContentAlign(value: unknown, path: string): void {
   const align = expectObject(value, path)
   expectKeys(align, path, ['horizontal', 'vertical'])
   expectOneOf(align.horizontal, `${path}.horizontal`, ALIGNS)
   expectOneOf(align.vertical, `${path}.vertical`, CONTENT_VERTICALS)
}

function checkTrackSize(value: unknown, path: string): void {
   const track = expectObject(value, path)
   const kind = expectOneOf(track.kind, `${path}.kind`, new Set(['auto', 'fr', 'percent', 'length']))
   if (kind === 'auto') {
      expectKeys(track, path, ['kind'])
   } else if (kind === 'length') {
      expectKeys(track, path, ['kind', 'length'])
      checkLength(track.length, `${path}.length`)
   } else {
      expectKeys(track, path, ['kind', 'value'])
      expectNumber(track.value, `${path}.value`)
   }
}

function expectDataPath(value: unknown, path: string): string {
   if (typeof value !== 'string' || !isDataPath(value)) fail(path, 'expected a data path')
   return value
}

function checkRepeatPath(value: unknown, path: string): void {
   if (!isRootRepeatPath(expectDataPath(value, path))) fail(path, 'a repeat reads an array from the root of the data')
}

/** A `from` map: at least one of `keys`, each a data path. Whether the path names a field of the right type is read,
 *  not refused (propertyBindings.ts): a retyped field leaves its bindings flagged. */
function checkFrom(value: unknown, path: string, keys: readonly string[]): JsonObject {
   const from = expectObject(value, path)
   expectKeys(from, path, keys)
   if (Object.keys(from).length === 0) fail(path, 'expected at least one property read from the data')
   for (const key of Object.keys(from)) expectDataPath(from[key], `${path}.${key}`)
   return from
}

// #########
// # RULES #
// #########

function checkLiteral(value: unknown, path: string, operator: ComparisonOperator): void {
   const isNumber = typeof value === 'number' && Number.isFinite(value)
   if (isDateOperator(operator)) {
      if (typeof value !== 'string' || !isIsoDate(value)) fail(path, 'expected an ISO calendar date')
   } else if (isOrderOperator(operator)) {
      if (!isNumber) fail(path, 'expected a finite number')
   } else if (operator === 'equals' || operator === 'notEquals') {
      if (typeof value !== 'string' && !isNumber) fail(path, 'expected a string or a finite number')
   } else if (typeof value !== 'string' && typeof value !== 'boolean' && !isNumber) {
      fail(path, 'expected a string, a finite number or a boolean')
   }
}

function checkComparison(value: unknown, path: string): void {
   const comparison = expectObject(value, path)
   expectKeys(comparison, path, ['path', 'operator', 'operand'])
   expectDataPath(comparison.path, `${path}.path`)
   const operator = expectOneOf(comparison.operator, `${path}.operator`, OPERATORS) as ComparisonOperator
   const kind = operandKind(operator)
   const operandPath = `${path}.operand`
   if (kind === 'none') {
      if ('operand' in comparison) fail(operandPath, 'this operator takes no operand')
      return
   }
   const operand = expectObject(comparison.operand, operandPath)
   if (kind === 'list') {
      expectKeys(operand, operandPath, ['values'])
      const values = expectArray(operand.values, `${operandPath}.values`)
      if (values.length === 0) fail(`${operandPath}.values`, 'expected at least one value')
      values.forEach((entry, index) => expectString(entry, `${operandPath}.values[${index}]`))
      return
   }
   expectKeys(operand, operandPath, ['value', 'field'])
   if (('field' in operand) === ('value' in operand)) fail(operandPath, 'expected a value or a field')
   if ('field' in operand) expectDataPath(operand.field, `${operandPath}.field`)
   else checkLiteral(operand.value, `${operandPath}.value`, operator)
}

function checkCondition(value: unknown, path: string): void {
   const condition = expectObject(value, path)
   expectKeys(condition, path, ['join', 'terms'])
   expectOneOf(condition.join, `${path}.join`, JOINS)
   const terms = expectArray(condition.terms, `${path}.terms`)
   if (terms.length === 0) fail(`${path}.terms`, 'expected at least one term')
   terms.forEach((entry, index) => {
      const termPath = `${path}.terms[${index}]`
      const term = expectObject(entry, termPath)
      if (!('comparisons' in term)) {
         checkComparison(term, termPath)
         return
      }
      expectKeys(term, termPath, ['join', 'comparisons'])
      expectOneOf(term.join, `${termPath}.join`, JOINS)
      const comparisons = expectArray(term.comparisons, `${termPath}.comparisons`)
      if (comparisons.length === 0) fail(`${termPath}.comparisons`, 'expected at least one comparison')
      comparisons.forEach((comparison, comparisonIndex) => checkComparison(comparison, `${termPath}.comparisons[${comparisonIndex}]`))
   })
}

function checkEffects(value: unknown, path: string): void {
   const effects = expectObject(value, path)
   expectKeys(effects, path, [...EFFECT_FLAGS, ...EFFECT_COLORS])
   if (Object.keys(effects).length === 0) fail(path, 'expected at least one effect')
   for (const flag of EFFECT_FLAGS) optional(effects, flag, path, expectTrue)
   for (const color of EFFECT_COLORS) optional(effects, color, path, (colorValue, colorPath) => {
      if (typeof colorValue !== 'string' || !COLOR_PATTERN.test(colorValue)) fail(colorPath, 'expected a #rrggbb color')
   })
}

function checkRuleName(value: unknown, path: string): void {
   if (expectString(value, path).trim() === '') fail(path, 'expected a non-empty name')
}

function checkVisibility(value: unknown, path: string): void {
   const visibility = expectObject(value, path)
   expectKeys(visibility, path, ['name', 'mode', 'condition'])
   optional(visibility, 'name', path, checkRuleName)
   expectOneOf(visibility.mode, `${path}.mode`, VISIBILITY_MODES)
   checkCondition(visibility.condition, `${path}.condition`)
}

function checkTargetRules(value: unknown, path: string): void {
   const rules = expectObject(value, path)
   expectKeys(rules, path, ['visibility', 'styles'])
   if (!('visibility' in rules) && !('styles' in rules)) fail(path, 'expected a visibility or style rules')
   optional(rules, 'visibility', path, checkVisibility)
   optional(rules, 'styles', path, (stylesValue, stylesPath) => {
      const styles = expectArray(stylesValue, stylesPath)
      if (styles.length === 0) fail(stylesPath, 'expected at least one style rule')
      styles.forEach((entry, index) => {
         const rulePath = `${stylesPath}[${index}]`
         const rule = expectObject(entry, rulePath)
         expectKeys(rule, rulePath, ['name', 'condition', 'effects'])
         optional(rule, 'name', rulePath, checkRuleName)
         checkCondition(rule.condition, `${rulePath}.condition`)
         checkEffects(rule.effects, `${rulePath}.effects`)
      })
   })
}

function expectIndex(value: unknown, path: string): number {
   if (!Number.isInteger(value) || (value as number) < 0) fail(path, 'expected an index')
   return value as number
}

function checkCellRules(value: unknown, path: string): void {
   let previousRow = -1
   let previousColumn = -1
   expectArray(value, path).forEach((entry, index) => {
      const cellPath = `${path}[${index}]`
      const cell = expectObject(entry, cellPath)
      expectKeys(cell, cellPath, ['row', 'column', 'rules'])
      const row = expectIndex(cell.row, `${cellPath}.row`)
      const column = expectIndex(cell.column, `${cellPath}.column`)
      if (row < previousRow || (row === previousRow && column <= previousColumn)) fail(cellPath, 'cell rules are sorted by row then column, one entry per cell')
      previousRow = row
      previousColumn = column
      checkTargetRules(cell.rules, `${cellPath}.rules`)
   })
}

function checkRanges(value: unknown, path: string): void {
   const ids = new Set<string>()
   const ranges = expectArray(value, path)
   if (ranges.length === 0) fail(path, 'expected at least one text range')
   ranges.forEach((entry, index) => {
      const rangePath = `${path}[${index}]`
      const range = expectObject(entry, rangePath)
      expectKeys(range, rangePath, ['id', 'rules'])
      const id = expectId(range.id, `${rangePath}.id`)
      if (ids.has(id)) fail(`${rangePath}.id`, 'an id taken by another text range')
      ids.add(id)
      checkTargetRules(range.rules, `${rangePath}.rules`)
   })
}

// ###############
// # RICH VALUES #
// ###############

function checkInlineContent(value: unknown, path: string, version: PayloadVersion): void {
   expectArray(value, path).forEach((entry, index) => {
      const runPath = `${path}[${index}]`
      const run = expectObject(entry, runPath)
      if (version === 2) expectKeys(run, runPath, RUN_KEYS)
      else for (const key of DATA_RUN_KEYS) if (key in run) fail(`${runPath}.${key}`, 'needs payload version 2')
      expectString(run.text, `${runPath}.text`)
      for (const flag of RUN_FLAGS) optional(run, flag, runPath, (flagValue, flagPath) => {
         if (typeof flagValue !== 'boolean') fail(flagPath, 'expected a boolean')
      })
      for (const field of RUN_STRINGS) optional(run, field, runPath, expectString)
      optional(run, 'field', runPath, expectDataPath)
      if ('field' in run && run.text !== FIELD_CHIP_TEXT) fail(`${runPath}.text`, 'a data field is one object replacement character')
      if ('rules' in run && !('field' in run)) fail(`${runPath}.rules`, 'only a data field carries rules')
      optional(run, 'rules', runPath, checkTargetRules)
      optional(run, 'range', runPath, expectId)
   })
}

function checkListItems(value: unknown, path: string, version: PayloadVersion): void {
   expectArray(value, path).forEach((entry, index) => {
      const itemPath = `${path}[${index}]`
      const item = expectObject(entry, itemPath)
      expectId(item.id, `${itemPath}.id`)
      optional(item, 'richText', itemPath, (richText, richTextPath) => checkInlineContent(richText, richTextPath, version))
      checkListItems(item.children, `${itemPath}.children`, version)
   })
}

function checkTreeKeeps(value: unknown, path: string): void {
   const keeps = expectObject(value, path)
   expectKeys(keeps, path, TREE_KEEPS)
   if (Object.keys(keeps).length === 0) fail(path, 'expected at least one keep')
   for (const key of TREE_KEEPS) optional(keeps, key, path, (flag, flagPath) => {
      if (typeof flag !== 'boolean') fail(flagPath, 'expected a boolean')
   })
}

function checkTreeNumbering(value: unknown, path: string): void {
   const problem = numberingProblem(value)
   if (problem !== null) fail(`${path}${problem.path}`, problem.reason)
}

function checkRowBindings(value: unknown, path: string): void {
   expectArray(value, path).forEach((entry, index) => {
      const bindingPath = `${path}[${index}]`
      const binding = expectObject(entry, bindingPath)
      expectKeys(binding, bindingPath, ['row', 'rowCount', 'repeat', 'rules', 'filter', 'color', 'from', 'nested', 'indent', 'indentColumn', 'numbering', 'keeps'])
      if (!Number.isInteger(binding.row) || (binding.row as number) < 0) fail(`${bindingPath}.row`, 'expected a row index')
      optional(binding, 'rowCount', bindingPath, expectPositiveInteger)
      optional(binding, 'repeat', bindingPath, checkRepeatPath)
      optional(binding, 'rules', bindingPath, checkTargetRules)
      // A filter, a text color or a property read per item on a range that does not repeat is validate's to clear
      // (validate.ts).
      optional(binding, 'filter', bindingPath, checkVisibility)
      optional(binding, 'color', bindingPath, checkStyleColor)
      optional(binding, 'from', bindingPath, (from, fromPath) => checkFrom(from, fromPath, ROW_PROPERTIES))
      // Whether `nested` names the right field under the right array is validate's to repair (validate.ts).
      optional(binding, 'nested', bindingPath, expectDataPath)
      optional(binding, 'indent', bindingPath, checkNonNegativeLength)
      optional(binding, 'indentColumn', bindingPath, expectIndex)
      optional(binding, 'numbering', bindingPath, checkTreeNumbering)
      optional(binding, 'keeps', bindingPath, checkTreeKeeps)
      if (!('repeat' in binding) && !('rules' in binding)) fail(bindingPath, 'a row binding repeats or carries rules')
   })
}

// #########
// # NODES #
// #########

function checkNodeList(value: unknown, path: string, context: NodeContext): void {
   expectArray(value, path).forEach((entry, index) => checkNode(entry, `${path}[${index}]`, context))
}

function checkDivider(value: unknown, path: string): void {
   const divider = expectObject(value, path)
   expectKeys(divider, path, ['form', 'weightPt', 'color', 'dash', 'ornament'])
   if (Object.keys(divider).length === 0) fail(path, 'expected a field')
   optional(divider, 'form', path, (form, formPath) => expectOneOf(form, formPath, DIVIDER_FORMS))
   optional(divider, 'weightPt', path, (weight, weightPath) => {
      const points = expectNumber(weight, weightPath)
      if (points < MIN_DIVIDER_WEIGHT_PT || points > MAX_DIVIDER_WEIGHT_PT) fail(weightPath, 'out of range')
   })
   optional(divider, 'color', path, checkStyleColor)
   optional(divider, 'dash', path, (dash, dashPath) => expectOneOf(dash, dashPath, DIVIDER_DASHES))
   optional(divider, 'ornament', path, (ornament, ornamentPath) => expectOneOf(ornament, ornamentPath, DIVIDER_ORNAMENTS))
}

function checkLeaf(node: JsonObject, path: string, version: PayloadVersion): void {
   for (const key of FORBIDDEN_LEAF_KEYS) if (key in node) fail(`${path}.${key}`, 'not allowed on a leaf')
   if (version === 1) for (const key of DATA_LEAF_KEYS) if (key in node) fail(`${path}.${key}`, 'needs payload version 2')
   const type = expectOneOf(node.type, `${path}.type`, LEAF_TYPES)
   optional(node, 'asset', path, (asset, assetPath) => {
      if (typeof asset !== 'string' || !ASSET_KEY_PATTERN.test(asset)) fail(assetPath, 'expected an asset key')
   })
   const inline = (content: unknown, contentPath: string): void => checkInlineContent(content, contentPath, version)
   optional(node, 'richText', path, inline)
   optional(node, 'align', path, (align, alignPath) => expectOneOf(align, alignPath, LEAF_ALIGNS))
   optional(node, 'spaceAbovePt', path, expectNumber)
   optional(node, 'spaceBelowPt', path, expectNumber)
   if ('color' in node && !JUSTIFIABLE_LEAF_TYPES.has(type as LeafType)) fail(`${path}.color`, 'a text leaf only')
   optional(node, 'color', path, checkStyleColor)
   if ('styleId' in node && type !== 'p') fail(`${path}.styleId`, 'a paragraph only')
   // A style the document does not hold is validate's to clear (validate.ts).
   optional(node, 'styleId', path, expectId)
   if ('divider' in node && type !== 'hr') fail(`${path}.divider`, 'a divider only')
   optional(node, 'divider', path, checkDivider)
   if ('richAttribution' in node && type !== 'quote') fail(`${path}.richAttribution`, 'a quote only')
   optional(node, 'richAttribution', path, inline)
   optional(node, 'caption', path, expectString)
   optional(node, 'items', path, (items, itemsPath) => checkListItems(items, itemsPath, version))
   optional(node, 'richHeaders', path, (headers, headersPath) => {
      expectArray(headers, headersPath).forEach((header, index) => inline(header, `${headersPath}[${index}]`))
   })
   optional(node, 'richRows', path, (rows, rowsPath) => {
      expectArray(rows, rowsPath).forEach((row, rowIndex) => {
         expectArray(row, `${rowsPath}[${rowIndex}]`).forEach((cell, column) => inline(cell, `${rowsPath}[${rowIndex}][${column}]`))
      })
   })
   for (const key of ['rowBindings', 'columnAlign', 'columnWidths', 'headerRepeat', 'headerRow', 'lines', 'lineEdges', 'cellRules']) if (key in node && type !== 'table') fail(`${path}.${key}`, 'a table only')
   optional(node, 'headerRepeat', path, (value, valuePath) => { if (value !== false) fail(valuePath, 'expected false') })
   optional(node, 'headerRow', path, (value, valuePath) => { if (value !== false) fail(valuePath, 'expected false') })
   optional(node, 'lines', path, (value, valuePath) => expectOneOf(value, valuePath, TABLE_LINES))
   if ('lineEdges' in node && node.lines !== 'custom') fail(`${path}.lineEdges`, 'only custom lines list their edges')
   optional(node, 'lineEdges', path, checkLineEdges)
   optional(node, 'rowBindings', path, checkRowBindings)
   optional(node, 'columnAlign', path, (align, alignPath) => {
      expectArray(align, alignPath).forEach((entry, index) => expectOneOf(entry, `${alignPath}[${index}]`, ALIGNS))
   })
   optional(node, 'columnWidths', path, (widths, widthsPath) => checkColumnWidths(widths, widthsPath, node))
   optional(node, 'cellRules', path, checkCellRules)
   optional(node, 'ranges', path, checkRanges)
   if ('fit' in node && type !== 'image') fail(`${path}.fit`, 'an image only')
   optional(node, 'fit', path, (value, valuePath) => expectOneOf(value, valuePath, IMAGE_FITS))
   if ('slot' in node && !SLOT_LEAF_TYPES.has(type as LeafType)) fail(`${path}.slot`, 'a text leaf only')
   optional(node, 'slot', path, (slot, slotPath) => checkSlot(slot, slotPath, type))
   optional(node, 'from', path, (value, fromPath) => {
      const from = checkFrom(value, fromPath, LEAF_PROPERTIES)
      for (const property of LEAF_PROPERTIES) {
         if (property in from && !leafTakesProperty(type as LeafType, property)) fail(`${fromPath}.${property}`, 'not a property of this block')
      }
   })
}

const TITLE_KEYS = ['kind', 'id', 'text', 'color', 'align', 'blockWidth', 'spaceAbovePt', 'spaceBelowPt', 'keepWithNext', 'keepTogether']

/** What a title sets of its look and layout. */
function checkTitleLook(node: JsonObject, path: string): void {
   optional(node, 'color', path, checkStyleColor)
   optional(node, 'align', path, (align, alignPath) => expectOneOf(align, alignPath, LEAF_ALIGNS))
   optional(node, 'blockWidth', path, expectPositiveNumber)
   optional(node, 'spaceAbovePt', path, expectNumber)
   optional(node, 'spaceBelowPt', path, expectNumber)
   for (const key of ['keepWithNext', 'keepTogether']) {
      optional(node, key, path, (flag, flagPath) => { if (flag !== true) fail(flagPath, 'expected true') })
   }
}

function checkSlot(value: unknown, path: string, type: string): void {
   const slot = expectObject(value, path)
   expectKeys(slot, path, ['label', 'placeholder', 'sourcePlaceholder', 'overflow'])
   expectString(slot.label, `${path}.label`)
   expectString(slot.placeholder, `${path}.placeholder`)
   if ('sourcePlaceholder' in slot && type !== 'quote') fail(`${path}.sourcePlaceholder`, 'a quote only')
   optional(slot, 'sourcePlaceholder', path, expectString)
   optional(slot, 'overflow', path, (overflow, overflowPath) => expectOneOf(overflow, overflowPath, OVERFLOWS))
}

/** A custom edge list: at least one edge, one per position. Whether each position lies on the table is repaired,
 *  not refused (validate.ts). */
function checkLineEdges(value: unknown, path: string): void {
   const edges = expectArray(value, path)
   if (edges.length === 0) fail(path, 'expected at least one edge')
   const positions = new Set<string>()
   edges.forEach((entry, index) => {
      const edgePath = `${path}[${index}]`
      const edge = expectObject(entry, edgePath)
      const axis = expectOneOf(edge.axis, `${edgePath}.axis`, new Set(['horizontal', 'vertical']))
      let position: string
      if (axis === 'horizontal') {
         expectKeys(edge, edgePath, ['axis', 'line', 'column', 'weight', 'color', 'hex'])
         const line = edge.line
         if (!(typeof line === 'string' && NAMED_BOUNDARIES.has(line)) && !(Number.isInteger(line) && (line as number) >= 1)) fail(`${edgePath}.line`, 'expected top, head, between or a row boundary')
         position = `h:${String(line)}:${expectIndex(edge.column, `${edgePath}.column`)}`
      } else {
         expectKeys(edge, edgePath, ['axis', 'boundary', 'row', 'weight', 'color', 'hex'])
         const row = edge.row === 'header' ? 'header' : expectIndex(edge.row, `${edgePath}.row`)
         position = `v:${expectIndex(edge.boundary, `${edgePath}.boundary`)}:${row}`
      }
      expectOneOf(edge.weight, `${edgePath}.weight`, LINE_WEIGHTS)
      const color = expectOneOf(edge.color, `${edgePath}.color`, LINE_COLORS)
      if (color === 'custom') checkColor(edge.hex, `${edgePath}.hex`)
      else if ('hex' in edge) fail(`${edgePath}.hex`, 'only a custom color carries a hex')
      if (positions.has(position)) fail(edgePath, 'expected one edge per position')
      positions.add(position)
   })
}

/** One track per column of the table, which is as wide as its widest row, header included. The header and
 *  the rows are already checked. */
function checkColumnWidths(value: unknown, path: string, table: JsonObject): void {
   const widths = expectArray(value, path)
   widths.forEach((track, index) => checkTrackSize(track, `${path}[${index}]`))
   const headers = (table.richHeaders ?? []) as unknown[]
   const rows = (table.richRows ?? []) as unknown[][]
   if (widths.length !== Math.max(headers.length, ...rows.map(row => row.length))) fail(path, 'expected one track per column')
}

/** A node kind's allowed keys, its rules (and text ranges, for a kind holding rich text) and the data keys it
 *  names added in version 2. */
function nodeKeys(keys: readonly string[], version: PayloadVersion, ranged = false, dataKeys: readonly string[] = []): readonly string[] {
   if (version === 1) return keys
   return [...keys, 'rules', ...(ranged ? ['ranges'] : []), ...dataKeys]
}

function checkItemRepeat(value: unknown, path: string): void {
   const repeat = expectObject(value, path)
   expectKeys(repeat, path, ['array', 'itemRules'])
   checkRepeatPath(repeat.array, `${path}.array`)
   optional(repeat, 'itemRules', path, checkTargetRules)
}

function checkCopiesPerLine(value: unknown, path: string): void {
   if (!Number.isInteger(value) || (value as number) < 2 || (value as number) > 4) fail(path, 'expected 2 to 4 copies per line')
}

function checkNode(value: unknown, path: string, context: NodeContext): void {
   const node = expectObject(value, path)
   expectId(node.id, `${path}.id`)
   const { version } = context
   const nested: NodeContext = { region: context.region, topOfFlow: false, version }
   optional(node, 'rules', path, checkTargetRules)
   switch (node.kind) {
      case 'block':
         checkLeaf(node, path, version)
         return
      case 'grid':
         expectKeys(node, path, nodeKeys(['kind', 'id', 'columns', 'rows', 'columnGap', 'rowGap', 'verticalAlign', 'cells'], version, false, ['repeat', 'splitRows']))
         expectArray(node.columns, `${path}.columns`).forEach((track, index) => checkTrackSize(track, `${path}.columns[${index}]`))
         optional(node, 'rows', path, (rows, rowsPath) => expectArray(rows, rowsPath).forEach((track, index) => checkTrackSize(track, `${rowsPath}[${index}]`)))
         optional(node, 'columnGap', path, checkLength)
         optional(node, 'rowGap', path, checkLength)
         optional(node, 'verticalAlign', path, (align, alignPath) => expectOneOf(align, alignPath, VERTICAL_ALIGNS))
         expectArray(node.cells, `${path}.cells`).forEach((entry, index) => {
            const cellPath = `${path}.cells[${index}]`
            const cell = expectObject(entry, cellPath)
            expectKeys(cell, cellPath, version === 1 ? ['id', 'body', 'colSpan', 'rowSpan', 'fill', 'align', 'verticalAlign'] : ['id', 'body', 'colSpan', 'rowSpan', 'fill', 'align', 'verticalAlign', 'from'])
            expectId(cell.id, `${cellPath}.id`)
            checkNodeList(cell.body, `${cellPath}.body`, nested)
            optional(cell, 'colSpan', cellPath, expectPositiveInteger)
            optional(cell, 'rowSpan', cellPath, expectPositiveInteger)
            optional(cell, 'fill', cellPath, expectString)
            optional(cell, 'align', cellPath, (align, alignPath) => expectOneOf(align, alignPath, ALIGNS))
            optional(cell, 'verticalAlign', cellPath, (align, alignPath) => expectOneOf(align, alignPath, CONTENT_VERTICALS))
            optional(cell, 'from', cellPath, (from, fromPath) => checkFrom(from, fromPath, CELL_PROPERTIES))
         })
         optional(node, 'repeat', path, checkItemRepeat)
         optional(node, 'splitRows', path, expectTrue)
         return
      case 'columns':
         expectKeys(node, path, nodeKeys(['kind', 'id', 'count', 'gutter', 'body'], version))
         expectPositiveInteger(node.count, `${path}.count`)
         optional(node, 'gutter', path, checkLength)
         checkNodeList(node.body, `${path}.body`, nested)
         return
      case 'repeat':
         expectKeys(node, path, nodeKeys(['kind', 'id', 'columns', 'gap', 'spaceAbovePt', 'spaceBelowPt', 'body'], version, false, ['array', 'itemRules']))
         optional(node, 'array', path, checkRepeatPath)
         optional(node, 'itemRules', path, checkTargetRules)
         optional(node, 'columns', path, checkCopiesPerLine)
         optional(node, 'gap', path, checkNonNegativeLength)
         optional(node, 'spaceAbovePt', path, expectNumber)
         optional(node, 'spaceBelowPt', path, expectNumber)
         checkNodeList(node.body, `${path}.body`, nested)
         return
      case 'placed': {
         expectKeys(node, path, nodeKeys(['kind', 'id', 'label', 'align', 'dx', 'dy', 'width', 'height', 'clip', 'rotation', 'layer', 'lock', 'frame', 'contentAlign', 'shape', 'opacity', 'body'], version, false, ['from']))
         // A path flat along an axis has no size there.
         const isPathItem = (node.shape as JsonObject | null | undefined)?.kind === 'path'
         optional(node, 'label', path, expectTrimmedName)
         optional(node, 'align', path, (align, alignPath) => expectOneOf(align, alignPath, PLACE_ALIGNS))
         checkLength(node.dx, `${path}.dx`)
         checkLength(node.dy, `${path}.dy`)
         optional(node, 'width', path, isPathItem ? checkNonNegativeLength : checkPositiveLength)
         optional(node, 'height', path, isPathItem ? checkNonNegativeLength : checkPositiveLength)
         optional(node, 'clip', path, expectTrue)
         optional(node, 'rotation', path, expectNumber)
         optional(node, 'layer', path, (layer, layerPath) => expectOneOf(layer, layerPath, LAYERS))
         optional(node, 'lock', path, (lock, lockPath) => expectOneOf(lock, lockPath, LOCKS))
         optional(node, 'frame', path, checkPlacedFrame)
         optional(node, 'contentAlign', path, checkContentAlign)
         optional(node, 'from', path, (from, fromPath) => checkFrom(from, fromPath, PLACED_PROPERTIES))
         optional(node, 'shape', path, checkPlacedShape)
         optional(node, 'opacity', path, checkOpacity)
         if ('shape' in node) checkShapeItem(node, path)
         else if ('opacity' in node) fail(`${path}.opacity`, 'only a shape item has an opacity')
         else if (typeof (node.frame as JsonObject | undefined)?.fill === 'object') fail(`${path}.frame.fill`, 'only a shape item takes a gradient or a tiling')
         checkNodeList(node.body, `${path}.body`, nested)
         return
      }
      case 'break':
         if (!context.topOfFlow) fail(path, 'a page break sits at the top level of the main flow only')
         expectKeys(node, path, ['kind', 'id', 'break', 'master'])
         expectOneOf(node.break, `${path}.break`, BREAK_KINDS)
         optional(node, 'master', path, expectId)
         return
      case 'contents':
         if (!context.topOfFlow) fail(path, 'a table of contents sits at the top level of the main flow only')
         expectKeys(node, path, ['kind', 'id', 'title', 'levels', 'align', 'blockWidth', 'spaceAbovePt', 'spaceBelowPt'])
         optional(node, 'title', path, expectString)
         optional(node, 'levels', path, (levels, levelsPath) => {
            if (levels !== 1 && levels !== 2) fail(levelsPath, 'expected 1 or 2')
         })
         optional(node, 'align', path, (align, alignPath) => expectOneOf(align, alignPath, ALIGNS))
         optional(node, 'blockWidth', path, expectPositiveNumber)
         optional(node, 'spaceAbovePt', path, expectNumber)
         optional(node, 'spaceBelowPt', path, expectNumber)
         return
      case 'raw':
         expectKeys(node, path, nodeKeys(['kind', 'id', 'source'], version))
         expectString(node.source, `${path}.source`)
         return
      case 'pageNumber':
         if (context.region === 'flow') fail(path, 'a page number sits in a page template only')
         expectKeys(node, path, ['kind', 'id', 'style'])
         expectOneOf(node.style, `${path}.style`, NUMBER_STYLES)
         return
      case 'title':
         expectKeys(node, path, nodeKeys(version === 2 ? [...TITLE_KEYS, 'richText'] : TITLE_KEYS, version, true, ['from']))
         optional(node, 'ranges', path, checkRanges)
         checkTitleLook(node, path)
         optional(node, 'from', path, (from, fromPath) => checkFrom(from, fromPath, TITLE_PROPERTIES))
         if ('richText' in node) {
            if ('text' in node) fail(`${path}.richText`, 'a title holds either text or rich text')
            checkInlineContent(node.richText, `${path}.richText`, version)
         } else {
            expectString(node.text, `${path}.text`)
         }
         return
      default:
         fail(`${path}.kind`, 'unknown node kind')
   }
}

// ###########
// # MASTERS #
// ###########

function checkPlacedItems(value: unknown, path: string, version: PayloadVersion): void {
   expectArray(value, path).forEach((entry, index) => {
      const itemPath = `${path}[${index}]`
      const item = expectObject(entry, itemPath)
      if (item.kind !== 'placed') fail(`${itemPath}.kind`, 'master items are placed nodes only')
      if (!('align' in item)) fail(`${itemPath}.align`, 'a page item is aligned on the page')
      checkNode(entry, itemPath, { region: 'items', topOfFlow: false, version })
   })
}

/** The header and footer one scope of a master holds. */
function checkMasterRegions(object: JsonObject, path: string, version: PayloadVersion): void {
   optional(object, 'header', path, (list, listPath) => checkNodeList(list, listPath, { region: 'header', topOfFlow: false, version }))
   optional(object, 'footer', path, (list, listPath) => checkNodeList(list, listPath, { region: 'footer', topOfFlow: false, version }))
}

/** A catalog paper by its id, or a custom paper's width and height in millimetres, each inside the range. */
function checkPaper(value: unknown, path: string): void {
   if (typeof value === 'string') {
      if (!isNamedPaper(value)) fail(path, 'unexpected value')
      return
   }
   const paper = expectObject(value, path)
   expectKeys(paper, path, ['width', 'height'])
   for (const side of ['width', 'height']) {
      if (!isCustomSide(expectNumber(paper[side], `${path}.${side}`))) fail(`${path}.${side}`, 'expected a side from 20 to 5000 mm')
   }
}

/** A template's guides: each `{ id, axis, at }` with an optional category id and `#rrggbb` color, its id unique in
 *  the template, its position in millimetres or points from zero to the largest paper side, or a percent from 0 to
 *  100. A guide past its own paper is kept (it is not drawn); a category the document does not hold is repaired
 *  by validation. An empty list is tolerated, as an emptied header is. */
function checkGuides(value: unknown, path: string): void {
   const ids = new Set<string>()
   expectArray(value, path).forEach((entry, index) => {
      const guidePath = `${path}[${index}]`
      const guide = expectObject(entry, guidePath)
      expectKeys(guide, guidePath, ['id', 'axis', 'at', 'category', 'color'])
      const id = expectId(guide.id, `${guidePath}.id`)
      if (ids.has(id)) fail(`${guidePath}.id`, 'a guide id is used twice in this template')
      ids.add(id)
      expectOneOf(guide.axis, `${guidePath}.axis`, GUIDE_AXES)
      const atPath = `${guidePath}.at`
      const at = expectObject(guide.at, atPath)
      expectKeys(at, atPath, ['unit', 'value'])
      const unit = expectOneOf(at.unit, `${atPath}.unit`, GUIDE_UNITS)
      const amount = expectNumber(at.value, `${atPath}.value`)
      if (amount < 0) fail(`${atPath}.value`, 'expected a length of zero or more')
      if (unit === 'percent' && amount > 100) fail(`${atPath}.value`, 'expected a percent from 0 to 100')
      const millimetres = unit === 'pt' ? amount * 25.4 / 72 : amount
      if (unit !== 'percent' && millimetres > CUSTOM_PAPER_MAX_MM) fail(`${atPath}.value`, 'expected a guide on the largest paper')
      optional(guide, 'category', guidePath, expectId)
      optional(guide, 'color', guidePath, checkColor)
   })
}

function checkMaster(value: unknown, path: string, version: PayloadVersion): void {
   const master = expectObject(value, path)
   expectKeys(master, path, [
      'id', 'name', 'paper', 'landscape', 'margins', 'header', 'footer', 'items', 'first', 'following', 'firstContentTop', 'guides', 'guidesLocked',
   ])
   expectId(master.id, `${path}.id`)
   expectString(master.name, `${path}.name`)
   checkPaper(master.paper, `${path}.paper`)
   optional(master, 'landscape', path, expectTrue)
   if (typeof master.paper === 'object' && 'landscape' in master) fail(`${path}.landscape`, 'a custom paper carries its own shape')
   const margins = expectObject(master.margins, `${path}.margins`)
   expectKeys(margins, `${path}.margins`, ['top', 'right', 'bottom', 'left'])
   for (const side of ['top', 'right', 'bottom', 'left']) expectNumber(margins[side], `${path}.margins.${side}`)
   checkMasterRegions(master, path, version)
   checkPlacedItems(master.items, `${path}.items`, version)
   for (const scope of ['first', 'following']) {
      optional(master, scope, path, (scopeValue, scopePath) => {
         const scoped = expectObject(scopeValue, scopePath)
         expectKeys(scoped, scopePath, ['header', 'footer', 'items'])
         checkMasterRegions(scoped, scopePath, version)
         optional(scoped, 'items', scopePath, (items, itemsPath) => checkPlacedItems(items, itemsPath, version))
      })
   }
   optional(master, 'firstContentTop', path, checkNonNegativeLength)
   optional(master, 'guides', path, checkGuides)
   // A template's own guide lock is read and dropped (withoutTemplateGuideLocks): the lock is a category's.
   optional(master, 'guidesLocked', path, expectTrue)
}

/** A guide category's settings, or Uncategorized's: a color and the hidden and locked flags, each true when set. */
function checkGuideCategoryState(state: JsonObject, path: string): void {
   optional(state, 'color', path, checkColor)
   for (const flag of GUIDE_CATEGORY_FLAGS) optional(state, flag, path, expectTrue)
}

/** The document's guide categories: never empty, each with an id and a trimmed name unique in the list (accents and
 *  letter case ignored for the name) and a color. */
function checkGuideCategories(value: unknown, path: string): void {
   const categories = expectArray(value, path)
   if (categories.length === 0) fail(path, 'expected at least one category')
   const ids = new Set<string>()
   const names = new Set<string>()
   categories.forEach((entry, index) => {
      const categoryPath = `${path}[${index}]`
      const category = expectObject(entry, categoryPath)
      expectKeys(category, categoryPath, ['id', 'name', 'color', ...GUIDE_CATEGORY_FLAGS])
      const id = expectId(category.id, `${categoryPath}.id`)
      if (ids.has(id)) fail(`${categoryPath}.id`, 'a category id is used twice')
      ids.add(id)
      expectTrimmedName(category.name, `${categoryPath}.name`)
      const name = foldForSearch(category.name as string)
      if (names.has(name)) fail(`${categoryPath}.name`, 'a category name is used twice')
      names.add(name)
      checkColor(category.color, `${categoryPath}.color`)
      checkGuideCategoryState(category, categoryPath)
   })
}

function checkUncategorizedGuides(value: unknown, path: string): void {
   const state = expectObject(value, path)
   expectKeys(state, path, ['color', ...GUIDE_CATEGORY_FLAGS])
   if (Object.keys(state).length === 0) fail(path, 'expected at least one setting')
   checkGuideCategoryState(state, path)
}

/** The document without the guide lock a template may carry. */
function withoutTemplateGuideLocks(document: TypstDocument): TypstDocument {
   if (!document.masters.some(master => 'guidesLocked' in master)) return document
   return {
      ...document,
      masters: document.masters.map(master => {
         if (!('guidesLocked' in master)) return master
         const { guidesLocked: _dropped, ...rest } = master as PageMaster & { guidesLocked?: true }
         return rest
      }),
   }
}

// ############
// # DOCUMENT #
// ############

function checkStyleColor(value: unknown, path: string): void {
   if (value !== 'accent') checkColor(value, path)
}

function expectSpace(value: unknown, path: string): void {
   if (expectNumber(value, path) < 0) fail(path, 'expected zero or more')
}

function checkBodyLook(value: unknown, path: string): void {
   const text = expectObject(value, path)
   expectKeys(text, path, ['font', 'sizePt', 'color', 'lang', 'lineSpacing', 'paragraphSpacingPt', 'justify', 'hyphenate'])
   optional(text, 'font', path, (font, fontPath) => expectOneOf(font, fontPath, STYLE_FONTS))
   optional(text, 'sizePt', path, expectPositiveNumber)
   optional(text, 'color', path, checkStyleColor)
   optional(text, 'lang', path, expectString)
   optional(text, 'lineSpacing', path, (multiple, multiplePath) => {
      if (expectNumber(multiple, multiplePath) < MIN_LINE_SPACING) fail(multiplePath, `expected ${MIN_LINE_SPACING} or more`)
   })
   optional(text, 'paragraphSpacingPt', path, expectSpace)
   optional(text, 'justify', path, expectBoolean)
   optional(text, 'hyphenate', path, expectBoolean)
}

/** One named style's look. A field the document's base prints nothing of is refused, and so is a look setting nothing. */
function checkNamedLook(value: unknown, path: string, styleId: NamedStyleId, base: TypstStyles['base']): void {
   const look = expectObject(value, path)
   expectKeys(look, path, namedStyleFields(styleId, base))
   if (Object.keys(look).length === 0) fail(path, 'expected at least one field')
   checkTextLook(look, path)
   optional(look, 'lineBelow', path, expectBoolean)
   for (const key of ['sideBar', 'capitals']) {
      optional(look, key, path, (flag, flagPath) => { if (flag !== false) fail(flagPath, 'expected false') })
   }
}

/** The fields of a look every style has. */
function checkTextLook(look: JsonObject, path: string): void {
   optional(look, 'font', path, (font, fontPath) => expectOneOf(font, fontPath, STYLE_FONTS))
   optional(look, 'sizePt', path, expectPositiveNumber)
   optional(look, 'weight', path, (weight, weightPath) => expectOneOf(weight, weightPath, STYLE_WEIGHTS))
   optional(look, 'italic', path, expectBoolean)
   optional(look, 'color', path, checkStyleColor)
   optional(look, 'spaceAbovePt', path, expectSpace)
   optional(look, 'spaceBelowPt', path, expectSpace)
}

/** The author's paragraph styles: never empty, each with an id and a trimmed name unique in the list (accents and
 *  letter case ignored for the name) and a look, which can set nothing yet. */
function checkCustomStyles(value: unknown, path: string): void {
   const styles = expectArray(value, path)
   if (styles.length === 0) fail(path, 'expected at least one style')
   if (styles.length > MAX_CUSTOM_STYLES) fail(path, `expected at most ${MAX_CUSTOM_STYLES} styles`)
   const ids = new Set<string>()
   const names = new Set<string>()
   styles.forEach((entry, index) => {
      const stylePath = `${path}[${index}]`
      const style = expectObject(entry, stylePath)
      expectKeys(style, stylePath, ['id', 'name', 'look'])
      const id = expectId(style.id, `${stylePath}.id`)
      if (ids.has(id)) fail(`${stylePath}.id`, 'a style id is used twice')
      ids.add(id)
      expectTrimmedName(style.name, `${stylePath}.name`)
      const name = style.name as string
      if (name.length > MAX_STYLE_NAME_LENGTH) fail(`${stylePath}.name`, `expected at most ${MAX_STYLE_NAME_LENGTH} characters`)
      if (names.has(foldForSearch(name))) fail(`${stylePath}.name`, 'a style name is used twice')
      names.add(foldForSearch(name))
      const look = expectObject(style.look, `${stylePath}.look`)
      expectKeys(look, `${stylePath}.look`, TEXT_LOOK_FIELDS)
      checkTextLook(look, `${stylePath}.look`)
   })
}

function checkStyles(value: unknown, path: string, version: PayloadVersion): void {
   const styles = expectObject(value, path)
   expectKeys(styles, path, version === 2 ? ['base', 'accent', 'from', 'text', 'named', 'custom', 'headingNumbering', 'captionNumbers'] : ['base', 'accent', 'text', 'named', 'custom', 'headingNumbering', 'captionNumbers'])
   const base = expectOneOf(styles.base, `${path}.base`, STYLE_BASES) as TypstStyles['base']
   optional(styles, 'accent', path, checkColor)
   optional(styles, 'from', path, (from, fromPath) => checkFrom(from, fromPath, STYLES_PROPERTIES))
   optional(styles, 'text', path, checkBodyLook)
   optional(styles, 'named', path, (namedValue, namedPath) => {
      const named = expectObject(namedValue, namedPath)
      expectKeys(named, namedPath, NAMED_STYLE_IDS)
      if (Object.keys(named).length === 0) fail(namedPath, 'expected at least one style')
      for (const styleId of NAMED_STYLE_IDS) optional(named, styleId, namedPath, (look, lookPath) => checkNamedLook(look, lookPath, styleId, base))
   })
   optional(styles, 'custom', path, checkCustomStyles)
   optional(styles, 'headingNumbering', path, (numbering, numberingPath) => expectOneOf(numbering, numberingPath, NUMBERINGS))
   optional(styles, 'captionNumbers', path, (numbers, numbersPath) => { if (numbers !== false) fail(numbersPath, 'expected false') })
}

function checkAssets(value: unknown, path: string): void {
   const assets = expectObject(value, path)
   for (const [key, entry] of Object.entries(assets)) {
      const assetPath = `${path}.${key}`
      if (!ASSET_KEY_PATTERN.test(key)) fail(assetPath, 'expected an asset key')
      const asset = expectObject(entry, assetPath)
      expectKeys(asset, assetPath, ['src', 'widthPx', 'heightPx'])
      if (expectString(asset.src, `${assetPath}.src`) === '') fail(`${assetPath}.src`, 'expected image bytes')
      optional(asset, 'widthPx', assetPath, expectPositiveNumber)
      optional(asset, 'heightPx', assetPath, expectPositiveNumber)
   }
}

// #########
// # PRESS #
// #########

function checkField(value: unknown, path: string): void {
   const field = expectObject(value, path)
   expectKeys(field, path, ['key', 'type', 'itemType', 'label', 'format', 'required', 'digits', 'currency', 'note', 'recursive', 'schemaFieldId', 'fields'])
   if (typeof field.key !== 'string' || !isDataKey(field.key)) fail(`${path}.key`, 'expected a data key')
   const type = expectOneOf(field.type, `${path}.type`, FIELD_TYPES) as DataFieldType
   if (type === 'array') expectOneOf(field.itemType, `${path}.itemType`, ITEM_TYPES)
   else if ('itemType' in field) fail(`${path}.itemType`, 'only an array declares an item type')
   optional(field, 'label', path, expectString)
   optional(field, 'format', path, (format, formatPath) => expectOneOf(format, formatPath, FIELD_FORMATS))
   optional(field, 'required', path, (required, requiredPath) => {
      if (typeof required !== 'boolean') fail(requiredPath, 'expected a boolean')
   })
   optional(field, 'digits', path, (digits, digitsPath) => {
      if (!Number.isInteger(digits) || (digits as number) < 0) fail(digitsPath, 'expected a count of decimals')
   })
   optional(field, 'currency', path, expectString)
   optional(field, 'note', path, expectString)
   optional(field, 'recursive', path, (recursive, recursivePath) => {
      if (recursive !== true) fail(recursivePath, 'expected true')
   })
   optional(field, 'schemaFieldId', path, expectId)
   // A recursive field reads its item fields from the enclosing array: it may lack its own (validate.ts repairs
   // a flag where it may not stand).
   const spared = field.recursive === true && !('fields' in field)
   if (holdsFields({ type, itemType: field.itemType as ArrayItemType | undefined })) {
      if (!spared) checkFields(field.fields, `${path}.fields`)
   }
   else if ('fields' in field) fail(`${path}.fields`, 'only an object or an array of objects holds fields')
   if (!isFieldShapeValid(field as unknown as DataField)) fail(path, 'a format, decimals or currency the type does not take')
}

function checkFields(value: unknown, path: string): void {
   const keys = new Set<unknown>()
   expectArray(value, path).forEach((entry, index) => {
      const fieldPath = `${path}[${index}]`
      checkField(entry, fieldPath)
      const key = (entry as JsonObject).key
      if (keys.has(key)) fail(`${fieldPath}.key`, 'a key taken by a sibling')
      keys.add(key)
   })
}

/** The sample images: never an empty list, each path one under `samples/` every system reads and taken once (case
 *  ignored, as on a disk that ignores it), each asset named by its key, an original size given whole or not at all. */
function checkSampleImages(value: unknown, path: string): void {
   const images = expectArray(value, path)
   if (images.length === 0) fail(path, 'expected at least one image')
   const taken = new Set<string>()
   images.forEach((entry, index) => {
      const imagePath = `${path}[${index}]`
      const image = expectObject(entry, imagePath)
      expectKeys(image, imagePath, ['path', 'asset', 'originalWidthPx', 'originalHeightPx'])
      const filePath = expectString(image.path, `${imagePath}.path`)
      if (!isSampleImagePath(filePath)) fail(`${imagePath}.path`, 'expected a path under samples/')
      if (taken.has(filePath.toLowerCase())) fail(`${imagePath}.path`, 'a path taken by another image')
      taken.add(filePath.toLowerCase())
      if (typeof image.asset !== 'string' || !ASSET_KEY_PATTERN.test(image.asset)) fail(`${imagePath}.asset`, 'expected an asset key')
      if (('originalWidthPx' in image) !== ('originalHeightPx' in image)) fail(imagePath, 'expected both sides of the original size')
      optional(image, 'originalWidthPx', imagePath, expectPositiveNumber)
      optional(image, 'originalHeightPx', imagePath, expectPositiveNumber)
   })
}

/** The remembered table layouts: never an empty record or layout, each table named by a data path, each column by a data
 *  key, widths in the range of a drag, pins taken once. Whether a path or a key names a field is read, not
 *  refused: a layout naming a field the document lacks is ignored. */
function checkSampleTables(value: unknown, path: string): void {
   const tables = expectObject(value, path)
   const tablePaths = Object.keys(tables)
   if (tablePaths.length === 0) fail(path, 'expected at least one table')
   for (const tablePath of tablePaths) {
      const layoutPath = `${path}.${tablePath}`
      if (!isDataPath(tablePath)) fail(layoutPath, 'expected a data path')
      const layout = expectObject(tables[tablePath], layoutPath)
      expectKeys(layout, layoutPath, ['widths', 'pinned'])
      if (!('widths' in layout) && !('pinned' in layout)) fail(layoutPath, 'expected a layout')
      optional(layout, 'widths', layoutPath, checkTableColumnWidths)
      optional(layout, 'pinned', layoutPath, checkPinnedColumns)
   }
}

function checkTableColumnWidths(value: unknown, path: string): void {
   const widths = expectObject(value, path)
   const keys = Object.keys(widths)
   if (keys.length === 0) fail(path, 'expected at least one width')
   for (const key of keys) {
      if (!isDataKey(key)) fail(`${path}.${key}`, 'expected a data key')
      const width = expectNumber(widths[key], `${path}.${key}`)
      if (width < COLUMN_WIDTH_MIN || width > COLUMN_WIDTH_MAX) fail(`${path}.${key}`, `expected a width from ${COLUMN_WIDTH_MIN} to ${COLUMN_WIDTH_MAX}`)
   }
}

function checkPinnedColumns(value: unknown, path: string): void {
   const taken = new Set<string>()
   expectArray(value, path).forEach((entry, index) => {
      const pinPath = `${path}[${index}]`
      const key = expectString(entry, pinPath)
      if (!isDataKey(key)) fail(pinPath, 'expected a data key')
      if (taken.has(key)) fail(pinPath, 'a column pinned twice')
      taken.add(key)
   })
}

/** The schema the document follows. Whether its ids are unique and the fields' ids known to it is validate.ts's to
 *  repair. */
function checkSchemaLink(value: unknown, path: string): void {
   const link = expectObject(value, path)
   expectKeys(link, path, ['id', 'name', 'version', 'revision', 'base'])
   expectId(link.id, `${path}.id`)
   expectString(link.name, `${path}.name`)
   if (!Number.isInteger(link.version) || (link.version as number) < 1) fail(`${path}.version`, 'expected a version from 1')
   expectId(link.revision, `${path}.revision`)
   checkFields(link.base, `${path}.base`)
}

function checkPress(value: unknown, path: string): void {
   const press = expectObject(value, path)
   expectKeys(press, path, ['fields', 'samples', 'activeSample', 'images', 'sampleTables', 'schema'])
   checkFields(press.fields, `${path}.fields`)
   expectArray(press.samples, `${path}.samples`).forEach((entry, index) => {
      const samplePath = `${path}.samples[${index}]`
      const sample = expectObject(entry, samplePath)
      expectKeys(sample, samplePath, ['id', 'name', 'json'])
      expectId(sample.id, `${samplePath}.id`)
      expectString(sample.name, `${samplePath}.name`)
      const read = readJsonText(expectString(sample.json, `${samplePath}.json`))
      if (!read.ok && read.reason === 'tooDeep') fail(`${samplePath}.json`, `nested more than ${JSON_MAX_DEPTH} levels deep`)
      if (!read.ok || !isJsonObject(read.value)) fail(`${samplePath}.json`, 'expected the text of a JSON object')
   })
   optional(press, 'activeSample', path, expectId)
   optional(press, 'images', path, checkSampleImages)
   optional(press, 'sampleTables', path, checkSampleTables)
   optional(press, 'schema', path, checkSchemaLink)
}

export type PressParseResult =
   | { status: 'ok'; press: PressLayer }
   | { status: 'malformed'; path: string; reason: string }

/** Reads fields and samples stored outside a document (a schema's file), as strictly as a document's Press is read,
 *  and repairs nothing. */
export function parsePressLayer(raw: unknown): PressParseResult {
   try {
      checkPress(raw, 'press')
      return { status: 'ok', press: raw as PressLayer }
   } catch (error) {
      if (error instanceof MalformedPayloadError) return { status: 'malformed', path: error.path, reason: error.message }
      // Fields nested deeper than the stack can read.
      if (error instanceof RangeError) return { status: 'malformed', path: 'press', reason: 'nested too deeply' }
      throw error
   }
}

// ############
// # DOCUMENT #
// ############

/** A checked title in its in-memory form: a stored plain `text` becomes one run (none when empty). */
function titleFromStored(node: FlowNode): FlowNode {
   if (node.kind !== 'title' || 'richText' in node) return node
   const { text, ...rest } = node as unknown as { text: string } & Omit<TitleNode, 'richText'>
   return { ...rest, richText: text === '' ? [] : [{ text }] }
}

function checkDocument(payload: JsonObject, version: PayloadVersion): void {
   expectKeys(payload, 'typst', version === 2
      ? ['version', 'styles', 'masters', 'flow', 'assets', 'preamble', 'guideCategories', 'uncategorizedGuides', 'density', 'press']
      : ['version', 'styles', 'masters', 'flow', 'assets', 'preamble', 'guideCategories', 'uncategorizedGuides', 'density'])
   checkStyles(payload.styles, 'typst.styles', version)
   const masters = expectArray(payload.masters, 'typst.masters')
   if (masters.length === 0) fail('typst.masters', 'expected at least one master')
   masters.forEach((master, index) => checkMaster(master, `typst.masters[${index}]`, version))
   checkNodeList(payload.flow, 'typst.flow', { region: 'flow', topOfFlow: true, version })
   checkAssets(payload.assets, 'typst.assets')
   optional(payload, 'preamble', 'typst', expectString)
   optional(payload, 'guideCategories', 'typst', checkGuideCategories)
   optional(payload, 'uncategorizedGuides', 'typst', checkUncategorizedGuides)
   optional(payload, 'density', 'typst', (value, path) => expectOneOf(value, path, STORED_DENSITIES))
   if (version === 2) checkPress(payload.press, 'typst.press')
}

/** Reads a stored Typst payload (the parsed JSON value of a file's `typst` key). The document returned
 *  carries no version: the version written is derived again on save. */
export function parseTypstDocument(raw: unknown, options: TypstParseOptions = {}): TypstParseResult {
   try {
      // Older spellings of stored values: removed by deleting storedPayloadUpgrade.ts and its calls in this file.
      const payload = upgradeStoredPayload(expectObject(raw, 'typst'))
      const version = payload.version
      if (typeof version === 'number' && Number.isInteger(version) && version > TYPST_DOCUMENT_VERSION) {
         return { status: 'newer', version }
      }
      if (version !== 1 && version !== 2) fail('typst.version', 'unsupported version')
      checkDocument(payload, version)
      const { version: _written, ...content } = payload
      const document = mapEveryNode(withoutTemplateGuideLocks(content as unknown as TypstDocument), titleFromStored)
      const validated = validateTypstDocument(document, options.newId ?? (() => crypto.randomUUID()))
      return { status: 'ok', document: validated.document, notices: validated.notices }
   } catch (error) {
      if (error instanceof MalformedPayloadError) return { status: 'malformed', path: error.path, reason: error.message }
      throw error
   }
}

// #############
// # CLIPBOARD #
// #############

const NODES_REGIONS: ReadonlySet<string> = new Set(['flow', 'header', 'footer', 'items'])

/** A document around some nodes, to run the node mappers over them. */
function holderOf(nodes: FlowNode[]): TypstDocument {
   return { styles: { base: 'plain' }, masters: [], flow: nodes, assets: {} }
}

function checkNodesSource(value: unknown, path: string): { region: RegionKind; pageItem: boolean } {
   const source = expectObject(value, path)
   expectKeys(source, path, ['kind', 'region', 'pageItem'])
   if (source.kind !== 'typst') fail(`${path}.kind`, 'only Typst nodes can be pasted')
   const region = expectOneOf(source.region, `${path}.region`, NODES_REGIONS) as RegionKind
   if (typeof source.pageItem !== 'boolean') fail(`${path}.pageItem`, 'expected a boolean')
   if (source.pageItem && region !== 'items') fail(`${path}.pageItem`, 'page items sit in the items of a template')
   return { region, pageItem: source.pageItem }
}

function checkNodesMasters(value: unknown, path: string): void {
   const masters = expectObject(value, path)
   for (const [id, name] of Object.entries(masters)) {
      if (id.trim() === '' || id === '__proto__') fail(`${path}.${id}`, 'expected a master id')
      expectString(name, `${path}.${id}`)
   }
}

/**
 * Reads the clipboard's envelope of Typst nodes (the parsed JSON value). Strict as the file reader is: an unknown key,
 * a wrong type or a node a file would refuse refuses the whole payload, never a part of it. A payload from a newer
 * version is reported as such. What a file repairs on open (a table's bindings, lines and text ranges) is repaired
 * here too, node by node; everything that depends on the document the nodes land in is the paste's to check.
 */
export function parseTypstNodes(raw: unknown): TypstNodesParseResult {
   try {
      const envelope = upgradeStoredPayload(expectObject(raw, 'clipboard'))
      if (envelope.format !== TYPST_NODES_FORMAT) fail('clipboard.format', 'not Typst nodes')
      const { version, payloadVersion } = envelope
      if (typeof version === 'number' && Number.isInteger(version) && version > TYPST_NODES_VERSION) return { status: 'newer', version }
      if (version !== TYPST_NODES_VERSION) fail('clipboard.version', 'unsupported version')
      if (typeof payloadVersion === 'number' && Number.isInteger(payloadVersion) && payloadVersion > TYPST_DOCUMENT_VERSION) {
         return { status: 'newer', version: payloadVersion }
      }
      if (payloadVersion !== 1 && payloadVersion !== 2) fail('clipboard.payloadVersion', 'unsupported version')
      expectKeys(envelope, 'clipboard', ['format', 'version', 'payloadVersion', 'source', 'nodes', 'assets', 'fields', 'masters', 'styles'])
      const source = checkNodesSource(envelope.source, 'clipboard.source')
      const nodes = expectArray(envelope.nodes, 'clipboard.nodes')
      if (nodes.length === 0) fail('clipboard.nodes', 'expected at least one node')
      if (source.pageItem) checkPlacedItems(nodes, 'clipboard.nodes', payloadVersion)
      else checkNodeList(nodes, 'clipboard.nodes', { region: source.region, topOfFlow: source.region === 'flow', version: payloadVersion })
      checkAssets(envelope.assets, 'clipboard.assets')
      checkFields(envelope.fields, 'clipboard.fields')
      checkNodesMasters(envelope.masters, 'clipboard.masters')
      optional(envelope, 'styles', 'clipboard', checkCustomStyles)
      const repaired = mapEveryNode(holderOf(nodes as FlowNode[]), node => {
         const read = titleFromStored(node)
         return repairRanges(read.kind === 'block' && read.type === 'table' ? repairTable(read, []) : read, [])
      })
      return {
         status: 'ok',
         payload: {
            source:  { kind: 'typst', ...source },
            nodes:   repaired.flow,
            assets:  envelope.assets as TypstDocument['assets'],
            fields:  withoutSchemaIds(envelope.fields as DataField[]),
            masters: envelope.masters as Record<NodeId, string>,
            styles:  (envelope.styles ?? []) as CustomStyle[],
         },
      }
   } catch (error) {
      if (error instanceof MalformedPayloadError) return { status: 'malformed', path: error.path, reason: error.message }
      // A payload nested deeper than the stack can read.
      if (error instanceof RangeError) return { status: 'malformed', path: 'clipboard', reason: 'nested too deeply' }
      throw error
   }
}
