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
})
