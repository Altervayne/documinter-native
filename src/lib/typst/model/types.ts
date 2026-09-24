/*
 * The Typst document model: one value holding the styles, the page masters, the main flow of nodes and the
 * image bytes by content hash. Everything the compiler reads (source, source map, labels) is derived from it.
 * A leaf of the flow is the shared Block, minus the container (a grid replaces it) and minus `src` (an image
 * leaf names an asset), so the existing block editors can edit a leaf as they are. Node ids are unique across
 * the whole document, masters and grid cells included.
 */

// -- Type Imports --
import type { Block, BlockType, InlineContent } from '../../../types'
import type { PageMargins, PageNumberStyle } from '../../format'

export const TYPST_DOCUMENT_VERSION = 1

export type NodeId = string

/** First 128 bits of the SHA-256 of the decoded image bytes, 32 lowercase hex digits (the compiler's
 *  `/assets/<hash>.<ext>` name). A payload that does not decode is keyed by the SHA-256 of its text. Treated
 *  as an opaque key once minted: it is never recomputed or verified on load. */
export type AssetHash = string

// ############
// # DOCUMENT #
// ############

export interface TypstDocument {
   version:   typeof TYPST_DOCUMENT_VERSION
   styles:    TypstStyles
   /** Never empty. masters[0] is the master the document starts on. */
   masters:   PageMaster[]
   /** The one main flow. */
   flow:      FlowNode[]
   /** Image bytes by content hash. Entries no node references may live in memory (undo can bring their
    *  node back) and are dropped when the document is serialized. */
   assets:    Record<AssetHash, TypstAsset>
   /** Raw Typst compiled before the flow. Absent = none. */
   preamble?: string
   /** Reserved for the data-binding layer, which ships with payload version 2. A version 1 payload never
    *  carries it, and a parser refuses one that does. */
   press?:    never
}

/** One image's bytes of record, stored inside the document so a single file travels. A data URL (MIME
 *  type plus base64) so the block editors display it with no conversion. */
export interface TypstAsset {
   src:       string
   widthPx?:  number
   heightPx?: number
}

export type Length =
   | { unit: 'mm'; value: number }
   | { unit: 'pt'; value: number }
   | { unit: 'em'; value: number }

export type TrackSize =
   | { kind: 'auto' }
   | { kind: 'fr';      value: number }
   | { kind: 'percent'; value: number }
   | { kind: 'length';  length: Length }

// ==== Styles ====

export interface TypstStyles {
   /** 'documint' = the Documint look (Inter, the top accent bar, heading rules, callout palette), which a
    *  promoted document keeps. 'plain' = stock Typst defaults, for a document started as Typst. */
   base:              'documint' | 'plain'
   text?:             { font?: string; sizePt?: number; color?: string; lang?: string }
   /** 'documint-sections' numbers level-1 headings only ("1. Title"), the Documint section numbering. */
   headingNumbering?: 'none' | 'documint-sections'
}

// ==== Page masters ====

/** 'auto' = a page that grows to its content, the infinite canvas. */
export type PaperSize = 'a4' | 'a5' | 'us-letter' | 'auto'

export interface PageMaster {
   id:         NodeId
   name:       string
   paper:      PaperSize
   landscape?: true
   /** Millimetres. */
   margins:    PageMargins
   header?:    FlowNode[]
   footer?:    FlowNode[]
   /** Page-anchored placed items. */
   items:      PlacedNode[]
   /** "Different first page": each present field replaces the master's own on the first page. */
   firstPage?: { header?: FlowNode[]; footer?: FlowNode[]; items?: PlacedNode[] }
}

export type MasterRegion = 'header' | 'footer' | 'items'

// #########
// # NODES #
// #########

/** 'h2' is the level-1 heading of a Typst flow (a Documint document uses sections for that level). */
export type LeafType = Exclude<BlockType, 'container'> | 'h2'

/** A leaf: the shared Block, verbatim, minus the container fields and minus `src`. An image leaf names its
 *  bytes through `asset`. `paragraphFragment` is paginator state and never lives on a model block. */
export type LeafBlock = Omit<Block, 'type' | 'left' | 'right' | 'ratio' | 'src' | 'paragraphFragment'> & {
   type:   LeafType
   asset?: AssetHash
}

export interface BlockNode extends LeafBlock {
   kind: 'block'
}

export interface GridNode {
   kind:       'grid'
   id:         NodeId
   columns:    TrackSize[]
   rows?:      TrackSize[]
   columnGap?: Length
   rowGap?:    Length
   /** Row-major. Spans are stored so a span UI needs no migration. */
   cells:      GridCell[]
}

export interface GridCell {
   id:       NodeId
   body:     FlowNode[]
   colSpan?: number
   rowSpan?: number
   fill?:    string
   align?:   'left' | 'center' | 'right'
}

export interface ColumnsNode {
   kind:    'columns'
   id:      NodeId
   count:   number
   gutter?: Length
   body:    FlowNode[]
}

export type PlaceAlign =
   | 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'

/** A non-floating placed item. In the flow it is anchored to its position in the flow; in a master's items
 *  it is anchored to the page. The anchor is the position itself, so there is no anchor id to dangle. */
export interface PlacedNode {
   kind:      'placed'
   id:        NodeId
   align:     PlaceAlign
   dx:        Length
   dy:        Length
   /** width + height + clip make a fixed frame. */
   width?:    Length
   height?:   Length
   clip?:     true
   /** Degrees. */
   rotation?: number
   /** Master items only; absent = foreground. */
   layer?:    'background' | 'foreground'
   lock?:     'locked' | 'position'
   body:      FlowNode[]
}

/** Top level of the main flow only: Typst refuses a page break inside a container. */
export interface BreakNode {
   kind:    'break'
   id:      NodeId
   break:   'page' | 'column'
   /** The master used from the next page on. */
   master?: NodeId
}

export interface RawNode {
   kind:   'raw'
   id:     NodeId
   source: string
}

/** A fillable text leaf, typeable wherever it lives, masters included. */
export interface SlotNode {
   kind:        'slot'
   id:          NodeId
   label:       string
   /** Editor chrome only, never printed. */
   placeholder: string
   richText:    InlineContent
   lock?:       'locked' | 'position'
   overflow?:   'shrink' | 'clip' | 'warn'
}

/** Header and footer regions only (at any depth inside them). */
export interface PageNumberNode {
   kind:  'pageNumber'
   id:    NodeId
   style: PageNumberStyle
}

/** The printed document title. It owns its text, so renaming the document never changes the page. */
export interface TitleNode {
   kind: 'title'
   id:   NodeId
   text: string
}

export type FlowNode =
   | BlockNode | GridNode | ColumnsNode | PlacedNode | BreakNode
   | RawNode | SlotNode | PageNumberNode | TitleNode

export type FlowNodeKind = FlowNode['kind']

// ##############
// # ADDRESSING #
// ##############

/** Where a list of nodes lives. `body` addresses a columns or placed node's body. */
export type ParentRef =
   | { kind: 'flow' }
   | { kind: 'body';         nodeId: NodeId }
   | { kind: 'cell';         gridId: NodeId; cellId: NodeId }
   | { kind: 'masterRegion'; masterId: NodeId; region: MasterRegion; firstPage?: true }

/** Which region a node sits in, at any depth: the main flow, or a master's header, footer or items. */
export type RegionKind = 'flow' | MasterRegion

/** Every operation reports the ids it inserted, removed, moved or patched, so an undo step can hand the
 *  node back selected. `document` is the input object itself when nothing changed. */
export interface OperationResult {
   document: TypstDocument
   touched:  NodeId[]
}
