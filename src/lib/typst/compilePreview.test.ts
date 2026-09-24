import { describe, it, expect } from 'vitest'

import { placeDiagnostics } from './compilePreview'
import { emitTypstDocument } from './emitter'

describe('placeDiagnostics', () => {
   const bundle = emitTypstDocument({ title: '', fields: [] }, [{ id: 's', title: 'S', collapsed: false, blocks: [
      { id: 'intro', type: 'p', richText: [{ text: 'Intro' }] },
      { id: 'eq', type: 'math', mathLang: 'typst', typstMath: 'x +\n  #(1 +)' },
   ] }], { layout: 'project' })

   it('places each diagnostic in its node, with its line counted from the node', () => {
      const result = placeDiagnostics({
         ok: false, pages: [], errors: ['expected expression', 'invalid color'], warnings: [], clickMap: [],
         diagnostics: [
            { message: 'expected expression', severity: 'error', file: '/math/eq.typ', start: 11, end: 11, line: 2, column: 8, node: 'eq' },
            { message: 'invalid color', severity: 'error', file: '/main.typ', start: 3, end: 9, line: 1, column: 4, node: null },
         ],
      }, bundle.sourceMap)
      expect(result.diagnostics?.map(diagnostic => [diagnostic.blockId, diagnostic.blockLine])).toEqual([['eq', 2], [null, null]])
   })

   it('leaves a result without diagnostics as it is', () => {
      const result = placeDiagnostics({ ok: false, pages: [], errors: ['NOT_TAURI'], warnings: [], clickMap: [] }, bundle.sourceMap)
      expect(result.diagnostics).toBeUndefined()
   })
})
