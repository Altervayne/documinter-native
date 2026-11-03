/*
 * The block kinds a Typst document shows to its author: one kind per catalog card, Structure row and Block
 * panel header, so the three always name and draw a node the same way. A node maps to its kind here; the
 * catalog lists the kinds that can be inserted, each in a category and at the lowest density that offers it.
 */

// -- Utils Imports --
import { placedOwnName } from './model/placedName'
import { slotOf } from './model/slotSetting'

// -- Type Imports --
import type { InlineContent } from '../../types'
import type { FlowNode } from './model/types'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** A kind the catalog can insert. */
export type CatalogBlockKind =
   | 'paragraph' | 'heading' | 'quote' | 'callout' | 'list' | 'checklist' | 'slot'
   | 'grid-row' | 'columns' | 'repeat' | 'placed' | 'page-break' | 'divider' | 'page-number'
   | 'image' | 'figure' | 'table' | 'graph' | 'diagram'
   | 'math' | 'code' | 'raw'
   | ShapeCardKind

/** A kind a Shapes card inserts: a page item drawing that shape, with nothing in it. */
export type ShapeCardKind = 'rectangle' | 'ellipse' | 'line' | 'polygon' | 'star'

/** A card that inserts nothing: a click runs an action, and it is never dropped. The Path card arms the pen, which
 *  draws the path; the Shape library card opens the library window. */
export type ActionCardKind = 'path' | 'library'

/** Every kind a catalog card can stand for: the kinds it inserts, and the action cards. */
export type CatalogCardKind = CatalogBlockKind | ActionCardKind

/** Every kind a node can read as: the catalog kinds, plus the title, which a document carries but never inserts, and a
 *  path, which only the pen makes. */
export type TypstBlockKind = CatalogBlockKind | 'title' | ActionCardKind

export type CatalogCategory = 'text' | 'layout' | 'media' | 'shapes' | 'advanced'

/** How much of the catalog an author sees, from everyday blocks to the raw escape hatch. */
export type CatalogDensity = 'focused' | 'standard' | 'pro'

export interface CatalogEntry {
   kind:     CatalogCardKind
   category: CatalogCategory
   /** The lowest density that offers the entry. */
   density:  CatalogDensity
}

/** An entry whose card inserts a block, as opposed to one that runs an action. */
export interface InsertingCatalogEntry extends CatalogEntry {
   kind: CatalogBlockKind
}

export interface CatalogFilter {
   density:  CatalogDensity
   category: CatalogCategory | 'all'
   query:    string
}

// #############
// # CONSTANTS #
// #############

/** The catalog in display order. */
export const CATALOG_ENTRIES: readonly CatalogEntry[] = [
   { kind: 'paragraph',  category: 'text',     density: 'focused' },
   { kind: 'heading',    category: 'text',     density: 'focused' },
   { kind: 'quote',      category: 'text',     density: 'focused' },
   { kind: 'callout',    category: 'text',     density: 'focused' },
   { kind: 'list',       category: 'text',     density: 'focused' },
   { kind: 'checklist',  category: 'text',     density: 'focused' },
   { kind: 'slot',       category: 'text',     density: 'standard' },
   { kind: 'grid-row',   category: 'layout',   density: 'standard' },
   { kind: 'columns',    category: 'layout',   density: 'standard' },
   // Focused density (Phase 5) offers it once the document has an Array field; the density levels are not built yet.
   { kind: 'repeat',     category: 'layout',   density: 'standard' },
   { kind: 'placed',     category: 'layout',   density: 'standard' },
   { kind: 'page-break', category: 'layout',   density: 'standard' },
   { kind: 'divider',    category: 'layout',   density: 'standard' },
   { kind: 'page-number', category: 'layout',  density: 'standard' },
   { kind: 'image',      category: 'media',    density: 'focused' },
   { kind: 'figure',     category: 'media',    density: 'standard' },
   { kind: 'table',      category: 'media',    density: 'focused' },
   { kind: 'graph',      category: 'media',    density: 'standard' },
   { kind: 'diagram',    category: 'media',    density: 'standard' },
   { kind: 'rectangle',  category: 'shapes',   density: 'standard' },
   { kind: 'ellipse',    category: 'shapes',   density: 'standard' },
   { kind: 'line',       category: 'shapes',   density: 'standard' },
   { kind: 'polygon',    category: 'shapes',   density: 'standard' },
   { kind: 'star',       category: 'shapes',   density: 'standard' },
   { kind: 'path',       category: 'shapes',   density: 'standard' },
   { kind: 'library',    category: 'shapes',   density: 'standard' },
   { kind: 'math',       category: 'advanced', density: 'standard' },
   { kind: 'code',       category: 'advanced', density: 'standard' },
   { kind: 'raw',        category: 'advanced', density: 'pro' },
]

export const CATALOG_CATEGORIES: readonly CatalogCategory[] = ['text', 'layout', 'media', 'shapes', 'advanced']

export const SHAPE_CARD_KINDS: readonly ShapeCardKind[] = ['rectangle', 'ellipse', 'line', 'polygon', 'star']

const DENSITY_RANK: Record<CatalogDensity, number> = { focused: 0, standard: 1, pro: 2 }

/** The density every insert surface offers (the Blocks panel, the Insert menus). Density levels are not chosen yet,
 *  so it is the Standard set: every block but Raw Typst. */
export const CATALOG_DENSITY: CatalogDensity = 'standard'

// #########
// # NODES #
// #########

/** The kind a node reads as. An image reads as an image whatever its caption, and a slot as the text leaf it is. */
export function kindOfNode(node: FlowNode): TypstBlockKind {
   switch (node.kind) {
      case 'grid':       return 'grid-row'
      case 'columns':    return 'columns'
      case 'repeat':     return 'repeat'
      case 'placed':     return node.shape === undefined ? 'placed' : node.shape.kind
      case 'break':      return 'page-break'
      case 'raw':        return 'raw'
      case 'pageNumber': return 'page-number'
      case 'title':      return 'title'
      case 'block':
         switch (node.type) {
            case 'p':         return 'paragraph'
            case 'h2':
            case 'h3':
            case 'h4':        return 'heading'
            case 'callout':   return 'callout'
            case 'quote':     return 'quote'
            case 'list':      return 'list'
            case 'checklist': return 'checklist'
            case 'hr':        return 'divider'
            case 'image':     return 'image'
            case 'table':     return 'table'
            case 'graph':     return 'graph'
            case 'diagram':   return 'diagram'
            case 'math':      return 'math'
            case 'code':      return 'code'
         }
   }
}

/** Runs as preview text: a chip shows as "{path}". */
function previewOfRuns(runs: InlineContent): string {
   return runs.map(run => run.field !== undefined ? `{${run.field}}` : run.text).join('')
}

/** The plain text a node shows, or '' when it holds none: a leaf's text (a list's first item), a title's text,
 *  a raw node's first line. */
export function nodeTextPreview(node: FlowNode, maxLength: number): string {
   let text = ''
   switch (node.kind) {
      case 'block': text = previewOfRuns(node.richText ?? node.items?.[0]?.richText ?? []); break
      case 'title': text = previewOfRuns(node.richText); break
      case 'raw':   text = node.source.split('\n')[0]; break
      default:      text = ''
   }
   return text.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

// ##########
// # LABELS #
// ##########

export function blockKindLabel(kind: TypstBlockKind, t: T): string {
   switch (kind) {
      case 'paragraph':   return t.typstCatalogParagraph
      case 'heading':     return t.typstCatalogHeading
      case 'quote':       return t.typstCatalogQuote
      case 'callout':     return t.typstCatalogCallout
      case 'list':        return t.typstCatalogList
      case 'checklist':   return t.typstCatalogChecklist
      case 'grid-row':    return t.typstCatalogGridRow
      case 'columns':     return t.typstCatalogColumns
      case 'placed':      return t.typstCatalogPlaced
      case 'rectangle':   return t.typstCatalogRectangle
      case 'ellipse':     return t.typstCatalogEllipse
      case 'line':        return t.typstCatalogLine
      case 'polygon':     return t.typstCatalogPolygon
      case 'star':        return t.typstCatalogStar
      case 'path':        return t.typstCatalogPath
      case 'library':     return t.typstCatalogLibrary
      case 'page-break':  return t.typstCatalogPageBreak
      case 'divider':     return t.typstCatalogDivider
      case 'slot':        return t.typstCatalogSlot
      case 'image':       return t.typstCatalogImage
      case 'figure':      return t.typstCatalogFigure
      case 'table':       return t.typstCatalogTable
      case 'graph':       return t.typstCatalogGraph
      case 'diagram':     return t.typstCatalogDiagram
      case 'math':        return t.typstCatalogMath
      case 'code':        return t.typstCatalogCode
      case 'raw':         return t.typstCatalogRaw
      case 'title':       return t.typstNodeTitle
      case 'repeat':      return t.typstNodeRepeat
      case 'page-number': return t.typstNodePageNumber
   }
}

/** The kind a node's chrome names: a placed item in a page template's items is a page item, and a shape item is the
 *  shape it draws. */
export function nodeKindLabel(node: FlowNode, isPageItem: boolean, t: T): string {
   if (node.kind === 'placed' && node.shape === undefined) return isPageItem ? t.typstPanelPageItem : t.typstCatalogPlaced
   return blockKindLabel(kindOfNode(node), t)
}

/** The name a node carries of its own: its text, a placed item's name, a slot's label, an image's caption; '' when
 *  it has none. */
export function nodeOwnName(node: FlowNode, maxLength: number): string {
   const preview = nodeTextPreview(node, maxLength)
   if (preview !== '') return preview
   const ownName = placedOwnName(node)
   if (ownName !== '') return ownName.slice(0, maxLength)
   const slot = slotOf(node)
   if (slot !== undefined && slot.label.trim() !== '') return slot.label.slice(0, maxLength)
   if (node.kind === 'block' && node.type === 'image' && (node.caption ?? '').trim() !== '') return (node.caption ?? '').slice(0, maxLength)
   return ''
}

/** The name a node goes by in the chrome: its own name, else its kind. */
export function nodeDisplayName(node: FlowNode, t: T, maxLength: number): string {
   const ownName = nodeOwnName(node, maxLength)
   return ownName === '' ? blockKindLabel(kindOfNode(node), t) : ownName
}

export function catalogDescription(kind: CatalogCardKind, t: T): string {
   switch (kind) {
      case 'paragraph':  return t.typstCatalogParagraphInfo
      case 'heading':    return t.typstCatalogHeadingInfo
      case 'quote':      return t.typstCatalogQuoteInfo
      case 'callout':    return t.typstCatalogCalloutInfo
      case 'list':       return t.typstCatalogListInfo
      case 'checklist':  return t.typstCatalogChecklistInfo
      case 'grid-row':   return t.typstCatalogGridRowInfo
      case 'columns':    return t.typstCatalogColumnsInfo
      case 'placed':     return t.typstCatalogPlacedInfo
      case 'rectangle':  return t.typstCatalogRectangleInfo
      case 'ellipse':    return t.typstCatalogEllipseInfo
      case 'line':       return t.typstCatalogLineInfo
      case 'polygon':    return t.typstCatalogPolygonInfo
      case 'star':       return t.typstCatalogStarInfo
      case 'path':       return t.typstCatalogPathInfo
      case 'library':    return t.typstCatalogLibraryInfo
      case 'page-break': return t.typstCatalogPageBreakInfo
      case 'divider':    return t.typstCatalogDividerInfo
      case 'slot':       return t.typstCatalogSlotInfo
      case 'image':      return t.typstCatalogImageInfo
      case 'figure':     return t.typstCatalogFigureInfo
      case 'table':      return t.typstCatalogTableInfo
      case 'graph':      return t.typstCatalogGraphInfo
      case 'diagram':    return t.typstCatalogDiagramInfo
      case 'math':       return t.typstCatalogMathInfo
      case 'code':       return t.typstCatalogCodeInfo
      case 'raw':        return t.typstCatalogRawInfo
      case 'page-number': return t.typstCatalogPageNumberInfo
      case 'repeat':     return t.typstCatalogRepeatInfo
   }
}

export function isShapeCardKind(kind: CatalogBlockKind): kind is ShapeCardKind {
   return (SHAPE_CARD_KINDS as readonly string[]).includes(kind)
}

/** Whether a card runs an action instead of inserting a block: it is never dropped on the page. */
export function isActionCardKind(kind: CatalogCardKind): kind is ActionCardKind {
   return kind === 'path' || kind === 'library'
}

export function isInsertingEntry(entry: CatalogEntry): entry is InsertingCatalogEntry {
   return !isActionCardKind(entry.kind)
}

/** Whether a card inserts into a page template only: offered while the template is open, disabled with a hint
 *  otherwise. */
export function isTemplateOnlyKind(kind: CatalogBlockKind): boolean {
   return kind === 'page-number'
}

export function catalogCategoryLabel(category: CatalogCategory | 'all', t: T): string {
   switch (category) {
      case 'all':      return t.typstCatalogAll
      case 'text':     return t.typstCatalogText
      case 'layout':   return t.typstCatalogLayout
      case 'media':    return t.typstCatalogMedia
      case 'shapes':   return t.typstCatalogShapes
      case 'advanced': return t.typstCatalogAdvanced
   }
}

// ##########
// # FILTER #
// ##########

/** Lower case with the accents stripped, so a query typed without accents still finds an accented name. */
function foldForSearch(text: string): string {
   return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** The search text a query matches: a leading slash is the insert shortcut, not part of the query. */
export function normalizedCatalogQuery(query: string): string {
   return query.trim().replace(/^\//, '').trim()
}

/** Whether the catalog offers a kind at a density. */
export function isOfferedAt(kind: CatalogBlockKind, density: CatalogDensity): boolean {
   return CATALOG_ENTRIES.some(entry => entry.kind === kind && DENSITY_RANK[entry.density] <= DENSITY_RANK[density])
}

/** The entries offered at a density, in a category, whose name or description holds the query. */
export function filterCatalog(filter: CatalogFilter, t: T): CatalogEntry[] {
   const query = foldForSearch(normalizedCatalogQuery(filter.query))
   return CATALOG_ENTRIES.filter(entry => {
      if (DENSITY_RANK[entry.density] > DENSITY_RANK[filter.density]) return false
      if (filter.category !== 'all' && entry.category !== filter.category) return false
      if (query === '') return true
      return foldForSearch(`${blockKindLabel(entry.kind, t)} ${catalogDescription(entry.kind, t)}`).includes(query)
   })
}
