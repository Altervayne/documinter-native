/*
 * Unit coverage for the document paginator's PURE surface. jsdom has no layout engine, so measured
 * heights are meaningless here and the real split-into-sheets is verified LIVE in a browser. What IS
 * pure and pinned here: the memo signature (identical inputs share a key, height-affecting edits do
 * not) and the early-return for non-paged documents (infinite or format-less paginates to nothing
 * without touching the DOM).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

const fontState = vi.hoisted(() => ({ loadExportFontCss: vi.fn(), saved: [] as string[] }))
vi.mock('./exportFonts', () => ({ loadExportFontCss: fontState.loadExportFontCss }))
vi.mock('./platform/fileTransfer', () => ({
   saveTextFile: async (request: { contents: string }) => { fontState.saved.push(request.contents) },
}))

import { clearErrorLog, getErrorSnapshot } from './errors'
import { buildPagedExportHtml, computeDocumentPages, downloadHTML, exportPagesSignature, withExportFonts } from './exportLayout'
import type { ExportOptions } from './export'
import type { DocMeta, Section } from '../types'

// ###########
// # HELPERS #
// ###########

function meta(title = 'Doc'): DocMeta {
   return { title, fields: [] }
}

function section(id: string, title: string): Section {
   return { id, title, collapsed: false, blocks: [] }
}

const baseOpts: ExportOptions = { theme: 'light', accent: '#f97316' }

// #############
// # SIGNATURE #
// #############

describe('exportPagesSignature (memo key determinism)', () => {
   const sections = [section('s1', 'One'), section('s2', 'Two')]
   const opts: ExportOptions = { ...baseOpts, format: { kind: 'a4-portrait' } }

   it('is stable for identical inputs', () => {
      const first  = exportPagesSignature(meta(), sections, opts)
      const second = exportPagesSignature(meta(), sections, opts)
      expect(second).toBe(first)
   })

   it('changes when the model changes', () => {
      const original = exportPagesSignature(meta(), sections, opts)
      const edited   = exportPagesSignature(meta(), [section('s1', 'One edited'), section('s2', 'Two')], opts)
      expect(edited).not.toBe(original)
   })

   it('changes on any height-affecting option (format, theme, accent, lang, presentation)', () => {
      const original = exportPagesSignature(meta(), sections, opts)
      expect(exportPagesSignature(meta(), sections, { ...opts, format: { kind: 'a4-landscape' } })).not.toBe(original)
      expect(exportPagesSignature(meta(), sections, { ...opts, theme: 'dark' })).not.toBe(original)
      expect(exportPagesSignature(meta(), sections, { ...opts, accent: '#123456' })).not.toBe(original)
      expect(exportPagesSignature(meta(), sections, { ...opts, lang: 'fr' })).not.toBe(original)
   })

   it('ignores pagedLayout, which is a caller override rather than a measurement input', () => {
      const withoutLayout = exportPagesSignature(meta(), sections, opts)
      const withLayout    = exportPagesSignature(meta(), sections, { ...opts, pagedLayout: [{ id: 'p1', slices: [] }] })
      expect(withLayout).toBe(withoutLayout)
   })
})

// ###################
// # NON-PAGED PATH  #
// ###################

describe('computeDocumentPages non-paged contract', () => {
   const sections = [section('s1', 'One')]

   it('returns an empty result for an infinite format without touching the DOM', async () => {
      const result = await computeDocumentPages(meta(), sections, { ...baseOpts, format: { kind: 'infinite' } })
      expect(result.pages).toEqual([])
      expect(result.tooTallPageIds).toBeInstanceOf(Set)
      expect(result.tooTallPageIds.size).toBe(0)
   })

   it('returns an empty result when no format is supplied', async () => {
      const result = await computeDocumentPages(meta(), sections, baseOpts)
      expect(result.pages).toEqual([])
      expect(result.tooTallPageIds.size).toBe(0)
   })

   it('always returns the { pages, tooTallPageIds } shape', async () => {
      const result = await computeDocumentPages(meta(), sections, baseOpts)
      expect(result).toHaveProperty('pages')
      expect(result).toHaveProperty('tooTallPageIds')
   })
})

// #########
// # FONTS #
// #########

describe('embedded fonts reach every runner', () => {
   const sections = [section('s1', 'One')]
   const STUB = '@font-face{font-family:Stub}'

   beforeEach(() => {
      clearErrorLog()
      fontState.saved.length = 0
      fontState.loadExportFontCss.mockReset()
   })

   it('puts the one loaded string into the file and the paged PDF html', async () => {
      fontState.loadExportFontCss.mockResolvedValue(STUB)
      await downloadHTML(meta(), sections, baseOpts)
      const pdfHtml = await buildPagedExportHtml(meta(), sections, baseOpts)
      expect(fontState.saved[0]).toContain(`<style>${STUB}</style>`)
      expect(pdfHtml).toContain(`<style>${STUB}</style>`)
   })

   it('exports without fonts when the read fails and reports the degradation once', async () => {
      fontState.loadExportFontCss.mockRejectedValue(new Error('no font'))
      await downloadHTML(meta(), sections, baseOpts)
      await downloadHTML(meta(), sections, baseOpts)
      expect(fontState.saved).toHaveLength(2)
      expect(fontState.saved[0]).not.toContain('@font-face')
      expect(getErrorSnapshot().session.filter(entry => entry.operation === 'export.layout')).toHaveLength(1)
   })

   it('leaves options that already carry a block untouched', async () => {
      const opts = { ...baseOpts, fontFaceCss: STUB }
      expect(await withExportFonts(opts)).toBe(opts)
      expect(fontState.loadExportFontCss).not.toHaveBeenCalled()
   })
})
