import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { findNode, regionNodeId } from './model/nodeIndex'
import { placedLayoutBox, stackRegions } from './placedGeometry'
import { candidatesAt, isShapeRegion, regionButtonBox } from './selectionCandidates'
import { isPointOnShape } from './shapeHitTest'
import { clickSelection } from './templateMode'

import type { ClickRegion } from './compilePreview'
import type { CanvasMode } from './editPermissions'
import type { NodeId, PlacedNode, PlacedShape, TypstDocument } from './model/types'
import type { CandidateInput, CandidatePage, SelectionCandidate } from './selectionCandidates'

// A letterhead page 600 x 800 pt: a navy header band (locked) with a gold star seal on it, both behind the text, a
// line of seal text in the header, a turned badge and a rule in front, and three vertical guides (one at 170 mm, two at
// 100 mm, one locked and one hidden). The flow holds a reference line on the band, a stamp that moves with the text
// over a paragraph in a container, and a lone paragraph.

const pt = (value: number) => ({ unit: 'pt' as const, value })

function pageItem(id: string, shape: PlacedShape, box: { x: number; y: number; width: number; height?: number }, extra: Partial<PlacedNode> = {}): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: pt(box.x), dy: pt(box.y), width: pt(box.width),
      ...(box.height === undefined ? {} : { height: pt(box.height) }), shape, body: [], ...extra,
   }
}

const BAND = pageItem('band', { kind: 'rectangle' }, { x: 0, y: 0, width: 600, height: 80 }, { label: 'Header band', layer: 'background', lock: 'locked', frame: { fill: '#1f2a44' } })
const SEAL = pageItem('seal', { kind: 'star', points: 5, innerRatio: 0.45 }, { x: 440, y: 10, width: 80, height: 80 }, { label: 'Seal', layer: 'background', frame: { fill: '#c9a227' } })
const BADGE = pageItem('badge', { kind: 'ellipse' }, { x: 250, y: 480, width: 100, height: 40 }, { rotation: 30, frame: { fill: '#2dcea8' } })
const RULE = pageItem('rule', { kind: 'line' }, { x: 50, y: 200, width: 200 }, { frame: { stroke: { widthPt: 1, color: '#1f2a44' } } })

const STAMP: PlacedNode = {
   kind: 'placed', id: 'stamp', label: 'Reference stamp', dx: pt(180), dy: pt(0), width: pt(150), height: pt(50),
   body: [leaf('stampText', 'p', { richText: [{ text: 'CONFIRMED' }] })],
}

const DOCUMENT: TypstDocument = {
   ...flowDocument([
      leaf('refLine', 'p', { richText: [{ text: 'Reference line' }] }),
      STAMP,
      { kind: 'grid', id: 'terms', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'termsCell', body: [leaf('kind', 'p', { richText: [{ text: 'Delivery terms apply.' }] })] }] },
      leaf('lone', 'p', { richText: [{ text: 'Kind regards,' }] }),
   ], {
      masters: [testMaster({
         id:     'letterhead',
         name:   'Letterhead',
         header: [leaf('sealText', 'p', { richText: [{ text: 'Seal text' }] })],
         items:  [BAND, SEAL, BADGE, RULE],
         guides: [
            { id: 'g170', axis: 'vertical', at: { unit: 'mm', value: 170 } },
            { id: 'gLocked', axis: 'vertical', at: { unit: 'mm', value: 100 }, category: 'locked-guides' },
            { id: 'gHidden', axis: 'vertical', at: { unit: 'mm', value: 100 }, category: 'hidden-guides' },
         ],
      })],
   }),
   guideCategories: [
      { id: 'locked-guides', name: 'Fixed', color: '#be185d', locked: true },
      { id: 'hidden-guides', name: 'Off', color: '#0e7490', hidden: true },
   ],
}

// The click map in compile order: a node before the nodes it holds.
const REGIONS: ClickRegion[] = [
   { id: 'sealText', page: 0, x: 470, y: 40, width: 30, height: 12 },
   { id: 'band', page: 0, x: 0, y: 0, width: 600, height: 80 },
   { id: 'seal', page: 0, x: 440, y: 10, width: 80, height: 80 },
   { id: 'badge', page: 0, x: 247, y: 457, width: 106, height: 86, frame: { centerX: 300, centerY: 500, width: 100, height: 40, rotation: 30 } },
   { id: 'rule', page: 0, x: 50, y: 199.5, width: 200, height: 1 },
   { id: 'refLine', page: 0, x: 420, y: 60, width: 120, height: 12 },
   { id: 'stamp', page: 0, x: 200, y: 320, width: 150, height: 50 },
   { id: 'stampText', page: 0, x: 205, y: 325, width: 140, height: 20 },
   { id: 'terms', page: 0, x: 20, y: 300, width: 560, height: 100 },
   { id: 'kind', page: 0, x: 30, y: 310, width: 540, height: 60 },
   { id: 'lone', page: 0, x: 20, y: 600, width: 560, height: 30 },
]

const PAGE: CandidatePage = { index: 0, masterId: 'letterhead', widthPt: 600, heightPt: 800 }

// The guide at 170 mm and the two at 100 mm, in points from the paper's left edge.
const GUIDE_170_X = 170 * 72 / 25.4
const GUIDE_100_X = 100 * 72 / 25.4

interface Setup {
   mode?:          CanvasMode
   selectedId?:    NodeId | null
   showGuides?:    boolean
   scale?:         number
   drawnDocument?: TypstDocument | null
   /** Pass the flow's regions in template mode too, as inert regions. */
   keepInert?:     boolean
}

/** The page's regions as the canvas stacks them in the mode: template mode leaves the flow out. */
function inputFor({ mode = 'content', selectedId = null, showGuides = true, scale = 1, drawnDocument = DOCUMENT, keepInert = false }: Setup = {}): CandidateInput {
   const stacked = stackRegions(DOCUMENT, REGIONS, selectedId)
   const regions = mode === 'template' && !keepInert
      ? stacked.filter(region => findNode(DOCUMENT, regionNodeId(DOCUMENT, region.id))?.region !== 'flow')
      : stacked
   return { document: DOCUMENT, drawnDocument, mode, selectedId, showGuides, regions, scale }
}

function targets(rows: readonly SelectionCandidate[]): string[] {
   return rows.map(row => {
      switch (row.kind) {
         case 'node':     return row.nodeId
         case 'guide':    return `guide:${row.guideId}`
         case 'template': return `template:${row.masterId}`
      }
   })
}

describe('candidatesAt', () => {
   it('lists the five candidates over the seal with the template open, front to back under their groups', () => {
      const rows = candidatesAt(inputFor({ mode: 'template' }), PAGE, { x: GUIDE_170_X, y: 45 })
      expect(targets(rows)).toEqual(['sealText', 'seal', 'band', 'template:letterhead', 'guide:g170'])
      expect(rows.map(row => row.group)).toEqual(['text', 'back', 'back', 'back', 'guides'])
      expect(rows.map(row => row.chips)).toEqual([[], [], ['locked'], [], []])
      expect(rows[1]).toMatchObject({ kind: 'node', blockKind: 'star', isPageItem: true, name: 'Seal', dot: '#c9a227' })
      expect(rows[2]).toMatchObject({ blockKind: 'rectangle', name: 'Header band', dot: '#1f2a44' })
      expect(rows[3]).toMatchObject({ kind: 'template', name: 'Letterhead', dot: null })
      expect(rows[4]).toMatchObject({ kind: 'guide', axis: 'vertical', masterId: 'letterhead', dot: null })
      expect(rows[4].kind === 'guide' ? rows[4].mm : null).toBeCloseTo(170)
      expect(rows[0]).toMatchObject({ kind: 'node', blockKind: 'paragraph', name: 'Seal text', dot: null })
   })

   it('reads the same spot from a document page: the text line, then the template items with a Template chip', () => {
      const rows = candidatesAt(inputFor({ showGuides: false }), PAGE, { x: 480, y: 65 })
      expect(targets(rows)).toEqual(['refLine', 'seal', 'band'])
      expect(rows.map(row => row.group)).toEqual(['text', 'back', 'back'])
      expect(rows.map(row => row.chips)).toEqual([[], ['template'], ['template', 'locked']])
   })

   it('lists a flow item, then the text under it and the text\'s holders, without what the item holds', () => {
      const rows = candidatesAt(inputFor(), PAGE, { x: 250, y: 330 })
      expect(targets(rows)).toEqual(['stamp', 'kind', 'terms'])
      expect(rows.map(row => row.group)).toEqual(['front', 'text', 'text'])
      expect(rows[0]).toMatchObject({ blockKind: 'placed', isPageItem: false, name: 'Reference stamp', chips: ['flow'], dot: null })
      expect(rows[2]).toMatchObject({ blockKind: 'grid-row', name: '' })
   })

   it('lists what a selected item holds first, as a second click there selects it', () => {
      const rows = candidatesAt(inputFor({ selectedId: 'stamp' }), PAGE, { x: 250, y: 330 })
      expect(targets(rows)).toEqual(['stampText', 'stamp', 'kind', 'terms'])
   })

   it('gives one candidate over a lone paragraph', () => {
      expect(targets(candidatesAt(inputFor(), PAGE, { x: 100, y: 615 }))).toEqual(['lone'])
   })

   it('lists a locked guide with its lock and leaves a hidden one out, and no guide while Guides is off', () => {
      const rows = candidatesAt(inputFor(), PAGE, { x: GUIDE_100_X, y: 700 })
      expect(targets(rows)).toEqual(['guide:gLocked'])
      expect(rows[0].chips).toEqual(['locked'])
      expect(candidatesAt(inputFor({ showGuides: false }), PAGE, { x: GUIDE_100_X, y: 700 })).toEqual([])
   })

   it('lists only the page template and the guides over the flow in template mode, inert regions passed or not', () => {
      expect(targets(candidatesAt(inputFor({ mode: 'template' }), PAGE, { x: 250, y: 330 }))).toEqual(['template:letterhead'])
      expect(targets(candidatesAt(inputFor({ mode: 'template', keepInert: true }), PAGE, { x: 250, y: 330 }))).toEqual(['template:letterhead'])
      expect(targets(candidatesAt(inputFor({ mode: 'template' }), PAGE, { x: GUIDE_100_X, y: 700 }))).toEqual(['template:letterhead', 'guide:gLocked'])
   })

   it('misses a star outside its points and reaches what lies under it', () => {
      expect(targets(candidatesAt(inputFor({ mode: 'template' }), PAGE, { x: 444, y: 14 }))).toEqual(['band', 'template:letterhead'])
   })

   it('hits a shape on its whole box while the page still shows it as it was before an edit', () => {
      const stale = structuredClone(DOCUMENT)
      expect(targets(candidatesAt(inputFor({ mode: 'template', drawnDocument: stale }), PAGE, { x: 444, y: 14 }))).toEqual(['seal', 'band', 'template:letterhead'])
      expect(targets(candidatesAt(inputFor({ mode: 'template', drawnDocument: null }), PAGE, { x: 444, y: 14 }))).toEqual(['seal', 'band', 'template:letterhead'])
   })

   it('hits a turned shape where it is drawn and a line along its halo', () => {
      const along = { x: 300 + 40 * Math.cos(Math.PI / 6), y: 500 + 40 * Math.sin(Math.PI / 6) }
      expect(targets(candidatesAt(inputFor(), PAGE, along))).toEqual(['badge'])
      expect(targets(candidatesAt(inputFor(), PAGE, { x: 340, y: 470 }))).toEqual([])
      expect(targets(candidatesAt(inputFor(), PAGE, { x: 150, y: 204 }))).toEqual(['rule'])
      expect(targets(candidatesAt(inputFor({ scale: 4 }), PAGE, { x: 150, y: 204 }))).toEqual([])
   })
})

describe('isShapeRegion', () => {
   it('tells a shape item from any other node', () => {
      expect(isShapeRegion(DOCUMENT, 'seal')).toBe(true)
      expect(isShapeRegion(DOCUMENT, 'stamp')).toBe(false)
      expect(isShapeRegion(DOCUMENT, 'kind')).toBe(false)
      expect(isShapeRegion(DOCUMENT, 'gone')).toBe(false)
   })
})

// ##########
// # PARITY #
// ##########

/** Whether a point is inside a region's button as the page draws it, at `scale`. */
function isInButton(region: ClickRegion, scale: number, point: { x: number; y: number }): boolean {
   const box = regionButtonBox(region, scale, PAGE)
   const radians = (box.rotation ?? 0) * Math.PI / 180
   const offsetX = point.x * scale - (box.left + box.width / 2)
   const offsetY = point.y * scale - (box.top + box.height / 2)
   const alongX = offsetX * Math.cos(radians) + offsetY * Math.sin(radians)
   const alongY = -offsetX * Math.sin(radians) + offsetY * Math.cos(radians)
   return Math.abs(alongX) <= box.width / 2 && Math.abs(alongY) <= box.height / 2
}

/** The plain click: the region drawn last that holds the point (a shape only where it is drawn), skipping a region a
 *  click selects nothing on, and what a click on it selects. */
function plainClick(input: CandidateInput, point: { x: number; y: number }): NodeId | null {
   for (const region of [...input.regions].reverse()) {
      const nodeId = regionNodeId(DOCUMENT, region.id)
      const node = findNode(DOCUMENT, nodeId)?.node
      const isHit = node?.kind === 'placed' && node.shape !== undefined
         ? isPointOnShape(node, placedLayoutBox(node, region), point, input.scale)
         : isInButton(region, input.scale, point)
      const selected = isHit ? clickSelection(DOCUMENT, nodeId, input.mode, input.selectedId) : null
      if (selected !== null) return selected
   }
   return null
}

describe('candidatesAt parity with the plain click', () => {
   const setups: Setup[] = [
      { mode: 'content' }, { mode: 'template' }, { mode: 'template', keepInert: true },
      { mode: 'content', selectedId: 'stamp' }, { mode: 'content', selectedId: 'seal' }, { mode: 'template', selectedId: 'seal' },
      { mode: 'content', scale: 2 }, { mode: 'template', scale: 0.5 },
   ]
   for (const setup of setups) {
      it(`puts what a plain click selects first (${JSON.stringify(setup)})`, () => {
         const input = inputFor(setup)
         let checked = 0
         for (let y = 1; y < PAGE.heightPt; y += 6) {
            for (let x = 1; x < PAGE.widthPt; x += 6) {
               const point = { x, y }
               const first = candidatesAt(input, PAGE, point)[0]
               const clicked = plainClick(input, point)
               if (clicked === null) {
                  expect(first?.kind, `at ${x}, ${y}`).not.toBe('node')
               } else {
                  expect(first?.kind === 'node' ? first.nodeId : null, `at ${x}, ${y}`).toBe(clicked)
                  checked += 1
               }
            }
         }
         expect(checked).toBeGreaterThan(100)
      })
   }
})
