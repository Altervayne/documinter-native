// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { useTypstCompile } from './useTypstCompile'
import { forgetQuarantineHistory, readQuarantineHistory } from '../lib/typst/quarantineHistoryStore'
import { flowDocument } from '../lib/typst/emitTestDocuments'
import type { TypstPreviewResult } from '../lib/typst/compilePreview'
import type { RawNode, TypstDocument } from '../lib/typst/model/types'

// The page's compiles leave their quarantine history in the per-tab store, where the export check reads it: the
// compile is stood in for by one that holds the raw block out of every compile but the first.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const compiles = vi.hoisted(() => ({ count: 0 }))

vi.mock('../lib/typst/compilePreview', () => ({
   compileTypstPreview: async (): Promise<TypstPreviewResult> => {
      compiles.count += 1
      const held = compiles.count > 1
      return {
         ok: true, pages: [], errors: [], warnings: [],
         clickMap:    [{ id: 'raw', page: 0, x: 0, y: 0, width: 400, height: held ? 99 : 48 }],
         quarantined: held ? [{ blockId: 'raw', state: 'error', diagnostics: [] }] : [],
      }
   },
   compileTypstPreviewAhead: () => undefined,
   failedPreviewResult: (errors: string[]): TypstPreviewResult => ({ ok: false, pages: [], errors, warnings: [], clickMap: [] }),
}))

const goodRaw: RawNode = { kind: 'raw', id: 'raw', source: '#rect(height: 48pt)' }

let container: HTMLDivElement
let root: Root

function Harness({ document }: { document: TypstDocument }) {
   useTypstCompile('tab-history', { kind: 'typst', document, title: 'Doc' })
   return null
}

async function render(document: TypstDocument): Promise<void> {
   await act(async () => {
      root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness, { document }) }))
   })
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   compiles.count = 0
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   forgetQuarantineHistory('tab-history')
})

describe('useTypstCompile and the quarantine history store', () => {
   it('writes each good compile\'s history under its tab, a held-out block keeping its last good height', async () => {
      await render(flowDocument([goodRaw]))
      expect(readQuarantineHistory('tab-history')?.heightsPt.get('raw')).toBe(48)
      expect(readQuarantineHistory('tab-history')?.lastGoodNodes.get('raw')).toEqual(goodRaw)
      await render(flowDocument([{ ...goodRaw, source: '#(1 +' }]))
      expect(compiles.count).toBeGreaterThan(1)
      expect(readQuarantineHistory('tab-history')?.heightsPt.get('raw')).toBe(48)
      expect(readQuarantineHistory('tab-history')?.lastGoodNodes.get('raw')).toEqual(goodRaw)
   })

   it('keeps the history once the page unmounts, for an export of the tab', async () => {
      await render(flowDocument([goodRaw]))
      act(() => root.unmount())
      root = createRoot(container)
      expect(readQuarantineHistory('tab-history')?.heightsPt.get('raw')).toBe(48)
   })
})
