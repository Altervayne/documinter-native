import { describe, expect, it } from 'vitest'

import {
   createPreviewPageStore, holdKeys, mergePreviewPages, pagesWithFields, placeInContainers, releaseHeldKeys,
   type NativeFieldData, type NativePageData, type PreviewPageStore,
} from './previewPageStore'
import { flowDocument, leaf } from './emitTestDocuments'
import { regionsInContainers } from './regionGeometry'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { BlockNode, TypstDocument } from './model/types'

// ###########
// # HELPERS #
// ###########

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const ATOM = (nodeId: string) => `\u0001atom\u0001${nodeId}\u0001{"kind":"richText"}\u00013`

/** The data of one page, its node at the page index it is sent for, naming its one field. */
function pageData(key: string, nodeId: string, page: number): NativePageData {
   const regions: ClickRegion[] = [
      { id: nodeId, page, x: 60, y: 100, width: 31, height: 13 },
      { id: ATOM(nodeId), page, x: 70, y: 100, width: 8, height: 13 },
   ]
   return { key, regions, fields: [`field-${nodeId}`] }
}

/** The one field of a page's node, on page 0 as the compiler sends a field. */
function fieldData(nodeId: string): NativeFieldData {
   return { key: `field-${nodeId}`, page: 0, node: nodeId, field: 'richText', lines: [{ top: 90, baseline: 100, height: 13, clusters: [[0, 1, 60, 6]] }] }
}

/** Merges the pages of `keys` that `sent` names, with their fields. */
function mergeSent(store: PreviewPageStore, keys: readonly string[], sent: readonly string[]) {
   const pages = sent.map(key => pageData(key, nodeOf(key), keys.indexOf(key)))
   return mergePreviewPages(store, keys, pages, sent.map(key => fieldData(nodeOf(key))))
}

/** A response sending every page, as the compiler answers a compile holding nothing. */
function coldMerge(keys: readonly string[]) {
   return mergeSent(createPreviewPageStore(), keys, [...new Set(keys)])
}

const nodeOf = (key: string) => `node-${key}`

// #########
// # MERGE #
// #########

describe('mergePreviewPages', () => {
   it('lays every page out in page order, its atom boxes apart', () => {
      const merged = coldMerge(['a', 'b'])
      expect(merged?.clickMap.map(region => [region.id, region.page])).toEqual([['node-a', 0], ['node-b', 1]])
      expect(merged?.atomBoxes.map(box => [box.nodeId, box.page])).toEqual([['node-a', 0], ['node-b', 1]])
      expect(merged?.textGeometry?.map(field => [field.node, field.page])).toEqual([['node-a', 0], ['node-b', 1]])
   })

   it('merges a delta into what it holds, equal to a full result', () => {
      const store = createPreviewPageStore()
      mergeSent(store, ['a', 'b', 'c'], ['a', 'b', 'c'])
      const held = holdKeys(store)
      expect(held).toEqual({ pages: ['a', 'b', 'c'], fields: ['field-node-a', 'field-node-b', 'field-node-c'] })
      releaseHeldKeys(store, held)
      const merged = mergeSent(store, ['a', 'x', 'c'], ['x'])
      expect(merged).toEqual(coldMerge(['a', 'x', 'c']))
      expect([...store.fields.keys()]).toEqual(['field-node-a', 'field-node-c', 'field-node-x'])
   })

   it('moves a held page to the index it shows at, and reuses its arrays while it stays', () => {
      const store = createPreviewPageStore()
      const first = mergeSent(store, ['a', 'b'], ['a', 'b'])
      const shifted = mergeSent(store, ['n', 'a', 'b'], ['n'])
      expect(shifted).toEqual(coldMerge(['n', 'a', 'b']))
      const again = mergePreviewPages(store, ['n', 'a', 'b'], [])
      expect(again?.clickMap[1]).toBe(shifted?.clickMap[1])
      expect(first?.clickMap[0]).not.toBe(shifted?.clickMap[1])
   })

   it('lays a key two pages share on both', () => {
      const merged = mergePreviewPages(createPreviewPageStore(), ['same', 'same'], [pageData('same', 'blank', 0)], [fieldData('blank')])
      expect(merged?.clickMap.map(region => region.page)).toEqual([0, 1])
      expect(merged?.textGeometry?.map(field => field.page)).toEqual([0, 1])
   })

   it('lays a page out without fields when they were not walked, and says which pages have them', () => {
      const store = createPreviewPageStore()
      const unwalked: NativePageData = { key: 'b', regions: [{ id: 'node-b', page: 1, x: 60, y: 100, width: 31, height: 13 }] }
      const merged = mergePreviewPages(store, ['a', 'b'], [pageData('a', 'node-a', 0), unwalked], [fieldData('node-a')])
      expect(merged?.textGeometry?.map(field => field.node)).toEqual(['node-a'])
      expect(merged?.clickMap.map(region => region.page)).toEqual([0, 1])
      expect([...pagesWithFields(store, ['a', 'b'])]).toEqual([0])
   })

   it('gives up on a field it never received', () => {
      expect(mergePreviewPages(createPreviewPageStore(), ['a'], [pageData('a', 'node-a', 0)])).toBeNull()
   })

   it('gives up on a key it never received', () => {
      expect(mergePreviewPages(createPreviewPageStore(), ['a'], [])).toBeNull()
   })

   it('drops the keys the document left once no compile in flight holds them', () => {
      const store = createPreviewPageStore()
      mergeSent(store, ['a', 'b'], ['a', 'b'])
      const inFlight = holdKeys(store)
      mergePreviewPages(store, ['a'], [])
      expect([...store.pages.keys()]).toEqual(['a', 'b'])
      expect([...store.fields.keys()]).toEqual(['field-node-a', 'field-node-b'])
      releaseHeldKeys(store, inFlight)
      mergePreviewPages(store, ['a'], [])
      expect([...store.pages.keys()]).toEqual(['a'])
      expect([...store.fields.keys()]).toEqual(['field-node-a'])
   })
})

// ##############
// # CONTAINERS #
// ##############

describe('placeInContainers', () => {
   const text = (id: string, fields: Partial<BlockNode> = {}): BlockNode => leaf(id, 'p', { richText: [{ text: id }], ...fields })
   const document: TypstDocument = flowDocument([text('first'), text('second')])
   const clickMap: ClickRegion[] = [
      { id: 'first', page: 0, x: 60, y: 100, width: 31, height: 13 },
      { id: 'second', page: 1, x: 60, y: 100, width: 31, height: 13 },
   ]

   it('places the boxes as regionsInContainers does', () => {
      const store = createPreviewPageStore()
      expect(placeInContainers(store, clickMap, [A4, A4], document)).toEqual(regionsInContainers(clickMap, [A4, A4], document))
   })

   it('reuses a page whose boxes and nodes are unchanged, and places again one whose node changed', () => {
      const store = createPreviewPageStore()
      const before = placeInContainers(store, clickMap, [A4, A4], document)
      const narrower: TypstDocument = { ...document, flow: [document.flow[0], { ...document.flow[1], blockWidth: 50 } as BlockNode] }
      const after = placeInContainers(store, clickMap, [A4, A4], narrower)
      expect(after[0]).toBe(before[0])
      expect(after).toEqual(regionsInContainers(clickMap, [A4, A4], narrower))
      expect(after[1].width).toBeLessThan(before[1].width)
   })

   it('places every box again when they are not in page order', () => {
      const store = createPreviewPageStore()
      const reversed = [clickMap[1], clickMap[0]]
      expect(placeInContainers(store, reversed, [A4, A4], document)).toEqual(regionsInContainers(reversed, [A4, A4], document))
   })
})

// ########
// # COST #
// ########

/** A page of a long memoir: its paragraphs' boxes and its text fields, a cluster per character, each field under a
 *  key of its own. */
function memoirPage(key: string, page: number): { page: NativePageData; fields: NativeFieldData[] } {
   const regions: ClickRegion[] = Array.from({ length: 4 }, (_, index) => ({ id: `p-${page}-${index}`, page, x: 56.7, y: 70 + index * 180, width: 481.9, height: 170.3 }))
   const fields: NativeFieldData[] = regions.map(region => ({
      key:  `${key}-${region.id}`,
      page: 0,
      node: region.id,
      field: 'richText',
      lines: Array.from({ length: 12 }, (_, line) => ({
         top: region.y + line * 14, baseline: region.y + line * 14 + 10.4, height: 13.7,
         clusters: Array.from({ length: 38 }, (_, cluster): [number, number, number, number] => [line * 38 + cluster, line * 38 + cluster + 1, 56.7 + cluster * 6.31, 6.31]),
      })),
   }))
   return { page: { key, regions, fields: fields.map(field => field.key) }, fields }
}

/** A response's JSON for these pages, every field sent. */
function responseJson(keys: readonly string[], pages: { page: NativePageData; fields: NativeFieldData[] }[]): string {
   return JSON.stringify({ pageKeys: keys, pageData: pages.map(sent => sent.page), fieldData: pages.flatMap(sent => sent.fields) })
}

interface MergeInput { pageKeys: string[]; pageData: NativePageData[]; fieldData: NativeFieldData[] }

describe('the merge of a 100-page memoir', () => {
   it('costs the pages an edit changed, not the document', () => {
      const keys = Array.from({ length: 100 }, (_, page) => `page-${page}`)
      const coldJson = responseJson(keys, keys.map((key, page) => memoirPage(key, page)))
      const store = createPreviewPageStore()
      let started = performance.now()
      const cold = JSON.parse(coldJson) as MergeInput
      mergePreviewPages(store, cold.pageKeys, cold.pageData, cold.fieldData)
      const coldMs = performance.now() - started

      const timings: number[] = []
      let deltaBytes = 0
      for (let keystroke = 0; keystroke < 30; keystroke += 1) {
         const edited = [...keys.slice(0, 3), `typed-${keystroke}`, ...keys.slice(4)]
         const deltaJson = responseJson(edited, [memoirPage(`typed-${keystroke}`, 3)])
         deltaBytes = deltaJson.length
         started = performance.now()
         const delta = JSON.parse(deltaJson) as MergeInput
         const merged = mergePreviewPages(store, delta.pageKeys, delta.pageData, delta.fieldData)
         timings.push(performance.now() - started)
         expect(merged?.textGeometry).toHaveLength(400)
      }
      timings.sort((left, right) => left - right)
      const median = timings[Math.floor(timings.length / 2)]
      console.log(`memoir merge: cold ${(coldJson.length / 1024).toFixed(0)} KB in ${coldMs.toFixed(1)} ms, one page ${(deltaBytes / 1024).toFixed(0)} KB in ${median.toFixed(2)} ms`)
      expect(median).toBeLessThan(coldMs)
   })
})
