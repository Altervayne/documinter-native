import { describe, it, expect } from 'vitest'

import {
   diagnosticLines, errorStripOf, quarantineById, quarantineCounts, quarantinedErrorLines, quarantinePanelWording,
} from './blockDiagnostics'
import type { TypstPageDescriptor, TypstPreviewResult } from './compilePreview'
import { translations } from '../i18n'
import { flowDocument, leaf } from './emitTestDocuments'

const PAGE: TypstPageDescriptor = { hash: '0123456789abcdef0123456789abcdef', widthPt: 595.28, heightPt: 841.89 }

function failedResult(overrides: Partial<TypstPreviewResult> = {}): TypstPreviewResult {
   return { ok: false, pages: [], errors: [], warnings: [], clickMap: [], ...overrides }
}

describe('diagnosticLines', () => {
   it('reads the located diagnostics of one severity, in order', () => {
      const result = failedResult({
         errors:   ['expected expression', 'unknown variable'],
         warnings: ['unknown font'],
         diagnostics: [
            { message: 'expected expression', severity: 'error',   blockId: 'beta' },
            { message: 'unknown font',        severity: 'warning', blockId: null },
            { message: 'unknown variable',    severity: 'error',   blockId: null },
         ],
      })
      expect(diagnosticLines(result, 'error')).toEqual([
         { message: 'expected expression', blockId: 'beta' },
         { message: 'unknown variable',    blockId: null },
      ])
      expect(diagnosticLines(result, 'warning')).toEqual([{ message: 'unknown font', blockId: null }])
   })

   it('falls back to the plain lines when the result carries no diagnostics', () => {
      const result = failedResult({ errors: ['NOT_TAURI'], warnings: ['careful'] })
      expect(diagnosticLines(result, 'error')).toEqual([{ message: 'NOT_TAURI', blockId: null }])
      expect(diagnosticLines(result, 'warning')).toEqual([{ message: 'careful', blockId: null }])
   })
})

function quarantinedResult(): TypstPreviewResult {
   return {
      ok: true, pages: [PAGE], errors: [], warnings: [], clickMap: [],
      quarantined: [
         { blockId: 'beta', state: 'error', diagnostics: [
            { message: 'unclosed delimiter', severity: 'error', blockId: 'beta', blockLine: 3 },
            { message: 'expected comma',     severity: 'error', blockId: 'beta', blockLine: 4 },
         ] },
         { blockId: 'gamma', state: 'pending', diagnostics: [
            { message: 'missing argument', severity: 'error', blockId: 'gamma' },
         ] },
      ],
   }
}

describe('quarantineById', () => {
   it('folds each quarantined block into its state and the line of its first error', () => {
      const summaries = quarantineById(quarantinedResult())
      expect(summaries.get('beta')).toEqual({ state: 'error', blockLine: 3 })
      expect(summaries.get('gamma')).toEqual({ state: 'pending', blockLine: null })
      expect(summaries.size).toBe(2)
   })

   it('draws nothing for a failed compile, a missing result or a clean compile', () => {
      expect(quarantineById(failedResult({ quarantined: quarantinedResult().quarantined })).size).toBe(0)
      expect(quarantineById(null).size).toBe(0)
      expect(quarantineById({ ok: true, pages: [PAGE], errors: [], warnings: [], clickMap: [] }).size).toBe(0)
   })
})

describe('quarantinedErrorLines', () => {
   it('lists the errors of settled blocks under their block, leaving pending blocks out', () => {
      expect(quarantinedErrorLines(quarantinedResult())).toEqual([
         { message: 'unclosed delimiter', blockId: 'beta' },
         { message: 'expected comma',     blockId: 'beta' },
      ])
   })
})

describe('errorStripOf', () => {
   const t = translations.en

   it('lists a failure under the failure title', () => {
      const strip = errorStripOf(failedResult({ errors: ['boom'] }), t)
      expect(strip).toEqual({ title: t.typstPreviewErrors, lines: [{ message: 'boom', blockId: null }] })
   })

   it('lists quarantined errors under a count title, and nothing for a clean compile', () => {
      expect(errorStripOf(quarantinedResult(), t)?.title).toBe('1 block quarantined')
      expect(errorStripOf({ ok: true, pages: [], errors: [], warnings: [], clickMap: [] }, t)).toBeNull()
   })
})

describe('quarantineCounts', () => {
   it('counts the quarantined blocks per state', () => {
      expect(quarantineCounts(quarantinedResult())).toEqual({ error: 1, pending: 1 })
      expect(quarantineCounts(null)).toEqual({ error: 0, pending: 0 })
   })
})

describe('quarantinePanelWording', () => {
   const document = flowDocument([
      leaf('eq', 'math', { mathLang: 'typst', typstMath: 'x^(' }),
      { kind: 'grid', id: 'box', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [leaf('inner', 'code', { code: '' })] }] },
      { kind: 'raw', id: 'raw', source: '#(' },
   ])

   it('names the block type and the line in English', () => {
      const wording = quarantinePanelWording(document, translations.en)
      expect(wording.header('eq', 3)).toBe('Math error - line 3')
      expect(wording.header('inner', null)).toBe('Code block error')
      expect(wording.header('raw', 2)).toBe('Raw Typst error - line 2')
      expect(wording.header('gone', 1)).toBe('Block error - line 1')
      expect(wording.hintPrefix).toBe('Hint: ')
      expect(wording.moreErrors(2)).toBe('+2 more')
   })

   it('words the panel in French with its accents and spacing', () => {
      const wording = quarantinePanelWording(document, translations.fr)
      expect(wording.header('eq', 3)).toBe(`Erreur (${translations.fr.blockMath}) - ligne 3`)
      expect(wording.hintPrefix).toBe('Indice : ')
      expect(wording.moreErrors(2)).toBe('+2 de plus')
   })
})
