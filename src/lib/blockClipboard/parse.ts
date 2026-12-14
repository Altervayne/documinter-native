/*
 * The one reader of a clipboard payload of Documint blocks. It checks the structure strictly first (an unknown key, a
 * wrong type, a block type a Documint document does not hold, a container inside a container, a render-only
 * paragraph fragment), naming the path of the first fault, and refuses the whole payload on any of them: never a part
 * of it. Only a sound payload then goes through the shared legacy cleanup (migrateIds), which on its own accepts any
 * shape. Image sources are checked as strings here; whether their bytes are an image is verifyImages' to say.
 */

// -- Utils Imports --
import { ALL_LIST_MARKERS } from '../listMarkers'
import { migrateIds } from '../documentMigration'
import { DOCUMINT_BLOCKS_FORMAT, DOCUMINT_BLOCKS_MAX_CHARS, DOCUMINT_BLOCKS_VERSION } from './payload'
import {
   eachOf, expectArray, expectBoolean, expectId, expectKeys, expectNumber, expectObject, expectOneOf, expectString, expectTrue,
   fail, MalformedBlocksError, optional,
} from './shapeChecks'
import { checkDiagramSpec, checkGraphSpec, checkMarkupOverlay } from './specShapes'

// -- Type Imports --
import type { Block, BlockType, CalloutStyle, CodeLang } from '../../types'
import type { DocumintBlocksParseResult } from './payload'

// #############
// # CONSTANTS #
// #############

/** Every block type a Documint document holds: a level-1 heading is a section there, never a block. */
const DOCUMINT_BLOCK_TYPES: ReadonlySet<string> = new Set(Object.keys({
   p: true, h3: true, h4: true, callout: true, quote: true, code: true, math: true, graph: true, diagram: true,
   list: true, checklist: true, table: true, image: true, container: true, hr: true,
} satisfies Record<Exclude<BlockType, 'h2'>, true>))

const CALLOUT_STYLES: ReadonlySet<string> = new Set(Object.keys({
   info: true, valid: true, warning: true, danger: true,
} satisfies Record<CalloutStyle, true>))

const CODE_LANGS: ReadonlySet<string> = new Set(Object.keys({
   windev: true, js: true, ts: true, python: true, rust: true, c: true, sql: true, bash: true, json: true, yaml: true,
   html: true, xml: true, css: true, markdown: true, plain: true,
} satisfies Record<CodeLang, true>))

const LIST_MARKERS: ReadonlySet<string> = new Set(ALL_LIST_MARKERS)
const MATH_LANGS:   ReadonlySet<string> = new Set(['latex', 'typst'])
const ALIGNS:       ReadonlySet<string> = new Set(['left', 'center', 'right'])

const RUN_FLAGS   = ['bold', 'italic', 'underline', 'strikethrough'] as const
const RUN_STRINGS = ['color', 'highlight', 'link'] as const
const RUN_KEYS    = ['text', ...RUN_FLAGS, ...RUN_STRINGS]

const BLOCK_STRINGS = ['calloutColor', 'code', 'latex', 'typstMath', 'src', 'alt', 'caption'] as const
const BLOCK_NUMBERS = ['mathScale', 'imageHeight', 'blockWidth', 'spaceAbove', 'spaceBelow'] as const
const CONTAINER_KEYS = ['ratio', 'left', 'right'] as const
const IMAGE_KEYS = ['src', 'imageMarkup'] as const
const BLOCK_KEYS = [
   'id', 'type', 'richText', 'richAttribution', 'style', 'lang', 'mathLang', 'graph', 'diagram', 'imageMarkup', 'items',
   'listMarker', 'richHeaders', 'richRows', 'align', 'handle', 'keepTogether', 'keepWithNext',
   ...BLOCK_STRINGS, ...BLOCK_NUMBERS, ...CONTAINER_KEYS,
]

// ###############
// # RICH VALUES #
// ###############

function checkInlineContent(value: unknown, path: string): void {
   eachOf(value, path, (entry, runPath) => {
      const run = expectObject(entry, runPath)
      expectKeys(run, runPath, RUN_KEYS)
      expectString(run.text, `${runPath}.text`)
      for (const flag of RUN_FLAGS) optional(run, flag, runPath, expectBoolean)
      for (const field of RUN_STRINGS) optional(run, field, runPath, expectString)
   })
}

function checkListItems(value: unknown, path: string): void {
   eachOf(value, path, (entry, itemPath) => {
      const item = expectObject(entry, itemPath)
      expectKeys(item, itemPath, ['id', 'richText', 'children', 'checked', 'childMarker'])
      expectId(item.id, `${itemPath}.id`)
      optional(item, 'richText', itemPath, checkInlineContent)
      optional(item, 'checked', itemPath, expectBoolean)
      optional(item, 'childMarker', itemPath, (marker, markerPath) => expectOneOf(marker, markerPath, LIST_MARKERS))
      checkListItems(item.children, `${itemPath}.children`)
   })
}

// ##########
// # BLOCKS #
// ##########

function checkBlock(value: unknown, path: string, inColumn: boolean): void {
   const block = expectObject(value, path)
   if ('paragraphFragment' in block) fail(`${path}.paragraphFragment`, 'a page fragment is never stored')
   expectKeys(block, path, BLOCK_KEYS)
   expectId(block.id, `${path}.id`)
   const type = expectOneOf(block.type, `${path}.type`, DOCUMINT_BLOCK_TYPES)

   optional(block, 'richText', path, checkInlineContent)
   if ('richAttribution' in block && type !== 'quote') fail(`${path}.richAttribution`, 'a quote only')
   optional(block, 'richAttribution', path, checkInlineContent)
   for (const key of IMAGE_KEYS) if (key in block && type !== 'image') fail(`${path}.${key}`, 'an image only')
   for (const key of BLOCK_STRINGS) optional(block, key, path, expectString)
   for (const key of BLOCK_NUMBERS) optional(block, key, path, expectNumber)
   optional(block, 'style', path, (style, stylePath) => expectOneOf(style, stylePath, CALLOUT_STYLES))
   optional(block, 'lang', path, (lang, langPath) => expectOneOf(lang, langPath, CODE_LANGS))
   optional(block, 'mathLang', path, (lang, langPath) => expectOneOf(lang, langPath, MATH_LANGS))
   optional(block, 'align', path, (align, alignPath) => expectOneOf(align, alignPath, ALIGNS))
   optional(block, 'listMarker', path, (marker, markerPath) => expectOneOf(marker, markerPath, LIST_MARKERS))
   optional(block, 'handle', path, expectString)
   optional(block, 'keepTogether', path, expectTrue)
   optional(block, 'keepWithNext', path, expectTrue)
   optional(block, 'graph', path, checkGraphSpec)
   optional(block, 'diagram', path, checkDiagramSpec)
   optional(block, 'imageMarkup', path, checkMarkupOverlay)
   optional(block, 'items', path, checkListItems)
   optional(block, 'richHeaders', path, (headers, headersPath) => eachOf(headers, headersPath, checkInlineContent))
   optional(block, 'richRows', path, (rows, rowsPath) => eachOf(rows, rowsPath, (row, rowPath) => eachOf(row, rowPath, checkInlineContent)))

   if (type !== 'container') {
      for (const key of CONTAINER_KEYS) if (key in block) fail(`${path}.${key}`, 'a container only')
      return
   }
   if (inColumn) fail(`${path}.type`, 'a container never sits in a column')
   optional(block, 'ratio', path, expectNumber)
   for (const side of ['left', 'right'] as const) {
      optional(block, side, path, (column, columnPath) => eachOf(column, columnPath, (inner, innerPath) => checkBlock(inner, innerPath, true)))
   }
}

/** A graph's sparse category colors as the model holds them: JSON writes their holes as null. */
function withHolesRestored(block: Block): Block {
   if (block.type === 'container') {
      return {
         ...block,
         ...(block.left === undefined ? {} : { left: block.left.map(withHolesRestored) }),
         ...(block.right === undefined ? {} : { right: block.right.map(withHolesRestored) }),
      }
   }
   const colors = block.graph?.data.categoryColors
   if (block.graph === undefined || colors === undefined) return block
   const restored = colors.map(color => color ?? undefined)
   return { ...block, graph: { ...block.graph, data: { ...block.graph.data, categoryColors: restored } } }
}

// ##############
// # PUBLIC API #
// ##############

/** Reads the clipboard's envelope of Documint blocks (the parsed JSON value). Strict: any fault refuses the whole
 *  payload. A payload from a newer version is reported as such. */
export function parseBlocksEnvelope(raw: unknown): DocumintBlocksParseResult {
   try {
      const envelope = expectObject(raw, 'clipboard')
      if (envelope.format !== DOCUMINT_BLOCKS_FORMAT) fail('clipboard.format', 'not Documint blocks')
      const { version } = envelope
      if (typeof version === 'number' && Number.isInteger(version) && version > DOCUMINT_BLOCKS_VERSION) return { status: 'newer', version }
      if (version !== DOCUMINT_BLOCKS_VERSION) fail('clipboard.version', 'unsupported version')
      expectKeys(envelope, 'clipboard', ['format', 'version', 'source', 'blocks'])
      const source = expectObject(envelope.source, 'clipboard.source')
      expectKeys(source, 'clipboard.source', ['kind'])
      if (source.kind !== 'documint') fail('clipboard.source.kind', 'only Documint blocks can be pasted')
      const blocks = expectArray(envelope.blocks, 'clipboard.blocks')
      if (blocks.length === 0) fail('clipboard.blocks', 'expected at least one block')
      blocks.forEach((block, index) => checkBlock(block, `clipboard.blocks[${index}]`, false))

      const holder = { id: 'clipboard', title: '', collapsed: false, blocks: blocks as Block[] }
      const migrated = migrateIds({ meta: { title: '', fields: [] }, sections: [holder] }).sections[0].blocks
      return { status: 'ok', payload: { source: { kind: 'documint' }, blocks: migrated.map(withHolesRestored) } }
   } catch (error) {
      if (error instanceof MalformedBlocksError) return { status: 'malformed', path: error.path, reason: error.message }
      // A payload nested deeper than the stack can read.
      if (error instanceof RangeError) return { status: 'malformed', path: 'clipboard', reason: 'nested too deeply' }
      throw error
   }
}

export type BlocksTextResult = DocumintBlocksParseResult | { status: 'tooLarge' }

/** Reads clipboard text as a payload. Text over the cap, text that is not JSON and anything the strict reader refuses
 *  is not a payload; none of it is pasted in part. */
export function parseBlocksText(text: string): BlocksTextResult {
   if (text.length > DOCUMINT_BLOCKS_MAX_CHARS) return { status: 'tooLarge' }
   let raw: unknown
   try {
      raw = JSON.parse(text)
   } catch {
      return { status: 'malformed', path: 'clipboard', reason: 'not JSON' }
   }
   return parseBlocksEnvelope(raw)
}
