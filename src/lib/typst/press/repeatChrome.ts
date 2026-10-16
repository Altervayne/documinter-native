/*
 * What the page and the Block panel say about a repeat's copies, never printed. A repeat is a Repeat or a grid
 * repeating its row; its template prints once per item, each copy boxed apart in the click map (copyRegions.ts).
 * At rest a light bracket runs down the left of the copies on every page they reach. While the group is selected
 * (the repeat itself, or a node of its template) the bracket is at full strength with its tag on the group's first
 * page, each copy has a faint outline, and the selected node of the template carries the selection ring in the copy
 * it was picked in and a linked ring in every other copy drawn. A repeated grid row selected is its own template: its
 * rows take the rings, not the outlines. The Block panel's line names the picked copy, and the selection leaves a
 * copy that no longer prints for the repeat itself. A copy of a Repeat never splits, so one taller than a page runs
 * past the paper's bottom edge, which Typst does silently: the click map reports its overflow, and the page, the
 * Structure panel and the Block panel say so. Read from the compile's boxes, matched to the document as it is.
 */

// -- Utils Imports --
import { regionsOfCopy, sameCopy } from '../copyRegions'
import { fieldAt } from '../model/dataPath'
import { isJsonObject } from '../model/jsonText'
import { findNode, walkDocument } from '../model/nodeIndex'
import { ownRepeatSource } from '../model/pressScope'
import { printedItems } from '../model/ruleEvaluation'
import { holdsTemplate } from '../model/repeatPlacement'
import { activeSampleOf, sampleRoot } from './sampleValues'

// -- Type Imports --
import type { ClickRegion } from '../compilePreview'
import type { JsonValue } from '../model/jsonText'
import type { CopyTrail } from '../copyRegions'
import type { RepeatSource } from '../model/pressScope'
import type { DataPath, FlowNode, NodeId, TypstDocument } from '../model/types'
import type { T } from '../../i18n'

// #########
// # TYPES #
// #########

/** A repeat's bracket on one page: down the left edge of its copies there, in page points. */
export interface GroupBracket {
   holderId: NodeId
   x:        number
   top:      number
   bottom:   number
   /** The repeat or a node of its template is selected. */
   isActive: boolean
   /** The first page the copies reach: the active bracket's tag shows there. */
   showsTag: boolean
}

/** What a page draws for the repeats on it. */
export interface PageRepeatChrome {
   brackets:     GroupBracket[]
   /** The copies of the selected group on the page, each faintly outlined. */
   copyOutlines: ClickRegion[]
   /** The selected node of a template in every copy but the picked one. */
   linkedRings:  ClickRegion[]
}

/** A copy of a Repeat taller than a page in the compile shown: its box on the page it prints on, cut at the page's
 *  body while its ink runs on past the paper's bottom edge. */
export interface TooTallCopy {
   holderId: NodeId
   copy:     CopyTrail
   page:     number
   region:   ClickRegion
}

/** The line under the Block panel's header for a node of a template: how many copies print, which one was picked,
 *  its name and its place among the array's items. Rows for a repeated grid row. */
export interface CopyStatus {
   kind:  'copies' | 'rows'
   count: number
   name:  string
   /** The item's place in the array, from 1, counted before any filter. */
   index: number
   total: number
}

// #############
// # CONSTANTS #
// #############

const NO_CHROME: PageRepeatChrome = { brackets: [], copyOutlines: [], linkedRings: [] }

// ###########
// # HELPERS #
// ###########

/** The printed items of a source in the active sample, and how many items its array holds; null without a sample
 *  to read. */
function itemsOf(document: TypstDocument, source: RepeatSource): { printed: ReturnType<typeof printedItems>; total: number } | null {
   const sample = activeSampleOf(document.press)
   const root = sample === null ? null : sampleRoot(sample.json)
   if (root === null) return null
   const fields = document.press?.fields ?? []
   return { printed: printedItems(fields, source, root), total: printedItems(fields, { array: source.array }, root).length }
}

/** An item's name: the value of its first String field that holds one (the item itself in an array of texts),
 *  else the array's name. */
function itemName(document: TypstDocument, array: DataPath, item: JsonValue | undefined): string {
   if (typeof item === 'string' && item.trim() !== '') return item
   if (item === undefined || !isJsonObject(item)) return array
   for (const field of fieldAt(document.press?.fields ?? [], array)?.fields ?? []) {
      const value = item[field.key]
      if (field.type === 'string' && typeof value === 'string' && value.trim() !== '') return value
   }
   return array
}

// ###########
// # HOLDERS #
// ###########

/** The repeat whose template a node belongs to: the innermost Repeat or repeated grid holding it, or the node itself
 *  when it is a repeated grid (its one row is the template). Null outside every template, and for a Repeat itself. */
export function templateHolderOf(document: TypstDocument, nodeId: NodeId): FlowNode | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   if (location.node.kind === 'grid' && location.node.repeat !== undefined) return location.node
   for (let index = location.ancestors.length - 1; index >= 0; index -= 1) {
      const holder = findNode(document, location.ancestors[index])?.node
      if (holder !== undefined && holdsTemplate(holder)) return holder
   }
   return null
}

/** The repeat whose group a selection makes active: the one whose template holds it, or a Repeat itself. */
function activeHolderOf(document: TypstDocument, selectedId: NodeId | null): NodeId | null {
   if (selectedId === null) return null
   const node = findNode(document, selectedId)?.node
   if (node?.kind === 'repeat') return node.id
   return templateHolderOf(document, selectedId)?.id ?? null
}

/** How many items of a repeat print in the active sample, after its item filter, and how many its array holds; null
 *  for a repeat with no array or without a sample to read. */
export function repeatCountsOf(document: TypstDocument, holderId: NodeId): { printed: number; total: number } | null {
   const node = findNode(document, holderId)?.node
   const source = node === undefined ? null : ownRepeatSource(node)
   const items = source === null ? null : itemsOf(document, source)
   return items === null ? null : { printed: items.printed.length, total: items.total }
}

/** The tag of a repeat's bracket: "For each: exhibitors (6)", or "(3/6)" when its filter leaves some items out. */
export function groupTagText(document: TypstDocument, holderId: NodeId, t: T): string {
   const node = findNode(document, holderId)?.node
   const source = node === undefined ? null : ownRepeatSource(node)
   if (source === null) return ''
   const label = t.typstRepeatBracket.replace('{array}', () => source.array)
   const items = itemsOf(document, source)
   if (items === null) return label
   const count = items.printed.length === items.total ? String(items.total) : `${items.printed.length}/${items.total}`
   return `${label} (${count})`
}

// ##########
// # CHROME #
// ##########

/**
 * Each page's repeat chrome, read in one pass over the click map: every repeat's bracket along its copies on each page
 * (`clickMap` holds a repeat's box per copy beside its box per page), and for the selection (`selectedId`, picked in
 * `selectedCopy`) the outlines of its group's copies and the linked rings of its node in the copies it was not picked
 * in. The picked copy is the one the page rings: `selectedCopy` when the node is drawn in it, else the first drawn.
 */
export function repeatChromeByPage(
   document:     TypstDocument,
   clickMap:     readonly ClickRegion[],
   selectedId:   NodeId | null,
   selectedCopy: CopyTrail | null,
): ReadonlyMap<number, PageRepeatChrome> {
   const holders = new Set<NodeId>()
   walkDocument(document, ({ node }) => { if (holdsTemplate(node) && ownRepeatSource(node) !== null) holders.add(node.id) })
   if (holders.size === 0) return new Map()

   const activeId = activeHolderOf(document, selectedId)
   const isRowSelected = activeId !== null && activeId === selectedId && findNode(document, activeId)?.node.kind === 'grid'
   const outlines = activeId !== null && !isRowSelected
   const ringsLinked = (activeId !== null && activeId !== selectedId) || isRowSelected
   const picked = ringsLinked && selectedId !== null ? regionsOfCopy(clickMap, selectedId, selectedCopy)[0]?.copy ?? null : null

   const pages = new Map<number, PageRepeatChrome>()
   const extents = new Map<string, { holderId: NodeId; page: number; x: number; top: number; bottom: number }>()
   const firstPages = new Map<NodeId, number>()
   const chromeOn = (page: number): PageRepeatChrome => {
      let chrome = pages.get(page)
      if (chrome === undefined) {
         chrome = { brackets: [], copyOutlines: [], linkedRings: [] }
         pages.set(page, chrome)
      }
      return chrome
   }
   for (const region of clickMap) {
      if (region.copy === undefined) continue
      if (holders.has(region.id)) {
         const key = `${region.id}@${region.page}`
         const extent = extents.get(key)
         if (extent === undefined) extents.set(key, { holderId: region.id, page: region.page, x: region.x, top: region.y, bottom: region.y + region.height })
         else {
            extent.x = Math.min(extent.x, region.x)
            extent.top = Math.min(extent.top, region.y)
            extent.bottom = Math.max(extent.bottom, region.y + region.height)
         }
         firstPages.set(region.id, Math.min(firstPages.get(region.id) ?? region.page, region.page))
         if (outlines && region.id === activeId) chromeOn(region.page).copyOutlines.push(region)
      }
      if (ringsLinked && region.id === selectedId && !sameCopy(region.copy, picked)) chromeOn(region.page).linkedRings.push(region)
   }
   for (const extent of extents.values()) {
      chromeOn(extent.page).brackets.push({
         holderId: extent.holderId,
         x:        extent.x,
         top:      extent.top,
         bottom:   extent.bottom,
         isActive: extent.holderId === activeId,
         showsTag: firstPages.get(extent.holderId) === extent.page,
      })
   }
   return pages
}

/** One page's chrome out of repeatChromeByPage, nothing when the page has none. */
export function repeatChromeOn(chrome: ReadonlyMap<number, PageRepeatChrome>, page: number): PageRepeatChrome {
   return chrome.get(page) ?? NO_CHROME
}

// ############
// # TOO TALL #
// ############

/** The copies of the Repeats taller than a page in a compile's click map, in the map's order, each once (a copy never
 *  splits, so it prints on one page). A repeated grid row's copies are rows, which break across pages: never here. */
export function tooTallCopies(document: TypstDocument, clickMap: readonly ClickRegion[]): TooTallCopy[] {
   const found: TooTallCopy[] = []
   for (const region of clickMap) {
      if (region.copy === undefined || region.overflow === undefined) continue
      if (findNode(document, region.id)?.node.kind !== 'repeat') continue
      if (found.some(entry => entry.holderId === region.id && sameCopy(entry.copy, region.copy))) continue
      found.push({ holderId: region.id, copy: region.copy, page: region.page, region })
   }
   return found
}

/** The name of the item a copy of a repeat prints in the active sample (its first String field, see `itemName`),
 *  or null when the sample holds no such item. */
export function copyItemName(document: TypstDocument, holderId: NodeId, copy: CopyTrail): string | null {
   const node = findNode(document, holderId)?.node
   const source = node === undefined ? null : ownRepeatSource(node)
   const items = source === null ? null : itemsOf(document, source)
   const printed = items?.printed.find(context => context.trail?.[0] === copy[0])
   return source === null || printed === undefined ? null : itemName(document, source.array, printed.item)
}

// ##########
// # STATUS #
// ##########

/** The item a node of a template prints in the copy picked (`copy`), else in the first copy that prints, with the
 *  array it belongs to. Null for a node outside every template and while no copy prints. */
export function copyItemOf(document: TypstDocument, nodeId: NodeId, copy: CopyTrail | null): { array: DataPath; item: JsonValue | undefined } | null {
   const holder = templateHolderOf(document, nodeId)
   const source = holder === null ? null : ownRepeatSource(holder)
   const items = source === null ? null : itemsOf(document, source)
   if (source === null || items === null || items.printed.length === 0) return null
   const shown = items.printed.find(context => copy !== null && context.trail?.[0] === copy[0]) ?? items.printed[0]
   return { array: source.array, item: shown.item }
}

/** The line for a selected node of a template, in the copy picked (`copy`), else in the first copy that prints. Null
 *  for a node outside every template, for a Repeat itself, and while no copy prints. */
export function copyStatusOf(document: TypstDocument, nodeId: NodeId, copy: CopyTrail | null): CopyStatus | null {
   const holder = templateHolderOf(document, nodeId)
   const source = holder === null ? null : ownRepeatSource(holder)
   const items = source === null ? null : itemsOf(document, source)
   if (holder === null || source === null || items === null || items.printed.length === 0) return null
   const shown = items.printed.find(context => copy !== null && context.trail?.[0] === copy[0]) ?? items.printed[0]
   const index = shown.trail?.[0] ?? 0
   return {
      kind:  holder.kind === 'grid' ? 'rows' : 'copies',
      count: items.printed.length,
      name:  itemName(document, source.array, shown.item),
      index: index + 1,
      total: items.total,
   }
}

/** The status line's words. */
export function copyStatusText(status: CopyStatus, t: T): string {
   return (status.kind === 'rows' ? t.typstTemplateOfRows : t.typstTemplateOfCopies)
      .replace('{count}', () => String(status.count))
      .replace('{name}', () => status.name)
      .replace('{index}', () => String(status.index))
      .replace('{total}', () => String(status.total))
}

// #############
// # SELECTION #
// #############

/** Where the selection goes once a compile of the document as it is no longer prints the copy it was picked in (a
 *  sample switched, an array emptied, a filter set): the repeat itself, never another copy. Null while the copy
 *  prints, or for a selection in no copy. Read on the repeat's own box of the copy, so a node a rule hides in that
 *  copy keeps its selection. */
export function selectionLeavingCopy(document: TypstDocument, clickMap: readonly ClickRegion[], nodeId: NodeId | null, copy: CopyTrail | null): NodeId | null {
   if (nodeId === null || copy === null) return null
   const holder = templateHolderOf(document, nodeId)
   if (holder === null) return null
   return clickMap.some(region => region.id === holder.id && sameCopy(region.copy, copy)) ? null : holder.id
}
