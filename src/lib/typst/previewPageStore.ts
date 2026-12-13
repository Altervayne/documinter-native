/*
 * What the live preview keeps of the pages the compiler sent. Each page comes under a key naming its data
 * (typst_page_delta.rs): its node boxes, split here once into node, atom and range boxes, and the keys of its text
 * fields, each field kept once under its own key whatever page it prints on. A compile names the page keys and field
 * keys kept, the compiler sends only the pages and fields under other keys, and the merge lays every page out from
 * what is kept, so the result reads as a full one. A page whose fields the compile did not ask for comes without
 * them. A page's arrays are reused while it keeps its key and its index, and so are its boxes placed in their
 * containers while nothing they were placed from changed, so a compile costs what its new pages cost. A key the
 * document no longer shows is dropped once no compile in flight counts on it.
 */

// -- Utils Imports --
import { splitAtomBoxes, type AtomBox, type RangeBox } from './atomBoxes'
import { findCell, findMaster, findNode } from './model/nodeIndex'
import { contentAreasOfPages } from './pageBreakMarkers'
import { contentAreaOfPage, type PageRect } from './pageContentArea'
import { pageRegionsInContainers, regionsInContainers } from './regionGeometry'

// -- Type Imports --
import type { ClickRegion, FieldGeometry, TypstPageDescriptor } from './compilePreview'
import type { NodeId, TypstDocument } from './model/types'

// #########
// # TYPES #
// #########

/** One page's node boxes and the keys of its text fields as the compiler sends them, under the key naming them.
 *  `fields` is absent for a page whose fields were not walked. */
export interface NativePageData {
   key:     string
   regions: ClickRegion[]
   fields?: string[]
}

/** One text field as the compiler sends it, on page 0, under the key naming it. */
export interface NativeFieldData extends FieldGeometry {
   key: string
}

/** One page's boxes and fields, every one of them on the page's index, with the keys of its fields. */
interface PageLayers {
   clickMap:     ClickRegion[]
   atomBoxes:    AtomBox[]
   rangeBoxes:   RangeBox[]
   textGeometry: FieldGeometry[] | undefined
   fieldKeys:    readonly string[]
}

/** The boxes and fields of every page of a compile, in page order. */
export interface MergedPages {
   clickMap:      ClickRegion[]
   atomBoxes:     AtomBox[]
   rangeBoxes:    RangeBox[]
   textGeometry?: FieldGeometry[]
}

/** One page's boxes placed in their containers, with what they were placed from. */
interface PlacedPage {
   regions:      readonly ClickRegion[]
   area:         PageRect | undefined
   dependencies: readonly unknown[]
   placed:       ClickRegion[]
}

/** The page keys and field keys a compile in flight holds. */
export interface HeldKeys {
   pages:  readonly string[]
   fields: readonly string[]
}

export interface PreviewPageStore {
   /** Per key, the page's layers by the page index they carry. */
   pages:   Map<string, Map<number, PageLayers>>
   /** Per key, a text field on page 0. */
   fields:  Map<string, FieldGeometry>
   /** The keys named by each compile still in flight. */
   pending: Set<HeldKeys>
   /** The placed boxes of the last result, by page index. */
   placed:  Map<number, PlacedPage>
}

// ###########
// # HELPERS #
// ###########

/** A page's layers on its index, its fields read from the kept ones; null when one of them is not kept. */
function layersOf(store: PreviewPageStore, data: NativePageData, page: number): PageLayers | null {
   const fieldKeys = data.fields ?? []
   const fields: FieldGeometry[] = []
   for (const key of fieldKeys) {
      const field = store.fields.get(key)
      if (field === undefined) return null
      fields.push(field)
   }
   const textGeometry = data.fields === undefined ? undefined : onPage(fields, page)
   return { ...splitAtomBoxes(data.regions), textGeometry, fieldKeys }
}

function onPage<Item extends { page: number }>(items: readonly Item[], page: number): Item[] {
   return items.map(item => (item.page === page ? item : { ...item, page }))
}

function reindexed(layers: PageLayers, page: number): PageLayers {
   return {
      clickMap:     onPage(layers.clickMap, page),
      atomBoxes:    onPage(layers.atomBoxes, page),
      rangeBoxes:   onPage(layers.rangeBoxes, page),
      textGeometry: layers.textGeometry === undefined ? undefined : onPage(layers.textGeometry, page),
      fieldKeys:    layers.fieldKeys,
   }
}

/** A key's layers on a page index, made from its layers on another index the first time it shows there. */
function layersAt(store: PreviewPageStore, key: string, page: number): PageLayers | null {
   const byPage = store.pages.get(key)
   if (byPage === undefined) return null
   const kept = byPage.get(page)
   if (kept !== undefined) return kept
   const [any] = byPage.values()
   if (any === undefined) return null
   const layers = reindexed(any, page)
   byPage.set(page, layers)
   return layers
}

/** Drops every key the result does not show and no compile in flight names, every index a shown key left, and every
 *  field no kept page and no compile in flight names. */
function evict(store: PreviewPageStore, keys: readonly string[]): void {
   const shown = new Map<string, Set<number>>()
   keys.forEach((key, page) => shown.set(key, (shown.get(key) ?? new Set()).add(page)))
   const named = new Set([...store.pending].flatMap(held => held.pages))
   const namedFields = new Set([...store.pending].flatMap(held => held.fields))
   for (const [key, byPage] of store.pages) {
      const pages = shown.get(key)
      if (pages === undefined) {
         if (!named.has(key)) store.pages.delete(key)
         continue
      }
      for (const page of byPage.keys()) if (!pages.has(page)) byPage.delete(page)
   }
   for (const byPage of store.pages.values()) {
      for (const layers of byPage.values()) layers.fieldKeys.forEach(key => namedFields.add(key))
   }
   for (const key of store.fields.keys()) if (!namedFields.has(key)) store.fields.delete(key)
}

function sameItems(left: readonly unknown[], right: readonly unknown[]): boolean {
   return left.length === right.length && left.every((item, index) => item === right[index])
}

/** The model a node, cell or master id names, null for none. */
function modelOf(document: TypstDocument, id: NodeId): unknown {
   return findNode(document, id)?.node ?? findCell(document, id)?.cell ?? findMaster(document, id)
}

/** What placing a box in its container reads of the document beside its page's content area: the node it names
 *  (or the empty cell), where that sits, and every node, cell or master around it. The document is immutable, so
 *  equal entries read the same model. */
function dependenciesOf(document: TypstDocument, id: NodeId): unknown[] {
   const location = findNode(document, id)
   if (location !== null) {
      return [location.node, location.region, ...Object.values(location.parent), location.ancestors.length, ...location.ancestors.map(ancestor => modelOf(document, ancestor))]
   }
   const cell = findCell(document, id)
   if (cell === null) return [null]
   return [cell.cell, cell.gridId, cell.ancestors.length, ...cell.ancestors.map(ancestor => modelOf(document, ancestor))]
}

/** The content area of every page. A document with one master lays every page out with it, so the page breaks are
 *  not walked. */
function pageContentAreas(document: TypstDocument, clickMap: readonly ClickRegion[], pages: readonly TypstPageDescriptor[]): PageRect[] {
   const [master] = document.masters
   if (document.masters.length === 1) return pages.map((page, index) => contentAreaOfPage(master, index, page))
   return contentAreasOfPages(document, clickMap, pages)
}

/** The boxes of each page, by page index; null when the boxes are not in page order or name a page not compiled. */
function regionsByPage(clickMap: readonly ClickRegion[], pageCount: number): ClickRegion[][] | null {
   const byPage: ClickRegion[][] = Array.from({ length: pageCount }, () => [])
   let last = 0
   for (const region of clickMap) {
      if (region.page < last || region.page >= pageCount) return null
      last = region.page
      byPage[region.page].push(region)
   }
   return byPage
}

// ##############
// # PUBLIC API #
// ##############

export function createPreviewPageStore(): PreviewPageStore {
   return { pages: new Map(), fields: new Map(), pending: new Set(), placed: new Map() }
}

/** The keys a compile about to start holds. They stay kept until `releaseHeldKeys`, whatever another compile
 *  merges meanwhile. */
export function holdKeys(store: PreviewPageStore): HeldKeys {
   const held = { pages: [...store.pages.keys()], fields: [...store.fields.keys()] }
   store.pending.add(held)
   return held
}

export function releaseHeldKeys(store: PreviewPageStore, held: HeldKeys): void {
   store.pending.delete(held)
}

/** Keeps a response's new fields and pages and lays every page out from what is kept, in page order. Null when a
 *  page names a key that was never sent or is gone: the compile then has to ask for every page. */
export function mergePreviewPages(
   store: PreviewPageStore, keys: readonly string[], pageData: readonly NativePageData[], fieldData: readonly NativeFieldData[] = [],
): MergedPages | null {
   for (const { key, ...field } of fieldData) store.fields.set(key, field)
   for (const data of pageData) {
      const page = keys.indexOf(data.key)
      if (page < 0) continue
      const layers = layersOf(store, data, page)
      if (layers === null) return null
      store.pages.set(data.key, new Map([[page, layers]]))
   }
   const merged: MergedPages = { clickMap: [], atomBoxes: [], rangeBoxes: [] }
   const textGeometry: FieldGeometry[] = []
   let hasGeometry = false
   for (const [page, key] of keys.entries()) {
      const layers = layersAt(store, key, page)
      if (layers === null) return null
      merged.clickMap.push(...layers.clickMap)
      merged.atomBoxes.push(...layers.atomBoxes)
      merged.rangeBoxes.push(...layers.rangeBoxes)
      if (layers.textGeometry !== undefined) {
         hasGeometry = true
         textGeometry.push(...layers.textGeometry)
      }
   }
   evict(store, keys)
   return hasGeometry ? { ...merged, textGeometry } : merged
}

/** The pages of a merged result whose fields were walked, by index. */
export function pagesWithFields(store: PreviewPageStore, keys: readonly string[]): Set<number> {
   const pages = new Set<number>()
   keys.forEach((key, page) => {
      if (store.pages.get(key)?.get(page)?.textGeometry !== undefined) pages.add(page)
   })
   return pages
}

/** `regionsInContainers` over a result's boxes, reusing a page's placed boxes while its boxes, its content area and
 *  everything they read of the document are what they were placed from. */
export function placeInContainers(
   store: PreviewPageStore, clickMap: ClickRegion[], pages: TypstPageDescriptor[], document: TypstDocument,
): ClickRegion[] {
   const byPage = regionsByPage(clickMap, pages.length)
   if (byPage === null) {
      store.placed.clear()
      return regionsInContainers(clickMap, pages, document)
   }
   const areas = pageContentAreas(document, clickMap, pages)
   const placed: ClickRegion[] = []
   for (const [page, regions] of byPage.entries()) {
      const area = areas[page]
      const dependencies = regions.flatMap(region => dependenciesOf(document, region.id))
      const kept = store.placed.get(page)
      const isKept = kept !== undefined && sameItems(kept.regions, regions) && kept.area?.x === area?.x &&
         kept.area?.width === area?.width && sameItems(kept.dependencies, dependencies)
      const pagePlaced = isKept ? kept.placed : pageRegionsInContainers(regions, area, document)
      store.placed.set(page, { regions, area, dependencies, placed: pagePlaced })
      placed.push(...pagePlaced)
   }
   for (const page of store.placed.keys()) if (page >= pages.length) store.placed.delete(page)
   return placed
}
