import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The module keeps its canvas and cache between calls, so each test loads a fresh copy.
async function freshModule() {
   vi.resetModules()
   return import('./textWidth')
}

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('measureTextWidth without a canvas', () => {
   it('estimates from the font size and the length, the same each time', async () => {
      const { measureTextWidth } = await freshModule()
      const short = measureTextWidth('abcd', '11.5px sans-serif')
      expect(short).toBeGreaterThan(0)
      expect(measureTextWidth('abcdefgh', '11.5px sans-serif')).toBeCloseTo(short * 2)
      expect(measureTextWidth('abcd', '23px sans-serif')).toBeCloseTo(short * 2)
      expect(measureTextWidth('abcd', '11.5px sans-serif')).toBe(short)
      expect(measureTextWidth('', '11.5px sans-serif')).toBe(0)
   })
})

describe('measureTextWidth with a canvas', () => {
   const measureText = vi.fn((text: string) => ({ width: text.length * 7 }))
   const listeners: Record<string, () => void> = {}
   const fonts = { addEventListener: (name: string, listener: () => void) => { listeners[name] = listener } }

   beforeEach(() => {
      measureText.mockClear()
      vi.stubGlobal('document', { fonts, createElement: () => ({ getContext: () => ({ font: '', measureText }) }) })
   })

   it('measures each font and text once', async () => {
      const { measureTextWidth } = await freshModule()
      expect(measureTextWidth('hello', '12px a')).toBe(35)
      expect(measureTextWidth('hello', '12px a')).toBe(35)
      expect(measureTextWidth('hello', '14px b')).toBe(35)
      expect(measureTextWidth('hi', '12px a')).toBe(14)
      expect(measureText).toHaveBeenCalledTimes(3)
   })

   it('sets the font before it measures', async () => {
      const contexts: { font: string }[] = []
      vi.stubGlobal('document', {
         fonts,
         createElement: () => ({ getContext: () => {
            const context = { font: '', measureText: (text: string) => ({ width: text.length * (context.font.startsWith('bold') ? 10 : 5) }) }
            contexts.push(context)
            return context
         } }),
      })
      const { measureTextWidth } = await freshModule()
      expect(measureTextWidth('ab', 'bold 12px a')).toBe(20)
      expect(measureTextWidth('ab', '12px a')).toBe(10)
      expect(contexts).toHaveLength(1)
   })

   it('forgets what it measured when a font finishes loading', async () => {
      const { measureTextWidth } = await freshModule()
      measureTextWidth('hello', '12px a')
      listeners.loadingdone()
      measureTextWidth('hello', '12px a')
      expect(measureText).toHaveBeenCalledTimes(2)
   })

   it('keeps answering the same widths after the cache fills and is cleared', async () => {
      const { measureTextWidth } = await freshModule()
      for (let index = 0; index < 20050; index += 1) measureTextWidth(`text ${index}`, '12px a')
      expect(measureTextWidth('text 3', '12px a')).toBe(42)
      expect(measureTextWidth('text 20049', '12px a')).toBe(70)
   })
})
