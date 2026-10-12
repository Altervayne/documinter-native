// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useSettledNumber } from './useSettledNumber'

// A page's density follows its width only once a zoom has come to rest, so a wheel zoom through many levels asks
// the renderer for one image, not one per level.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SETTLE_MS = 200

let container: HTMLDivElement
let root: Root
let settled = 0

function Probe({ width }: { width: number }) {
   const value = useSettledNumber(width, SETTLE_MS)
   useEffect(() => { settled = value })
   return null
}

function render(width: number): void {
   act(() => root.render(createElement(Probe, { width })))
}

beforeEach(() => {
   vi.useFakeTimers()
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

describe('the density request debounce', () => {
   it('takes the first width at once, so a page never waits for its first image', () => {
      render(0)
      render(760)
      expect(settled).toBe(760)
   })

   it('waits until the zoom has been still before following it, then takes the last width', () => {
      render(760)
      for (const width of [800, 900, 1000, 1200, 1600]) {
         render(width)
         act(() => { vi.advanceTimersByTime(SETTLE_MS / 2) })
         expect(settled).toBe(760)
      }
      act(() => { vi.advanceTimersByTime(SETTLE_MS) })
      expect(settled).toBe(1600)
   })

   it('asks nothing new when the width comes back before it settles', () => {
      render(760)
      render(1200)
      render(760)
      act(() => { vi.advanceTimersByTime(SETTLE_MS * 2) })
      expect(settled).toBe(760)
   })
})
