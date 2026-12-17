import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const native = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('../platform', () => ({ isTauri: () => true }))
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn(async () => 'C:/Users/writer/Invoice.pdf'), open: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.invoke }))

import { savePdf } from './fileTransfer'
import { clearErrorLog, getErrorSnapshot } from '../errors'

beforeEach(() => {
   clearErrorLog()
   native.invoke.mockReset()
   vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
})

afterEach(() => { vi.unstubAllGlobals() })

describe('savePdf', () => {
   it('keeps why the native PDF failed before falling back to the print dialog', async () => {
      native.invoke.mockRejectedValue('PrintToPdf failed: The parameter is incorrect. (0x80070057)')
      const fallback = vi.fn(async () => undefined)

      await savePdf({ suggestedName: 'invoice.pdf', html: '<html></html>', landscape: false, fallback })

      expect(fallback).toHaveBeenCalledTimes(1)
      const [entry] = getErrorSnapshot().session
      expect(entry.operation).toBe('export.pdf.native')
      expect(entry.kind).toBe('degraded')
      expect(entry.message).toContain('0x80070057')
   })

   it('logs nothing when the native PDF is written', async () => {
      native.invoke.mockResolvedValue(undefined)
      const fallback = vi.fn(async () => undefined)

      await savePdf({ suggestedName: 'invoice.pdf', html: '<html></html>', landscape: false, fallback })

      expect(fallback).not.toHaveBeenCalled()
      expect(getErrorSnapshot().session).toHaveLength(0)
   })

   it('forwards the outline and the expected page count to the command', async () => {
      native.invoke.mockResolvedValue(null)
      const outline = [{ title: '1. One', target: { type: 'page' as const, pageIndex: 0 } }]

      const result = await savePdf({ suggestedName: 'invoice.pdf', html: '<html></html>', landscape: true, outline, expectedPages: 3, fallback: vi.fn() })

      expect(native.invoke).toHaveBeenCalledWith('print_html_to_pdf', {
         html: '<html></html>', path: 'C:/Users/writer/Invoice.pdf', landscape: true, outline, expectedPages: 3,
      })
      expect(result).toEqual({ bookmarksMissing: false })
   })

   it('still invokes with an empty outline when none is given', async () => {
      native.invoke.mockResolvedValue(null)

      await savePdf({ suggestedName: 'invoice.pdf', html: '<html></html>', landscape: false, fallback: vi.fn() })

      expect(native.invoke).toHaveBeenCalledWith('print_html_to_pdf', expect.objectContaining({ outline: [], expectedPages: 0 }))
   })

   it('keeps the PDF, logs a degraded entry and reports missing bookmarks when only the outline failed', async () => {
      native.invoke.mockResolvedValue('the PDF has 9 pages where 8 were expected')
      const fallback = vi.fn(async () => undefined)

      const result = await savePdf({ suggestedName: 'invoice.pdf', html: '<html></html>', landscape: false, fallback })

      expect(result).toEqual({ bookmarksMissing: true })
      expect(fallback).not.toHaveBeenCalled()
      const [entry] = getErrorSnapshot().session
      expect(entry.kind).toBe('degraded')
      expect(entry.message).toContain('9 pages')
   })
})
