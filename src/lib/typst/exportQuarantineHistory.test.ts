import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

import { checkTypstExport, omittedStandIns } from './exportQuarantine'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { buildTypstFolder } from './exportFolder'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { EMPTY_QUARANTINE_HISTORY, type QuarantineHistory, type QuarantinePanelWording } from './quarantineCompile'
import { forgetQuarantineHistory, writeQuarantineHistory } from './quarantineHistoryStore'
import type { TypstPreviewResult } from './compilePreview'
import type { RawNode } from './model/types'

// The export check compiles with the tab's live quarantine history: the compile is stood in for by one that holds
// the broken raw block out as a stub of the height its history gives it (the default 2.5em of 11 pt without one),
// as the page's compile does.

vi.mock('../platform', () => ({ isTauri: () => true }))

const DEFAULT_STUB_PT = 27.5

const compiledHistories: QuarantineHistory[] = []

vi.mock('./compilePreview', () => ({
   compileTypstPreview: async (_document: unknown, _envelope: unknown, _onInvoke: unknown, history: QuarantineHistory): Promise<TypstPreviewResult> => {
      compiledHistories.push(history)
      return {
         ok: true, pages: [{ hash: 'page', widthPt: 595, heightPt: 842 }], errors: [], warnings: [],
         clickMap:    [{ id: 'broken', page: 0, x: 0, y: 100, width: 400, height: history.heightsPt.get('broken') ?? DEFAULT_STUB_PT }],
         quarantined: [{ blockId: 'broken', state: 'error', diagnostics: [{ message: 'unclosed delimiter', severity: 'error', blockId: 'broken', blockLine: 1 }] }],
      }
   },
}))

const WORDING = {} as QuarantinePanelWording

const brokenRaw: RawNode = { kind: 'raw', id: 'broken', source: 'Broken #(1 +' }
const document = flowDocument([leaf('before', 'p', { richText: [{ text: 'Before' }] }), brokenRaw, leaf('after', 'p', { richText: [{ text: 'After' }] })])

/** What the page's compiles of the tab left: the block's last good version and its height then. */
const pageHistory = { lastGoodNodes: new Map([['broken', { ...brokenRaw, source: '#rect(height: 1cm)' }]]), heightsPt: new Map([['broken', 64.25]]) }

beforeEach(() => { compiledHistories.length = 0 })
afterEach(() => forgetQuarantineHistory('tab'))

describe('checkTypstExport with the tab\'s history', () => {
   it('compiles with the history the page wrote, settled, so the block left out keeps the page stub\'s height', async () => {
      writeQuarantineHistory('tab', pageHistory)
      const check = await checkTypstExport(document, TEST_ENVELOPE, WORDING, 'tab')
      expect(compiledHistories).toEqual([{ ...pageHistory, isEditing: false }])
      expect(check.kind === 'ask' ? check.issues.map(issue => issue.heightPt) : null).toEqual([64.25])
   })

   it('falls back to the empty history for a tab that never compiled, and with no tab', async () => {
      writeQuarantineHistory('other-tab', pageHistory)
      const unknown = await checkTypstExport(document, TEST_ENVELOPE, WORDING, 'tab')
      const none = await checkTypstExport(document, TEST_ENVELOPE, WORDING)
      forgetQuarantineHistory('other-tab')
      expect(compiledHistories).toEqual([EMPTY_QUARANTINE_HISTORY, EMPTY_QUARANTINE_HISTORY])
      for (const check of [unknown, none]) expect(check.kind === 'ask' ? check.issues[0].heightPt : null).toBe(DEFAULT_STUB_PT)
   })

   it('reads the newest history the page wrote', async () => {
      writeQuarantineHistory('tab', pageHistory)
      writeQuarantineHistory('tab', { ...pageHistory, heightsPt: new Map([['broken', 12]]) })
      const check = await checkTypstExport(document, TEST_ENVELOPE, WORDING, 'tab')
      expect(check.kind === 'ask' ? check.issues[0].heightPt : null).toBe(12)
   })

   it('leaves the same empty height in the Single .typ, the Folder and the PDF', async () => {
      writeQuarantineHistory('tab', pageHistory)
      const check = await checkTypstExport(document, TEST_ENVELOPE, WORDING, 'tab')
      const quarantine = omittedStandIns(check.kind === 'ask' ? check.issues : [])
      const gap = '#block(width: 100%, height: 64.25pt)[]'
      const sources = [
         typstDocumentSource(document, TEST_ENVELOPE, quarantine),
         (await buildTypstFolder(document, TEST_ENVELOPE, { quarantine })).source,
         emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null, quarantine)).main,
      ]
      for (const source of sources) expect(source.split(gap)).toHaveLength(2)
   })
})
