/*
 * Documint document to TypstDocument: the one conversion behind promoting a Documint document, upgrading a
 * Typst document stored in the older sections shape, and the Typst preview of a Documint document. Pure
 * and synchronous: image keys come from a lookup the caller prepared (hashing is asynchronous), and every
 * id comes from `idFor(seed)`, where the seed is derived from the source (a block keeps its id as its seed,
 * a generated node gets a name such as `master-default` or `<containerId>-left`). Passing seeds through
 * keeps ids stable across runs; a generator of fresh ids gives an independent copy.
 */

// -- Utils Imports --
import { DEFAULT_A4_MARGINS } from '../../format'
import { assetRecordFor } from './assetKeys'
import { walkDocument } from './nodeIndex'

// -- Type Imports --
import type { Block, DocMeta, InlineRun, MetaField, Section } from '../../../types'
import type { BandItem, BandPosition, DocFormat, PageBand, PageBreak } from '../../format'
import type { DocPresentationExtras, Header } from '../../presentation'
import type {
   AssetHash, BlockNode, BreakNode, FlowNode, GridCell, GridNode, LeafType, NodeId, PageMaster, TitleNode,
   TypstAsset, TypstDocument,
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

function toLeaf(block: Block, context: PromotionContext): BlockNode {
   const { id, type, src, left: _left, right: _right, ratio: _ratio, paragraphFragment: _fragment, ...fields } = block
   const leaf: BlockNode = { kind: 'block', id: context.options.idFor(id), type: type as LeafType, ...fields }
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

// ####################
// # TITLE AND FIELDS #
// ####################

/** The printed title as its own node, holding its own copy of the text. */
function titleNode(meta: DocMeta, context: PromotionContext): TitleNode | null {
   if (meta.title.trim() === '') return null
   return { kind: 'title', id: context.options.idFor('title'), richText: [{ text: meta.title }] }
}

/** A meta field as a paragraph: the bold `label:` then the value, in the field's resolved color. */
function fieldParagraph(field: MetaField, source: DocumintSource, context: PromotionContext): BlockNode | null {
   const color = field.color === 'accent'
      ? source.docAccent
      : field.color?.startsWith('#') ? field.color : MUTED_FIELD_COLOR[source.docTheme]
   const showLabel = field.showLabel !== false && field.label.trim() !== ''
   const runs: InlineRun[] = []
   if (showLabel) runs.push({ text: `${field.label}:`, bold: true, color })
   if (field.value !== '') runs.push({ text: showLabel ? ` ${field.value}` : field.value, color })
   if (runs.length === 0) return null
   return { kind: 'block', id: context.options.idFor(`field-${field.id}`), type: 'p', richText: runs }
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

/** The header logo, in the header cell its alignment names. */
function logoLeaf(header: Header, context: PromotionContext): { position: BandPosition; leaf: BlockNode } {
   const position: BandPosition = header.placement === 'beside' && header.logoSide === 'right' ? 'right' : header.align
   const asset = addImage(context, header.src)
   const leaf: BlockNode = {
      kind: 'block', id: context.options.idFor('header-logo'), type: 'image', asset, align: position, imageHeight: header.maxHeight,
   }
   return { position, leaf }
}

/** A band as one three-column grid (left, center, right), or null when no cell holds anything. */
function bandGrid(band: PageBand, seed: string, context: PromotionContext, logo?: { position: BandPosition; leaf: BlockNode }): GridNode | null {
   const { idFor } = context.options
   const cells: GridCell[] = BAND_POSITIONS.map(position => {
      const cellSeed = `${seed}-${position}`
      const body = bandItemNodes(band[position], cellSeed, position, context)
      if (logo?.position === position) body.unshift(logo.leaf)
      return { id: idFor(cellSeed), body, align: position }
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
   const logo = source.presentation?.header ? logoLeaf(source.presentation.header, context) : undefined
   const header = bandGrid(isPaged ? format.header ?? {} : {}, `${MASTER_SEED}-header`, context, logo)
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

   const flow: FlowNode[] = []
   const pushField = (field: MetaField): void => {
      const paragraph = fieldParagraph(field, source, context)
      if (paragraph) flow.push(paragraph)
   }
   for (const field of source.meta.fields) if (field.position === 'above') pushField(field)
   const title = titleNode(source.meta, context)
   if (title) flow.push(title)
   for (const field of source.meta.fields) if (field.position !== 'above') pushField(field)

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

   const document: TypstDocument = {
      styles:  { base: 'documint', headingNumbering: 'documint-sections' },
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
