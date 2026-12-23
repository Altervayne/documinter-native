import { describe, expect, it } from 'vitest'

import { atomTable, rangeAtomTable } from './atomBoxes'
import { emitPreviewBundle, patchPreviewBundle, type EmittedBundle } from './bundlePatch'
import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { editText } from './model/textEdits'
import { nodeTable } from './sourceMap'
import { checkedSplice, spliceCheck, type CheckedSplice } from './sourceSplice'
import { MAIN_FILE, type WrittenSource } from './sourceWriter'
import { byteEditOf, tablePatch, type ByteEdit, type PreviewTables } from './tablePatch'
import { textLeafTable } from './textLeafTable'
import { typingFixture } from './typingFixtures'
import type { TypstDocument } from './model/types'

// What the frontend spends per keystroke on the 100-page memoir before the request leaves for the compiler, emitting
// the bundle whole and diffing its main source against the one sent last, and patching the bundle emitted last and
// sending the patch's own edit: the bundle, the main source's splice and byte edit, the tables and their patch, and the
// request's bytes. The numbers go to the console; the bound is loose so a slow machine does not flake.

const ROUNDS = 60
const DROPPED = 10

const resolver = (): string | null => null
const NO_IMAGES: readonly string[] = []

function percentile(values: readonly number[], fraction: number): number {
   const sorted = [...values].sort((first, second) => first - second)
   return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))]
}

function tablesOf(bundle: WrittenSource, document: TypstDocument): PreviewTables {
   return {
      nodes:  [...nodeTable(bundle.sourceMap), ...atomTable(bundle.sourceMap), ...rangeAtomTable(bundle.sourceMap, document)],
      leaves: textLeafTable(bundle.sourceMap),
   }
}

interface Keystroke {
   bundle: WrittenSource
   splice: CheckedSplice
   edit:   ByteEdit
}

function wholeKeystroke(previous: WrittenSource, document: TypstDocument, envelope: Parameters<typeof emitTypstDocument>[1]): Keystroke {
   const bundle = emitTypstDocument(document, envelope, previewEmitOptions(resolver, new Map()))
   const splice = checkedSplice(previous.main, bundle.main, 1)
   return { bundle, splice, edit: byteEditOf(previous.main, splice) }
}

function patchedKeystroke(base: EmittedBundle, document: TypstDocument, envelope: Parameters<typeof emitTypstDocument>[1]): { emitted: EmittedBundle; keystroke: Keystroke } {
   const patched = patchPreviewBundle(base, document, envelope, resolver, NO_IMAGES)
   if (patched === null) throw new Error('a keystroke in a paragraph patches')
   const { main } = patched.emitted.bundle
   const { splice } = patched.edit
   const checked = { ...splice, base: 1, length: main.length, check: spliceCheck(main, splice.start, splice.insert.length) }
   return { emitted: patched.emitted, keystroke: { bundle: patched.emitted.bundle, splice: checked, edit: patched.edit.byteEdit } }
}

function report(values: readonly number[]): { p50: number; p95: number } {
   const kept = values.slice(DROPPED)
   return { p50: percentile(kept, 0.5), p95: percentile(kept, 0.95) }
}

describe('the frontend cost of one keystroke', () => {
   it.each(['memoir-100', 'styled', 'styled-data', 'styled-own', 'styled-captions', 'contents'] as const)('is timed on %s, emitting whole and patching', name => {
      const { document: start, envelope } = typingFixture(name)
      const paragraphs = start.flow.filter(node => node.kind === 'block' && node.type === 'p')
      const nodeId = paragraphs[Math.floor(paragraphs.length / 2)].id
      const timings = { whole: { bundle: [] as number[], tables: [] as number[], request: [] as number[] }, patched: { bundle: [] as number[], tables: [] as number[], request: [] as number[] } }
      const requestBytes: Record<'whole' | 'patched', number[]> = { whole: [], patched: [] }
      for (const mode of ['whole', 'patched'] as const) {
         let document = start
         let base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
         let previous = base.bundle
         let tables = tablesOf(previous, document)
         for (let round = 0; round < ROUNDS; round += 1) {
            document = editText(document, { nodeId, field: { kind: 'richText' }, splice: { offset: 10 + round, deleteLength: 0, insert: 'a' } }).document
            let started = performance.now()
            let keystroke: Keystroke
            if (mode === 'whole') keystroke = wholeKeystroke(previous, document, envelope)
            else {
               const patched = patchedKeystroke(base, document, envelope)
               base = patched.emitted
               keystroke = patched.keystroke
            }
            timings[mode].bundle.push(performance.now() - started)
            started = performance.now()
            const next = tablesOf(keystroke.bundle, document)
            const patch = tablePatch(1, tables, next, new Map([[MAIN_FILE, keystroke.edit]]))
            timings[mode].tables.push(performance.now() - started)
            started = performance.now()
            const body = new TextEncoder().encode(JSON.stringify({ files: [{ path: MAIN_FILE, version: 2, splice: keystroke.splice }], tablesVersion: 2, tablePatch: patch }))
            timings[mode].request.push(performance.now() - started)
            requestBytes[mode].push(body.byteLength)
            previous = keystroke.bundle
            tables = next
         }
      }
      const summary = {
         whole:   { bundle: report(timings.whole.bundle), tables: report(timings.whole.tables), request: report(timings.whole.request), bytes: report(requestBytes.whole).p50 },
         patched: { bundle: report(timings.patched.bundle), tables: report(timings.patched.tables), request: report(timings.patched.request), bytes: report(requestBytes.patched).p50 },
      }
      console.log(`keystroke frontend on ${name}, ms: ${JSON.stringify(summary, (_key, value: unknown) => (typeof value === 'number' ? Number(value.toFixed(2)) : value))}`)
      expect(summary.patched.bundle.p50).toBeLessThan(500)
      expect(summary.patched.bytes).toBe(summary.whole.bytes)
   }, 60000)
})
