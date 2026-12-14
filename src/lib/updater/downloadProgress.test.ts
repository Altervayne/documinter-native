import { describe, expect, it } from 'vitest'

import { PROGRESS_INTERVAL_MS, createProgressFeed, tallyFraction } from './downloadProgress'

import type { DownloadEvent } from '@tauri-apps/plugin-updater'

const started = (contentLength?: number): DownloadEvent => ({ event: 'Started', data: { contentLength } })
const chunk = (chunkLength: number): DownloadEvent => ({ event: 'Progress', data: { chunkLength } })
const finished: DownloadEvent = { event: 'Finished' }

describe('the progress feed', () => {
   it('sums chunks over the announced size and hands on at most one value per interval, plus the last', () => {
      let clock = 0
      const seen: Array<number | null> = []
      const feed = createProgressFeed(progress => seen.push(progress), () => clock)
      feed(started(100))
      clock += 10
      feed(chunk(25))
      clock += 10
      feed(chunk(25))
      clock += PROGRESS_INTERVAL_MS
      feed(chunk(25))
      feed(finished)
      expect(seen).toEqual([0, 0.75, 1])
   })

   it('reports null while the size is unknown', () => {
      const seen: Array<number | null> = []
      const feed = createProgressFeed(progress => seen.push(progress), () => 0)
      feed(started())
      feed(chunk(10))
      feed(finished)
      expect(seen).toEqual([null, null])
      expect(tallyFraction({ received: 5, total: 0 })).toBeNull()
   })
})
