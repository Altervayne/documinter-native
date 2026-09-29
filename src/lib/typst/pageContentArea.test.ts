import { describe, it, expect } from 'vitest'

import { contentAreaOfPage, lengthToPt, paperSizeOf, ptToMm, PT_PER_MM } from './pageContentArea'
import { contentAreasOfPages, mastersOfPages } from './pageBreakMarkers'
import { regionsInContainers } from './regionGeometry'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { FlowNode, PageMaster, TypstDocument } from './model/types'

const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const round = (value: number): number => Number(value.toFixed(2))

function master(id: string, margin: number, extra: Partial<PageMaster> = {}): PageMaster {
   return { id, name: id, paper: 'a4', margins: { top: margin, right: margin, bottom: margin, left: margin }, items: [], ...extra }
}

function text(id: string): FlowNode {
   return { kind: 'block', id, type: 'p', richText: [{ text: id }] }
}

function box(id: string, page: number, y: number): ClickRegion {
   return { id, page, x: 20 * PT_PER_MM, y, width: 100, height: 14 }
}

function documentOf(flow: FlowNode[], masters: PageMaster[]): TypstDocument {
   return { styles: { base: 'plain' }, masters, flow, assets: {} }
}

describe('contentAreaOfPage', () => {
   it('lies between the margins, and starts where the template says on page one', () => {
      const letter = master('letter', 20, { firstContentTop: { unit: 'mm', value: 51 } })
      const first = contentAreaOfPage(letter, 0, A4)
      const second = contentAreaOfPage(letter, 1, A4)
      expect([round(first.x), round(first.y), round(first.width)]).toEqual([round(20 * PT_PER_MM), round(51 * PT_PER_MM), round(A4.widthPt - 40 * PT_PER_MM)])
      expect(round(first.height)).toBe(round(A4.heightPt - 20 * PT_PER_MM - 51 * PT_PER_MM))
      expect(round(second.y)).toBe(round(20 * PT_PER_MM))
      expect(round(contentAreaOfPage(master('plain', 20), 0, A4).y)).toBe(round(20 * PT_PER_MM))
   })

   it('converts model lengths and rounds points to tenths of a millimetre', () => {
      expect(lengthToPt({ unit: 'pt', value: 12 })).toBe(12)
      expect(round(lengthToPt({ unit: 'mm', value: 10 }))).toBe(28.35)
      expect(lengthToPt({ unit: 'em', value: 2 })).toBe(22)
      expect(ptToMm(28.3465)).toBe(10)
      expect(ptToMm(10)).toBe(3.5)
   })
})

describe('paperSizeOf', () => {
   it('sizes a page by its paper and shape, a custom paper as it is', () => {
      const sizeOf = (extra: Partial<PageMaster>) => {
         const size = paperSizeOf(master('m', 20, extra))
         return [ptToMm(size.widthPt), ptToMm(size.heightPt)]
      }
      expect(sizeOf({ paper: 'presentation-16-9' })).toEqual([167.1, 297])
      expect(sizeOf({ paper: 'presentation-16-9', landscape: true })).toEqual([297, 167.1])
      expect(sizeOf({ paper: 'iso-c5', landscape: true })).toEqual([229, 162])
      expect(sizeOf({ paper: 'dl' })).toEqual([110, 220])
      expect(sizeOf({ paper: { width: 170, height: 240 } })).toEqual([170, 240])
   })
})

describe('the page template of each page', () => {
   const wide = master('wide', 10)
   const flow: FlowNode[] = [
      text('a'), { kind: 'break', id: 'switch', break: 'page', master: 'wide' }, text('b'),
      { kind: 'break', id: 'plain-break', break: 'page' }, text('c'),
   ]

   it('switches from the page after a break that names another template', () => {
      const document = documentOf(flow, [master('main', 20, { firstContentTop: { unit: 'mm', value: 60 } }), wide])
      const clickMap = [box('a', 0, 60), box('b', 1, 40), box('c', 2, 40)]
      const pages = [A4, A4, A4]
      expect(mastersOfPages(document, clickMap, pages).map(entry => entry.id)).toEqual(['main', 'wide', 'wide'])
      expect(contentAreasOfPages(document, clickMap, pages).map(area => round(area.y))).toEqual([round(60 * PT_PER_MM), round(10 * PT_PER_MM), round(10 * PT_PER_MM)])
   })

   it('switches on the break\'s own page when nothing is on it yet', () => {
      const breaks: FlowNode[] = [{ kind: 'break', id: 'cut', break: 'page' }, { kind: 'break', id: 'switch', break: 'page', master: 'wide' }]
      const document = documentOf([text('a'), ...breaks, text('b')], [master('main', 20), wide])
      expect(mastersOfPages(document, [box('a', 0, 60), box('b', 1, 40)], [A4, A4]).map(entry => entry.id)).toEqual(['main', 'wide'])
   })

   it('lays a node across the content area of its own page', () => {
      const document = documentOf(flow, [master('main', 20), wide])
      const regions = regionsInContainers([box('a', 0, 60), box('b', 1, 40)], [A4, A4], document)
      expect(regions.map(region => round(region.x))).toEqual([round(20 * PT_PER_MM), round(10 * PT_PER_MM)])
      expect(regions.map(region => round(region.width))).toEqual([round(A4.widthPt - 40 * PT_PER_MM), round(A4.widthPt - 20 * PT_PER_MM)])
   })
})
