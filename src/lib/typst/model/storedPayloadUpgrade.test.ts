import { describe, it, expect } from 'vitest'

import { upgradeStoredPayload } from './storedPayloadUpgrade'
import { parseTypstDocument, parseTypstNodes } from './parse'
import { findNode } from './nodeIndex'
import { emitTypstDocument } from '../emitDocument'
import { testMaster, TEST_ENVELOPE } from '../emitTestDocuments'
import { TYPST_NODES_FORMAT, TYPST_NODES_VERSION } from './nodesPayload'
import type { TypstDocument } from './types'

/** A stored payload around `flow`, at a 10 pt body size. */
function stored(flow: unknown[], extra: Record<string, unknown> = {}): Record<string, unknown> {
   return { version: 1, styles: { base: 'plain', text: { sizePt: 10 } }, masters: [testMaster()], flow, assets: {}, ...extra }
}

function opened(payload: Record<string, unknown>): TypstDocument {
   const result = parseTypstDocument(payload)
   if (result.status !== 'ok') throw new Error(JSON.stringify(result))
   return result.document
}

const block = (id: string, fields: Record<string, unknown>) => ({ kind: 'block', id, type: 'p', richText: [{ text: id }], ...fields })

describe('upgradeStoredPayload', () => {
   it('reads em spacing as points at the body size of the document, the points winning over em', () => {
      const document = opened(stored([block('a', { spaceAbove: 1.5, spaceBelow: 0.7 }), block('b', { spaceAbove: 1, spaceAbovePt: 4 })]))
      expect(findNode(document, 'a')?.node).toMatchObject({ spaceAbovePt: 15, spaceBelowPt: 7 })
      expect(findNode(document, 'b')?.node).toMatchObject({ spaceAbovePt: 4 })
      expect(findNode(document, 'a')?.node).not.toHaveProperty('spaceAbove')
      expect(findNode(document, 'b')?.node).not.toHaveProperty('spaceAbove')
      const source = emitTypstDocument(document, TEST_ENVELOPE).main
      expect(source).toContain('#block(width: 100%, above: 15pt, below: 7pt)[a]')
      expect(source).toContain('#block(width: 100%, above: 4pt)[b]')
   })

   it('takes the default body size where the document stores none', () => {
      const payload = stored([block('a', { spaceAbove: 2 })], { styles: { base: 'plain' } })
      expect(findNode(opened(payload), 'a')?.node).toMatchObject({ spaceAbovePt: 22 })
   })

   it('reaches grid cells, columns, repeats, placed items and page templates', () => {
      const em = (id: string) => block(id, { spaceBelow: 1 })
      const master = { ...testMaster(), header: [em('header')], footer: [em('footer')] }
      const payload = stored([
         { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [em('celled')] }] },
         { kind: 'columns', id: 'columns', count: 2, body: [em('columned')] },
         { kind: 'repeat', id: 'repeat', spaceAbove: 2, body: [em('repeated')] },
         { kind: 'placed', id: 'placed', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [em('held')] },
      ], { masters: [master] })
      const next = JSON.stringify(upgradeStoredPayload(payload))
      expect(next).not.toMatch(/"space(Above|Below)":/)
      expect(next.match(/"spaceBelowPt":10/g)).toHaveLength(6)
      expect(findNode(opened(payload), 'repeat')?.node).toMatchObject({ spaceAbovePt: 20 })
   })

   it('hands a payload in points back untouched and never writes into the one it reads', () => {
      const current = stored([block('a', { spaceAbovePt: 3 })])
      expect(upgradeStoredPayload(current)).toBe(current)
      const old = stored([block('a', { spaceAbove: 1 })])
      const before = JSON.stringify(old)
      upgradeStoredPayload(old)
      expect(JSON.stringify(old)).toBe(before)
   })

   it('reads a clipboard payload at the default body size', () => {
      const result = parseTypstNodes({
         format: TYPST_NODES_FORMAT, version: TYPST_NODES_VERSION, payloadVersion: 1,
         source: { kind: 'typst', region: 'flow', pageItem: false }, nodes: [block('a', { spaceAbove: 1 })], assets: {}, fields: [], masters: {},
      })
      expect(result.status === 'ok' && result.payload.nodes[0]).toMatchObject({ spaceAbovePt: 11 })
   })
})

describe('a stored text font', () => {
   const stylesOf = (text: Record<string, unknown>) => opened(stored([], { styles: { base: 'plain', text } })).styles

   it('reads the family of a bundled face as the face, and keeps a face', () => {
      expect(stylesOf({ font: 'Libertinus Serif', sizePt: 10 })).toEqual({ base: 'plain', text: { font: 'serif', sizePt: 10 } })
      expect(stylesOf({ font: 'Inter' }).text).toEqual({ font: 'sans' })
      expect(stylesOf({ font: 'JetBrains Mono' }).text).toEqual({ font: 'mono' })
      expect(stylesOf({ font: 'mono' }).text).toEqual({ font: 'mono' })
   })

   it('drops any other family, and the look it leaves empty', () => {
      expect(stylesOf({ font: 'Georgia', sizePt: 10 })).toEqual({ base: 'plain', text: { sizePt: 10 } })
      expect(stylesOf({ font: 'Georgia' })).toEqual({ base: 'plain' })
   })

   it('leaves a value that is no name to the strict check', () => {
      expect(parseTypstDocument(stored([], { styles: { base: 'plain', text: { font: 4 } } }))).toMatchObject({ status: 'malformed', path: 'typst.styles.text.font' })
   })
})
