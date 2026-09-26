import { describe, it, expect } from 'vitest'

import { exportCheckOf, omittedStandIns } from './exportQuarantine'
import { emitTypstDocument, projectEmitOptions } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { TEMPLATE_FILE } from './templateModule'
import type { TypstDiagnostic, TypstPreviewResult } from './compilePreview'

function diagnostic(blockId: string, blockLine: number, column: number, message: string): TypstDiagnostic {
   return { message, severity: 'error', blockId, blockLine, column }
}

function goodResult(fields: Partial<TypstPreviewResult> = {}): TypstPreviewResult {
   return { ok: true, pages: [], errors: [], warnings: [], clickMap: [], ...fields }
}

describe('exportCheckOf', () => {
   it('exports straight away when nothing is held out', () => {
      expect(exportCheckOf(goodResult())).toEqual({ kind: 'clear' })
      expect(exportCheckOf(goodResult({ quarantined: [] }))).toEqual({ kind: 'clear' })
   })

   it('exports straight away after a failure outside every block, which leaving blocks out cannot fix', () => {
      expect(exportCheckOf({ ok: false, pages: [], errors: ['bad preamble'], warnings: [], clickMap: [] })).toEqual({ kind: 'clear' })
   })

   it('asks with each held-out block, its page, line, column, message and height on the page', () => {
      const check = exportCheckOf(goodResult({
         quarantined: [{ blockId: 'raw', state: 'error', diagnostics: [diagnostic('raw', 4, 7, 'unclosed delimiter'), diagnostic('raw', 9, 1, 'second')] }],
         clickMap:    [
            { id: 'raw', page: 7, x: 0, y: 500, width: 400, height: 30 },
            { id: 'raw', page: 6, x: 0, y: 700, width: 400, height: 12.5 },
            { id: 'other', page: 0, x: 0, y: 0, width: 400, height: 90 },
         ],
      }))
      expect(check).toEqual({
         kind:   'ask',
         issues: [{ blockId: 'raw', pageNumber: 7, line: 4, column: 7, message: 'unclosed delimiter', heightPt: 42.5 }],
      })
   })

   it('leaves the page and height unknown for a block with no box on the pages', () => {
      const check = exportCheckOf(goodResult({ quarantined: [{ blockId: 'hidden', state: 'error', diagnostics: [] }] }))
      expect(check).toEqual({
         kind:   'ask',
         issues: [{ blockId: 'hidden', pageNumber: null, line: null, column: null, message: '', heightPt: undefined }],
      })
   })
})

describe('an export without the broken blocks', () => {
   const document = flowDocument([
      leaf('before', 'p', { richText: [{ text: 'Before' }] }),
      leaf('broken', 'math', { mathLang: 'typst', typstMath: 'brokenmarker(' }),
      leaf('after', 'p', { richText: [{ text: 'After' }] }),
   ])
   const quarantine = omittedStandIns([
      { blockId: 'broken', pageNumber: 1, line: 1, column: 1, message: 'x', heightPt: 31.456 },
   ])

   it('keeps the block\'s place as empty space, with no label and none of its source', () => {
      const source = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone', quarantine }).main
      expect(source).toContain('#block(width: 100%, height: 31.46pt)[]')
      expect(source).not.toContain('brokenmarker')
      expect(source).not.toContain('<blk-')
      expect(source.indexOf('Before')).toBeLessThan(source.indexOf('height: 31.46pt'))
      expect(source.indexOf('height: 31.46pt')).toBeLessThan(source.indexOf('After'))
   })

   it('writes no side file for the block in the PDF\'s project layout', () => {
      const written = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null, quarantine))
      expect(written.sideFiles.map(file => file.path)).toEqual([TEMPLATE_FILE])
      expect(written.main).not.toContain('<blk-')
   })

   it('writes nothing for a block whose height is unknown', () => {
      const unknown = omittedStandIns([{ blockId: 'broken', pageNumber: null, line: null, column: null, message: '', heightPt: undefined }])
      const source = emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone', quarantine: unknown }).main
      expect(source).not.toContain('#block(width: 100%, height:')
      expect(source).toContain('Before')
      expect(source).toContain('After')
   })

   it('leaves out a structured node the same way', () => {
      const withGrid = flowDocument([
         { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('inside', 'p', { richText: [{ text: 'Inside' }] })] }] },
      ])
      const source = emitTypstDocument(withGrid, TEST_ENVELOPE, {
         layout:     'standalone',
         quarantine: omittedStandIns([{ blockId: 'grid', pageNumber: 1, line: null, column: null, message: '', heightPt: 20 }]),
      }).main
      expect(source).not.toContain('Inside')
      expect(source).toContain('#block(width: 100%, height: 20pt)[]')
   })
})
