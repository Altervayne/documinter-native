// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { isPerfTraceEnabled } from '../lib/typst/perfTrace'
import { clearPerfTraceLog, installPerfTraceChord, installPerfTraceLogCapture, perfTraceLogLines } from '../lib/typst/perfTraceLog'
import { PerfTracePanel } from './PerfTracePanel'

// The perf trace in a build without devtools: the chord turns it on and off, its console lines are kept for the
// panel, which shows and copies them; no typing spike module remains.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   clearPerfTraceLog()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.restoreAllMocks()
})

function chord(): void {
   window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 'T', ctrlKey: true, altKey: true, shiftKey: true, bubbles: true, cancelable: true }))
}

describe('the perf trace without devtools', () => {
   it('turns the trace on and off with Ctrl+Alt+Shift+T, reloading each time', () => {
      const reload = vi.fn()
      installPerfTraceChord(reload)
      chord()
      expect(isPerfTraceEnabled()).toBe(true)
      chord()
      expect(isPerfTraceEnabled()).toBe(false)
      expect(reload).toHaveBeenCalledTimes(2)
   })

   it('keeps the trace lines and the table after one, and shows them in the panel', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {})
      vi.spyOn(console, 'table').mockImplementation(() => {})
      installPerfTraceLogCapture()
      console.log('[typst-perf] total 12.0 ms')
      console.table([{ segment: 'total', p50: 12 }])
      console.log('unrelated')
      console.table([{ kept: false }])
      expect(perfTraceLogLines()).toEqual(['[typst-perf] total 12.0 ms', '  segment total | p50 12'])
      act(() => root.render(createElement(PerfTracePanel)))
      const panel = document.body.querySelector('[data-perf-trace-panel]')
      expect(panel?.textContent).toContain('[typst-perf] total 12.0 ms')
      expect(panel?.textContent).toContain('Copy log')
   })

   it('has no typing spike left', () => {
      expect(Object.keys(import.meta.glob(['../organisms/TypingSpike/**', '../lib/typst/typingSpike/**']))).toEqual([])
   })
})
