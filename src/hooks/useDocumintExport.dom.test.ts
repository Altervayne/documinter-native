// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

const layout = vi.hoisted(() => ({ downloadHTML: vi.fn(), buildPagedExport: vi.fn() }))
const platform = vi.hoisted(() => ({ savePdf: vi.fn() }))
const toast = vi.hoisted(() => ({ showToast: vi.fn() }))

vi.mock('../lib/math', () => ({ ensureTemmlReady: async () => undefined }))
vi.mock('../lib/platform/fileTransfer', () => ({ savePdf: platform.savePdf }))
vi.mock('../contexts/ToastContext', async importOriginal => ({
   ...(await importOriginal<typeof import('../contexts/ToastContext')>()),
   useToast: () => toast,
}))
vi.mock('../lib/exportLayout', () => ({
   downloadHTML:          layout.downloadHTML,
   computeDocumentPages:  vi.fn(),
   buildPagedExport:      layout.buildPagedExport,
   printDocument:         vi.fn(),
   withExportFonts:       async (options: unknown) => options,
}))

import { useDocumintExport } from './useDocumintExport'
import { mountHook, type MountedHook } from '../test/hookHarness'
import { clearErrorLog, getErrorSnapshot } from '../lib/errors'
import type { MintBody } from '../lib/filesystem/mintFile'

// An export that fails used to leave the dialog open with nothing said. It now says what failed, keeps the
// dialog open, and offers Try again.

const BODY = {
   kind: 'documint', meta: { title: 'Invoice', fields: [] }, sections: [], docTheme: 'light', docAccent: '#2dcea8',
} as unknown as MintBody

let mounted: MountedHook<ReturnType<typeof useDocumintExport>>
let onClose: ReturnType<typeof vi.fn<() => void>>

beforeEach(async () => {
   clearErrorLog()
   onClose = vi.fn<() => void>()
   layout.downloadHTML.mockReset()
   layout.buildPagedExport.mockReset()
   platform.savePdf.mockReset()
   toast.showToast.mockReset()
   mounted = await mountHook(() => useDocumintExport(BODY, { theme: 'light', accent: '#2dcea8', lang: 'en' }, onClose))
})

afterEach(() => { mounted.unmount() })

describe('useDocumintExport', () => {
   it('reports a failed HTML export with a Try again and keeps the dialog open', async () => {
      layout.downloadHTML.mockRejectedValueOnce('Access is denied. (os error 5)')

      await act(async () => { await mounted.current().downloadHtml() })

      const [entry] = getErrorSnapshot().session
      expect(entry.operation).toBe('export.html')
      expect(entry.shown).toBe('Couldn\'t export the HTML.')
      expect(entry.context).toMatchObject({ documentKind: 'documint', documentTitle: 'Invoice', target: 'html' })
      expect(onClose).not.toHaveBeenCalled()
   })

   it('closes the dialog on success and logs nothing', async () => {
      layout.downloadHTML.mockResolvedValueOnce(undefined)

      await act(async () => { await mounted.current().downloadHtml() })

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(getErrorSnapshot().session).toHaveLength(0)
   })
})

// The PDF bookmarks come from the nav the sidebar shows, on the pages the export HTML was built from.
describe('useDocumintExport savePdf', () => {
   const sections = [
      { id: 's1', title: 'Intro', blocks: [] },
      { id: 's2', title: 'Results', blocks: [] },
   ]
   const page = (id: string) => ({ slices: [{ section: { id }, isSectionStart: true, blocks: [] }] })

   async function mountWith(body: unknown, options: Record<string, unknown> = { theme: 'light', accent: '#2dcea8', lang: 'en' }) {
      mounted.unmount()
      mounted = await mountHook(() => useDocumintExport(body as MintBody, options as never, onClose))
   }

   it('builds the outline from a custom nav and hands the page count over', async () => {
      layout.buildPagedExport.mockResolvedValue({ html: '<html></html>', pages: [page('s1'), page('s2')] })
      platform.savePdf.mockResolvedValue({ bookmarksMissing: false })
      const nav = { entries: [{ kind: 'auto', sectionId: 's1', hidden: true }, { kind: 'auto', sectionId: 's2', label: 'Findings' }] }
      await mountWith({ ...BODY, sections, format: { kind: 'a4-portrait' }, presentation: { nav } })

      await act(async () => { await mounted.current().savePdf() })

      const call = platform.savePdf.mock.calls[0][0]
      expect(call.expectedPages).toBe(2)
      expect(call.outline).toEqual([{ title: '1. Findings', target: { type: 'page', pageIndex: 1 } }])
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(toast.showToast).not.toHaveBeenCalled()
   })

   it('passes no outline for the infinite format', async () => {
      layout.buildPagedExport.mockResolvedValue({ html: '<html></html>', pages: [] })
      platform.savePdf.mockResolvedValue({ bookmarksMissing: false })
      await mountWith({ ...BODY, sections, format: { kind: 'infinite' } })

      await act(async () => { await mounted.current().savePdf() })

      const call = platform.savePdf.mock.calls[0][0]
      expect(call.outline).toEqual([])
      expect(call.expectedPages).toBe(0)
   })

   it('warns once, not an export failure, when the bookmarks could not be written', async () => {
      layout.buildPagedExport.mockResolvedValue({ html: '<html></html>', pages: [page('s1')] })
      platform.savePdf.mockResolvedValue({ bookmarksMissing: true })
      await mountWith({ ...BODY, sections, format: { kind: 'a4-portrait' } })

      await act(async () => { await mounted.current().savePdf() })

      expect(toast.showToast).toHaveBeenCalledTimes(1)
      expect(toast.showToast).toHaveBeenCalledWith('The PDF was saved without bookmarks.', { type: 'warning' })
      expect(getErrorSnapshot().session).toHaveLength(0)
      expect(onClose).toHaveBeenCalledTimes(1)
   })
})
