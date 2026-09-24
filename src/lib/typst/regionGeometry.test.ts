import { describe, it, expect } from 'vitest'

import { containerWidthOf, regionsInContainers, resizedWidthPercent } from './regionGeometry'
import type { ClickRegion, TypstPageDescriptor } from './compilePreview'
import type { Block, Section } from '../../types'

// ###########
// # HELPERS #
// ###########

const MM = 72 / 25.4
const A4: TypstPageDescriptor = { hash: 'a', widthPt: 595.2756, heightPt: 841.8898 }
const MARGIN = 20 * MM
const CONTENT = A4.widthPt - 2 * MARGIN
const GUTTER = 11

function sectionOf(blocks: Block[]): Section[] {
   return [{ id: 's', title: 'S', collapsed: false, blocks }]
}

/** A glyph-sized box, as the compiler measures a short line of text. */
function measured(id: string, x = MARGIN, width = 31): ClickRegion {
   return { id, page: 0, x, y: 100, width, height: 13 }
}

function spanOf(region: ClickRegion | undefined): [number, number, number | undefined] {
   if (region === undefined) throw new Error('the region is kept')
   return [Number(region.x.toFixed(2)), Number(region.width.toFixed(2)), region.containerWidth === undefined ? undefined : Number(region.containerWidth.toFixed(2))]
}

const round = (value: number): number => Number(value.toFixed(2))

// ############
// # GEOMETRY #
// ############

describe('regionsInContainers', () => {
   it('spans a short one-line paragraph across the page between its margins, keeping its height', () => {
      const [region] = regionsInContainers([measured('p')], [A4], sectionOf([{ id: 'p', type: 'p', richText: [{ text: 'Short.' }] }]), { kind: 'a4-portrait' })
      expect(spanOf(region)).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      expect([region.y, region.height]).toEqual([100, 13])
   })

   it('spans a paragraph in a container column across its cell', () => {
      const container: Block = {
         id: 'box', type: 'container', ratio: 0.25,
         left:  [{ id: 'left', type: 'p', richText: [{ text: 'L' }] }],
         right: [{ id: 'right', type: 'p', richText: [{ text: 'R' }] }],
      }
      const regions = regionsInContainers([measured('box'), measured('left'), measured('right', 300)], [A4], sectionOf([container]), { kind: 'a4-portrait' })
      expect(spanOf(regions[0])).toEqual([round(MARGIN), round(CONTENT), round(CONTENT)])
      expect(spanOf(regions[1])).toEqual([round(MARGIN), round(CONTENT * 0.25), round(CONTENT * 0.25)])
      expect(spanOf(regions[2])).toEqual([round(MARGIN + CONTENT * 0.25 + GUTTER), round(CONTENT * 0.75), round(CONTENT * 0.75)])
   })

   it('gives a narrower block its real width at its alignment', () => {
      const blocks: Block[] = [
         { id: 'center', type: 'p', richText: [{ text: 'Half' }], blockWidth: 50, align: 'center' },
         { id: 'right', type: 'callout', richText: [{ text: 'Third' }], blockWidth: 30, align: 'right', spaceAbove: 1 },
         { id: 'left', type: 'p', richText: [{ text: 'Quarter' }], blockWidth: 25 },
      ]
      const regions = regionsInContainers(blocks.map(block => measured(block.id)), [A4], sectionOf(blocks), { kind: 'a4-portrait' })
      expect(spanOf(regions[0])).toEqual([round(MARGIN + CONTENT / 4), round(CONTENT / 2), round(CONTENT)])
      expect(spanOf(regions[1])).toEqual([round(MARGIN + CONTENT * 0.7), round(CONTENT * 0.3), round(CONTENT)])
      expect(spanOf(regions[2])).toEqual([round(MARGIN), round(CONTENT / 4), round(CONTENT)])
   })

   it('lays out a narrower container before splitting it into columns', () => {
      const container: Block = { id: 'box', type: 'container', ratio: 0.5, blockWidth: 60, align: 'right', left: [], right: [{ id: 'right', type: 'p', richText: [{ text: 'R' }] }] }
      const [, right] = regionsInContainers([measured('box'), measured('right')], [A4], sectionOf([container]), { kind: 'a4-portrait' })
      const grid = { x: MARGIN + CONTENT * 0.4, width: CONTENT * 0.6 }
      expect(spanOf(right)).toEqual([round(grid.x + grid.width / 2 + GUTTER), round(grid.width / 2), round(grid.width / 2)])
   })

   it('keeps the measured size of a figure, with its container', () => {
      const image: Block = { id: 'img', type: 'image', src: 'data:image/png;base64,AAAA', blockWidth: 40, align: 'center' }
      const [region] = regionsInContainers([measured('img', 200, 150)], [A4], sectionOf([image]), { kind: 'a4-portrait' })
      expect(spanOf(region)).toEqual([200, 150, round(CONTENT)])
   })

   it('reads the margins of the format: custom, landscape and the infinite canvas', () => {
      const paragraph = sectionOf([{ id: 'p', type: 'p', richText: [{ text: 'x' }] }])
      const custom = regionsInContainers([measured('p')], [A4], paragraph, { kind: 'a4-portrait', margins: { top: 10, right: 25, bottom: 10, left: 15 } })
      expect(spanOf(custom[0])).toEqual([round(15 * MM), round(A4.widthPt - 40 * MM), round(A4.widthPt - 40 * MM)])
      const landscape: TypstPageDescriptor = { hash: 'l', widthPt: A4.heightPt, heightPt: A4.widthPt }
      expect(spanOf(regionsInContainers([measured('p')], [landscape], paragraph, { kind: 'a4-landscape' })[0]))
         .toEqual([round(MARGIN), round(landscape.widthPt - 2 * MARGIN), round(landscape.widthPt - 2 * MARGIN)])
      const infinite: TypstPageDescriptor = { hash: 'i', widthPt: 413.39, heightPt: 200 }
      expect(spanOf(regionsInContainers([measured('p')], [infinite], paragraph, { kind: 'infinite' })[0]))
         .toEqual([round(20 * MM), round(413.39 - 40 * MM), round(413.39 - 40 * MM)])
   })

   it('leaves a region it cannot place as it is', () => {
      const unknown = measured('gone')
      expect(regionsInContainers([unknown], [A4], sectionOf([]), undefined)).toEqual([unknown])
      const offPage = { ...measured('p'), page: 3 }
      expect(regionsInContainers([offPage], [A4], sectionOf([{ id: 'p', type: 'p' }]), undefined)).toEqual([offPage])
   })
})

// ##########
// # RESIZE #
// ##########

describe('resizedWidthPercent', () => {
   const fullWidth: ClickRegion = { id: 'p', page: 0, x: MARGIN, y: 0, width: CONTENT, height: 13, containerWidth: CONTENT }

   it('measures the new width against the container, so a full-width block halves at half the width', () => {
      expect(resizedWidthPercent(fullWidth, 100, -CONTENT / 2, 10, 100)).toBe(50)
      const half = { ...fullWidth, width: CONTENT / 2 }
      expect(resizedWidthPercent(half, 50, CONTENT / 4, 10, 100)).toBe(75)
   })

   it('starts a figure sized by its height from its real share of the container', () => {
      const image = { ...fullWidth, width: CONTENT * 0.3 }
      expect(resizedWidthPercent(image, 100, 0, 10, 100)).toBe(30)
   })

   it('clamps to the bounds', () => {
      expect(resizedWidthPercent(fullWidth, 100, CONTENT, 10, 100)).toBe(100)
      expect(resizedWidthPercent(fullWidth, 100, -CONTENT, 10, 100)).toBe(10)
   })

   it('reads the container back from the percentage when none is known', () => {
      const region = { ...fullWidth, width: 100, containerWidth: undefined }
      expect(containerWidthOf(region, 50)).toBe(200)
      expect(resizedWidthPercent(region, 50, 20, 10, 100)).toBe(60)
   })
})
