// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const invoked = vi.hoisted(() => [] as Array<{ pageHash: string }>)
vi.mock('@tauri-apps/api/core', () => ({
   invoke: async (_command: string, args: { pageHash: string }) => {
      invoked.push(args)
      return new Uint8Array([137, 80, 78, 71]).buffer
   },
}))

import { useTypstPreviewCapture, type PreviewCaptureCompile, type PreviewCaptureTab } from './useTypstPreviewCapture'
import { clearSavedTypstContent, noteSavedTypstContent } from '../lib/typst/cardPreview/savedTypstContent'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import type { PreviewStore } from '../lib/typst/cardPreview/previewWriter'
import type { BinderDocumentRecord, DocumentPreviewFacts } from '../types'
import type { TypstPreviewResult } from '../lib/typst/compilePreview'
import type { TypstDocument } from '../lib/typst/model/types'

// The canvas editor's capture: page one of a saved Typst tab is stored once its compile and its save agree, never
// while it is edited, and a scratch tab stores nothing until its first Save.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SAVED_AT = '2026-03-01T10:00:00.000Z'

let container: HTMLDivElement
let root: Root
let rows: Map<string, DocumentPreviewFacts>
let writes: string[]
let store: PreviewStore

function ok(document: TypstDocument, hash: string): PreviewCaptureCompile {
   const result: TypstPreviewResult = { ok: true, pages: [{ hash, widthPt: 595, heightPt: 842 }], errors: [], warnings: [], clickMap: [] }
   return { result, resultDocument: document, resultTitle: 'Report' }
}

function Probe({ compile, tab }: { compile: PreviewCaptureCompile; tab: PreviewCaptureTab }): null {
   useTypstPreviewCapture(compile, tab, store)
   return null
}

async function render(compile: PreviewCaptureCompile, tab: PreviewCaptureTab): Promise<void> {
   await act(async () => { root.render(createElement(Probe, { compile, tab })) })
   // The writer reads the record and writes on later ticks.
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   invoked.length = 0
   rows = new Map()
   writes = []
   clearSavedTypstContent()
   store = {
      getDocumentRecord: async id => ({ id, updatedAt: SAVED_AT, preview: rows.get(id) } as BinderDocumentRecord),
      writeDocumentPreview: async (id, facts, png) => {
         writes.push(png === undefined ? `facts ${facts.hash}` : `image ${facts.hash}`)
         rows.set(id, facts)
      },
      clearDocumentPreview: async id => { rows.delete(id) },
   }
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('useTypstPreviewCapture', () => {
   it('stores nothing for a scratch tab, then page one on its first Save', async () => {
      const typst = buildTypstFixture()
      const scratch: PreviewCaptureTab = { documentId: null, syncedUpdatedAt: null, saveStatus: 'clean', typst, title: 'Report' }
      await render(ok(typst, 'h1'), scratch)
      expect(writes).toEqual([])

      noteSavedTypstContent('doc-1', { typst, title: 'Report', updatedAt: SAVED_AT })
      await render(ok(typst, 'h1'), { ...scratch, documentId: 'doc-1', syncedUpdatedAt: SAVED_AT, saveStatus: 'saved' })

      expect(writes).toEqual(['image h1'])
      expect(invoked).toEqual([{ pageHash: 'h1', pixelsPerPt: 0.75 }])
   })

   it('captures nothing while the tab is edited, and once its save lands', async () => {
      const typst = buildTypstFixture()
      const edited = { ...typst, flow: [] }
      const tab: PreviewCaptureTab = { documentId: 'doc-1', syncedUpdatedAt: SAVED_AT, saveStatus: 'dirty', typst: edited, title: 'Report' }
      await render(ok(edited, 'h2'), tab)
      expect(writes).toEqual([])

      noteSavedTypstContent('doc-1', { typst: edited, title: 'Report', updatedAt: SAVED_AT })
      await render(ok(edited, 'h2'), { ...tab, saveStatus: 'saved' })
      expect(writes).toEqual(['image h2'])
   })

   it('keeps the last good image through a failed compile', async () => {
      const typst = buildTypstFixture()
      const tab: PreviewCaptureTab = { documentId: 'doc-1', syncedUpdatedAt: SAVED_AT, saveStatus: 'clean', typst, title: 'Report' }
      await render(ok(typst, 'h1'), tab)
      const failed: PreviewCaptureCompile = { result: { ...ok(typst, 'h9').result!, ok: false, errors: ['boom'] }, resultDocument: typst, resultTitle: 'Report' }
      await render(failed, tab)

      expect(writes).toEqual(['image h1'])
      expect(rows.get('doc-1')?.hash).toBe('h1')
   })

   it('asks nothing again when the save state alone moves on', async () => {
      const typst = buildTypstFixture()
      noteSavedTypstContent('doc-1', { typst, title: 'Report', updatedAt: SAVED_AT })
      const compile = ok(typst, 'h1')
      const tab: PreviewCaptureTab = { documentId: 'doc-1', syncedUpdatedAt: SAVED_AT, saveStatus: 'saved', typst, title: 'Report' }
      await render(compile, tab)
      let reads = 0
      const read = store.getDocumentRecord
      store.getDocumentRecord = async id => { reads += 1; return read(id) }

      await render(compile, { ...tab, saveStatus: 'clean' })

      expect(reads).toBe(0)
      expect(writes).toEqual(['image h1'])
   })
})
