/*
 * The one reader of a stored Typst payload. It checks the structure strictly and refuses anything malformed
 * instead of guessing (an unknown key, a wrong type, a page break inside a container, a page number outside
 * a header or footer, a leaf still carrying `src` or container fields), naming the path of the first fault.
 * A payload from a newer version is reported as such, so the app can say "made with a newer Documinter"
 * rather than hide the file. What is sound but inconsistent (a duplicate id, a dangling master switch) is
 * repaired by validation afterwards. Leaf fields the block editors own (graphs, diagrams, markup) pass
 * through with their shape unchecked, as the Documint reader does.
 */

// -- Utils Imports --
import { TYPST_DOCUMENT_VERSION } from './types'
import { validateTypstDocument } from './validate'

// -- Type Imports --
import type { NodeId, RegionKind, TypstDocument } from './types'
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

interface NodeContext {
   region:    RegionKind
   topOfFlow: boolean
}

// #############
// # CONSTANTS #
// #############

const ASSET_KEY_PATTERN = /^[0-9a-f]{32}$/

const LEAF_TYPES: ReadonlySet<string> = new Set([
   'p', 'h2', 'h3', 'h4', 'callout', 'code', 'math', 'graph', 'diagram', 'list', 'checklist', 'table', 'image', 'hr',
])
// A leaf never carries these: an image names an asset, and a grid replaces the container.
const FORBIDDEN_LEAF_KEYS = ['src', 'left', 'right', 'ratio', 'paragraphFragment'] as const

const PAPER_SIZES:     ReadonlySet<string> = new Set(['a4', 'a5', 'us-letter', 'auto'])
const STYLE_BASES:     ReadonlySet<string> = new Set(['documint', 'plain'])
const NUMBERINGS:      ReadonlySet<string> = new Set(['none', 'documint-sections'])
const LENGTH_UNITS:    ReadonlySet<string> = new Set(['mm', 'pt', 'em'])
const ALIGNS:          ReadonlySet<string> = new Set(['left', 'center', 'right'])
const PLACE_ALIGNS:    ReadonlySet<string> = new Set([
   'top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right',
])
const LAYERS:          ReadonlySet<string> = new Set(['background', 'foreground'])
const LOCKS:           ReadonlySet<string> = new Set(['locked', 'position'])
const BREAK_KINDS:     ReadonlySet<string> = new Set(['page', 'column'])
const OVERFLOWS:       ReadonlySet<string> = new Set(['shrink', 'clip', 'warn'])
const NUMBER_STYLES:   ReadonlySet<string> = new Set(['plain', 'page', 'slash', 'pageOf', 'dashes'])
const RUN_FLAGS   = ['bold', 'italic', 'underline', 'strikethrough'] as const
const RUN_STRINGS = ['color', 'highlight', 'link'] as const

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

function expectTrue(value: unknown, path: string): void {
   if (value !== true) fail(path, 'expected true')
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

function checkInlineContent(value: unknown, path: string): void {
   expectArray(value, path).forEach((entry, index) => {
      const runPath = `${path}[${index}]`
      const run = expectObject(entry, runPath)
      expectString(run.text, `${runPath}.text`)
      for (const flag of RUN_FLAGS) optional(run, flag, runPath, (flagValue, flagPath) => {
         if (typeof flagValue !== 'boolean') fail(flagPath, 'expected a boolean')
      })
      for (const field of RUN_STRINGS) optional(run, field, runPath, expectString)
   })
}

function checkListItems(value: unknown, path: string): void {
   expectArray(value, path).forEach((entry, index) => {
      const itemPath = `${path}[${index}]`
      const item = expectObject(entry, itemPath)
      expectId(item.id, `${itemPath}.id`)
      optional(item, 'richText', itemPath, checkInlineContent)
      checkListItems(item.children, `${itemPath}.children`)
   })
}

// #########
// # NODES #
// #########

function checkNodeList(value: unknown, path: string, context: NodeContext): void {
   expectArray(value, path).forEach((entry, index) => checkNode(entry, `${path}[${index}]`, context))
}

function checkLeaf(node: JsonObject, path: string): void {
   for (const key of FORBIDDEN_LEAF_KEYS) if (key in node) fail(`${path}.${key}`, 'not allowed on a leaf')
   expectOneOf(node.type, `${path}.type`, LEAF_TYPES)
   optional(node, 'asset', path, (asset, assetPath) => {
      if (typeof asset !== 'string' || !ASSET_KEY_PATTERN.test(asset)) fail(assetPath, 'expected an asset key')
   })
   optional(node, 'richText', path, checkInlineContent)
   optional(node, 'caption', path, expectString)
   optional(node, 'items', path, checkListItems)
   optional(node, 'richHeaders', path, (headers, headersPath) => {
      expectArray(headers, headersPath).forEach((header, index) => checkInlineContent(header, `${headersPath}[${index}]`))
   })
   optional(node, 'richRows', path, (rows, rowsPath) => {
      expectArray(rows, rowsPath).forEach((row, rowIndex) => {
         expectArray(row, `${rowsPath}[${rowIndex}]`).forEach((cell, column) => checkInlineContent(cell, `${rowsPath}[${rowIndex}][${column}]`))
      })
   })
}

function checkNode(value: unknown, path: string, context: NodeContext): void {
   const node = expectObject(value, path)
   expectId(node.id, `${path}.id`)
   const nested: NodeContext = { region: context.region, topOfFlow: false }
   switch (node.kind) {
      case 'block':
         checkLeaf(node, path)
         return
      case 'grid':
         expectKeys(node, path, ['kind', 'id', 'columns', 'rows', 'columnGap', 'rowGap', 'cells'])
         expectArray(node.columns, `${path}.columns`).forEach((track, index) => checkTrackSize(track, `${path}.columns[${index}]`))
         optional(node, 'rows', path, (rows, rowsPath) => expectArray(rows, rowsPath).forEach((track, index) => checkTrackSize(track, `${rowsPath}[${index}]`)))
         optional(node, 'columnGap', path, checkLength)
         optional(node, 'rowGap', path, checkLength)
         expectArray(node.cells, `${path}.cells`).forEach((entry, index) => {
            const cellPath = `${path}.cells[${index}]`
            const cell = expectObject(entry, cellPath)
            expectKeys(cell, cellPath, ['id', 'body', 'colSpan', 'rowSpan', 'fill', 'align'])
            expectId(cell.id, `${cellPath}.id`)
            checkNodeList(cell.body, `${cellPath}.body`, nested)
            optional(cell, 'colSpan', cellPath, expectPositiveInteger)
            optional(cell, 'rowSpan', cellPath, expectPositiveInteger)
            optional(cell, 'fill', cellPath, expectString)
            optional(cell, 'align', cellPath, (align, alignPath) => expectOneOf(align, alignPath, ALIGNS))
         })
         return
      case 'columns':
         expectKeys(node, path, ['kind', 'id', 'count', 'gutter', 'body'])
         expectPositiveInteger(node.count, `${path}.count`)
         optional(node, 'gutter', path, checkLength)
         checkNodeList(node.body, `${path}.body`, nested)
         return
      case 'placed':
         expectKeys(node, path, ['kind', 'id', 'align', 'dx', 'dy', 'width', 'height', 'clip', 'rotation', 'layer', 'lock', 'body'])
         expectOneOf(node.align, `${path}.align`, PLACE_ALIGNS)
         checkLength(node.dx, `${path}.dx`)
         checkLength(node.dy, `${path}.dy`)
         optional(node, 'width', path, checkLength)
         optional(node, 'height', path, checkLength)
         optional(node, 'clip', path, expectTrue)
         optional(node, 'rotation', path, expectNumber)
         optional(node, 'layer', path, (layer, layerPath) => expectOneOf(layer, layerPath, LAYERS))
         optional(node, 'lock', path, (lock, lockPath) => expectOneOf(lock, lockPath, LOCKS))
         checkNodeList(node.body, `${path}.body`, nested)
         return
      case 'break':
         if (!context.topOfFlow) fail(path, 'a page break sits at the top level of the main flow only')
         expectKeys(node, path, ['kind', 'id', 'break', 'master'])
         expectOneOf(node.break, `${path}.break`, BREAK_KINDS)
         optional(node, 'master', path, expectId)
         return
      case 'raw':
         expectKeys(node, path, ['kind', 'id', 'source'])
         expectString(node.source, `${path}.source`)
         return
      case 'slot':
         expectKeys(node, path, ['kind', 'id', 'label', 'placeholder', 'richText', 'lock', 'overflow'])
         expectString(node.label, `${path}.label`)
         expectString(node.placeholder, `${path}.placeholder`)
         checkInlineContent(node.richText, `${path}.richText`)
         optional(node, 'lock', path, (lock, lockPath) => expectOneOf(lock, lockPath, LOCKS))
         optional(node, 'overflow', path, (overflow, overflowPath) => expectOneOf(overflow, overflowPath, OVERFLOWS))
         return
      case 'pageNumber':
         if (context.region !== 'header' && context.region !== 'footer') fail(path, 'a page number sits in a header or footer only')
         expectKeys(node, path, ['kind', 'id', 'style'])
         expectOneOf(node.style, `${path}.style`, NUMBER_STYLES)
         return
      case 'title':
         expectKeys(node, path, ['kind', 'id', 'text'])
         expectString(node.text, `${path}.text`)
         return
      default:
         fail(`${path}.kind`, 'unknown node kind')
   }
}

// ###########
// # MASTERS #
// ###########

function checkPlacedItems(value: unknown, path: string): void {
   expectArray(value, path).forEach((entry, index) => {
      const itemPath = `${path}[${index}]`
      if (expectObject(entry, itemPath).kind !== 'placed') fail(`${itemPath}.kind`, 'master items are placed nodes only')
      checkNode(entry, itemPath, { region: 'items', topOfFlow: false })
   })
}

function checkMasterRegions(object: JsonObject, path: string): void {
   optional(object, 'header', path, (list, listPath) => checkNodeList(list, listPath, { region: 'header', topOfFlow: false }))
   optional(object, 'footer', path, (list, listPath) => checkNodeList(list, listPath, { region: 'footer', topOfFlow: false }))
}

function checkMaster(value: unknown, path: string): void {
   const master = expectObject(value, path)
   expectKeys(master, path, ['id', 'name', 'paper', 'landscape', 'margins', 'header', 'footer', 'items', 'firstPage'])
   expectId(master.id, `${path}.id`)
   expectString(master.name, `${path}.name`)
   expectOneOf(master.paper, `${path}.paper`, PAPER_SIZES)
   optional(master, 'landscape', path, expectTrue)
   const margins = expectObject(master.margins, `${path}.margins`)
   expectKeys(margins, `${path}.margins`, ['top', 'right', 'bottom', 'left'])
   for (const side of ['top', 'right', 'bottom', 'left']) expectNumber(margins[side], `${path}.margins.${side}`)
   checkMasterRegions(master, path)
   checkPlacedItems(master.items, `${path}.items`)
   optional(master, 'firstPage', path, (firstPageValue, firstPagePath) => {
      const firstPage = expectObject(firstPageValue, firstPagePath)
      expectKeys(firstPage, firstPagePath, ['header', 'footer', 'items'])
      checkMasterRegions(firstPage, firstPagePath)
      optional(firstPage, 'items', firstPagePath, checkPlacedItems)
   })
}

// ############
// # DOCUMENT #
// ############

function checkStyles(value: unknown, path: string): void {
   const styles = expectObject(value, path)
   expectKeys(styles, path, ['base', 'text', 'headingNumbering'])
   expectOneOf(styles.base, `${path}.base`, STYLE_BASES)
   optional(styles, 'text', path, (textValue, textPath) => {
      const text = expectObject(textValue, textPath)
      expectKeys(text, textPath, ['font', 'sizePt', 'color', 'lang'])
      optional(text, 'font', textPath, expectString)
      optional(text, 'sizePt', textPath, expectPositiveNumber)
      optional(text, 'color', textPath, expectString)
      optional(text, 'lang', textPath, expectString)
   })
   optional(styles, 'headingNumbering', path, (numbering, numberingPath) => expectOneOf(numbering, numberingPath, NUMBERINGS))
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

function checkDocument(payload: JsonObject): void {
   expectKeys(payload, 'typst', ['version', 'styles', 'masters', 'flow', 'assets', 'preamble'])
   checkStyles(payload.styles, 'typst.styles')
   const masters = expectArray(payload.masters, 'typst.masters')
   if (masters.length === 0) fail('typst.masters', 'expected at least one master')
   masters.forEach((master, index) => checkMaster(master, `typst.masters[${index}]`))
   checkNodeList(payload.flow, 'typst.flow', { region: 'flow', topOfFlow: true })
   checkAssets(payload.assets, 'typst.assets')
   optional(payload, 'preamble', 'typst', expectString)
}

/** Reads a stored Typst payload (the parsed JSON value of a file's `typst` key). */
export function parseTypstDocument(raw: unknown, options: TypstParseOptions = {}): TypstParseResult {
   try {
      const payload = expectObject(raw, 'typst')
      const version = payload.version
      if (typeof version === 'number' && Number.isInteger(version) && version > TYPST_DOCUMENT_VERSION) {
         return { status: 'newer', version }
      }
      if (version !== TYPST_DOCUMENT_VERSION) fail('typst.version', 'unsupported version')
      checkDocument(payload)
      const validated = validateTypstDocument(payload as unknown as TypstDocument, options.newId ?? (() => crypto.randomUUID()))
      return { status: 'ok', document: validated.document, notices: validated.notices }
   } catch (error) {
      if (error instanceof MalformedPayloadError) return { status: 'malformed', path: error.path, reason: error.message }
      throw error
   }
}
