/*
 * Documint document to TypstDocument: the one conversion behind promoting a Documint document, upgrading a
 * Typst document stored in the older sections shape, and the Typst preview of a Documint document. Pure
 * and synchronous: image keys come from a lookup the caller prepared (hashing is asynchronous), and every
 * id comes from `idFor(seed)`, where the seed is derived from the source (a block keeps its id as its seed,
 * a generated node gets a name such as `master-default` or `<containerId>-left`). Passing seeds through
 * keeps ids stable across runs; a generator of fresh ids gives an independent copy.
 */

// -- Utils Imports --
import { DEFAULT_DOC_ACCENT } from '../../documentTemplate'
import { DEFAULT_A4_MARGINS } from '../../format'
import { millimetresToPx } from '../../pageModel'
import { BODY_TEXT_SIZE_PT } from '../documintStyle'
import { imageDataUrlDimensions } from '../imageDimensions'
import { assetRecordFor } from './assetKeys'
import { walkDocument } from './nodeIndex'

// -- Type Imports --
import type { Block, DocMeta, InlineRun, MetaField, Section } from '../../../types'
import type { BandItem, BandPosition, DocFormat, PageBand, PageBreak } from '../../format'
import type { DocPresentationExtras, Header } from '../../presentation'
import type {
   AssetHash, BlockNode, BreakNode, FlowNode, GridCell, GridNode, LeafType, NodeId, PageMaster, TitleNode,
   TrackSize, TypstAsset, TypstDocument,
} from './types'

// #########
// # TYPES #
// #########

/** The Documint side of a promotion: the content plus the envelope fields that shape its look. */
export interface DocumintSource {
   meta:          DocMeta
   sections:      Section[]
   docTheme:      'light' | 'dark'
   docAccent:     string
   presentation?: DocPresentationExtras
   format?:       DocFormat
}

/** Maps a seed derived from the source to the node id to use. */
export type IdFor = (seed: string) => NodeId

export interface PromotionOptions {
   idFor:             IdFor
   /** The asset key of an image source; see prepareAssetKeys. */
   assetKeyFor:       (source: string) => AssetHash
   /** The name of the one master promotion creates, already localized. */
   defaultMasterName: string
}

/** A feature of the source that has no place in the Typst document, for the promotion dialog's list. */
export type DroppedFeature =
   | { kind: 'credit' }
   | { kind: 'infinitePage' }
   | { kind: 'watermark' }
   | { kind: 'navigation' }
   /** A table's rounded outer border, header fill and striped rows: a promoted table prints Rows. */
   | { kind: 'tableLook' }
   /** Containers whose width, alignment, spacing, keep options or anchor had no grid equivalent. */
   | { kind: 'containerLayout'; nodeIds: NodeId[] }
   /** The small monospace face of the meta fields: they print in the body face and size. */
   | { kind: 'metaFieldLook' }

export interface PromotionReport {
   dropped:             DroppedFeature[]
   /** Page breaks carried over as break nodes. */
   pageBreakCount:      number
   /** True when an untitled section preceded a titled one: level-1 numbers now count titled sections only,
    *  so the numbers after it close up. */
   sectionNumbersShift: boolean
}

export interface PromotionResult {
   document: TypstDocument
   /** The envelope meta: the title unchanged, the fields moved into the flow. */
   meta:     DocMeta
   report:   PromotionReport
}

// #############
// # CONSTANTS #
// #############

// The muted text color of each document theme (the HTML export's), which an uncolored meta field prints in.
const MUTED_FIELD_COLOR: Record<'light' | 'dark', string> = { light: '#6b7280', dark: '#8b949e' }

// A band logo renders at the band image's 1.6rem cap in the paged editor.
const BAND_IMAGE_HEIGHT_PX = 26

// The page header of the HTML export, its rem read as em: the gap between its rows, between the logo and the
// title of a 'beside' row, and the space above and under its bottom rule.
const TITLE_AREA_ROW_GAP_EM = 0.6
const LOGO_TITLE_GAP_EM = 0.75
const TITLE_RULE_ABOVE_PT = 16.5
const TITLE_RULE_BELOW_PT = 33

const NO_BREAK_SPACE = '\u00a0'

// Between two meta fields: two no-break spaces glued to an em space, about the 1.5rem gap of the meta row. The
// line breaks only after the em space, so a wrapped row starts on a field, the way the row wraps in the export.
const FIELD_SEPARATOR = `${NO_BREAK_SPACE}${NO_BREAK_SPACE}\u2003`

// Between a field's label and its value: a no-break space keeps the label on the value's line.
const LABEL_SEPARATOR = `:${NO_BREAK_SPACE}`

const PX_TO_PT = 0.75

// A 'beside' logo takes at most this share of the row, so the title keeps the rest.
const BESIDE_LOGO_WIDTH_SHARE = 0.5

const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297

const TITLE_AREA_SEED = 'title-area'
const TITLE_ROW_SEED = 'title-row'

const BAND_POSITIONS: readonly BandPosition[] = ['left', 'center', 'right']

const MASTER_SEED = 'master-default'

// ###########
// # CONTEXT #
// ###########

interface PromotionContext {
   options:       PromotionOptions
   assets:        Record<AssetHash, TypstAsset>
   layoutDropIds: NodeId[]
}

function addImage(context: PromotionContext, source: string, dimensions?: { width?: number; height?: number }): AssetHash {
   const key = context.options.assetKeyFor(source)
   if (!Object.hasOwn(context.assets, key)) context.assets[key] = assetRecordFor(source, dimensions)
   return key
}

// ##########
// # BLOCKS #
// ##########

/** A Documint spacing, in em of the body text, as points without the multiplication's float tail. */
function pointsOfEm(em: number): number {
   return Math.round(em * BODY_TEXT_SIZE_PT * 1000) / 1000
}

function toLeaf(block: Block, context: PromotionContext): BlockNode {
   const { id, type, src, left: _left, right: _right, ratio: _ratio, paragraphFragment: _fragment, spaceAbove, spaceBelow, ...fields } = block
   const leaf: BlockNode = { kind: 'block', id: context.options.idFor(id), type: type as LeafType, ...fields }
   if (spaceAbove !== undefined) leaf.spaceAbovePt = pointsOfEm(spaceAbove)
   if (spaceBelow !== undefined) leaf.spaceBelowPt = pointsOfEm(spaceBelow)
   if (src) leaf.asset = addImage(context, src)
   return leaf
}

function hasContainerLayout(block: Block): boolean {
   return block.blockWidth !== undefined || block.align !== undefined
      || block.spaceAbove !== undefined || block.spaceBelow !== undefined
      || block.keepTogether !== undefined || block.keepWithNext !== undefined
      || block.handle !== undefined
}

function toGrid(container: Block, context: PromotionContext): GridNode {
   const { idFor } = context.options
   const leftPercent = Math.round((container.ratio ?? 0.5) * 100)
   const grid: GridNode = {
      kind:      'grid',
      id:        idFor(container.id),
      columns:   [{ kind: 'percent', value: leftPercent }, { kind: 'percent', value: 100 - leftPercent }],
      columnGap: { unit: 'em', value: 1 },
      cells:     [
         { id: idFor(`${container.id}-left`),  body: (container.left  ?? []).map(block => toFlowNode(block, context)) },
         { id: idFor(`${container.id}-right`), body: (container.right ?? []).map(block => toFlowNode(block, context)) },
      ],
   }
   if (hasContainerLayout(container)) context.layoutDropIds.push(grid.id)
   return grid
}

function toFlowNode(block: Block, context: PromotionContext): FlowNode {
   return block.type === 'container' ? toGrid(block, context) : toLeaf(block, context)
}

// ##############
// # TITLE AREA #
// ##############

/** The printed title as its own node, holding its own copy of the text. */
function titleNode(meta: DocMeta, context: PromotionContext): TitleNode | null {
   if (meta.title.trim() === '') return null
   return { kind: 'title', id: context.options.idFor('title'), richText: [{ text: meta.title }] }
}

/** A field as the export prints it: `label: value`, the label alone, or the value alone. A field of at most
 *  `gluedLength` characters takes no-break spaces, so the row wraps it whole like the export's row does; a
 *  longer one keeps its spaces and may break at them rather than run past the line. */
function fieldText(field: MetaField, gluedLength: number): string {
   const label = field.label.trim()
   const value = field.value.trim()
   let text = value
   if (field.showLabel !== false && label !== '') text = value === '' ? label : `${label}${LABEL_SEPARATOR}${value}`
   return text.length <= gluedLength ? text.replaceAll(' ', NO_BREAK_SPACE) : text
}

function fieldColor(field: MetaField, source: DocumintSource): string {
   if (field.color === 'accent') return source.docAccent
   return field.color?.startsWith('#') ? field.color : MUTED_FIELD_COLOR[source.docTheme]
}

/** The meta fields on one side of the title as one paragraph, each in its resolved color, wrapping between
 *  fields like the export's row. Null when no field there prints anything. */
function fieldsParagraph(position: MetaField['position'], source: DocumintSource, master: PageMaster, context: PromotionContext): BlockNode | null {
   // No glyph of the body face is wider than one em, so a glued field this long still fits the line.
   const gluedLength = Math.floor((contentWidthPx(master) * PX_TO_PT) / BODY_TEXT_SIZE_PT)
   const runs: InlineRun[] = []
   for (const field of source.meta.fields) {
      const text = field.position === position ? fieldText(field, gluedLength) : ''
      if (text === '') continue
      if (runs.length > 0) runs.push({ text: FIELD_SEPARATOR })
      runs.push({ text, color: fieldColor(field, source) })
   }
   if (runs.length === 0) return null
   return { kind: 'block', id: context.options.idFor(`fields-${position}`), type: 'p', richText: runs }
}

/** The width of the master's text area in CSS px, the unit of a Documint logo cap. */
function contentWidthPx(master: PageMaster): number {
   const paperWidth = master.landscape ? A4_HEIGHT_MM : A4_WIDTH_MM
   return millimetresToPx(paperWidth - master.margins.left - master.margins.right)
}

/** The logo height in px the way the export sizes it: its natural height under the `maxHeight` cap, scaled down
 *  further when that leaves it wider than `maxWidthPx`. A logo whose size cannot be read gets the cap. */
function logoHeightPx(header: Header, maxWidthPx: number): number {
   const natural = imageDataUrlDimensions(header.src)
   if (natural === null) return header.maxHeight
   const height = Math.min(header.maxHeight, natural.height)
   const width = (height * natural.width) / natural.height
   const fitted = width > maxWidthPx ? (maxWidthPx * natural.height) / natural.width : height
   return Math.max(1, Math.floor(fitted))
}

function logoLeaf(header: Header, align: BandPosition, maxWidthPx: number, context: PromotionContext): BlockNode {
   const asset = addImage(context, header.src)
   return { kind: 'block', id: context.options.idFor('header-logo'), type: 'image', asset, align, imageHeight: logoHeightPx(header, maxWidthPx) }
}

/** One row of the title area, and where its cell aligns it when the area is a grid. */
interface TitleAreaRow {
   seed:   string
   node:   FlowNode
   align?: GridCell['align']
}

/** The logo and the title side by side, centered on each other. With the logo on the right the title takes the
 *  row and the logo ends it; with the logo on the left both keep their own width and the row's cell aligns the
 *  pair. */
function besideRow(header: Header, title: TitleNode, master: PageMaster, context: PromotionContext): TitleAreaRow {
   const { idFor } = context.options
   const logoOnRight = header.logoSide === 'right'
   const logo = logoLeaf(header, logoOnRight ? 'right' : 'left', contentWidthPx(master) * BESIDE_LOGO_WIDTH_SHARE, context)
   const logoCell: GridCell = { id: idFor(`${TITLE_ROW_SEED}-logo`), body: [logo] }
   const titleCell: GridCell = { id: idFor(`${TITLE_ROW_SEED}-title`), body: [title] }
   const columns: TrackSize[] = logoOnRight ? [{ kind: 'fr', value: 1 }, { kind: 'auto' }] : [{ kind: 'auto' }, { kind: 'auto' }]
   const grid: GridNode = {
      kind:          'grid',
      id:            idFor(TITLE_ROW_SEED),
      columns,
      columnGap:     { unit: 'em', value: LOGO_TITLE_GAP_EM },
      verticalAlign: 'horizon',
      cells:         logoOnRight ? [titleCell, logoCell] : [logoCell, titleCell],
   }
   const row: TitleAreaRow = { seed: 'title', node: grid }
   if (!logoOnRight && header.align !== 'left') row.align = header.align
   return row
}

/**
 * The Documint page header at the top of the flow: the fields above the title, the logo, the title, the fields
 * below it, then the rule under them. Several rows, or one that needs aligning, sit in the cells of a one-column
 * grid whose row gap stands for the header's small gaps (a flow puts its full block spacing between leaves). An
 * empty title area writes nothing, the rule included.
 */
function titleArea(source: DocumintSource, master: PageMaster, context: PromotionContext, dropped: DroppedFeature[]): FlowNode[] {
   const { idFor } = context.options
   const header = source.presentation?.header
   const title = titleNode(source.meta, context)
   const above = fieldsParagraph('above', source, master, context)
   const below = fieldsParagraph('below', source, master, context)
   const rows: TitleAreaRow[] = []
   if (above) rows.push({ seed: 'fields-above', node: above })
   if (header && (header.placement === 'above' || title === null)) {
      const align = header.placement === 'beside' && header.logoSide === 'right' ? 'right' : header.align
      rows.push({ seed: 'logo', node: logoLeaf(header, align, contentWidthPx(master), context) })
   }
   if (title) rows.push(header?.placement === 'beside' ? besideRow(header, title, master, context) : { seed: 'title', node: title })
   if (below) rows.push({ seed: 'fields-below', node: below })
   if (rows.length === 0) return []
   if (above || below) dropped.push({ kind: 'metaFieldLook' })

   const area: FlowNode = rows.length === 1 && rows[0].align === undefined ? rows[0].node : {
      kind:    'grid',
      id:      idFor(TITLE_AREA_SEED),
      columns: [{ kind: 'fr', value: 1 }],
      rowGap:  { unit: 'em', value: TITLE_AREA_ROW_GAP_EM },
      cells:   rows.map(row => {
         const cell: GridCell = { id: idFor(`${TITLE_AREA_SEED}-${row.seed}`), body: [row.node] }
         if (row.align !== undefined) cell.align = row.align
         return cell
      }),
   }
   const rule: BlockNode = {
      kind: 'block', id: idFor('title-rule'), type: 'hr', spaceAbovePt: TITLE_RULE_ABOVE_PT, spaceBelowPt: TITLE_RULE_BELOW_PT,
   }
   return [area, rule]
}

// ##########
// # MASTER #
// ##########

function bandItemNodes(item: BandItem | undefined, cellSeed: string, position: BandPosition, context: PromotionContext): FlowNode[] {
   const { idFor } = context.options
   if (item === undefined || item.kind === 'credit') return []
   if (item.kind === 'pageNumber') return [{ kind: 'pageNumber', id: idFor(`${cellSeed}-page-number`), style: item.style }]
   const nodes: FlowNode[] = []
   if (item.image) {
      const asset = addImage(context, item.image.src, item.image)
      nodes.push({ kind: 'block', id: idFor(`${cellSeed}-image`), type: 'image', asset, align: position, imageHeight: BAND_IMAGE_HEIGHT_PX })
   }
   if (item.text) {
      nodes.push({ kind: 'block', id: idFor(`${cellSeed}-text`), type: 'p', richText: [{ text: item.text }], align: position })
   }
   return nodes
}

/** A band as one three-column grid (left, center, right), or null when no cell holds anything. */
function bandGrid(band: PageBand, seed: string, context: PromotionContext): GridNode | null {
   const { idFor } = context.options
   const cells: GridCell[] = BAND_POSITIONS.map(position => {
      const cellSeed = `${seed}-${position}`
      return { id: idFor(cellSeed), body: bandItemNodes(band[position], cellSeed, position, context), align: position }
   })
   if (cells.every(cell => cell.body.length === 0)) return null
   return { kind: 'grid', id: idFor(seed), columns: BAND_POSITIONS.map(() => ({ kind: 'fr', value: 1 })), cells }
}

function defaultMaster(source: DocumintSource, context: PromotionContext, dropped: DroppedFeature[]): PageMaster {
   const { idFor, defaultMasterName } = context.options
   const format = source.format
   const isPaged = format !== undefined && format.kind !== 'infinite'
   const master: PageMaster = {
      id:      idFor(MASTER_SEED),
      name:    defaultMasterName,
      paper:   'a4',
      margins: { ...(isPaged ? format.margins ?? DEFAULT_A4_MARGINS : DEFAULT_A4_MARGINS) },
      items:   [],
   }
   if (format?.kind === 'a4-landscape') master.landscape = true
   // A Typst document is always paged: an infinite canvas becomes A4 portrait sheets.
   if (!isPaged) dropped.push({ kind: 'infinitePage' })

   // Bands print on paged documents only; an infinite document keeps no band on screen or in its export.
   const header = isPaged ? bandGrid(format.header ?? {}, `${MASTER_SEED}-header`, context) : null
   const footer = isPaged ? bandGrid(format.footer ?? {}, `${MASTER_SEED}-footer`, context) : null
   if (header) master.header = [header]
   if (footer) master.footer = [footer]
   // A paged Documint export always prints the Documinter credit in its footer.
   if (isPaged) dropped.push({ kind: 'credit' })
   return master
}

// ########
// # FLOW #
// ########

function breakNode(pageBreak: PageBreak, context: PromotionContext): BreakNode {
   return { kind: 'break', id: context.options.idFor(`break-${pageBreak.id}`), break: 'page' }
}

/** Manual page breaks by the id of the top-level block they follow; `null` holds the leading ones. Only a
 *  paged document has them. */
function breaksByAnchor(format: DocFormat | undefined): Map<string | null, PageBreak[]> {
   const byAnchor = new Map<string | null, PageBreak[]>()
   if (format === undefined || format.kind === 'infinite') return byAnchor
   for (const pageBreak of format.pages ?? []) {
      const anchor = pageBreak.after?.blockId ?? null
      const list = byAnchor.get(anchor)
      if (list) list.push(pageBreak)
      else byAnchor.set(anchor, [pageBreak])
   }
   return byAnchor
}

function sectionNumbersShift(sections: readonly Section[]): boolean {
   let untitledSeen = false
   for (const section of sections) {
      if (section.title.trim() === '') untitledSeen = true
      else if (untitledSeen) return true
   }
   return false
}

// ##############
// # PUBLIC API #
// ##############

/** Every image source promotion will ask a key for: block images (container columns included), band images
 *  and the header logo. */
export function collectPromotionImageSources(source: DocumintSource): string[] {
   const sources = new Set<string>()
   const visit = (blocks: readonly Block[]): void => {
      for (const block of blocks) {
         if (block.src) sources.add(block.src)
         if (block.left)  visit(block.left)
         if (block.right) visit(block.right)
      }
   }
   for (const section of source.sections) visit(section.blocks)
   for (const band of [source.format?.header, source.format?.footer]) {
      for (const position of BAND_POSITIONS) {
         const item = band?.[position]
         if (item?.kind === 'content' && item.image) sources.add(item.image.src)
      }
   }
   if (source.presentation?.header) sources.add(source.presentation.header.src)
   return [...sources]
}

export function promoteToTypst(source: DocumintSource, options: PromotionOptions): PromotionResult {
   const context: PromotionContext = { options, assets: {}, layoutDropIds: [] }
   const dropped: DroppedFeature[] = []
   const master = defaultMaster(source, context, dropped)

   const flow: FlowNode[] = titleArea(source, master, context, dropped)

   const breaks = breaksByAnchor(source.format)
   let pageBreakCount = 0
   // A Typst flow never opens with a page break: page one would print blank.
   const pushBreaks = (anchor: string | null): void => {
      for (const pageBreak of breaks.get(anchor) ?? []) {
         if (flow.length === 0) continue
         flow.push(breakNode(pageBreak, context))
         pageBreakCount += 1
      }
   }
   pushBreaks(null)

   for (const section of source.sections) {
      if (section.title.trim() !== '') {
         flow.push({ kind: 'block', id: options.idFor(section.id), type: 'h2', richText: [{ text: section.title }] })
      }
      for (const block of section.blocks) {
         flow.push(toFlowNode(block, context))
         pushBreaks(block.id)
      }
   }

   if (context.layoutDropIds.length > 0) dropped.push({ kind: 'containerLayout', nodeIds: context.layoutDropIds })
   if (source.presentation?.watermark) dropped.push({ kind: 'watermark' })
   if (source.presentation?.nav) dropped.push({ kind: 'navigation' })

   const isOwnAccent = source.docAccent !== '' && source.docAccent.toLowerCase() !== DEFAULT_DOC_ACCENT
   const document: TypstDocument = {
      styles:  { base: 'documint', headingNumbering: 'documint-sections', ...(isOwnAccent ? { accent: source.docAccent } : {}) },
      masters: [master],
      flow,
      assets:  context.assets,
   }
   let hasTable = false
   walkDocument(document, ({ node }) => { if (node.kind === 'block' && node.type === 'table') hasTable = true })
   if (hasTable) dropped.push({ kind: 'tableLook' })
   return {
      document,
      meta:   { title: source.meta.title, fields: [] },
      report: { dropped, pageBreakCount, sectionNumbersShift: sectionNumbersShift(source.sections) },
   }
}

/** Seeds used as ids: kept blocks keep their ids and generated nodes get stable derived ids, so repeated
 *  promotions of one document agree. */
export function keepSourceIds(): IdFor {
   return seed => seed
}

/** A fresh id per seed from `generate`, the same id whenever a seed repeats. */
export function freshIds(generate: () => NodeId): IdFor {
   const issued = new Map<string, NodeId>()
   return seed => {
      let id = issued.get(seed)
      if (id === undefined) {
         id = generate()
         issued.set(seed, id)
      }
      return id
   }
}
