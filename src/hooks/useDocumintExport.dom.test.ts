// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

const layout = vi.hoisted(() => ({ downloadHTML: vi.fn() }))

vi.mock('../lib/math', () => ({ ensureTemmlReady: async () => undefined }))
vi.mock('../lib/exportLayout', () => ({
   downloadHTML:          layout.downloadHTML,
   computeDocumentPages:  vi.fn(),
   buildPagedExportHtml:  vi.fn(),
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
