import { describe, expect, it } from 'vitest'

import {
   isPreviewStale, previewCaptureRequestOf, previewFactsOf, previewPixelsPerPt, previewWriteOf,
   PREVIEW_RENDER_VERSION, PREVIEW_WIDTH_PX, type PreviewCaptureInput,
} from './cardPreview'
import { buildTypstFixture } from '../model/fixtures'
import type { DocumentPreviewFacts } from '../../../types'
import type { TypstPreviewResult } from '../compilePreview'

// When a settled compile of a Typst tab may become its card's page one, at what density, and what it writes.

const MM = 72 / 25.4
const SAVED_AT = '2026-03-01T10:00:00.000Z'
const EARLIER = '2026-03-01T09:00:00.000Z'

const document = buildTypstFixture()
const newer = { ...document, flow: [] }

function okResult(pageCount = 3, hash = 'page-one'): TypstPreviewResult {
   const pages = Array.from({ length: pageCount }, (_, index) => ({ hash: index === 0 ? hash : `page-${index}`, widthPt: 595, heightPt: 842 }))
   return { ok: true, pages, errors: [], warnings: [], clickMap: [] }
}

function input(overrides: Partial<PreviewCaptureInput> = {}): PreviewCaptureInput {
   return {
      documentId:      'doc-1',
      syncedUpdatedAt: SAVED_AT,
      saveStatus:      'saved',
      typst:           document,
      title:           'Report',
      result:          okResult(),
      resultDocument:  document,
      resultTitle:     'Report',
      saved:           { typst: document, title: 'Report', updatedAt: SAVED_AT },
      ...overrides,
   }
}

describe('previewPixelsPerPt', () => {
   it('draws an A4 page near the preview width, on the native side\'s steps', () => {
      const density = previewPixelsPerPt({ widthPt: 210 * MM, heightPt: 297 * MM })
      expect(density).toBe(0.75)
      expect(Math.abs(210 * MM * (density ?? 0) - PREVIEW_WIDTH_PX)).toBeLessThan(40)
   })

   it('draws a page lying wide at the same width, so the card shows it as sharp', () => {
      expect(previewPixelsPerPt({ widthPt: 297 * MM, heightPt: 210 * MM })).toBe(0.5)
   })

   it('draws a tall page narrower so its long side stays bounded', () => {
      const density = previewPixelsPerPt({ widthPt: 595, heightPt: 2000 }) ?? 0
      expect(2000 * density).toBeLessThanOrEqual(900)
      expect(density).toBeGreaterThan(0)
   })

   it('gives no density for a page with no size, or one too large even at the lowest density', () => {
      expect(previewPixelsPerPt({ widthPt: 0, heightPt: 842 })).toBeNull()
      expect(previewPixelsPerPt({ widthPt: 595, heightPt: 5000 })).toBeNull()
   })
})

describe('previewCaptureRequestOf', () => {
   it('asks for page one and the page count of a compile of the content just saved', () => {
      expect(previewCaptureRequestOf(input())).toEqual({
         documentId: 'doc-1', page: { hash: 'page-one', widthPt: 595, heightPt: 842 }, pageCount: 3, forUpdatedAt: SAVED_AT,
      })
   })

   it('asks nothing of a scratch tab, which has no record', () => {
      expect(previewCaptureRequestOf(input({ documentId: null, syncedUpdatedAt: null, saved: null }))).toBeNull()
   })

   it('asks nothing while the tab is dirty or saving, so typing never captures', () => {
      expect(previewCaptureRequestOf(input({ saveStatus: 'dirty' }))).toBeNull()
      expect(previewCaptureRequestOf(input({ saveStatus: 'saving' }))).toBeNull()
   })

   it('asks nothing of a failed compile, or one with no page', () => {
      expect(previewCaptureRequestOf(input({ result: { ...okResult(), ok: false, errors: ['boom'] } }))).toBeNull()
      expect(previewCaptureRequestOf(input({ result: okResult(0) }))).toBeNull()
      expect(previewCaptureRequestOf(input({ result: null }))).toBeNull()
   })

   it('asks nothing of a compile that held a block out, so a card never shows an error panel', () => {
      const quarantined = { ...okResult(), quarantined: [{ blockId: 'node-1', state: 'error' }] } as TypstPreviewResult
      expect(previewCaptureRequestOf(input({ result: quarantined }))).toBeNull()
   })

   it('asks nothing of a compile of other content than the save wrote, or under another title', () => {
      expect(previewCaptureRequestOf(input({ resultDocument: newer }))).toBeNull()
      expect(previewCaptureRequestOf(input({ resultTitle: 'Draft' }))).toBeNull()
   })

   it('asks nothing of a tab that reads saved while holding an edit made during the save\'s write', () => {
      const request = previewCaptureRequestOf(input({ typst: newer, resultDocument: newer }))
      expect(request).toBeNull()
   })

   it('captures what the save wrote while a newer edit has not compiled yet', () => {
      expect(previewCaptureRequestOf(input({ typst: newer, resultDocument: document }))).not.toBeNull()
   })

   it('takes a clean tab never saved this session as the disk content, an opened document', () => {
      expect(previewCaptureRequestOf(input({ saveStatus: 'clean', saved: null }))?.forUpdatedAt).toBe(SAVED_AT)
   })

   it('takes a clean tab reloaded from disk as the disk content, past an older save', () => {
      const reloaded = input({ saveStatus: 'clean', saved: { typst: newer, title: 'Report', updatedAt: EARLIER } })
      expect(previewCaptureRequestOf(reloaded)).not.toBeNull()
   })

   it('waits for clean when a save could not read back its version', () => {
      expect(previewCaptureRequestOf(input({ saveStatus: 'saved', saved: null }))).toBeNull()
   })
})

describe('previewWriteOf', () => {
   const stored: DocumentPreviewFacts = previewFactsOf({ documentId: 'doc-1', page: okResult().pages[0], pageCount: 3, forUpdatedAt: EARLIER })

   it('takes an image when nothing is stored', () => {
      expect(previewWriteOf(undefined, stored)).toBe('image')
   })

   it('writes nothing when page one, the count and the version are unchanged', () => {
      expect(previewWriteOf(stored, { ...stored })).toBe('none')
   })

   it('writes the facts alone when only the page count or the disk version moved', () => {
      expect(previewWriteOf(stored, { ...stored, pageCount: 4 })).toBe('facts')
      expect(previewWriteOf(stored, { ...stored, forUpdatedAt: SAVED_AT })).toBe('facts')
   })

   it('takes a new image when page one changed or an older renderer drew it', () => {
      expect(previewWriteOf(stored, { ...stored, hash: 'other' })).toBe('image')
      expect(previewWriteOf({ ...stored, renderVersion: PREVIEW_RENDER_VERSION - 1 }, stored)).toBe('image')
   })
})

describe('isPreviewStale', () => {
   const preview = previewFactsOf({ documentId: 'doc-1', page: okResult().pages[0], pageCount: 3, forUpdatedAt: EARLIER })

   it('is stale when the record holds another version than the image was drawn for', () => {
      expect(isPreviewStale({ updatedAt: SAVED_AT, preview })).toBe(true)
      expect(isPreviewStale({ updatedAt: EARLIER, preview })).toBe(false)
   })

   it('is never stale with no preview: that is unknown', () => {
      expect(isPreviewStale({ updatedAt: SAVED_AT })).toBe(false)
   })
})
