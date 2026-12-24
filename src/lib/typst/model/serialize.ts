/*
 * Writing a Typst payload, and the shape a Typst document takes inside a `.mint` file.
 *
 * A current Typst file carries its payload under `typst` in the place where a Documint file carries
 * `sections`, and it NEVER carries a `sections` key, nor `format` or `presentation` (the page masters own
 * what those described). The missing `sections` is deliberate: an older reader rejects a file without it
 * instead of opening the document empty and autosaving an empty `sections` over the payload. A file with
 * `sections` and kind 'typst' is a pre-release Typst shape, refused like a file with both keys: nothing
 * Typst shipped in that shape, so there is nothing to carry forward.
 *
 * Only assets some node or sample image references are written, sorted by key, so one document always saves to the same
 * bytes and a deleted image's bytes leave the file on the next save. Rules are written in their canonical key
 * order, and so are the properties a node reads from the data; a text range no run names any more is left out.
 * The schema link and the fields' schema ids are written into a file only, never into a copy.
 * The guide categories and Uncategorized's settings are written after the preamble, only when there are some, and
 * never raise the payload version.
 */

// -- Utils Imports --
import { mapInlineContents } from './inlineFields'
import { walkDocument } from './nodeIndex'
import { parseTypstDocument } from './parse'
import { EMPTY_PRESS } from './pressLayer'
import { storedDivider } from '../styles/divider'
import { CELL_PROPERTIES, LEAF_PROPERTIES, nodeBindings, orderedFrom, PLACED_PROPERTIES, ROW_PROPERTIES, TITLE_PROPERTIES } from './propertyFrom'
import { canonicalCellRules, canonicalTargetRules, canonicalTextRange, canonicalVisibility } from './ruleCanonical'
import { referencedRanges } from './ruleSites'
import { tidiedLayout } from './sampleTables'
import { hasTreeKeys } from './treeBinding'
import { storedNumbering } from './treeNumbering'
import { mapEveryNode } from './treeUpdate'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { TypstParseOptions, TypstParseResult } from './parse'
import type {
   AssetHash, DataField, DataPath, DataSample, FlowNode, GuideCategoryState, PressLayer, SampleImage, SampleTableLayout, SchemaLink, TableRowBinding,
   TypstAsset, TypstDocument,
} from './types'

/** How the content of a stored file with kind 'typst' reads. */
export type StoredTypstContent =
   | { form: 'current'; result: TypstParseResult }
   /** The pre-release shape: Documint sections under kind 'typst'. Refused, never opened. */
   | { form: 'legacy'; sections: unknown[] }
   | { form: 'invalid'; reason: string }

/** The assets the document shows: its image leaves' and its sample images', which the samples name whether or not a
 *  node reads them. */
export function referencedAssetKeys(document: TypstDocument): Set<AssetHash> {
   const keys = new Set<AssetHash>()
   walkDocument(document, location => {
      if (location.node.kind === 'block' && location.node.asset !== undefined) keys.add(location.node.asset)
   })
   for (const image of document.press?.images ?? []) keys.add(image.asset)
   return keys
}

function serializeSampleImage(image: SampleImage): SampleImage {
   const written: SampleImage = { path: image.path, asset: image.asset }
   if (image.originalWidthPx !== undefined)  written.originalWidthPx = image.originalWidthPx
   if (image.originalHeightPx !== undefined) written.originalHeightPx = image.originalHeightPx
   return written
}

export interface SerializeFieldOptions {
   /** Writes the schema ids: for a document's file or a schema's, never for a copy. */
   withSchemaIds?: boolean
}

/** A field in its fixed key order, its schema ids left out unless the options ask for them. */
export function serializeField(field: DataField, options: SerializeFieldOptions = {}): DataField {
   const written: DataField = { key: field.key, type: field.type }
   if (field.itemType !== undefined) written.itemType = field.itemType
   if (field.label !== undefined)    written.label = field.label
   if (field.format !== undefined)   written.format = field.format
   if (field.required !== undefined) written.required = field.required
   if (field.digits !== undefined)   written.digits = field.digits
   if (field.currency !== undefined) written.currency = field.currency
   if (field.note !== undefined)     written.note = field.note
   if (field.recursive === true)     written.recursive = true
   if (options.withSchemaIds === true && field.schemaFieldId !== undefined) written.schemaFieldId = field.schemaFieldId
   if (field.fields !== undefined)   written.fields = field.fields.map(child => serializeField(child, options))
   return written
}

function serializeSchemaLink(link: SchemaLink): SchemaLink {
   return {
      id:       link.id,
      name:     link.name,
      version:  link.version,
      revision: link.revision,
      base:     link.base.map(field => serializeField(field, { withSchemaIds: true })),
   }
}

/** Fixed key order everywhere; a sample's JSON is written as the text it is, so its bytes survive. */
function serializePress(press: PressLayer): PressLayer {
   const withSchemaIds = press.schema !== undefined
   const written: PressLayer = {
      fields:  press.fields.map(field => serializeField(field, { withSchemaIds })),
      samples: press.samples.map((sample): DataSample => ({ id: sample.id, name: sample.name, json: sample.json })),
   }
   if (press.activeSample !== undefined) written.activeSample = press.activeSample
   if (press.images !== undefined && press.images.length > 0) written.images = press.images.map(serializeSampleImage)
   const tables = serializeSampleTables(press.sampleTables)
   if (tables !== undefined) written.sampleTables = tables
   if (press.schema !== undefined) written.schema = serializeSchemaLink(press.schema)
   return written
}

/** The table layouts in the order their paths sort, each with `widths` before `pinned` and its widths by key, so one
 *  set of choices always saves to the same bytes. */
function serializeSampleTables(tables: PressLayer['sampleTables']): Record<DataPath, SampleTableLayout> | undefined {
   const written: Record<DataPath, SampleTableLayout> = {}
   for (const path of Object.keys(tables ?? {}).sort()) {
      const layout = tidiedLayout(tables?.[path] ?? {})
      if (layout === null) continue
      const stored: SampleTableLayout = {}
      if (layout.widths !== undefined) stored.widths = Object.fromEntries(Object.entries(layout.widths).sort(([first], [second]) => first < second ? -1 : 1))
      if (layout.pinned !== undefined) stored.pinned = [...layout.pinned]
      written[path] = stored
   }
   return Object.keys(written).length === 0 ? undefined : written
}

/** A title as it is stored: its text as a plain `text` string when no run carries a mark or a chip (the
 *  version 1 form, byte for byte), else its runs. Without data no chip can print, so the title is always
 *  written as a string then, chips left out, and the payload stays version 1. */
function storedTitle(node: FlowNode, hasData: boolean): FlowNode {
   if (node.kind !== 'title') return node
   const { richText, ...rest } = node
   const isPlain = richText.every(run => Object.keys(run).length === 1)
   if (hasData && !isPlain) return node
   const text = richText.filter(run => run.field === undefined).map(run => run.text).join('')
   // The stored shape of a plain title is not the in-memory one; the payload is only ever turned into JSON.
   return { ...rest, text } as unknown as FlowNode
}

function storedRuns(content: InlineContent): InlineContent {
   if (!content.some(run => run.rules !== undefined)) return content
   return content.map(run => (run.rules === undefined ? run : { ...run, rules: canonicalTargetRules(run.rules) }))
}

function storedBinding(binding: TableRowBinding): TableRowBinding {
   let stored = binding.rules === undefined ? binding : { ...binding, rules: canonicalTargetRules(binding.rules) }
   if (stored.filter !== undefined) stored = { ...stored, filter: canonicalVisibility(stored.filter) }
   if (stored.from !== undefined) stored = { ...stored, from: orderedFrom(stored.from, ROW_PROPERTIES) }
   return hasTreeKeys(stored) ? storedTreeBinding(stored) : stored
}

/** A tree range's binding with its keys in their fixed order, so one tree always saves to the same bytes. */
function storedTreeBinding(binding: TableRowBinding): TableRowBinding {
   const { row, rowCount, repeat, rules, filter, color, from, nested, indent, indentColumn, numbering, keeps } = binding
   const stored: TableRowBinding = { row }
   if (rowCount !== undefined) stored.rowCount = rowCount
   if (repeat !== undefined) stored.repeat = repeat
   if (rules !== undefined) stored.rules = rules
   if (filter !== undefined) stored.filter = filter
   if (color !== undefined) stored.color = color
   if (from !== undefined) stored.from = from
   if (nested !== undefined) stored.nested = nested
   if (indent !== undefined) stored.indent = { unit: indent.unit, value: indent.value }
   if (indentColumn !== undefined) stored.indentColumn = indentColumn
   if (numbering !== undefined) stored.numbering = storedNumbering(numbering)
   if (keeps !== undefined) {
      stored.keeps = {}
      if (keeps.withFirstChild !== undefined) stored.keeps.withFirstChild = keeps.withFirstChild
      if (keeps.repeatOpen !== undefined) stored.keeps.repeatOpen = keeps.repeatOpen
   }
   return stored
}

/** A node with its rules in canonical form and its unnamed text ranges left out. */
function storedRules(node: FlowNode): FlowNode {
   if (node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return node
   let next = mapInlineContents(node, storedRuns)
   if (next.kind === 'break' || next.kind === 'contents' || next.kind === 'pageNumber') return next
   if (next.rules !== undefined) next = { ...next, rules: canonicalTargetRules(next.rules) }
   if (next.kind === 'block') {
      if (next.rowBindings !== undefined) next = { ...next, rowBindings: next.rowBindings.map(storedBinding) }
      if (next.cellRules !== undefined) next = { ...next, cellRules: next.cellRules.map(canonicalCellRules) }
      if (next.divider !== undefined) {
         const { divider, ...rest } = next
         const stored = storedDivider(divider)
         next = stored === undefined ? rest : { ...rest, divider: stored }
      }
   }
   if (next.kind === 'repeat' && next.itemRules !== undefined) next = { ...next, itemRules: canonicalTargetRules(next.itemRules) }
   next = storedFrom(next)
   if (next.kind === 'grid' && next.repeat?.itemRules !== undefined) {
      next = { ...next, repeat: { ...next.repeat, itemRules: canonicalTargetRules(next.repeat.itemRules) } }
   }
   if ((next.kind === 'block' || next.kind === 'title') && next.ranges !== undefined) {
      const named = new Set(referencedRanges(next))
      const ranges = next.ranges.filter(range => named.has(range.id)).map(canonicalTextRange)
      const { ranges: _all, ...rest } = next
      next = ranges.length === 0 ? rest : { ...rest, ranges }
   }
   return next
}

/** A node whose `from` maps (a grid's cells' included) list their properties in their fixed order. */
function storedFrom(node: FlowNode): FlowNode {
   if (node.kind === 'block' && node.from !== undefined) return { ...node, from: orderedFrom(node.from, LEAF_PROPERTIES) }
   if (node.kind === 'title' && node.from !== undefined) return { ...node, from: orderedFrom(node.from, TITLE_PROPERTIES) }
   if (node.kind === 'placed' && node.from !== undefined) return { ...node, from: orderedFrom(node.from, PLACED_PROPERTIES) }
   if (node.kind === 'grid' && node.cells.some(cell => cell.from !== undefined)) {
      return { ...node, cells: node.cells.map(cell => (cell.from === undefined ? cell : { ...cell, from: orderedFrom(cell.from, CELL_PROPERTIES) })) }
   }
   return node
}

/** Whether any node carries a chip, rules, text ranges, a repeat over an array or a property read from the data, or the
 *  accent is read from it. */
function usesData(document: TypstDocument): boolean {
   let found = document.styles.from !== undefined
   walkDocument(document, ({ node }) => {
      if (found || node.kind === 'break' || node.kind === 'contents' || node.kind === 'pageNumber') return
      if (node.rules !== undefined || nodeBindings(node).length > 0) found = true
      else if (node.kind === 'repeat' && (node.array !== undefined || node.itemRules !== undefined)) found = true
      else if (node.kind === 'grid' && node.repeat !== undefined) found = true
      else if (node.kind === 'block' && (node.cellRules !== undefined || node.ranges !== undefined || node.rowBindings?.some(binding => binding.rules !== undefined || binding.filter !== undefined))) found = true
      else if (node.kind === 'title' && node.ranges !== undefined) found = true
      else mapInlineContents(node, content => {
         if (content.some(run => run.rules !== undefined || run.range !== undefined || run.field !== undefined)) found = true
         return content
      })
   })
   return found
}

/** The written payload: the document's content under its derived version. */
export type StoredTypstPayload = TypstDocument & { version: 1 | 2 }

/** The payload as it is written: fixed top-level key order, referenced assets only, sorted by key. The
 *  version is 2 when the document has a Press, a chip, rules, a repeat over an array or a property bound to the data,
 *  and 1 otherwise, so a document
 *  without any of them writes exactly what a version 1 build wrote. Rules left after their last field was deleted keep the file on version
 *  2 with an empty Press, so they are never lost on save. The result is plain data, ready for JSON.stringify. */
export function serializeTypstDocument(document: TypstDocument): StoredTypstPayload {
   const referenced = referencedAssetKeys(document)
   const assets: Record<AssetHash, TypstAsset> = {}
   for (const key of Object.keys(document.assets).sort()) {
      if (referenced.has(key)) assets[key] = document.assets[key]
   }
   const hasData = document.press !== undefined || usesData(document)
   const stored = mapEveryNode(document, node => storedTitle(storedRules(node), hasData))
   const payload: StoredTypstPayload = {
      version: hasData ? 2 : 1,
      styles:  document.styles,
      masters: stored.masters,
      flow:    stored.flow,
      assets,
   }
   if (document.preamble !== undefined) payload.preamble = document.preamble
   if (document.guideCategories !== undefined && document.guideCategories.length > 0) {
      payload.guideCategories = document.guideCategories.map(category => ({ id: category.id, name: category.name, color: category.color, ...storedCategoryState(category) }))
   }
   const uncategorized = document.uncategorizedGuides === undefined ? {} : storedCategoryState(document.uncategorizedGuides)
   if (Object.keys(uncategorized).length > 0) payload.uncategorizedGuides = uncategorized
   if (document.density !== undefined) payload.density = document.density
   if (hasData) payload.press = serializePress(document.press ?? EMPTY_PRESS)
   return payload
}

/** Guide category settings in their fixed key order: color, hidden, locked. */
function storedCategoryState(state: GuideCategoryState): GuideCategoryState {
   const stored: GuideCategoryState = {}
   if (state.color !== undefined) stored.color = state.color
   if (state.hidden === true) stored.hidden = true
   if (state.locked === true) stored.locked = true
   return stored
}

/** Nodes in the form a version 2 payload stores them: rules in canonical order, unnamed text ranges left out, a plain
 *  title as its text. Used by the clipboard, whose payload is always version 2. */
export function storedNodeList(nodes: readonly FlowNode[]): FlowNode[] {
   const holder: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: [...nodes], assets: {} }
   return mapEveryNode(holder, node => storedTitle(storedRules(node), true)).flow
}

/** The content fields a Typst document contributes to its `.mint` record, spread where a Documint record
 *  spreads `sections`. */
export function typstMintContent(document: TypstDocument): { typst: StoredTypstPayload } {
   return { typst: serializeTypstDocument(document) }
}

/** Classifies the content of a stored record whose kind is 'typst'. */
export function readStoredTypstContent(record: Readonly<Record<string, unknown>>, options?: TypstParseOptions): StoredTypstContent {
   const hasPayload = 'typst' in record
   const hasSections = 'sections' in record
   if (hasPayload && hasSections) return { form: 'invalid', reason: 'both a Typst payload and sections' }
   if (hasPayload) return { form: 'current', result: parseTypstDocument(record.typst, options) }
   if (Array.isArray(record.sections)) return { form: 'legacy', sections: record.sections }
   return { form: 'invalid', reason: 'no content' }
}
