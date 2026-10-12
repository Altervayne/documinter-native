import { describe, it, expect } from 'vitest'

import { blankTypstDocument } from './blank'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { isEmptyTypstDocument } from './text'
import { sequentialIds } from './fixtures'
import type { PageShape } from '../paperCatalog'

describe('blankTypstDocument', () => {
   it('holds one master and one empty paragraph, on stock styles', () => {
      const document = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('new') })
      expect(document.styles).toEqual({ base: 'plain' })
      expect(document.masters).toHaveLength(1)
      expect(document.flow.map(node => node.kind)).toEqual(['block'])
      expect(document.flow[0]).toMatchObject({ type: 'p', richText: [] })
      expect(isEmptyTypstDocument(document)).toBe(true)
   })

   it('puts the master on the paper chosen at creation, margins scaled to it', () => {
      const unformatted = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('a') })
      expect(unformatted.masters[0]).toMatchObject({ paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(unformatted.masters[0].landscape).toBeUndefined()
      const landscape = blankTypstDocument({ page: { paper: 'a4', landscape: true }, masterName: 'Page', newId: sequentialIds('b') })
      expect(landscape.masters[0]).toMatchObject({ paper: 'a4', landscape: true, margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      const cases: [PageShape, number][] = [
         [{ paper: 'a5', landscape: false }, 17.5],
         [{ paper: 'a6', landscape: false }, 12.5],
         [{ paper: 'us-letter', landscape: false }, 20],
         [{ paper: 'presentation-16-9', landscape: true }, 20],
         [{ paper: 'iso-c5', landscape: true }, 19.5],
         [{ paper: 'dl', landscape: true }, 13],
         [{ paper: 'eu-business-card', landscape: true }, 6.5],
         [{ paper: { width: 170, height: 240 }, landscape: false }, 20],
         [{ paper: { width: 60, height: 90 }, landscape: false }, 7],
      ]
      for (const [page, margin] of cases) {
         const master = blankTypstDocument({ page, masterName: 'Page', newId: sequentialIds('c') }).masters[0]
         expect(master.paper).toEqual(page.paper)
         expect(master.landscape).toBe(page.landscape && typeof page.paper === 'string' ? true : undefined)
         expect(master.margins).toEqual({ top: margin, right: margin, bottom: margin, left: margin })
      }
   })

   it('lands its margins on the round values of the unit lengths show in', () => {
      const inches = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('e'), lengthUnit: 'in' }).masters[0]
      expect(inches.margins).toEqual({ top: 19.05, right: 19.05, bottom: 19.05, left: 19.05 })
      const points = blankTypstDocument({ page: { paper: 'a6', landscape: false }, masterName: 'Page', newId: sequentialIds('f'), lengthUnit: 'pt' }).masters[0]
      expect(points.margins.top).toBe(12.7)
      const millimetres = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('g'), lengthUnit: 'mm' })
      expect(millimetres).toEqual(blankTypstDocument({ masterName: 'Page', newId: sequentialIds('g') }))
   })

   it('never stores landscape on a custom paper, nor shares the paper object it was given', () => {
      const page: PageShape = { paper: { width: 300, height: 100 }, landscape: true }
      const master = blankTypstDocument({ page, masterName: 'Page', newId: sequentialIds('d') }).masters[0]
      expect(master.landscape).toBeUndefined()
      expect(master.paper).not.toBe(page.paper)
   })

   it('is a valid payload the reader accepts as it is', () => {
      const document = blankTypstDocument({ masterName: 'Page par défaut', newId: sequentialIds('new') })
      const parsed = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(parsed).toEqual({ status: 'ok', document, notices: [] })
   })
})
