import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

import { createPageLoadScheduler } from './pageLoadScheduler'

/** A load that stays pending until its `finish` is called. */
function pendingLoad(): { load: () => Promise<void>; started: () => boolean; finish: () => void } {
   let hasStarted = false
   let finish = (): void => {}
   return {
      load: () => {
         hasStarted = true
         return new Promise<void>(resolve => { finish = resolve })
      },
      started: () => hasStarted,
      finish: () => finish(),
   }
}

describe('createPageLoadScheduler', () => {
   beforeEach(() => vi.useFakeTimers())
   afterEach(() => vi.useRealTimers())

   it('counts every page as near where proximity cannot be observed', () => {
      const scheduler = createPageLoadScheduler()
      const onProximityChange = vi.fn()
      scheduler.watch({} as Element, onProximityChange)
      expect(onProximityChange).toHaveBeenCalledWith(true)
   })

   it('runs a load in view at once', () => {
      const scheduler = createPageLoadScheduler()
      const near = pendingLoad()
      scheduler.loadNow(near.load)
      expect(near.started()).toBe(true)
   })

   it('runs idle loads one at a time, in order, once the main thread is idle', async () => {
      const scheduler = createPageLoadScheduler()
      const first = pendingLoad()
      const second = pendingLoad()
      scheduler.loadAtIdle(first.load)
      scheduler.loadAtIdle(second.load)
      expect(first.started()).toBe(false)

      await vi.runOnlyPendingTimersAsync()
      expect(first.started()).toBe(true)
      expect(second.started()).toBe(false)

      first.finish()
      await vi.runAllTimersAsync()
      expect(second.started()).toBe(true)
   })

   it('holds idle loads while a load in view runs', async () => {
      const scheduler = createPageLoadScheduler()
      const near = pendingLoad()
      const idle = pendingLoad()
      scheduler.loadNow(near.load)
      scheduler.loadAtIdle(idle.load)
      await vi.runAllTimersAsync()
      expect(idle.started()).toBe(false)

      near.finish()
      await vi.runAllTimersAsync()
      expect(idle.started()).toBe(true)
   })

   it('drops a cancelled idle load', async () => {
      const scheduler = createPageLoadScheduler()
      const idle = pendingLoad()
      const cancel = scheduler.loadAtIdle(idle.load)
      cancel()
      await vi.runAllTimersAsync()
      expect(idle.started()).toBe(false)
   })
})
