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
import type { StyleFont, StyleWeight } from '../styles/fontFaces'
import type { CellRules, DataPath, TargetRules, TextRange, Visibility } from './ruleTypes'

export type { DataPath } from './ruleTypes'
export type { StyleFont, StyleWeight } from '../styles/fontFaces'

/** The highest payload version this build reads. The version written is derived from the content: 2 when the
 *  document has a Press, else 1. */
export const TYPST_DOCUMENT_VERSION = 2

export type NodeId = string

/** A level a document is stored at; Standard is the absence of one. */
export type DocumentDensity = 'focused' | 'pro'

/** First 128 bits of the SHA-256 of the decoded image bytes, 32 lowercase hex digits (the compiler's
 *  `/assets/<hash>.<ext>` name). A payload that does not decode is keyed by the SHA-256 of its text. Treated
 *  as an opaque key once minted: it is never recomputed or verified on load. */
export type AssetHash = string

// ############
// # DOCUMENT #
// ############

export interface TypstDocument {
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
   /** The guide categories, in list order; Uncategorized is never one of them. Never stored empty. Editor only,
    *  never emitted. */
   guideCategories?:     GuideCategory[]
   /** Uncategorized's settings. Never stored empty. Editor only, never emitted. */
   uncategorizedGuides?: GuideCategoryState
   /** The level the editor shows the document at. Absent = Standard, never stored as 'standard'. Editor only,
    *  never emitted; a template keeps it, so a fill-in template opens its documents at its own level. */
   density?:  DocumentDensity
   /** The data layer. Present = a document filled from data, written as payload version 2. An empty layer
    *  (no field, no sample) is never kept: the operations drop it. */
   press?:    PressLayer
}

// ==== Press ====

export type SampleId = string

export interface PressLayer {
   /** The fields the document knows, in order. Read from the samples, then owned by the typographer. */
   fields:        DataField[]
   /** Named sample data sets, in the switcher's order. */
   samples:       DataSample[]
   /** The sample the page, the PDF and the default data use. Absent = none: every field prints nothing. */
   activeSample?: SampleId
   /** The images the samples name, shared by every sample, in the list's order (sampleImages.ts). Never stored empty. */
   images?:       SampleImage[]
   /** How the Sample data window lays out each table of the samples, by the path of the array field (`exhibitors`,
    *  `exhibitors[].stands`). A view choice saved with the document, never printed; never stored empty. */
   sampleTables?: Record<DataPath, SampleTableLayout>
   /** The schema the fields follow. Absent = none, and then no field carries a `schemaFieldId`. */
   schema?:       SchemaLink
}

/** The schema a document follows, and what it held when it was last taken. */
export interface SchemaLink {
   id:       string
   /** As last taken. */
   name:     string
   /** As last taken, for the text on screen. Two computers can both save a version 4, so a document is behind when
    *  `revision` differs, never by comparing numbers. */
   version:  number
   /** The saved version it was taken from. */
   revision: string
   /** That version's fields, whole, ids included, also where the document holds something else. */
   base:     DataField[]
}

/** One table's remembered layout: the widths the writer set and the columns pinned to the left. */
export interface SampleTableLayout {
   /** Only widths set by hand (a drag or a fit), by column key. An absent key sizes itself from its content. */
   widths?: Record<string, number>
   /** The pinned columns, in field order. Absent = the default (the first column); `[]` = none. */
   pinned?: string[]
}

/** One sample image: a document asset exported at `path`, the path an Image value names to print it. */
export interface SampleImage {
   /** Unique, under `samples/`, a path every system reads (dataValues.ts imageFilePath). */
   path:              string
   asset:             AssetHash
   /** The size the image had before it was scaled down on import. Absent = stored as it was imported. */
   originalWidthPx?:  number
   originalHeightPx?: number
}

/** What the data holds at a key, named in JSON's words for the developer who writes the data. A date is a
 *  string holding an ISO date; a color a string holding a hex color (3, 4, 6 or 8 digits, `#` optional); an image a
 *  string holding a file path relative to the exported folder or an image data URI (dataValues.ts). */
export type DataFieldType = 'string' | 'number' | 'date' | 'boolean' | 'color' | 'image' | 'object' | 'array'

/** What every item of an array is: one plain type, or an object with item fields. */
export type ArrayItemType = Exclude<DataFieldType, 'array'>

/** How a value prints, in the document language. 'amount' is two decimals, grouped; 'money' is an amount
 *  with its currency sign. A date prints written out ('date', "14 October 2026"), with its month shortened
 *  ('shortDate', "14 Oct 2026") or as its ISO text ('isoDate', "2026-10-14"). */
export type DataFieldFormat = 'text' | 'number' | 'amount' | 'money' | 'percent' | 'date' | 'shortDate' | 'isoDate'

export interface DataField {
   /** The JSON key, unique among its siblings (dataPath.ts isDataKey). */
   key:       string
   type:      DataFieldType
   /** The chip's text. Absent = the key. Chrome only, never printed. */
   label?:    string
   /** Array only, and required there. */
   itemType?: ArrayItemType
   /** Absent = the type's own format (text for a string, number or date). An array of plain values prints its
    *  items with the format of its item type. */
   format?:   DataFieldFormat
   /** Absent = derived from the samples: required when every sample holding its parent holds a value. */
   required?: boolean
   /** Number formats: fixed decimals. Absent = the format's own. */
   digits?:   number
   /** 'money' only: an ISO 4217 code. */
   currency?: string
   /** For the developer: the field's description in the schema. */
   note?:     string
   /** object: its keys. An array of objects: the keys of each item. Absent on every other field, and on a recursive
    *  field. */
   fields?:   DataField[]
   /** An array of objects inside the items of another array of objects whose items have the same fields as the
    *  enclosing array's items: a tree as deep as the data. A flag, never a reference: the field holds no `fields`, and
    *  a path through it is written in its canonical form (dataPath.ts canonicalPath). Absent = a plain field. */
   recursive?: true
   /** The field's id in the schema the document follows: never shown, exported or copied. Absent = the document's own
    *  field. */
   schemaFieldId?: string
}

export interface DataSample {
   id:   SampleId
   name: string
   /** The developer's JSON text, verbatim: a JSON object at the root. */
   json: string
}

// ==== Bindings ====

/** The properties of a leaf a value from the data can set, each by the path it reads: an image leaf's image, a
 *  callout's color, a table's line color, a text leaf's text color. The stored value beside it (the asset,
 *  `calloutColor`, each line's own color, `color`) prints when the data gives nothing usable, and comes back as it was
 *  when the binding is cleared. Never stored empty. */
export interface LeafFrom {
   image?:        DataPath
   calloutColor?: DataPath
   lineColor?:    DataPath
   color?:        DataPath
}

/** The property of a title a value from the data can set: its text color. */
export interface TitleFrom {
   color?: DataPath
}

/** The property of a repeated row range a value from the data can set: its rows' text color, read per item. The
 *  range's own `color` prints where an item gives nothing usable. */
export interface RowFrom {
   color?: DataPath
}

/** The style a value from the data can set: the document's accent. */
export interface StylesFrom {
   accent?: DataPath
}

/** The properties of a placed item's frame a value from the data can set: its fill and its border's color. */
export interface PlacedFrom {
   fill?:        DataPath
   strokeColor?: DataPath
}

/** The property of a grid cell a value from the data can set: its fill. */
export interface CellFrom {
   fill?: DataPath
}

/** A contiguous range of table body rows bound to the data. */
export interface TableRowBinding {
   /** First row, an index into `richRows`. */
   row:       number
   /** Rows bound together (an item printed as a line plus a detail line). Absent = 1. */
   rowCount?: number
   /** An array path: the rows print once per item, their chips and rules reading the item. */
   repeat?:   DataPath
   /** Visibility and looks of every row of the range; a repeated range tests them per item. */
   rules?:    TargetRules
   /** A repeated range only: the items filter ("Only items where"), tested on each item together with the visibility
    *  of `rules`, before the items are numbered; an item either one leaves out prints no row, its sub-lines with it in
    *  a tree. Goes with the repeat. */
   filter?:   Visibility
   /** A repeated range only: the text color of its rows, over the table's style. Goes with the repeat. */
   color?:    StyleColor
   /** A repeated range only: what its rows read from the data, `color` the fallback. Goes with the repeat. */
   from?:     RowFrom
   /** A tree: the recursive field directly under the repeated array whose items print below their parent, at every
    *  depth, stored as the child array's canonical path ('lines[].sub_lines'). The tree keys below need it. */
   nested?:       DataPath
   /** A tree: how far each level is indented from the one above. Absent = 5 mm. */
   indent?:       Length
   /** A tree: the column whose cells are indented. Absent = the first column that does not hold only a numbering
    *  chip. */
   indentColumn?: number
   /** A tree: how the outline numbers its levels, a preset or rules per level. Absent = 'numbers'. */
   numbering?:    TreeNumbering
   /** A tree: which rows stay on one page together. Absent = the defaults of `TreeKeeps`. */
   keeps?:        TreeKeeps
}

/** The built-in forms: 1.2.3, and 1.a.i (letters on the second level, roman numerals below). */
export type NumberingPreset = 'numbers' | 'letters'

/** How one level counts its items; 'none' prints no number but still counts the rows for the levels below. */
export type CounterStyle = 'decimal' | 'lowerAlpha' | 'upperAlpha' | 'lowerRoman' | 'upperRoman' | 'none'

/** The rule of one level. `parents` prints the counters of the levels above before this one (never on the first level);
 *  `before` and `after` wrap this level's number alone. Defaults: no parents, empty text. */
export interface NumberingLevel {
   style:    CounterStyle
   parents?: boolean
   before?:  string
   after?:   string
}

/** A rule per level, outermost first, at least one. `deeper` set to 'none' prints no number below the last rule; absent,
 *  the last rule repeats. `join` separates the parts of a number that prints its parents. Absent = '.'. */
export interface NumberingRules {
   levels:  NumberingLevel[]
   deeper?: 'none'
   join?:   string
}

/** How a tree numbers its levels: a preset (what the document stores when nothing was customised), or rules. */
export type TreeNumbering = NumberingPreset | NumberingRules

/** Which rows of a tree stay on one page together. Open to further keys. */
export interface TreeKeeps {
   /** A parent row stays with its first child row. Absent = true. */
   withFirstChild?: boolean
   /** The open parent rows print again above the rows that continue on the next page. Absent = false. */
   repeatOpen?:     boolean
}

export type ColumnAlign = 'left' | 'center' | 'right'

/** How an image fills a placed frame of a set size it is alone in: cropped to cover it, fitted inside it whole,
 *  or stretched to it. */
export type ImageFit = 'cover' | 'contain' | 'stretch'

/** A node whose visibility and looks follow the data. Every node kind carries it except a break and a page
 *  number. */
export interface Ruled {
   rules?: TargetRules
}

/** A node whose rich text can hold ranges of text carrying rules. */
export interface Ranged {
   /** Never empty; every entry is named by a run of the node's text. */
   ranges?: TextRange[]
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

// ==== Table lines ====

/** How a table prints its lines: every cell edge ('all'), only its header's rule ('header'), none, or the edges it
 *  lists ('custom'). Absent = a rule under the header and under every body row. */
export type TableLines = 'all' | 'header' | 'none' | 'custom'

/** Thin 0.5 pt, medium 1 pt, thick 2 pt. */
export type TableLineWeight = 'thin' | 'medium' | 'thick'

/** 'rule' is the text color mixed 20% into the page fill, 'text' the text color, 'accent' the document accent,
 *  'custom' the edge's own `hex`. The named colors resolve when the document is written. */
export type TableLineColor = 'rule' | 'text' | 'accent' | 'custom'

export interface TableLineStyle {
   weight: TableLineWeight
   color:  TableLineColor
   /** `#rrggbb`, with 'custom' only, where it is required. */
   hex?:   string
}

/** A horizontal boundary of a table: its top edge ('top'), the edge under its header ('head'), the edge under
 *  body row `n - 1` (`n` from 1; the last is the table's bottom edge), or the edge between two printed items of
 *  its repeated rows ('between'). A repeated range's top and bottom edges print once, around its items. */
export type TableRowBoundary = 'top' | 'head' | 'between' | number

/** The row a vertical edge runs along: the header, or a body row, which prints it for every item it repeats for. */
export type TableEdgeRow = 'header' | number

/** Where one edge of a table's cell grid sits: a horizontal edge over one column, or a vertical edge (boundary 0
 *  is the left edge, the column count the right edge) along one row. */
export type TableEdgePosition =
   | { axis: 'horizontal'; line: TableRowBoundary; column: number }
   | { axis: 'vertical';   boundary: number; row: TableEdgeRow }

/** One drawn edge of a table with custom lines. */
export type TableLineEdge = TableEdgePosition & TableLineStyle

// ==== Styles ====

/** `#rrggbb`, or 'accent' for whatever the document's accent is. */
export type StyleColor = string

/** What a style sets of its text. An absent field follows the base look, relative to Body; an empty look is never
 *  stored. */
export interface TextLook {
   font?:         StyleFont
   sizePt?:       number
   weight?:       StyleWeight
   italic?:       boolean
   color?:        StyleColor
   spaceAbovePt?: number
   spaceBelowPt?: number
}

export interface HeadingLook extends TextLook {
   lineBelow?: boolean
   /** Turns off the accent bar of the Documint look's level 1; no other heading has one. */
   sideBar?:   false
   /** Turns off the capitals of the Documint look's level 3; no other heading has them. */
   capitals?:  false
}

/** The look of all text, and of the paragraphs. */
export interface BodyLook {
   font?:               StyleFont
   sizePt?:             number
   color?:              StyleColor
   lang?:               string
   /** The multiple of the face's single line (styles/fontFaces.ts), as it was typed. */
   lineSpacing?:        number
   paragraphSpacingPt?: number
   justify?:            boolean
   /** Absent hyphenates justified text only. */
   hyphenate?:          boolean
}

export type HeadingStyleId = 'h1' | 'h2' | 'h3'

/** The looks of the named styles; h1 to h3 are the heading levels, the leaf types h2 to h4. */
export type NamedLooks = { title?: TextLook; quote?: TextLook; caption?: TextLook } & Partial<Record<HeadingStyleId, HeadingLook>>

export type NamedStyleId = keyof NamedLooks

/** A paragraph style the author made: what it sets over Body, an empty look for one setting nothing yet. */
export interface CustomStyle {
   id:   string
   /** Trimmed, and unique in the document with accents and letter case ignored. */
   name: string
   look: TextLook
}

export interface TypstStyles {
   /** 'documint' = the Documint look (Inter, the top accent bar, heading rules, callout palette), which a
    *  promoted document keeps. 'plain' = stock Typst defaults, for a document started as Typst. */
   base:              'documint' | 'plain'
   /** `#rrggbb`. Absent = the app's accent. */
   accent?:           string
   /** The accent read from the data, `accent` the fallback. */
   from?:             StylesFrom
   text?:             BodyLook
   named?:            NamedLooks
   /** The author's paragraph styles, in list order. Never empty. */
   custom?:           CustomStyle[]
   /** 'documint-sections' numbers level-1 headings only ("1. Title"), the Documint section numbering; 'all' numbers
    *  every level ("1", "1.1", "1.1.1"). */
   headingNumbering?: 'none' | 'documint-sections' | 'all'
   /** Turns off the numbers of the captions of images and tables, which are on. */
   captionNumbers?:   false
}

// ==== Page masters ====

/** A paper of the paper catalog (paperCatalog.ts), by its id. */
export type NamedPaper =
   | 'a3' | 'a4' | 'a5' | 'a6' | 'iso-b5'
   | 'us-letter' | 'us-legal' | 'us-tabloid' | 'us-executive'
   | 'presentation-16-9' | 'presentation-4-3'
   | 'dl' | 'iso-c5' | 'eu-business-card'

/** A paper of any size, in millimetres, as the page prints: its shape is its own, so a master on it never
 *  carries `landscape`. */
export interface CustomPaper {
   width:  number
   height: number
}

/** A Typst document is always paged: there is no page that grows to its content. */
export type PaperSize = NamedPaper | CustomPaper

/** The pages a scoped part of a master adds to: document page one, or every page after it. */
export type MasterPages = 'first' | 'following'

/** A guide's position: a length from the paper's left or top edge, or a percent of the paper's width (vertical) or
 *  height (horizontal), stored as typed. */
export type GuidePosition =
   | { unit: 'mm'; value: number }
   | { unit: 'pt'; value: number }
   | { unit: 'percent'; value: number }

/** A ruler guide of a page template: shown on every page using the template, in the editor only, never emitted. */
export interface PageGuide {
   /** Unique within its page template; not a node id (guides stay out of the node index). */
   id:        string
   axis:      'vertical' | 'horizontal'
   at:        GuidePosition
   /** A category of the document; absent = Uncategorized. */
   category?: string
   /** `#rrggbb`; absent = its category's color. */
   color?:    string
}

/** What Uncategorized and every guide category carry. */
export interface GuideCategoryState {
   color?:  string
   hidden?: true
   /** Its guides show and snap, but nothing adds, moves or deletes them. */
   locked?: true
}

/** A document-wide group of guides, in the Guides section's order. */
export interface GuideCategory extends GuideCategoryState {
   id:    string
   /** Trimmed, never empty, unique in the document (accents and case folded). */
   name:  string
   color: string
}

/** What a master adds on the pages of one scope, after its every-page content of the same region. */
export interface MasterRegions {
   header?: FlowNode[]
   footer?: FlowNode[]
   items?:  PlacedNode[]
}

/** A page template. Its own header, footer and items print on every page; `first` adds to them on document page
 *  one and `following` on every page after it, so content shared by both parts is stored once. An emptied scoped
 *  list is dropped by the operations. */
export interface PageMaster {
   id:         NodeId
   name:       string
   paper:      PaperSize
   /** The page lies wider than tall. Never set on a custom paper. */
   landscape?: true
   /** Millimetres. */
   margins:    PageMargins
   header?:    FlowNode[]
   footer?:    FlowNode[]
   /** Page-anchored placed items. */
   items:      PlacedNode[]
   first?:     MasterRegions
   following?: MasterRegions
   /** Where the flow starts on document page one, from the top edge of the paper. Stored absolute, so a change
    *  of the top margin never moves page one's text. Absent = the top margin. */
   firstContentTop?: Length
   /** Absent = none; never written empty. Editor only, never emitted. */
   guides?:          PageGuide[]
}

export type MasterRegion = 'header' | 'footer' | 'items'

// #########
// # NODES #
// #########

/** 'h2' is the level-1 heading of a Typst flow (a Documint document uses sections for that level). */
export type LeafType = Exclude<BlockType, 'container'> | 'h2'

/** A leaf's alignment. 'justify' is a text leaf's only. */
export type LeafAlign = NonNullable<Block['align']> | 'justify'

export type DividerForm = 'line' | 'double' | 'ornament'
export type DividerDash = 'solid' | 'dashed' | 'dotted'
export type DividerOrnament = 'dots' | 'diamond' | 'stars'

/** How a divider draws. An absent field is its default (styles/divider.ts), which is never written; an empty one is never
 *  stored. */
export interface DividerLook {
   form?:     Exclude<DividerForm, 'line'>
   weightPt?: number
   color?:    StyleColor
   dash?:     Exclude<DividerDash, 'solid'>
   ornament?: Exclude<DividerOrnament, 'dots'>
}

/** A leaf: the shared Block, minus the container fields and minus `src`, its spacing in points. An image leaf names its
 *  bytes through `asset`. `paragraphFragment` is paginator state and never lives on a model block. */
export type LeafBlock = Omit<Block, 'type' | 'left' | 'right' | 'ratio' | 'src' | 'paragraphFragment' | 'align' | 'spaceAbove' | 'spaceBelow'> & Ruled & Ranged & {
   type:          LeafType
   align?:        LeafAlign
   /** The space above and below the block, in points. Absent = the flow's own spacing. */
   spaceAbovePt?: number
   spaceBelowPt?: number
   asset?:        AssetHash
   /** Text leaves only (JUSTIFIABLE_LEAF_TYPES): the block's own text color, over its style's. */
   color?:        StyleColor
   /** A divider only. */
   divider?:      DividerLook
   /** Table only: sorted by row, never overlapping, at most one with `repeat`. */
   rowBindings?:  TableRowBinding[]
   /** Table only: one entry per column from the first; a missing entry is 'left'. */
   columnAlign?:  ColumnAlign[]
   /** Table only: one track per column. Absent = every column 1fr, equal shares of the table's width. */
   columnWidths?: TrackSize[]
   /** Table only: false prints the header row on the table's first page only. Absent = on every page it spans. */
   headerRepeat?: false
   /** Table only: false prints no header row. Its cells, its lines and where it repeats are kept for when it comes
    *  back. Absent = the header row prints when the table has header cells. */
   headerRow?:    false
   /** Table only. Absent = a rule under the header and under every body row. Kept when the table loses what it
    *  names (a header, a repeat): it then prints nothing there. */
   lines?:        TableLines
   /** Table only, with `lines: 'custom'`: the drawn edges, one per position, in canonical order (tableLines.ts).
    *  Absent = none. */
   lineEdges?:    TableLineEdge[]
   /** Table only: body cells only, sorted by row then column, one entry per cell. */
   cellRules?:    CellRules[]
   /** Image only: how it fills a placed frame it is alone in. Absent = cover. */
   fit?:          ImageFit
   /** Text leaves only (a paragraph, a heading, a callout, a quote): the leaf is a fill-in slot. */
   slot?:         SlotSetting
   /** A paragraph only: the custom style it prints in, over Body. */
   styleId?:      string
   /** Properties read from the data: `image` on an image, `calloutColor` on a callout, `lineColor` on a table, `color`
    *  on a text leaf. */
   from?:         LeafFrom
}

/** How a slot treats text taller than the fixed-size placed frame around it: shrunk to fit, clipped, or printed
 *  past it with a warning. */
export type SlotOverflow = 'shrink' | 'clip' | 'warn'

/** What makes a text leaf a fill-in slot: typeable wherever it lives, masters included, whatever the lock of the
 *  frame around it, and saved empty in a template. Its overflow rule applies when its nearest placed ancestor has
 *  a height. */
export interface SlotSetting {
   label:       string
   /** Editor chrome only, never printed. */
   placeholder: string
   /** A quote only: the placeholder of its source line, editor chrome like `placeholder`. Absent = the stock one. */
   sourcePlaceholder?: string
   overflow?:   SlotOverflow
}

export interface BlockNode extends LeafBlock {
   kind: 'block'
}

export interface GridNode extends Ruled {
   kind:       'grid'
   id:         NodeId
   columns:    TrackSize[]
   rows?:      TrackSize[]
   columnGap?: Length
   /** The space between the rows. Absent = none, the flow's block spacing between the rows of a repeated row. */
   rowGap?:    Length
   /** Where the cells of a row sit when the row is taller than they are. Absent = top. */
   verticalAlign?: 'horizon' | 'bottom'
   /** Row-major. Spans are stored so a span UI needs no migration. */
   cells:      GridCell[]
   /** The grid's one row printed once per item, its columns shared by every item. A grid with spans or more than
    *  one row never repeats. */
   repeat?:    ItemRepeat
   /** A repeated row may split across pages. Absent = each repeated row is kept on one page. */
   splitRows?: true
}

export interface GridCell {
   id:       NodeId
   body:     FlowNode[]
   colSpan?: number
   rowSpan?: number
   fill?:    string
   /** Where what the cell holds sits across it. Absent = the left. */
   align?:   'left' | 'center' | 'right'
   /** Where what the cell holds sits down it. Absent = the grid's `verticalAlign`. */
   verticalAlign?: 'top' | 'horizon' | 'bottom'
   /** Its fill read from the data, `fill` the fallback. */
   from?:    CellFrom
}

/** What a Repeat and a repeated grid row share: the array whose items they print, read from the root of the data,
 *  and the rules tested on each item. */
export interface ItemRepeat {
   array:      DataPath
   /** Visibility picks the items that print, before they are numbered; style rules give each item its looks.
    *  Never an empty object. */
   itemRules?: TargetRules
}

/**
 * A template printed once per printed item of an array. The body is the template of one item: its chips and rules
 * read the item, and an edit to it is an edit to every copy. Its own `rules` read the root and apply to the whole
 * group. A Repeat lives in the main flow's content (never in a page template) and never inside another template.
 */
export interface RepeatNode extends Ruled {
   kind:        'repeat'
   id:          NodeId
   /** Absent while no array is chosen: the Repeat prints nothing. */
   array?:      DataPath
   itemRules?:  TargetRules
   /** Copies per line, side by side, from 2 to 4. Absent = 1, one under the other. */
   columns?:    number
   /** The space between copies, both ways. Absent = the flow's block spacing. */
   gap?:        Length
   /** In points, as on a leaf. */
   spaceAbovePt?: number
   spaceBelowPt?: number
   body:        FlowNode[]
}

export interface ColumnsNode extends Ruled {
   kind:    'columns'
   id:      NodeId
   count:   number
   gutter?: Length
   body:    FlowNode[]
}

export type PlaceAlign =
   | 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'

/** How the template's guard rails hold a placed item outside template mode: 'locked' selects only, 'position'
 *  lets its content be typed and its image replaced but not the frame moved. Absent = free. */
export type PlacedLock = 'locked' | 'position'

/** A frame's border. An absent dash is solid, an absent cap butt, an absent join miter. */
export interface PlacedStroke {
   widthPt: number
   /** `#rrggbb` or `#rrggbbaa`. */
   color:   string
   dash?:   'dashed' | 'dotted'
   cap?:    'round' | 'square'
   join?:   'round' | 'bevel'
}

/** A color at a point of a gradient's run, `at` in [0, 1]. */
export interface GradientStop {
   /** `#rrggbb` or `#rrggbbaa`. */
   color: string
   at:    number
}

/**
 * A shape's fill blending two or more stops, sorted by `at`, over the shape's own bounds. A linear gradient runs
 * along its angle (0 = left to right, turning clockwise) and a conic one starts there; a radial one runs from the
 * center out.
 */
export interface PlacedGradient {
   kind:   'gradient'
   type:   'linear' | 'radial' | 'conic'
   stops:  GradientStop[]
   /** Degrees, linear and conic only. Absent = 0. */
   angle?: number
}

export type TilingPreset = 'stripes' | 'dots' | 'grid' | 'hatch' | 'checks'

/** A shape's fill repeating a preset tile drawn in one color, `spacing` the tile's side. */
export interface PlacedTiling {
   kind:    'tiling'
   preset:  TilingPreset
   /** `#rrggbb` or `#rrggbbaa`. */
   color:   string
   spacing: Length
}

/** What a frame is filled with: a `#rrggbb` or `#rrggbbaa` color, or, on a shape item only, a gradient or a tiling. */
export type PlacedPaint = string | PlacedGradient | PlacedTiling

/** The look of a placed item's frame, which is also a shape's paint. Each part is optional; an empty frame is never
 *  stored. */
export interface PlacedFrame {
   stroke?: PlacedStroke
   /** Rounds a rectangle's corners. */
   radius?: Length
   fill?:   PlacedPaint
   /** The padding between the frame and its body. */
   inset?:  Length
}

/** A point of a path's outline as fractions of its frame's width and height, from the top left. */
export interface PathPoint {
   x: number
   y: number
}

/**
 * A point a path runs through, with the handles that bend the segments on either side of it: `in` toward the
 * segment that ends here, `out` toward the one that starts here, each the control point itself (not an offset). A
 * side with no handle meets the point straight. The point lies in [0, 1] on each axis; a handle may lie outside.
 * Every coordinate sits on a grid of 1e-4.
 */
export interface PathNode extends PathPoint {
   in?:     PathPoint
   out?:    PathPoint
   /** Its two handles stay in line when one is moved. */
   smooth?: true
}

/**
 * What a bodiless placed item draws, sized by its frame: the item's `width` and `height`, painted by its frame's fill
 * and border. A line is as long as the width, turned by the item's rotation, with no height. A polygon is regular and
 * a star alternates its points with notches at `innerRatio` of their radius, the first vertex up for both; their
 * points stretch to fill the frame, so the frame is what they draw. A path runs through two or more nodes, back to
 * its first when closed; its frame is its curve's tight bounds, of zero size on an axis the path does not extend
 * along.
 */
export type PlacedShape =
   | { kind: 'rectangle' }
   | { kind: 'ellipse' }
   | { kind: 'line' }
   | { kind: 'polygon'; sides: number }
   | { kind: 'star'; points: number; innerRatio: number }
   | PathShape

export interface PathShape {
   kind:   'path'
   closed: boolean
   nodes:  PathNode[]
}

/** Where what a placed frame holds sits inside it. The vertical part takes effect in a frame with a height. */
export interface PlacedContentAlign {
   horizontal: 'left' | 'center' | 'right'
   vertical:   'top' | 'horizon' | 'bottom'
}

/**
 * A non-floating placed item. A page item (directly in a master's items list) is anchored to the page by its
 * nine-way `align`. Anywhere else it is a flow item, anchored to the flow node after it (placedAnchors.ts): it
 * stores no `align`, since its horizontal side is its anchor's alignment and its vertical reference is the
 * anchor's top. The anchor is the position itself, so there is no anchor id to dangle.
 *
 * `width` and `height` are the frame and the only size: an image-bodied item sets `width` only and its image
 * keeps no size of its own. Rotation turns the frame about its center; `dx` and `dy` place the unrotated frame.
 */
export interface PlacedNode extends Ruled {
   kind:      'placed'
   id:        NodeId
   /** The item's name in the chrome, trimmed and never empty. Editor only, never emitted. While the item's lone
    *  block is a slot, the slot's label names it instead (placedName.ts). */
   label?:    string
   /** Page items only, where it is required. */
   align?:    PlaceAlign
   dx:        Length
   dy:        Length
   width?:    Length
   height?:   Length
   clip?:     true
   /** Degrees, in (-180, 180], never 0. */
   rotation?: number
   /** Behind the text or in front of it; absent = foreground. It takes effect on a page item and on a flow item
    *  of the main flow outside any placed item (placedLayer.ts); elsewhere the item paints with what holds it. */
   layer?:    'background' | 'foreground'
   /** Page template content only (any master region), the whole subtree under it included. */
   lock?:     PlacedLock
   frame?:    PlacedFrame
   /** Absent = the top left. An image frame has none: its fit places its picture (placedContentAlign.ts). */
   contentAlign?: PlacedContentAlign
   /** The frame's fill and border color read from the data, the frame's own the fallback. */
   from?:     PlacedFrom
   /** A shape item draws this and holds no body, clip, content alignment or padding. */
   shape?:    PlacedShape
   /** A shape item's only: in (0, 1), scaling the alpha of every color it paints. Absent = opaque. */
   opacity?:  number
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

/** A table of contents: the document's headings and their pages. Top level of the main flow only. */
export interface ContentsNode {
   kind:          'contents'
   id:            NodeId
   /** Absent = the document language's word for it; empty = no title prints. */
   title?:        string
   /** The deepest heading level listed; absent = all three. */
   levels?:       1 | 2
   align?:        'left' | 'center' | 'right'
   blockWidth?:   number
   spaceAbovePt?: number
   spaceBelowPt?: number
}

export interface RawNode extends Ruled {
   kind:   'raw'
   id:     NodeId
   source: string
}

/** Page template content only (a master's header, footer or items, at any depth). */
export interface PageNumberNode {
   kind:  'pageNumber'
   id:    NodeId
   style: PageNumberStyle
}

/** The printed document title. It owns its text, so renaming the document never changes the page. Rich text
 *  so it can hold a chip (an invoice number); a title with no mark and no chip is stored as a plain `text`
 *  string, the version 1 form (serialize.ts). */
export interface TitleNode extends Ruled, Ranged {
   kind:          'title'
   id:            NodeId
   richText:      InlineContent
   /** The look and layout the title sets over its style's, as a text leaf's. */
   color?:        StyleColor
   align?:        LeafAlign
   blockWidth?:   number
   spaceAbovePt?: number
   spaceBelowPt?: number
   keepWithNext?: true
   keepTogether?: true
   /** The text color read from the data, `color` the fallback. */
   from?:         TitleFrom
}

export type FlowNode =
   | BlockNode | GridNode | ColumnsNode | RepeatNode | PlacedNode | BreakNode | ContentsNode
   | RawNode | PageNumberNode | TitleNode

export type FlowNodeKind = FlowNode['kind']

// ##############
// # ADDRESSING #
// ##############

/** Where a list of nodes lives. `body` addresses a columns, Repeat or placed node's body; a master region without
 *  `pages` is its every-page list. */
export type ParentRef =
   | { kind: 'flow' }
   | { kind: 'body';         nodeId: NodeId }
   | { kind: 'cell';         gridId: NodeId; cellId: NodeId }
   | { kind: 'masterRegion'; masterId: NodeId; region: MasterRegion; pages?: MasterPages }

/** Which region a node sits in, at any depth: the main flow, or a master's header, footer or items. */
export type RegionKind = 'flow' | MasterRegion

/** Every operation reports the ids it inserted, removed, moved or patched, so an undo step can hand the
 *  node back selected. `document` is the input object itself when nothing changed. */
export interface OperationResult {
   document: TypstDocument
   touched:  NodeId[]
   /** The item chips removed in the same step because they cannot be read where their node now sits (a node moved
    *  out of a template, a repeat stopped or switched to another array), for the caller's toast. Absent when none. */
   pruned?:  number
   /** The property bindings removed in the same step for the same reason (their stored values print again), for the
    *  same toast. Absent when none. */
   prunedBindings?: number
   /** The recursive flags cleared in the same step (a flagged field retyped or moved out of every array of objects,
    *  its enclosing array retyped or deleted), for the same toast. Absent when none. */
   clearedRecursive?: number
   /** The table row ranges that stopped nesting their items in the same step (the child array deleted, retyped or
    *  moved out from under the repeated items), for the same toast. Absent when none. */
   stoppedNesting?: number
   /** The items filters cleared in the same step (a table range that stopped repeating, or was unbound), for the same
    *  toast. Absent when none. */
   clearedFilters?: number
}
