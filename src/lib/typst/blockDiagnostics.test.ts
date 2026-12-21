import { describe, it, expect } from 'vitest'

import {
   diagnosticLines, errorStripOf, quarantineById, quarantineCounts, quarantinedErrorLines, quarantineFacts, quarantinePanelWording, rawPageFacts,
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

describe('quarantineFacts', () => {
   it('folds each held-out block into its state and the line of its first error', () => {
      expect(quarantineFacts(quarantinedResult())).toEqual([
         { nodeId: 'beta', state: 'error', line: 3, column: null, message: 'unclosed delimiter', neverCompiled: false },
         { nodeId: 'gamma', state: 'pending', line: null, column: null, message: 'missing argument', neverCompiled: false },
      ])
   })

   it('carries the column of the first error and whether the block never compiled', () => {
      const result: TypstPreviewResult = {
         ok: true, pages: [PAGE], errors: [], warnings: [], clickMap: [],
         quarantined: [{ blockId: 'raw', state: 'error', neverCompiled: true, diagnostics: [{ message: 'x', severity: 'error', blockId: 'raw', blockLine: 2, column: 5 }] }],
      }
      expect(quarantineFacts(result)).toEqual([{ nodeId: 'raw', state: 'error', line: 2, column: 5, message: 'x', neverCompiled: true }])
   })

   it('is empty for a failed compile and a clean one', () => {
      expect(quarantineFacts(failedResult({ quarantined: quarantinedResult().quarantined }))).toEqual([])
      expect(quarantineFacts({ ok: true, pages: [PAGE], errors: [], warnings: [], clickMap: [] })).toEqual([])
   })
})

describe('rawPageFacts', () => {
   const document = flowDocument([leaf('head', 'p', { richText: [{ text: 'Before' }] }), { kind: 'raw', id: 'raw', source: '#rect()' }])
   const REGION = { x: 0, y: 0, width: 100, height: 40 }

   it('gives the first page each raw node is drawn on, and none for another kind', () => {
      const result: TypstPreviewResult = {
         ok: true, pages: [PAGE, PAGE], errors: [], warnings: [],
         clickMap: [{ id: 'head', page: 0, ...REGION }, { id: 'raw', page: 1, ...REGION }, { id: 'raw', page: 0, ...REGION }],
      }
      expect(rawPageFacts(result, document)).toEqual({ raw: 0 })
   })

   it('is empty for a failed compile', () => {
      expect(rawPageFacts(failedResult({ clickMap: [{ id: 'raw', page: 0, ...REGION }] }), document)).toEqual({})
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

// A raw node in error is a stub with its label in chrome: the label's words, the strip's sentence and the
// Replace action all come from the same reading of the compile and the document.
describe('a quarantined raw node', () => {
   const PAGE_BREAK = 'pagebreaks are not allowed inside of containers'
   const REGION = { page: 1, x: 0, y: 0, width: 100, height: 40 }

   function rawResult(message: string, blockLine: number | null = 3): TypstPreviewResult {
      return {
         ok: true, pages: [PAGE, PAGE], errors: [], warnings: [],
         clickMap: [{ id: 'raw', ...REGION }, { id: 'raw', ...REGION, page: 2 }],
         quarantined: [{ blockId: 'raw', state: 'error', diagnostics: [{ message, severity: 'error', blockId: 'raw', blockLine }] }],
      }
   }

   function documentOf(source: string, density?: 'focused' | 'pro') {
      const document = flowDocument([leaf('head', 'p', { richText: [{ text: 'Before' }] }), { kind: 'raw', id: 'raw', source }])
      return density === undefined ? document : { ...document, density }
   }

   it('reads its label: the line, the compiler\'s words, and the first page it is drawn on', () => {
      const context = { document: documentOf('#rect(', 'pro'), t: translations.en }
      expect(quarantineById(rawResult('unclosed delimiter'), context).get('raw')?.raw).toEqual({
         title: 'Raw Typst error - line 3', detail: 'unclosed delimiter', isPageEffect: false, canReplace: false, isFocused: false, firstPage: 1,
      })
   })

   it('words a refused page break in the app\'s sentence and offers Replace when the page stays the same', () => {
      const view = quarantineById(rawResult(PAGE_BREAK), { document: documentOf('#pagebreak()\n#rect()', 'pro'), t: translations.en }).get('raw')?.raw
      expect(view).toMatchObject({ detail: 'Page breaks belong to the flow: use a Page break block.', isPageEffect: true, canReplace: true })
   })

   it('offers no Replace with code on both sides, and asks for that code to move out', () => {
      const view = quarantineById(rawResult(PAGE_BREAK), { document: documentOf('#a()\n#pagebreak()\n#b()', 'pro'), t: translations.en }).get('raw')?.raw
      expect(view).toMatchObject({ detail: 'Move the code before or after the page break out of this block, then replace it with a Page break block.', canReplace: false })
   })

   it('keeps the plain sentence for every other refusal: Focused density, a call with arguments, a block with anchored items', () => {
      const plain = 'Page breaks belong to the flow: use a Page break block.'
      const read = (source: string, density: 'focused' | 'pro') =>
         quarantineById(rawResult(PAGE_BREAK), { document: documentOf(source, density), t: translations.en }).get('raw')?.raw
      expect(read('#a()\n#pagebreak()\n#b()', 'focused')?.detail).toBe(plain)
      expect(read('#a()\n#pagebreak(weak: true)\n#b()', 'pro')?.detail).toBe(plain)
   })

   it('offers no Replace in Focused density, which shows no code, and says so', () => {
      const view = quarantineById(rawResult(PAGE_BREAK), { document: documentOf('#pagebreak()\n#rect()', 'focused'), t: translations.en }).get('raw')?.raw
      expect(view).toMatchObject({ canReplace: false, isFocused: true })
   })

   it('has no view for a pending raw node, another node kind, or a call with no document', () => {
      const context = { document: documentOf('#rect(', 'pro'), t: translations.en }
      const pending: TypstPreviewResult = { ...rawResult('x'), quarantined: [{ blockId: 'raw', state: 'pending', diagnostics: [] }] }
      expect(quarantineById(pending, context).get('raw')?.raw).toBeUndefined()
      expect(quarantineById(rawResult('x')).get('raw')?.raw).toBeUndefined()
      const other: TypstPreviewResult = { ...rawResult('x'), quarantined: [{ blockId: 'head', state: 'error', diagnostics: [] }], clickMap: [{ id: 'head', ...REGION }] }
      expect(quarantineById(other, context).get('head')?.raw).toBeUndefined()
   })

   it('lists its page break in the strip in the app\'s sentence with the Replace action, and others as they are', () => {
      const t = translations.en
      const strip = errorStripOf(rawResult(PAGE_BREAK), t, documentOf('#pagebreak()\n#rect()', 'pro'))
      expect(strip?.lines).toEqual([{ message: 'Page breaks belong to the flow: use a Page break block.', blockId: 'raw', canReplacePageBreak: true }])
      expect(errorStripOf(rawResult(PAGE_BREAK), t, documentOf('#a()\n#pagebreak()\n#b()', 'pro'))?.lines)
         .toEqual([{ message: 'Move the code before or after the page break out of this block, then replace it with a Page break block.', blockId: 'raw' }])
      expect(errorStripOf(rawResult('unclosed delimiter'), t, documentOf('#rect(', 'pro'))?.lines).toEqual([{ message: 'unclosed delimiter', blockId: 'raw' }])
      expect(errorStripOf(rawResult(PAGE_BREAK), t)?.lines).toEqual([{ message: PAGE_BREAK, blockId: 'raw' }])
   })
})
