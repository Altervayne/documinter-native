// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'

import { getSnapshot, refreshSnapshot, setSnapshot, subscribeSnapshot } from './snapshot'
import type { ClipboardRead, ClipboardTransport } from './clipboardTransport'

// The synchronous picture of the clipboard a menu enables Paste from.

function transportReading(read: () => Promise<ClipboardRead>): ClipboardTransport {
   return { kind: 'system', write: async () => {}, read }
}

afterEach(() => {
   setSnapshot({ status: 'unknown' })
   vi.useRealTimers()
})

describe('the clipboard snapshot', () => {
   it('records what a look found, and unknown when the look fails', async () => {
      await refreshSnapshot(transportReading(async () => ({ status: 'payload', format: 'typst-nodes', text: 'abcd' })))
      expect(getSnapshot()).toEqual({ status: 'nodes', size: 4 })
      await refreshSnapshot(transportReading(async () => ({ status: 'payload', format: 'documint-blocks', text: 'abcde' })))
      expect(getSnapshot()).toEqual({ status: 'blocks', size: 5 })
      await refreshSnapshot(transportReading(async () => ({ status: 'other' })))
      expect(getSnapshot()).toEqual({ status: 'other' })
      await refreshSnapshot(transportReading(async () => ({ status: 'formatLost' })))
      expect(getSnapshot()).toEqual({ status: 'none' })
      await refreshSnapshot(transportReading(async () => ({ status: 'empty' })))
      expect(getSnapshot()).toEqual({ status: 'none' })
      await refreshSnapshot(transportReading(async () => { throw new Error('denied') }))
      expect(getSnapshot()).toEqual({ status: 'unknown' })
   })

   it('drops a look that a later write overtook', async () => {
      let finish: (read: ClipboardRead) => void = () => {}
      const slow = transportReading(() => new Promise<ClipboardRead>(resolve => { finish = resolve }))
      const look = refreshSnapshot(slow)
      setSnapshot({ status: 'nodes', size: 7 })
      finish({ status: 'empty' })
      await look
      expect(getSnapshot()).toEqual({ status: 'nodes', size: 7 })
   })

   it('watches the window only while something listens, and looks again on focus and after a foreign copy', async () => {
      vi.useFakeTimers()
      const read = vi.fn(async (): Promise<ClipboardRead> => ({ status: 'other' }))
      const transport = transportReading(read)
      window.dispatchEvent(new Event('focus'))
      expect(read).not.toHaveBeenCalled()

      const changes = vi.fn()
      const stop = subscribeSnapshot(changes, transport)
      expect(read).toHaveBeenCalledTimes(1)
      window.dispatchEvent(new Event('focus'))
      expect(read).toHaveBeenCalledTimes(2)

      document.dispatchEvent(new Event('copy'))
      expect(getSnapshot()).toEqual({ status: 'unknown' })
      await vi.advanceTimersByTimeAsync(1)
      expect(read).toHaveBeenCalledTimes(3)
      expect(getSnapshot()).toEqual({ status: 'other' })
      expect(changes).toHaveBeenCalled()

      stop()
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('cut'))
      await vi.advanceTimersByTimeAsync(1)
      expect(read).toHaveBeenCalledTimes(3)
   })
})
