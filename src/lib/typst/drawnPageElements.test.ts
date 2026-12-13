import { describe, expect, it } from 'vitest'

import { createDrawnPageElements, sameFacts } from './drawnPageElements'

// A drawn page keeps its element while text is typed and its facts hold their content, makes a new one when a fact
// changes or outside typing, and calls the handlers of the canvas's last render.

describe('sameFacts', () => {
   it('compares plain data by content', () => {
      const region = { id: 'node', page: 0, x: 1, y: 2, width: 3, height: 4 }
      expect(sameFacts({ regions: [region], selectedId: null }, { regions: [{ ...region }], selectedId: null })).toBe(true)
      expect(sameFacts({ regions: [region] }, { regions: [{ ...region, height: 5 }] })).toBe(false)
      expect(sameFacts(new Map([['node', { state: 'error' }]]), new Map([['node', { state: 'error' }]]))).toBe(true)
      expect(sameFacts(new Map([['node', { state: 'error' }]]), new Map([['node', { state: 'pending' }]]))).toBe(false)
      expect(sameFacts(new Set(['first']), new Set(['first']))).toBe(true)
      expect(sameFacts({ first: 1 }, { first: 1, second: undefined })).toBe(false)
   })

   it('compares functions and React elements by identity', () => {
      const handler = () => undefined
      const element = { $$typeof: Symbol.for('react.transitional.element'), props: {} }
      expect(sameFacts({ handler }, { handler })).toBe(true)
      expect(sameFacts({ handler }, { handler: () => undefined })).toBe(false)
      expect(sameFacts({ toolbar: element }, { toolbar: element })).toBe(true)
      expect(sameFacts({ toolbar: element }, { toolbar: { ...element } })).toBe(false)
   })
})

describe('createDrawnPageElements', () => {
   it('keeps a page element while its facts hold and it keeps', () => {
      const elements = createDrawnPageElements<null>()
      const first = elements.elementOf(0, { regions: [{ id: 'node' }] }, true, () => ({ made: 1 }))
      expect(elements.elementOf(0, { regions: [{ id: 'node' }] }, true, () => ({ made: 2 }))).toBe(first)
      expect(elements.elementOf(1, { regions: [{ id: 'node' }] }, true, () => ({ made: 3 }))).toEqual({ made: 3 })
   })

   it('makes it anew when a fact changes or outside typing', () => {
      const elements = createDrawnPageElements<null>()
      const first = elements.elementOf(0, { selectedId: 'node' }, true, () => ({ made: 1 }))
      const moved = elements.elementOf(0, { selectedId: 'other' }, true, () => ({ made: 2 }))
      expect(moved).not.toBe(first)
      expect(elements.elementOf(0, { selectedId: 'other' }, false, () => ({ made: 3 }))).toEqual({ made: 3 })
   })

   it('hands out the handlers set last', () => {
      const elements = createDrawnPageElements<{ select: () => string }>()
      expect(() => elements.events()).toThrow()
      elements.setEvents({ select: () => 'first' })
      elements.setEvents({ select: () => 'second' })
      expect(elements.events().select()).toBe('second')
   })
})
