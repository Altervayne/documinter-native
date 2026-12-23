import { describe, expect, it } from 'vitest'

import { emitPreviewBundle, isSameBundle, patchPreviewBundle, type EmittedBundle } from './bundlePatch'
import { emitTypstDocument, previewEmitOptions, type TypstEnvelope } from './emitDocument'
import { editText, type TextFieldRef } from './model/textEdits'
import { modelFieldOf } from './pageTextField'
import { applySplice } from './sourceSplice'
import { MAIN_FILE } from './sourceWriter'
import { leafFieldKey } from './textLeafTable'
import { utf8Length } from './tablePatch'
import { buildBlanksDocument, cellsEnvelope, typingFixture, type TypingFixtureName } from './typingFixtures'
import type { QuarantinedNode } from './emitBlock'
import type { RawNode, TypstDocument } from './model/types'

// A patched bundle must be the whole emit of its document, byte for byte and row for row of the source map. Each sweep
// types into every text leaf the main source holds, the edit at the start, the middle and the end, with the characters
// the markup escapes, alone and beside each other, and with text outside the basic plane; every patch is compared to an
// emit written afresh without the emit cache, and the next edit is patched from the patched bundle, so a drift would
// carry on and show.

const resolver = (): string | null => null
const NO_IMAGES: readonly string[] = []

function wholeEmit(document: TypstDocument, envelope: TypstEnvelope) {
   return emitTypstDocument(document, envelope, { ...previewEmitOptions(resolver, new Map()), cache: false })
}

interface Field {
   nodeId: string
   key:    string
   ref:    TextFieldRef
}

/** Every text leaf of the main source that names a model field. */
function mainFields(document: TypstDocument, envelope: TypstEnvelope): Field[] {
   const { sourceMap } = emitTypstDocument(document, envelope, previewEmitOptions(resolver, new Map()))
   return sourceMap.leaves.flatMap(leaf => {
      if (leaf.file !== MAIN_FILE) return []
      const key = leafFieldKey(leaf.field)
      const field = modelFieldOf(document, leaf.nodeId, key)
      return field === null ? [] : [{ nodeId: leaf.nodeId, key, ref: field.ref }]
   })
}

function fieldText(document: TypstDocument, field: Field): string {
   return modelFieldOf(document, field.nodeId, field.key)?.text ?? ''
}

const TYPED = ['a', '#', '*', '\\', '$', '"', '\'', '_', '`', '<', '@', '=', '-', '/', '//', '~', '[', ']', '\u00e9', '\u{1F600}', ' ', '.', '*x*', '1.']

/** The splices of one sweep over a field of `length` units: each typed text at the start, the middle and the end,
 *  then deletions of one unit and of a range. */
function sweepSplices(length: number): { offset: number; deleteLength: number; insert: string }[] {
   const middle = Math.floor(length / 2)
   const splices = TYPED.flatMap(insert => [0, middle, length].map(offset => ({ offset, deleteLength: 0, insert })))
   return [...splices, { offset: middle, deleteLength: 1, insert: '' }, { offset: 0, deleteLength: 2, insert: '' }, { offset: 1, deleteLength: 3, insert: '#' }]
}

interface SweepOutcome {
   patched: number
   whole:   number
}

/** Types the sweep into a field, checking each patch against the whole emit; the offsets follow the text as it grows. */
function sweep(start: EmittedBundle, field: Field, envelope: TypstEnvelope): { base: EmittedBundle; outcome: SweepOutcome } {
   let base = start
   const outcome: SweepOutcome = { patched: 0, whole: 0 }
   let length = fieldText(base.document, field).length
   for (const splice of sweepSplices(length)) {
      const offset = Math.min(splice.offset, length)
      const deleteLength = Math.min(splice.deleteLength, length - offset)
      const document = editText(base.document, { nodeId: field.nodeId, field: field.ref, splice: { offset, deleteLength, insert: splice.insert } }).document
      if (document === base.document) continue
      length += splice.insert.length - deleteLength
      const whole = wholeEmit(document, envelope)
      const patched = patchPreviewBundle(base, document, envelope, resolver, NO_IMAGES)
      if (patched === null) {
         outcome.whole += 1
         base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
         continue
      }
      outcome.patched += 1
      expect(isSameBundle(patched.emitted.bundle, whole), `${field.nodeId} ${JSON.stringify(splice)}`).toBe(true)
      const { edit } = patched
      expect(applySplice(edit.baseText, edit.splice)).toBe(whole.main)
      expect(edit.byteEdit.start).toBe(utf8Length(edit.baseText, 0, edit.splice.start))
      expect(edit.byteEdit.end - edit.byteEdit.start).toBe(utf8Length(edit.baseText, edit.splice.start, edit.splice.end))
      expect(edit.byteEdit.inserted).toBe(utf8Length(edit.splice.insert, 0, edit.splice.insert.length))
      base = patched.emitted
   }
   return { base, outcome }
}

function sweepFixture(name: TypingFixtureName, limit: number): SweepOutcome {
   const { document, envelope } = typingFixture(name)
   let base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
   const total: SweepOutcome = { patched: 0, whole: 0 }
   for (const field of mainFields(document, envelope).slice(0, limit)) {
      const { base: next, outcome } = sweep(base, field, envelope)
      base = next
      total.patched += outcome.patched
      total.whole += outcome.whole
   }
   return total
}

describe('a patched preview bundle', () => {
   it('is the whole emit for every edit swept through the letter', () => {
      const outcome = sweepFixture('letter', 40)
      expect(outcome.patched).toBeGreaterThan(100)
   }, 60000)

   it('is the whole emit for every edit swept through the tree invoice', () => {
      const outcome = sweepFixture('tree', 12)
      expect(outcome.patched).toBeGreaterThan(outcome.whole * 10)
   }, 60000)

   it.each(['styled', 'styled-data', 'styled-own', 'styled-captions', 'contents'] as const)('is the whole emit for every edit swept through the %s chapter', name => {
      const outcome = sweepFixture(name, 20)
      expect(outcome.patched).toBeGreaterThan(outcome.whole * 10)
   }, 60000)

   it('is the whole emit in the memoir, where every keystroke in a paragraph patches', () => {
      const { document, envelope } = typingFixture('memoir-20')
      const base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
      const paragraph = document.flow.filter(node => node.kind === 'block' && node.type === 'p')[7]
      const { outcome } = sweep(base, { nodeId: paragraph.id, key: 'body', ref: { kind: 'richText' } }, envelope)
      expect(outcome.whole).toBe(0)
   }, 60000)

   it('turns a slash before a slash into an escaped pair, as the whole emit does', () => {
      const { document, envelope } = typingFixture('memoir-20')
      const paragraph = document.flow.filter(node => node.kind === 'block' && node.type === 'p')[2]
      let base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
      for (const insert of ['/', '/', '*', '*', '\\', '$']) {
         const next = editText(base.document, { nodeId: paragraph.id, field: { kind: 'richText' }, splice: { offset: 4, deleteLength: 0, insert } }).document
         const patched = patchPreviewBundle(base, next, envelope, resolver, NO_IMAGES)
         expect(patched).not.toBeNull()
         if (patched === null) return
         expect(isSameBundle(patched.emitted.bundle, wholeEmit(next, envelope))).toBe(true)
         base = patched.emitted
      }
   })
})

describe('an empty field typed into and emptied again', () => {
   const envelope = cellsEnvelope()
   const fields: Field[] = [
      { nodeId: 'empty', key: 'body', ref: { kind: 'richText' } },
      { nodeId: 'slot', key: 'body', ref: { kind: 'richText' } },
      { nodeId: 'title', key: 'body', ref: { kind: 'title' } },
      { nodeId: 'quote', key: 'body', ref: { kind: 'richText' } },
      { nodeId: 'list', key: 'item:1', ref: { kind: 'listItem', itemId: 'blank-item' } },
      { nodeId: 'checks', key: 'item:1', ref: { kind: 'listItem', itemId: 'blank-check' } },
      { nodeId: 'table', key: 'cell:1:1', ref: { kind: 'tableCell', row: 1, column: 1 } },
      { nodeId: 'table', key: 'header:0:1', ref: { kind: 'tableHeader', column: 1 } },
   ]
   const blankKinds = (document: TypstDocument, field: Field): string[] => wholeEmit(document, envelope).sourceMap.leaves
      .filter(leaf => leaf.nodeId === field.nodeId && leafFieldKey(leaf.field) === field.key)
      .flatMap(leaf => leaf.segments.filter(segment => segment.kind === 'blank').map(segment => segment.kind))

   it('holds the marker while empty, drops it with the first character, and is the whole emit each way', () => {
      let base = emitPreviewBundle(buildBlanksDocument(), envelope, resolver, NO_IMAGES)
      let patched = 0
      for (const field of fields) {
         expect(blankKinds(base.document, field), field.key).toEqual(['blank'])
         for (const splice of [{ offset: 0, deleteLength: 0, insert: 'a' }, { offset: 0, deleteLength: 1, insert: '' }]) {
            const document = editText(base.document, { nodeId: field.nodeId, field: field.ref, splice }).document
            expect(document).not.toBe(base.document)
            const next = patchPreviewBundle(base, document, envelope, resolver, NO_IMAGES)
            if (next !== null) {
               patched += 1
               expect(isSameBundle(next.emitted.bundle, wholeEmit(document, envelope)), `${field.nodeId} ${field.key}`).toBe(true)
               expect(applySplice(next.edit.baseText, next.edit.splice)).toBe(wholeEmit(document, envelope).main)
            }
            base = next?.emitted ?? emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
            expect(blankKinds(document, field), `${field.key} after ${JSON.stringify(splice)}`).toEqual(splice.insert === '' ? ['blank'] : [])
         }
      }
      expect(patched).toBeGreaterThan(0)
   })

   it('never holds a marker in a source that leaves the app', () => {
      const exported = emitTypstDocument(buildBlanksDocument(), envelope)
      expect(exported.sourceMap.leaves.flatMap(leaf => leaf.segments).some(segment => segment.kind === 'blank')).toBe(false)
      expect(exported.main).not.toContain('height: 0pt, clip: true')
   })
})

describe('a document emitted whole instead', () => {
   const { document, envelope } = typingFixture('memoir-20')
   const base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES)
   const index = document.flow.findIndex(node => node.kind === 'block' && node.type === 'p')
   const paragraph = document.flow[index]
   const typed = editText(document, { nodeId: paragraph.id, field: { kind: 'richText' }, splice: { offset: 3, deleteLength: 0, insert: 'x' } }).document

   it('patches the plain keystroke the other cases change', () => {
      expect(patchPreviewBundle(base, typed, envelope, resolver, NO_IMAGES)).not.toBeNull()
   })

   it('takes a mark change', () => {
      if (paragraph.kind !== 'block') throw new Error('a block')
      const bold = { ...paragraph, richText: (paragraph.richText ?? []).map(run => ({ ...run, bold: true })) }
      const flow = document.flow.map((node, position) => (position === index ? bold : node))
      expect(patchPreviewBundle(base, { ...document, flow }, envelope, resolver, NO_IMAGES)).toBeNull()
   })

   it('takes a node added, a change outside the flow, another envelope, or images named otherwise', () => {
      expect(patchPreviewBundle(base, { ...document, flow: [...document.flow, paragraph] }, envelope, resolver, NO_IMAGES)).toBeNull()
      expect(patchPreviewBundle(base, { ...typed, styles: { ...typed.styles } }, envelope, resolver, NO_IMAGES)).toBeNull()
      expect(patchPreviewBundle(base, typed, { ...envelope, title: 'Another' }, resolver, NO_IMAGES)).toBeNull()
      const image = 'data:image/png;base64,AAAA'
      const named = emitPreviewBundle(document, envelope, () => '/assets/a.png', [image])
      expect(patchPreviewBundle(named, typed, envelope, () => '/assets/a.png', [image])).not.toBeNull()
      expect(patchPreviewBundle(named, typed, envelope, () => '/assets/b.png', [image])).toBeNull()
      expect(patchPreviewBundle(named, typed, envelope, () => '/assets/a.png', [])).toBeNull()
   })

   it('takes an edit in the page template, two nodes edited at once, or a document holding a graph', () => {
      const head = editText(document, { nodeId: 'running-head', field: { kind: 'richText' }, splice: { offset: 2, deleteLength: 0, insert: 'x' } }).document
      expect(head).not.toBe(document)
      expect(patchPreviewBundle(base, head, envelope, resolver, NO_IMAGES)).toBeNull()
      const second = document.flow.filter(node => node.kind === 'block' && node.type === 'p')[1]
      const both = editText(typed, { nodeId: second.id, field: { kind: 'richText' }, splice: { offset: 1, deleteLength: 0, insert: 'y' } }).document
      expect(patchPreviewBundle(base, both, envelope, resolver, NO_IMAGES)).toBeNull()
      const flow = base.flow
      if (flow === null) throw new Error('a cached flow')
      expect(patchPreviewBundle({ ...base, flow: { ...flow, hasGraph: true } }, typed, envelope, resolver, NO_IMAGES)).toBeNull()
   })

   it('takes a base emitted without the emit cache', () => {
      expect(patchPreviewBundle({ ...base, flow: null }, typed, envelope, resolver, NO_IMAGES)).toBeNull()
   })
})

describe('a bundle holding a raw node out', () => {
   const { document: fixture, envelope } = typingFixture('memoir-20')
   const raw: RawNode = { kind: 'raw', id: 'raw-broken', source: '#(1 +)' }
   const document: TypstDocument = { ...fixture, flow: [...fixture.flow, raw] }
   const paragraph = document.flow.find(node => node.kind === 'block' && node.type === 'p')
   if (paragraph === undefined) throw new Error('a paragraph')
   const typed = editText(document, { nodeId: paragraph.id, field: { kind: 'richText' }, splice: { offset: 3, deleteLength: 0, insert: 'x' } }).document
   const stub = new Map<string, QuarantinedNode>([[raw.id, { kind: 'stub', heightPt: 48 }]])
   const base = emitPreviewBundle(document, envelope, resolver, NO_IMAGES, stub)

   it('patches a keystroke elsewhere into the whole emit with the same stand-in, its side file kept', () => {
      const patched = patchPreviewBundle(base, typed, envelope, resolver, NO_IMAGES, new Map(stub))
      if (patched === null) throw new Error('a patch')
      const whole = emitTypstDocument(typed, envelope, { ...previewEmitOptions(resolver, stub), cache: false })
      expect(isSameBundle(patched.emitted.bundle, whole)).toBe(true)
      expect(patched.emitted.bundle.sideFiles.find(file => file.path === '/raw/raw-broken.typ')?.text).toContain('height: 48pt')
   })

   it('emits whole for another stand-in or none', () => {
      expect(patchPreviewBundle(base, typed, envelope, resolver, NO_IMAGES)).toBeNull()
      expect(patchPreviewBundle(base, typed, envelope, resolver, NO_IMAGES, new Map([[raw.id, { kind: 'stub', heightPt: 20 }]]))).toBeNull()
   })
})
