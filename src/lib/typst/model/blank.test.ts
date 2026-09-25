import { describe, it, expect } from 'vitest'

import { blankTypstDocument } from './blank'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { isEmptyTypstDocument } from './text'
import { sequentialIds } from './fixtures'

describe('blankTypstDocument', () => {
   it('holds one master, an empty title and one empty paragraph, on stock styles', () => {
      const document = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('new') })
      expect(document.styles).toEqual({ base: 'plain' })
      expect(document.masters).toHaveLength(1)
      expect(document.flow.map(node => node.kind)).toEqual(['title', 'block'])
      expect(document.flow[1]).toMatchObject({ type: 'p', richText: [] })
      expect(isEmptyTypstDocument(document)).toBe(true)
   })

   it('shapes the master from the page format chosen at creation', () => {
      const unformatted = blankTypstDocument({ masterName: 'Page', newId: sequentialIds('a') })
      expect(unformatted.masters[0]).toMatchObject({ paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(unformatted.masters[0].landscape).toBeUndefined()
      const infinite = blankTypstDocument({ format: { kind: 'infinite', margins: { top: 1, right: 2, bottom: 3, left: 4 } }, masterName: 'Page', newId: sequentialIds('d') })
      expect(infinite.masters[0]).toMatchObject({ paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 } })
      expect(infinite.masters[0].landscape).toBeUndefined()
      const landscape = blankTypstDocument({ format: { kind: 'a4-landscape', margins: { top: 5, right: 6, bottom: 7, left: 8 } }, masterName: 'Page', newId: sequentialIds('b') })
      expect(landscape.masters[0]).toMatchObject({ paper: 'a4', landscape: true, margins: { top: 5, right: 6, bottom: 7, left: 8 } })
      expect(blankTypstDocument({ format: { kind: 'a4-portrait' }, masterName: 'Page', newId: sequentialIds('c') }).masters[0].landscape).toBeUndefined()
   })

   it('is a valid payload the reader accepts as it is', () => {
      const document = blankTypstDocument({ masterName: 'Page par défaut', newId: sequentialIds('new') })
      const parsed = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(document))))
      expect(parsed).toEqual({ status: 'ok', document, notices: [] })
   })
})
