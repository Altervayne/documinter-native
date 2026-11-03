// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { candidatesAtClient, type CandidateSource } from './candidatesAtClient'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import type { ClickRegion } from './compilePreview'

// A pointer event on a page is read where the page is on screen: the page marked with its index, its template and its
// size in points gives the scale and the origin, wherever the canvas is scrolled or zoomed to.

const DOCUMENT = flowDocument([leaf('para', 'p', { richText: [{ text: 'Hello' }] })], { masters: [testMaster()] })
const REGIONS: ClickRegion[] = [{ id: 'para', page: 1, x: 60, y: 100, width: 200, height: 20 }]

const SOURCE: CandidateSource = { document: DOCUMENT, drawnDocument: DOCUMENT, mode: 'content', selectedId: null, showGuides: false, regions: REGIONS }

let page: HTMLElement
let inside: HTMLElement

beforeEach(() => {
   page = document.createElement('div')
   page.dataset.pageIndex = '1'
   page.dataset.pageMaster = 'master'
   page.dataset.pageWidthPt = '600'
   page.dataset.pageHeightPt = '800'
   inside = document.createElement('button')
   page.appendChild(inside)
   document.body.appendChild(page)
   // Drawn at twice the size, 50 px in from the left and 30 px down.
   vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 50, top: 30, width: 1200, height: 1600, right: 1250, bottom: 1630, x: 50, y: 30, toJSON: () => ({}) })
})

afterEach(() => {
   page.remove()
   vi.restoreAllMocks()
})

describe('candidatesAtClient', () => {
   it('turns the screen point into the points of the page the target sits in, and answers for it', () => {
      // Screen (250, 270) is page point (100, 120): the paragraph's bottom edge; the page scale is 2.
      const found = candidatesAtClient(inside, 250, 270, SOURCE)
      expect(found?.page).toBe(1)
      expect(found?.point).toEqual({ x: 100, y: 120 })
      expect(found?.candidates.map(candidate => candidate.kind === 'node' ? candidate.nodeId : candidate.kind)).toEqual(['para'])
   })

   it('lists nothing where no region lies', () => {
      expect(candidatesAtClient(inside, 1100, 1500, SOURCE)?.candidates).toEqual([])
   })

   it('is null off the pages and for a page with no width yet', () => {
      expect(candidatesAtClient(document.body, 250, 270, SOURCE)).toBeNull()
      expect(candidatesAtClient(null, 250, 270, SOURCE)).toBeNull()
      vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) })
      expect(candidatesAtClient(inside, 250, 270, SOURCE)).toBeNull()
   })
})
