import { describe, it, expect } from 'vitest'

import { carriedQuarantine, carriedRawNodes, changedRawIds, isSameQuarantine, nextQuarantineCarry, type QuarantineCarry } from './quarantineCarry'
import { EMPTY_QUARANTINE_HISTORY, type QuarantineHistory, type QuarantineState } from './quarantineCompile'
import { flowDocument, leaf } from './emitTestDocuments'
import type { TypstDiagnostic, TypstPreviewResult } from './compilePreview'
import type { QuarantinedNode } from './emitBlock'
import type { FlowNode, RawNode, TypstDocument } from './model/types'

// ###########
// # HELPERS #
// ###########

const brokenRaw: RawNode = { kind: 'raw', id: 'raw', source: '#(1 +)' }
const goodRaw:   RawNode = { kind: 'raw', id: 'raw', source: '#rect(width: 1cm)' }
const paragraph = leaf('p', 'p', { richText: [{ text: 'Intro' }] })
const document  = flowDocument([paragraph, brokenRaw])

const error: TypstDiagnostic = { message: 'expected expression', severity: 'error', blockId: 'raw', blockLine: 1 }

function heldResult(blockIds: string[], state: QuarantineState = 'error'): TypstPreviewResult {
   return {
      ok: true, pages: [], errors: [], warnings: [], clickMap: [],
      quarantined: blockIds.map(blockId => ({ blockId, diagnostics: [error], state })),
   }
}

const settled: QuarantineHistory = { lastGoodNodes: new Map([['raw', goodRaw]]), heightsPt: new Map([['raw', 64]]), isEditing: false }

function carryOf(
   source: TypstDocument = document, history: QuarantineHistory = settled, standIn: QuarantinedNode = { kind: 'stub', heightPt: 64 }, state: QuarantineState = 'error',
): QuarantineCarry | null {
   return nextQuarantineCarry('tab', source, history, heldResult(['raw'], state), new Map([['raw', standIn]]))
}

// #########
// # CARRY #
// #########

describe('nextQuarantineCarry', () => {
   it('keeps the stub a raw node settled into, in its error state, for the next edit', () => {
      const carry = carryOf()
      expect(carry?.nodes.get('raw')).toEqual({ source: brokenRaw.source, itemArray: null, standIn: { kind: 'stub', heightPt: 64 }, diagnostics: [error], state: 'error' })
   })

   it('keeps the last good render of a raw node still pending', () => {
      const carry = carryOf(document, { ...settled, isEditing: true }, { kind: 'lastGood', node: goodRaw }, 'pending')
      expect(carry?.nodes.get('raw')).toMatchObject({ standIn: { kind: 'lastGood', node: goodRaw }, state: 'pending' })
   })

   it('falls back to the editing stand-in when the last pass names none', () => {
      const carry = nextQuarantineCarry('tab', document, { ...EMPTY_QUARANTINE_HISTORY, heightsPt: new Map([['raw', 40]]) }, heldResult(['raw']), new Map())
      expect(carry?.nodes.get('raw')?.standIn).toEqual({ kind: 'stub', heightPt: 40 })
   })

   it('keeps the stand-in a compile answering an edit ended with, a stub its last good version fell back to included', () => {
      const carry = carryOf(document, { ...settled, isEditing: true }, { kind: 'stub', heightPt: 64 })
      expect(carry?.nodes.get('raw')?.standIn).toEqual({ kind: 'stub', heightPt: 64 })
   })

   it('carries raw nodes only, and nothing from a failure', () => {
      const withMath = flowDocument([paragraph, brokenRaw, leaf('math', 'math', { mathLang: 'typst', typstMath: 'x^(' })])
      expect(nextQuarantineCarry('tab', withMath, settled, heldResult(['math']), new Map())).toBeNull()
      const failed = { ...heldResult(['raw']), ok: false }
      expect(nextQuarantineCarry('tab', document, settled, failed, new Map())).toBeNull()
   })
})

describe('carriedRawNodes', () => {
   it('holds out a raw node whose source and preamble are unchanged, whatever else changed', () => {
      const typed = flowDocument([leaf('p', 'p', { richText: [{ text: 'Intro, typed' }] }), brokenRaw])
      const carried = carriedRawNodes(carryOf(), 'tab', typed)
      expect([...carried.keys()]).toEqual(['raw'])
      expect(carriedQuarantine(carried)).toEqual(new Map([['raw', { kind: 'stub', heightPt: 64 }]]))
      expect(carried.get('raw')?.state).toBe('error')
   })

   it('tries a raw node again once its source changed', () => {
      const fixed = flowDocument([paragraph, { ...brokenRaw, source: '#(1 + 2)' }])
      expect(carriedRawNodes(carryOf(), 'tab', fixed).size).toBe(0)
   })

   it('tries every raw node again once the preamble or the Press data changed', () => {
      expect(carriedRawNodes(carryOf(), 'tab', { ...document, preamble: '#let size = 2cm' }).size).toBe(0)
      expect(carriedRawNodes(carryOf(), 'tab', { ...document, press: { fields: [], samples: [] } }).size).toBe(0)
   })

   it('tries a raw node again once it sits under a repeat over another array, whose item it reads', () => {
      const inRepeat = (array: string): TypstDocument => flowDocument([paragraph, { kind: 'repeat', id: 'cards', array, body: [brokenRaw] }])
      const carry = carryOf(inRepeat('items'))
      expect(carry?.nodes.get('raw')?.itemArray).toBe('items')
      expect(carriedRawNodes(carry, 'tab', inRepeat('items')).size).toBe(1)
      expect(carriedRawNodes(carry, 'tab', inRepeat('rows')).size).toBe(0)
      expect(carriedRawNodes(carry, 'tab', document).size).toBe(0)
      expect(carriedRawNodes(carryOf(), 'tab', inRepeat('items')).size).toBe(0)
   })

   it('carries nothing into another tab, nor a raw node gone or turned into another kind', () => {
      expect(carriedRawNodes(carryOf(), 'other-tab', document).size).toBe(0)
      expect(carriedRawNodes(carryOf(), null, document).size).toBe(0)
      expect(carriedRawNodes(carryOf(), 'tab', flowDocument([paragraph])).size).toBe(0)
      expect(carriedRawNodes(null, 'tab', document).size).toBe(0)
   })
})

// ###########
// # CHANGES #
// ###########

describe('changedRawIds', () => {
   it('names the non-empty raw nodes that differ from their last good version or never compiled, in order', () => {
      const unchanged: RawNode = { kind: 'raw', id: 'same', source: '#box[a]' }
      const fresh: RawNode = { kind: 'raw', id: 'fresh', source: '#page[b]' }
      const empty: RawNode = { kind: 'raw', id: 'empty', source: '  ' }
      const lastGood = new Map<string, FlowNode>([['raw', goodRaw], ['same', unchanged]])
      expect(changedRawIds(flowDocument([fresh, unchanged, brokenRaw, empty, paragraph]), lastGood)).toEqual(['fresh', 'raw'])
   })
})

describe('isSameQuarantine', () => {
   it('compares the nodes held out and their stand-ins', () => {
      const stub = new Map<string, QuarantinedNode>([['raw', { kind: 'stub', heightPt: 64 }]])
      expect(isSameQuarantine(stub, new Map([['raw', { kind: 'stub', heightPt: 64 }]]))).toBe(true)
      expect(isSameQuarantine(stub, new Map([['raw', { kind: 'stub', heightPt: 32 }]]))).toBe(false)
      expect(isSameQuarantine(stub, new Map([['raw', { kind: 'lastGood', node: goodRaw }]]))).toBe(false)
      expect(isSameQuarantine(stub, new Map())).toBe(false)
      const lastGood = new Map<string, QuarantinedNode>([['raw', { kind: 'lastGood', node: goodRaw }]])
      expect(isSameQuarantine(lastGood, new Map([['raw', { kind: 'lastGood', node: goodRaw }]]))).toBe(true)
      expect(isSameQuarantine(lastGood, new Map([['raw', { kind: 'lastGood', node: { ...goodRaw } }]]))).toBe(false)
   })
})
