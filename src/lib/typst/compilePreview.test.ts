import { beforeEach, describe, it, expect, vi } from 'vitest'

import { placeDiagnostics, readPreviewResponse, type InvokeStamp } from './compilePreview'
import { emitTypstDocument } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { EMPTY_QUARANTINE_HISTORY, type QuarantineHistory } from './quarantineCompile'
import { applySplice, checkedSplice, spliceCheck, type CheckedSplice } from './sourceSplice'
import { editText } from './model/textEdits'
import type { RawNode, TypstDocument } from './model/types'

const PAGE_BYTES = [137, 80, 78, 71]

/** The preview command's raw body: the JSON's length, the JSON, then the image bytes. */
function framedBody(result: object, image: readonly number[] = []): ArrayBuffer {
   const json = new TextEncoder().encode(JSON.stringify(result))
   const body = new Uint8Array(4 + json.length + image.length)
   new DataView(body.buffer).setUint32(0, json.length, true)
   body.set(json, 4)
   body.set(image, 4 + json.length)
   return body.buffer
}

interface RequestFile {
   path:     string
   version:  number
   text?:    string
   splice?:  CheckedSplice
}

interface NodeRow {
   id:    string
   file:  string
   start: number
}

interface TablePatchRequest {
   base:      number
   nodes:     [number, NodeRow][]
   nodeCount: number
}

interface PreviewRequest {
   session:        string
   files:          RequestFile[]
   nodes?:         NodeRow[]
   tablesVersion?: number
   tablePatch?:    TablePatchRequest
   held:           string[]
   heldFields:     string[]
   fieldPages?:    number[]
   priorityPage?:  { page: number; milli: number }
}

const nativeCalls = vi.hoisted(() => ({
   compiles: 0,
   // Set to hold the next compiles until the test releases them.
   held:     null as (() => void)[] | null,
   requests: [] as PreviewRequest[],
   prefetched: [] as [string, number, number[]][],
   // Per session, the text and version of each file, as the native side keeps them.
   sessions: new Map<string, Map<string, { text: string; version: number }>>(),
   // Set to refuse the next splice as if it did not fit.
   refusesNextSplice: false,
   // Per session, the node table and its version, as the native side keeps them.
   tables: new Map<string, { version: number; nodes: NodeRow[] }>(),
   // Set to refuse the next table patch as if the session did not hold its base.
   refusesNextPatch: false,
   // Whether each preview bundle asked of bundlePatch.ts came back patched.
   patches: [] as boolean[],
}))

/** The native side in small: applies the files to its session the way typst_preview_session.rs does, fails on a
 *  broken expression in a file (placing the error in the node the table puts there), and otherwise lays out two
 *  pages, the first named by the main text and the second always the same, each with one box. */
function nativeCompile(request: PreviewRequest): object {
   const files = nativeCalls.sessions.get(request.session) ?? new Map<string, { text: string; version: number }>()
   nativeCalls.sessions.set(request.session, files)
   const resync: string[] = []
   for (const file of request.files) {
      const kept = files.get(file.path)
      if (file.text !== undefined) {
         files.set(file.path, { text: file.text, version: file.version })
      } else if (file.splice !== undefined && kept !== undefined && kept.version === file.splice.base && !nativeCalls.refusesNextSplice) {
         const text = applySplice(kept.text, file.splice)
         if (text.length !== file.splice.length || spliceCheck(text, file.splice.start, file.splice.insert.length) !== file.splice.check) resync.push(file.path)
         files.set(file.path, { text, version: file.version })
      } else {
         nativeCalls.refusesNextSplice = false
         resync.push(file.path)
      }
   }
   const timings = { compileMs: 1, renderMs: 0 }
   if (resync.length > 0) return { ok: false, pages: [], errors: ['resync'], warnings: [], clickMap: [], resync, timings }
   // The rows of a patch stand in for the held ones; the byte move is tablePatch.test.ts's to check.
   const kept = nativeCalls.tables.get(request.session)
   const patch = request.tablePatch
   if (patch !== undefined && (kept === undefined || kept.version !== patch.base || nativeCalls.refusesNextPatch)) {
      nativeCalls.refusesNextPatch = false
      nativeCalls.tables.delete(request.session)
      return { ok: false, pages: [], errors: ['tables'], warnings: [], clickMap: [], tablesResync: true, timings }
   }
   const nodes = patch === undefined || kept === undefined ? request.nodes ?? [] : kept.nodes.map((row, index) => patch.nodes.find(([at]) => at === index)?.[1] ?? row)
   nativeCalls.tables.set(request.session, { version: request.tablesVersion ?? 0, nodes })
   const broken = request.files.find(file => files.get(file.path)?.text.includes('#(1 +)'))
   if (broken !== undefined) {
      const row = nodes.find(node => node.file === broken.path) ?? null
      const diagnostic = { message: 'expected expression', severity: 'error', file: broken.path, start: row?.start ?? 0, end: row?.start ?? 0, line: 1, column: 1, node: row?.id ?? null }
      return { ok: false, pages: [], errors: ['expected expression'], warnings: [], clickMap: [], diagnostics: [diagnostic], timings }
   }
   // Typst refuses a page call inside a container with an error placed in no file.
   if (request.files.some(file => files.get(file.path)?.text.includes('#page['))) {
      const diagnostic = { message: 'pagebreaks are not allowed inside of containers', severity: 'error', file: null, start: null, end: null, line: null, column: null, node: null }
      return { ok: false, pages: [], errors: [diagnostic.message], warnings: [], clickMap: [], diagnostics: [diagnostic], timings }
   }
   const main = files.get('/main.typ')?.text ?? ''
   const pageKeys = [`main-${main.length}-${main.slice(-40)}`, 'second-page']
   const pageData = pageKeys
      .filter(key => !request.held.includes(key))
      .map(key => {
         const page = pageKeys.indexOf(key)
         return { key, regions: [{ id: 'intro', page, x: 10, y: 20 + page, width: 100, height: 12 }] }
      })
   const pages = [{ hash: 'first', widthPt: 600, heightPt: 800 }, { hash: 'second', widthPt: 600, heightPt: 800 }]
   return { ok: true, pages, errors: [], warnings: [], clickMap: [], pageKeys, pageData, timings }
}

vi.mock('@tauri-apps/api/core', () => ({
   invoke: async (command: string, body: Uint8Array) => {
      if (command !== 'compile_typst_preview') return undefined
      const request = JSON.parse(new TextDecoder().decode(body)) as PreviewRequest
      nativeCalls.compiles += 1
      nativeCalls.requests.push(request)
      if (nativeCalls.held !== null) await new Promise<void>(resolve => nativeCalls.held?.push(resolve))
      return framedBody(nativeCompile(request), request.priorityPage === undefined ? [] : PAGE_BYTES)
   },
}))

vi.mock('./pageImage', async importOriginal => ({
   ...await importOriginal<typeof import('./pageImage')>(),
   prefetchPageImage: (hash: string, pixelsPerPt: number, bytes: Uint8Array) => {
      nativeCalls.prefetched.push([hash, pixelsPerPt, [...bytes]])
   },
}))

vi.mock('./bundlePatch', async importOriginal => {
   const actual = await importOriginal<typeof import('./bundlePatch')>()
   return {
      ...actual,
      patchPreviewBundle: (...args: Parameters<typeof actual.patchPreviewBundle>) => {
         const patched = actual.patchPreviewBundle(...args)
         nativeCalls.patches.push(patched !== null)
         return patched
      },
   }
})

vi.mock('../platform', async importOriginal => ({ ...await importOriginal<typeof import('../platform')>(), isTauri: () => true }))

const WORDING = { header: () => '', hintPrefix: '', moreErrors: () => '' }
const envelope = (title: string) => ({ ...TEST_ENVELOPE, title })

// A fresh module per test: the shared compiles and the preview sessions live in module state.
async function freshModule() {
   vi.resetModules()
   return import('./compilePreview')
}

beforeEach(() => {
   nativeCalls.compiles = 0
   nativeCalls.held = null
   nativeCalls.requests = []
   nativeCalls.prefetched = []
   nativeCalls.sessions = new Map()
   nativeCalls.refusesNextSplice = false
   nativeCalls.tables = new Map()
   nativeCalls.refusesNextPatch = false
   nativeCalls.patches = []
})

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

describe('readPreviewResponse', () => {
   it('reads the JSON and the image after it', () => {
      const { result, image } = readPreviewResponse(framedBody({ ok: true, pages: [] }, PAGE_BYTES))
      expect(result.ok).toBe(true)
      expect([...(image ?? [])]).toEqual(PAGE_BYTES)
   })

   it('reads no image when nothing follows the JSON', () => {
      expect(readPreviewResponse(framedBody({ ok: false, pages: [] })).image).toBeNull()
   })
})

describe('a compile started ahead of the render', () => {
   const document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] })])

   it('waits for a first preparation of the document images', async () => {
      const { compileTypstPreviewAhead } = await freshModule()
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 0, null)).toBe(false)
      expect(nativeCalls.compiles).toBe(0)
   })

   it('invokes once: the preview compile of the same document coalesces onto it', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(1)

      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(true)
      expect(nativeCalls.compiles).toBe(2)
      const stamps: InvokeStamp[] = []
      const result = await compileTypstPreview(document, envelope('Typed'), stamp => stamps.push(stamp), EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(result.ok).toBe(true)
      expect(nativeCalls.compiles).toBe(2)
      expect(stamps).toHaveLength(1)
      expect(stamps[0].ahead?.requestedAtMs).toBe(5)
   })

   it('hands its bundle to the preview compile of that same document, which emits nothing and stamps the take-over', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(true)
      const emits: number[] = []
      const stamps: InvokeStamp[] = []
      const result = await compileTypstPreview(
         document, envelope('Typed'), stamp => stamps.push(stamp), EMPTY_QUARANTINE_HISTORY, WORDING, startedAtMs => emits.push(startedAtMs),
      )
      expect(emits).toEqual([])
      expect(nativeCalls.compiles).toBe(2)
      expect(stamps[0].coalescedAtMs).toBeTypeOf('number')
      expect(result.invokeResolvedAtMs).toBeTypeOf('number')
      // An equal document that is another object is emitted again: only the object the ahead compile emitted is known.
      await compileTypstPreview(structuredClone(document), envelope('Typed'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, startedAtMs => emits.push(startedAtMs))
      expect(emits).toHaveLength(1)
   })

   it('starts nothing while another preview compile is in the compiler', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      nativeCalls.held = []
      const running = compileTypstPreview(document, envelope('Running'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      await vi.waitFor(() => expect(nativeCalls.held).toHaveLength(1))
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(false)
      expect(nativeCalls.compiles).toBe(2)
      nativeCalls.held.forEach(release => release())
      nativeCalls.held = null
      await running
   })

   it('starts nothing while a preview compile is still preparing its invoke', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      const preparing = compileTypstPreview(document, envelope('Preparing'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(false)
      await preparing
      expect(nativeCalls.compiles).toBe(2)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 6, null)).toBe(true)
   })

   it('keeps its result for the edit through a compile of another document started meanwhile', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(true)
      await compileTypstPreview(document, envelope('Older edit'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(3)
      await compileTypstPreview(document, envelope('Typed'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(nativeCalls.compiles).toBe(3)
   })

   it('runs in the session of the tab compiled last', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, null, 'tab-a')
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, null)).toBe(true)
      expect(nativeCalls.requests[1].session).toBe(nativeCalls.requests[0].session)
      expect(nativeCalls.requests[1].files[0].splice).toBeDefined()
   })
})

describe('the priority page', () => {
   const document = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] })])
   const PRIORITY = { page: 1, milli: 1250 }

   it('is carried to the invoke, and its image starts decoding before the compile resolves', async () => {
      const { compileTypstPreview } = await freshModule()
      nativeCalls.held = []
      const compiling = compileTypstPreview(document, envelope('Typed'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, PRIORITY)
      await vi.waitFor(() => expect(nativeCalls.held).toHaveLength(1))
      expect(nativeCalls.requests[0].priorityPage).toEqual(PRIORITY)
      expect(nativeCalls.prefetched).toEqual([])
      nativeCalls.held.forEach(release => release())
      nativeCalls.held = null
      const result = await compiling
      expect(result.ok).toBe(true)
      expect(nativeCalls.prefetched).toEqual([['second', 1.25, PAGE_BYTES]])
   })

   it('is left out of the invoke when none is set, and no image comes back', async () => {
      const { compileTypstPreview } = await freshModule()
      await compileTypstPreview(document, envelope('Plain'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect('priorityPage' in nativeCalls.requests[0]).toBe(false)
      expect(nativeCalls.prefetched).toEqual([])
   })

   it('rides the compile started ahead, which the preview compile shares with its image', async () => {
      const { compileTypstPreview, compileTypstPreviewAhead } = await freshModule()
      await compileTypstPreview(document, envelope('Before'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING)
      expect(compileTypstPreviewAhead(document, envelope('Typed'), 5, PRIORITY)).toBe(true)
      await compileTypstPreview(document, envelope('Typed'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, PRIORITY)
      expect(nativeCalls.compiles).toBe(2)
      expect(nativeCalls.requests[1].priorityPage).toEqual(PRIORITY)
      expect(nativeCalls.prefetched).toEqual([['second', 1.25, PAGE_BYTES]])
   })
})

describe('a preview session', () => {
   const typed = (text: string) => flowDocument([leaf('intro', 'p', { richText: [{ text }] })])

   async function compileIn(module: typeof import('./compilePreview'), text: string, documentKey: string | null) {
      return module.compileTypstPreview(typed(text), envelope('Doc'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, null, documentKey)
   }

   it('sends every file in full and holds no page on a cold compile', async () => {
      const module = await freshModule()
      const result = await compileIn(module, 'Intro', 'tab-a')
      const [request] = nativeCalls.requests
      expect(request.files.every(file => file.text !== undefined)).toBe(true)
      expect(request.held).toEqual([])
      expect(result.clickMap.map(region => region.page)).toEqual([0, 1])
      expect(result.transfer?.requestBytes).toBeGreaterThan(0)
      expect(result.transfer?.responseBytes).toBeGreaterThan(0)
   })

   it('sends an edit as a splice, holds the pages it has, and merges a result equal to a cold compile', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', 'tab-a')
      const edited = await compileIn(module, 'Intro, typed further', 'tab-a')
      const request = nativeCalls.requests[1]
      const main = request.files.find(file => file.path === '/main.typ')
      expect(main?.text).toBeUndefined()
      expect(main?.splice?.insert).toBe(', typed further')
      expect(request.held).toHaveLength(2)
      expect(request.files.filter(file => file.splice?.insert === '' && file.splice.start === 0).length).toBe(request.files.length - 1)

      const fresh = await freshModule()
      nativeCalls.sessions = new Map()
      const cold = await compileIn(fresh, 'Intro, typed further', 'tab-a')
      expect(edited.clickMap).toEqual(cold.clickMap)
      expect(edited.pages).toEqual(cold.pages)
      expect(edited.transfer?.responseBytes).toBeLessThan(cold.transfer?.responseBytes ?? 0)
   })

   it('sends a keystroke patched into the last bundle as the splice the two sources differ by', async () => {
      const module = await freshModule()
      const before = typed('Intro')
      const after = editText(before, { nodeId: 'intro', field: { kind: 'richText' }, splice: { offset: 5, deleteLength: 0, insert: ' #typed*' } }).document
      await module.compileTypstPreview(before, envelope('Doc'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, null, 'tab-a')
      await module.compileTypstPreview(after, envelope('Doc'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, null, 'tab-a')
      expect(nativeCalls.requests).toHaveLength(2)
      const [first, second] = nativeCalls.requests
      const sentBefore = first.files.find(file => file.path === '/main.typ')?.text ?? ''
      const main = second.files.find(file => file.path === '/main.typ')
      const whole = emitTypstDocument(after, envelope('Doc'), { layout: 'project', assetMode: 'table', assetPathFor: () => null, lineProbes: true, copyLabels: true }).main
      expect(main?.splice).toEqual(checkedSplice(sentBefore, whole, main?.splice?.base ?? -1))
      expect(nativeCalls.sessions.get(second.session)?.get('/main.typ')?.text).toBe(whole)
   })

   it('starts afresh on a tab switch', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', 'tab-a')
      await compileIn(module, 'Other tab', 'tab-b')
      const request = nativeCalls.requests[1]
      expect(request.session).not.toBe(nativeCalls.requests[0].session)
      expect(request.files.every(file => file.text !== undefined)).toBe(true)
      expect(request.held).toEqual([])
   })

   it('sends every file in full and holds nothing without a tab', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', null)
      await compileIn(module, 'Intro, again', null)
      const request = nativeCalls.requests[1]
      expect(request.session).toBe('')
      expect(request.files.every(file => file.text !== undefined)).toBe(true)
      expect(request.held).toEqual([])
   })

   it('sends the full text again when the native side refuses a splice, and the result is whole', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', 'tab-a')
      nativeCalls.refusesNextSplice = true
      const result = await compileIn(module, 'Intro, edited', 'tab-a')
      expect(nativeCalls.requests).toHaveLength(3)
      expect(nativeCalls.requests[2].files.find(file => file.path === '/main.typ')?.text).toBeDefined()
      expect(result.ok).toBe(true)
      expect(result.clickMap).toHaveLength(2)
      expect(result.transfer?.requestBytes).toBeGreaterThan(nativeCalls.requests.length)
   })

   it('sends the tables in full on a cold compile and as a patch on an edit', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', 'tab-a')
      await compileIn(module, 'Intro, typed further', 'tab-a')
      const [cold, edited] = nativeCalls.requests
      expect(cold.nodes?.length).toBeGreaterThan(0)
      expect(cold.tablePatch).toBeUndefined()
      expect(edited.nodes).toBeUndefined()
      expect(edited.tablePatch?.base).toBe(cold.tablesVersion)
      expect(edited.tablePatch?.nodeCount).toBe(cold.nodes?.length)
   })

   it('sends the tables in full again when the native side refuses a patch, and the result is whole', async () => {
      const module = await freshModule()
      await compileIn(module, 'Intro', 'tab-a')
      nativeCalls.refusesNextPatch = true
      const result = await compileIn(module, 'Intro, edited', 'tab-a')
      expect(nativeCalls.requests).toHaveLength(3)
      expect(nativeCalls.requests[2].nodes).toBeDefined()
      expect(nativeCalls.requests[2].tablePatch).toBeUndefined()
      expect(result.ok).toBe(true)
      expect(result.clickMap).toHaveLength(2)
   })

   it('asks for the fields of the pages near the view and of the caret page, and sends the field keys it holds', async () => {
      const module = await freshModule()
      const { noteFieldPageNear } = await import('./fieldPages')
      noteFieldPageNear('tab-a', 4, true)
      noteFieldPageNear('tab-a', 2, true)
      noteFieldPageNear('tab-b', 5, true)
      noteFieldPageNear('tab-a', 4, false)
      await module.compileTypstPreview(typed('Intro'), envelope('Doc'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, { page: 7, milli: 1250 }, 'tab-a')
      expect(nativeCalls.requests[0].fieldPages).toEqual([2, 7])
      expect(nativeCalls.requests[0].heldFields).toEqual([])
   })

   it('compiles again for a page near the view whose fields the last compile did not ask for', async () => {
      const module = await freshModule()
      const { noteFieldPageNear } = await import('./fieldPages')
      await compileIn(module, 'Intro', 'tab-a')
      await compileIn(module, 'Intro', 'tab-a')
      expect(nativeCalls.requests).toHaveLength(1)
      noteFieldPageNear('tab-a', 1, true)
      await compileIn(module, 'Intro', 'tab-a')
      expect(nativeCalls.requests).toHaveLength(2)
      expect(nativeCalls.requests[1].fieldPages).toEqual([1])
   })

   it('splices each quarantine pass against the one before and comes back whole', async () => {
      const module = await freshModule()
      const document = flowDocument([
         leaf('intro', 'p', { richText: [{ text: 'Intro' }] }),
         leaf('eq', 'math', { mathLang: 'typst', typstMath: 'x + #(1 +)' }),
      ])
      const result = await module.compileTypstPreview(document, envelope('Doc'), undefined, EMPTY_QUARANTINE_HISTORY, WORDING, undefined, null, 'tab-a')
      expect(nativeCalls.requests).toHaveLength(2)
      expect(nativeCalls.requests[1].files.find(file => file.path === '/main.typ')?.splice).toBeDefined()
      expect(result.ok).toBe(true)
      expect(result.quarantined?.map(report => report.blockId)).toEqual(['eq'])
      expect(result.clickMap).toHaveLength(2)
      const sent = nativeCalls.requests.reduce((total, request) => total + new TextEncoder().encode(JSON.stringify(request)).byteLength, 0)
      expect(result.transfer?.requestBytes).toBe(sent)
   })
})

describe('a raw block broken in the last compile', () => {
   const goodRaw:   RawNode = { kind: 'raw', id: 'raw', source: '#box[Good]' }
   const brokenRaw: RawNode = { kind: 'raw', id: 'raw', source: '#(1 +)' }
   const editing: QuarantineHistory = { lastGoodNodes: new Map([['raw', goodRaw]]), heightsPt: new Map([['raw', 40]]), isEditing: true }
   const settled: QuarantineHistory = { ...editing, isEditing: false }
   const broken = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] }), brokenRaw])

   function typedInto(document: TypstDocument, insert: string): TypstDocument {
      const offset = document.flow[0].kind === 'block' ? (document.flow[0].richText ?? []).map(run => ('text' in run ? run.text : '')).join('').length : 0
      return editText(document, { nodeId: 'intro', field: { kind: 'richText' }, splice: { offset, deleteLength: 0, insert } }).document
   }

   function compileWith(module: typeof import('./compilePreview'), document: TypstDocument, history: QuarantineHistory, onEmit?: (startedAtMs: number) => void) {
      return module.compileTypstPreview(document, envelope('Doc'), undefined, history, WORDING, onEmit, null, 'tab-a')
   }

   function mainOf(request: PreviewRequest): RequestFile | undefined {
      return request.files.find(file => file.path === '/main.typ')
   }

   function rawTextIn(): string | undefined {
      return nativeCalls.sessions.get(nativeCalls.requests[0].session)?.get('/raw/raw.typ')?.text
   }

   it('keeps a settled stub and its side file as they are while typing elsewhere, key after key and through the settle', async () => {
      const module = await freshModule()
      await compileWith(module, broken, settled)
      expect(nativeCalls.requests).toHaveLength(2)
      const stubText = rawTextIn()
      expect(stubText).toContain('height: 40pt')
      let document = broken
      for (const [key, insert] of [', one', ' two', ' three'].entries()) {
         document = typedInto(document, insert)
         const result = await compileWith(module, document, editing)
         expect(nativeCalls.requests).toHaveLength(3 + key)
         const request = nativeCalls.requests[2 + key]
         expect(mainOf(request)?.text).toBeUndefined()
         expect(mainOf(request)?.splice?.insert).toBe(insert)
         expect(request.files.find(file => file.path === '/raw/raw.typ')?.splice?.insert).toBe('')
         expect(nativeCalls.patches.at(-1)).toBe(true)
         expect(rawTextIn()).toBe(stubText)
         expect(result.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'error' })])
      }
      const settledResult = await compileWith(module, document, settled)
      expect(nativeCalls.requests).toHaveLength(7)
      expect(rawTextIn()).toBe(stubText)
      expect(settledResult.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'error' })])
   })

   it('takes a raw block whose own source is edited to its last good render while pending, then the stub on settle', async () => {
      const module = await freshModule()
      await compileWith(module, broken, settled)
      const stubText = rawTextIn()
      const edited: TypstDocument = { ...broken, flow: [broken.flow[0], { ...brokenRaw, source: '#(1 +) more' }] }
      const pending = await compileWith(module, edited, editing)
      expect(nativeCalls.requests).toHaveLength(4)
      expect(rawTextIn()).toContain(goodRaw.source)
      expect(pending.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'pending' })])
      const settledResult = await compileWith(module, edited, settled)
      expect(nativeCalls.requests).toHaveLength(6)
      expect(rawTextIn()).toBe(stubText)
      expect(settledResult.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'error' })])
   })

   it('keeps a raw block that broke while typed and never settled pending, as the two-pass loop does', async () => {
      const module = await freshModule()
      await compileWith(module, broken, editing)
      const typed = typedInto(broken, ', typed')
      const carried = await compileWith(module, typed, editing)
      expect(nativeCalls.requests).toHaveLength(3)
      expect(carried.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'pending' })])

      const fresh = await freshModule()
      nativeCalls.sessions = new Map()
      nativeCalls.requests = []
      const twoPass = await compileWith(fresh, typed, editing)
      expect(nativeCalls.requests).toHaveLength(2)
      expect(carried.pages).toEqual(twoPass.pages)
      expect(carried.clickMap).toEqual(twoPass.clickMap)
      expect(carried.quarantined).toEqual(twoPass.quarantined)
      expect(rawTextIn()).toContain(goodRaw.source)
   })

   it('tries it again on the settle compile and on a manual Compile, neither of which answers an edit', async () => {
      const module = await freshModule()
      await compileWith(module, broken, settled)
      const typed = typedInto(broken, ', typed')
      await compileWith(module, typed, editing)
      expect(nativeCalls.requests).toHaveLength(3)
      const result = await compileWith(module, typed, settled)
      expect(nativeCalls.requests).toHaveLength(5)
      // Its first pass sends the broken source again in place of the stand-in.
      const rawFile = nativeCalls.requests[3].files.find(file => file.path === '/raw/raw.typ')
      expect(rawFile?.text ?? rawFile?.splice?.insert).toContain('1 +')
      expect(result.quarantined).toEqual([expect.objectContaining({ blockId: 'raw', state: 'error' })])
   })

   it('shows a fixed source at once', async () => {
      const module = await freshModule()
      await compileWith(module, broken, settled)
      const fixed: TypstDocument = { ...broken, flow: [broken.flow[0], { ...brokenRaw, source: '#box[Fixed]' }] }
      const result = await compileWith(module, fixed, editing)
      expect(nativeCalls.requests).toHaveLength(3)
      expect(result.ok).toBe(true)
      expect(result.quarantined).toBeUndefined()
   })

   it('starts the compile ahead of the render with the same stand-in, which the preview compile takes as it is', async () => {
      const module = await freshModule()
      await compileWith(module, broken, settled)
      const once = typedInto(broken, ', typed')
      await compileWith(module, once, editing)
      const twice = typedInto(once, ' more')
      expect(module.compileTypstPreviewAhead(twice, envelope('Doc'), 5, null)).toBe(true)
      expect(nativeCalls.requests).toHaveLength(4)
      const emits: number[] = []
      const result = await compileWith(module, twice, editing, startedAtMs => emits.push(startedAtMs))
      expect(nativeCalls.requests).toHaveLength(4)
      expect(emits).toEqual([])
      expect(mainOf(nativeCalls.requests[3])?.splice?.insert).toBe(' more')
      expect(result.quarantined?.map(report => report.blockId)).toEqual(['raw'])
   })

   it('holds out the one raw block that changed when an error has no place, then carries it', async () => {
      const module = await freshModule()
      const paged = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] }), { kind: 'raw', id: 'raw', source: '#page[Inside.]' }])
      const result = await compileWith(module, paged, settled)
      expect(nativeCalls.requests).toHaveLength(2)
      expect(result.ok).toBe(true)
      expect(result.quarantined).toEqual([{
         blockId: 'raw', state: 'error', diagnostics: [expect.objectContaining({ message: 'pagebreaks are not allowed inside of containers', blockId: 'raw', blockLine: null })],
      }])
      await compileWith(module, typedInto(paged, ', typed'), editing)
      expect(nativeCalls.requests).toHaveLength(3)
   })

   it('fails the whole document on an error with no place when no raw block changed', async () => {
      const module = await freshModule()
      const pageRaw: RawNode = { kind: 'raw', id: 'raw', source: '#page[Inside.]' }
      const paged = flowDocument([leaf('intro', 'p', { richText: [{ text: 'Intro' }] }), pageRaw])
      const result = await compileWith(module, paged, { ...settled, lastGoodNodes: new Map([['raw', pageRaw]]) })
      expect(nativeCalls.requests).toHaveLength(1)
      expect(result.ok).toBe(false)
      expect(result.errors).toEqual(['pagebreaks are not allowed inside of containers'])
   })
})
