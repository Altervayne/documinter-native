import { beforeEach, describe, it, expect, vi } from 'vitest'

import { placeDiagnostics, type InvokeStamp } from './compilePreview'
import { emitTypstDocument } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { EMPTY_QUARANTINE_HISTORY } from './quarantineCompile'

const nativeCalls = vi.hoisted(() => ({
   compiles: 0,
   // Set to hold the next compiles until the test releases them.
   held:     null as (() => void)[] | null,
}))

vi.mock('@tauri-apps/api/core', () => ({
   invoke: async (command: string) => {
      if (command !== 'compile_typst_preview') return undefined
      nativeCalls.compiles += 1
      if (nativeCalls.held !== null) await new Promise<void>(resolve => nativeCalls.held?.push(resolve))
      return { ok: true, pages: [], errors: [], warnings: [], clickMap: [], timings: { compileMs: 1, renderMs: 0 } }
   },
}))

vi.mock('../platform', async importOriginal => ({ ...await importOriginal<typeof import('../platform')>(), isTauri: () => true }))

describe('placeDiagnostics', () => {
   const bundle = emitTypstDocument(flowDocument([
      leaf('intro', 'p', { richText: [{ text: 'Intro' }] }),
      leaf('eq', 'math', { mathLang: 'typst', typstMath: 'x +\n  #(1 +)' }),
   ]), TEST_ENVELOPE, { layout: 'project' })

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

describe('a compile started ahead of the render', () => {
   const WORDING = { header: () => '', hintPrefix: '', moreErrors: () => '' }
   const document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] })])
   const envelope = (title: string) => ({ ...TEST_ENVELOPE, title })

   // A fresh module per test: the shared compiles live in module state.
   async function freshModule() {
      vi.resetModules()
      return import('./compilePreview')
   }

   beforeEach(() => {
      nativeCalls.compiles = 0
      nativeCalls.held = null
   })

   it('waits for a first preparation of the document images', async () => {
      const { compileTypstPreviewAhead } = await freshModule()
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 0)).toBe(false)
      expect(nativeCalls.compiles).toBe(0)
   })

   it('invokes once: the preview compile of the same document coalesces onto it', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(1)

      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5)).toBe(true)
      expect(nativeCalls.compiles).toBe(2)
      const stamps: InvokeStamp[] = []
      const result = await compileTypstPreview(document, envelope('Typed'), stamp => stamps.push(stamp), EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(result.ok).toBe(true)
      expect(nativeCalls.compiles).toBe(2)
      expect(stamps).toHaveLength(1)
      expect(stamps[0].ahead?.requestedAtMs).toBe(5)
   })

   it('starts nothing while another preview compile is in the compiler', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      nativeCalls.held = []
      const running = compileTypstPreview(document, envelope('Running'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      await vi.waitFor(() => expect(nativeCalls.held).toHaveLength(1))
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5)).toBe(false)
      expect(nativeCalls.compiles).toBe(2)
      nativeCalls.held.forEach(release => release())
      nativeCalls.held = null
      await running
   })

   it('keeps its result for the edit through a compile of another document started meanwhile', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5)).toBe(true)
      await compileTypstPreview(document, envelope('Older edit'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(3)
      await compileTypstPreview(document, envelope('Typed'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(3)
   })
})
