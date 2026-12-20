import { afterEach, describe, it, expect } from 'vitest'

import { EMPTY_QUARANTINE_HISTORY } from './quarantineCompile'
import { exportQuarantineHistory, forgetQuarantineHistory, readQuarantineHistory, writeQuarantineHistory, type TabQuarantineHistory } from './quarantineHistoryStore'
import type { RawNode } from './model/types'

const goodRaw: RawNode = { kind: 'raw', id: 'raw', source: '#rect()' }

const history: TabQuarantineHistory = { lastGoodNodes: new Map([['raw', goodRaw]]), heightsPt: new Map([['raw', 64]]) }

afterEach(() => {
   forgetQuarantineHistory('tab-a')
   forgetQuarantineHistory('tab-b')
})

describe('the quarantine history store', () => {
   it('keeps each tab\'s history apart, the newest write winning', () => {
      writeQuarantineHistory('tab-a', history)
      expect(readQuarantineHistory('tab-a')).toBe(history)
      expect(readQuarantineHistory('tab-b')).toBeUndefined()
      const next: TabQuarantineHistory = { ...history, heightsPt: new Map([['raw', 30]]) }
      writeQuarantineHistory('tab-a', next)
      expect(readQuarantineHistory('tab-a')).toBe(next)
   })

   it('forgets a tab', () => {
      writeQuarantineHistory('tab-a', history)
      forgetQuarantineHistory('tab-a')
      expect(readQuarantineHistory('tab-a')).toBeUndefined()
   })
})

describe('exportQuarantineHistory', () => {
   it('gives an export the tab\'s history, settled', () => {
      writeQuarantineHistory('tab-a', history)
      expect(exportQuarantineHistory('tab-a')).toEqual({ ...history, isEditing: false })
   })

   it('falls back to the empty history for a tab that never compiled, or no tab', () => {
      writeQuarantineHistory('tab-a', history)
      expect(exportQuarantineHistory('tab-b')).toBe(EMPTY_QUARANTINE_HISTORY)
      expect(exportQuarantineHistory(null)).toBe(EMPTY_QUARANTINE_HISTORY)
   })
})
