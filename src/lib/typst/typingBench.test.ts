import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
   benchRows, emptyBenchSamples, isTypingBenchEnabled, noteBenchLine, runTypingBench, setTypingBenchEnabled, stallMaxKeys,
} from './typingBench'

const COMPILE_LINE = '[typst-perf] react 1.0 | flush 0.5 | prepare 2.0 | emit 3.0 | ipc 4.0 | compile 20.0 | render 1.0 | regions - | geometry - | raster - | transfer - | decode - | paint 5.0 | total 120.5 ms | bytes 1.0 kB / 2.0 kB | skipped 0 | send 1.0 | rust 2.0 | return 1.0 | apply wait 0.5 | coalesce - ms | spans key task 1.2 x10 | key handover 3.4 x2'

beforeEach(() => {
   const stored = new Map<string, string>()
   vi.stubGlobal('localStorage', {
      getItem:    (key: string) => stored.get(key) ?? null,
      setItem:    (key: string, value: string) => { stored.set(key, value) },
      removeItem: (key: string) => { stored.delete(key) },
   })
})

afterEach(() => {
   vi.unstubAllGlobals()
})

describe('noteBenchLine', () => {
   it('files an echo line, a long frame and a compile line under their metrics', () => {
      const samples = emptyBenchSamples()
      noteBenchLine(samples, '[typst-perf] echo shown 9.5 ms after the key (draw 0.4 ms) | text | gate shows: ok | x', 1500)
      noteBenchLine(samples, '[typst-perf] long frame 80.0 ms (blocking 60.0, render 3.0, layout 2.0)', 1600)
      noteBenchLine(samples, COMPILE_LINE, 1700)
      expect(samples.metrics['key to echo']).toEqual([9.5])
      expect(samples.metrics['long frame']).toEqual([80])
      expect(samples.metrics['key to true pixels']).toEqual([120.5])
      expect(samples.metrics['hand-over']).toEqual([3.4])
      expect(samples.landings).toEqual([{ atMs: 1700, waitMs: 120.5 }])
   })

   it('ignores a redraw echo line and any other line', () => {
      const samples = emptyBenchSamples()
      noteBenchLine(samples, '[typst-perf] echo shown redraw (draw 0.4 ms) | text', 10)
      noteBenchLine(samples, '[typst-perf] resync: pages', 10)
      expect(samples.metrics['key to echo']).toEqual([])
      expect(samples.landings).toEqual([])
   })
})

describe('benchRows', () => {
   it('gives the count, p50, p95 and max of each metric, and nulls for an empty one', () => {
      const samples = emptyBenchSamples()
      samples.metrics['key task'] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
      const rows = benchRows(samples)
      const task = rows.find(row => row.metric === 'key task')
      expect(task).toEqual({ metric: 'key task', count: 10, p50: 5, p95: 10, max: 10 })
      expect(rows.find(row => row.metric === 'long frame')).toEqual({ metric: 'long frame', count: 0, p50: null, p95: null, max: null })
   })
})

describe('stallMaxKeys', () => {
   it('rounds the wait up to keys and drops the first second', () => {
      const samples = emptyBenchSamples()
      samples.landings = [{ atMs: 500, waitMs: 900 }, { atMs: 2000, waitMs: 120 }, { atMs: 3000, waitMs: 90 }]
      expect(stallMaxKeys(samples, 100)).toBe(2)
   })

   it('is 0 with no landing', () => {
      expect(stallMaxKeys(emptyBenchSamples())).toBe(0)
   })
})

describe('the bench switch', () => {
   it('is off by default, and a run with it off does nothing', async () => {
      expect(isTypingBenchEnabled()).toBe(false)
      expect(await runTypingBench()).toBeNull()
   })

   it('turns on and off through storage', () => {
      expect(setTypingBenchEnabled(true)).toBe(true)
      expect(isTypingBenchEnabled()).toBe(true)
      setTypingBenchEnabled(false)
      expect(isTypingBenchEnabled()).toBe(false)
   })
})
