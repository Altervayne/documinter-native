import { describe, expect, it } from 'vitest'
import { cellDropsDocument } from '../pressGate/cellDropsDocument'
import { buildInvoiceDocument } from '../pressGate/invoiceDocument'
import { buildParityProbe } from '../pressGate/parityProbe'
import { buildReminderDocument } from '../pressGate/reminderDocument'
import { buildStatementDocument } from '../pressGate/statementDocument'
import { setRowBinding } from './bindingOperations'
import { buildPressFixture, buildRepeatFixture, buildTypstFixture, compare, sequentialIds, shownWhenPresent, visibility } from './fixtures'
import { findNode } from './nodeIndex'
import { insertNodes, moveNode } from './operations'
import { parseTypstDocument } from './parse'
import { mapDocumentPaths, pathUsages } from './pressCascade'
import { serializeTypstDocument } from './serialize'
import identityText from './serializeIdentity.fixture.json?raw'
import type { InlineRun } from '../../../types'
import type { BlockNode, FlowNode, GridNode, PageMaster, RepeatNode, TypstDocument } from './types'
import type { ValidationNotice } from './validate'

// ###########
// # HELPERS #
// ###########

function paragraph(id: string, ...runs: InlineRun[]): BlockNode {
   return { kind: 'block', id, type: 'p', richText: runs }
}

/** The payload as a file holds it: serialized, then through JSON text and back. */
function throughJson(document: TypstDocument): Record<string, unknown> {
   return JSON.parse(JSON.stringify(serializeTypstDocument(document)))
}

function validated(document: TypstDocument): { document: TypstDocument; notices: ValidationNotice[] } {
   const result = parseTypstDocument(throughJson(document), { newId: sequentialIds('fresh') })
   if (result.status !== 'ok') throw new Error(`expected a document, got ${JSON.stringify(result)}`)
   return result
}

function withFlow(document: TypstDocument, flow: FlowNode[]): TypstDocument {
   return { ...document, flow }
}

async function sha256(text: string): Promise<string> {
   const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
   return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

// ##############
// # ROUND TRIP #
// ##############

describe('a Repeat and a repeated grid row in a stored payload', () => {
   it('round-trip through JSON text', () => {
      const document = buildRepeatFixture()
      expect(parseTypstDocument(throughJson(document))).toEqual({ status: 'ok', document, notices: [] })
   })

   it('write version 2 for a Repeat over an array even without a Press, and version 1 for one with no array', () => {
      const plain = { ...buildTypstFixture(), assets: {} }
      const withArray = withFlow(plain, [{ kind: 'repeat', id: 'r', array: 'items', body: [paragraph('p')] }])
      const withoutArray = withFlow(plain, [{ kind: 'repeat', id: 'r', body: [paragraph('p')] }])
      expect(serializeTypstDocument(withArray).version).toBe(2)
      expect(serializeTypstDocument(withoutArray).version).toBe(1)
      expect(parseTypstDocument(throughJson(withoutArray))).toEqual({ status: 'ok', document: withoutArray, notices: [] })
   })

   it('leave every document without them byte-identical', async () => {
      const recorded = JSON.parse(identityText) as Record<string, string>
      const documents: Record<string, TypstDocument> = {
         typstFixture: buildTypstFixture(),
         pressFixture: buildPressFixture(),
         invoiceEn:    buildInvoiceDocument('en'),
         invoiceFr:    buildInvoiceDocument('fr'),
         statement:    buildStatementDocument(),
         reminder:     buildReminderDocument(),
         cellDrops:    cellDropsDocument(),
         parityProbe:  buildParityProbe(),
      }
      expect(Object.keys(documents)).toEqual(Object.keys(recorded))
      for (const [name, document] of Object.entries(documents)) {
         expect(await sha256(JSON.stringify(serializeTypstDocument(document))), name).toBe(recorded[name])
      }
   })

   it('refuses a malformed Repeat or grid repeat', () => {
      const payload = throughJson(buildRepeatFixture()) as { flow: Record<string, unknown>[]; version: number }
      const malformed = (edit: (cards: Record<string, unknown>, papers: Record<string, unknown>) => void): string | null => {
         const copy = structuredClone(payload)
         edit(copy.flow[4], copy.flow[5])
         const result = parseTypstDocument(copy)
         return result.status === 'malformed' ? result.path : null
      }
      expect(malformed(cards => { cards.columns = 5 })).toBe('typst.flow[4].columns')
      expect(malformed(cards => { cards.columns = 1 })).toBe('typst.flow[4].columns')
      expect(malformed(cards => { cards.copies = 2 })).toBe('typst.flow[4].copies')
      expect(malformed(cards => { cards.gap = { unit: 'mm', value: -1 } })).toBe('typst.flow[4].gap.value')
      expect(malformed((_cards, papers) => { papers.repeat = { array: 'items', extra: true } })).toBe('typst.flow[5].repeat.extra')
      expect(malformed((_cards, papers) => { papers.repeat = {} })).toBe('typst.flow[5].repeat.array')
      expect(malformed((_cards, papers) => { papers.splitRows = false })).toBe('typst.flow[5].splitRows')
      expect(malformed((_cards, papers) => { papers.splitRows = true })).toBeNull()
   })

   it('round-trip the space between the rows of a repeated row and its rows left free to split', () => {
      const document = buildRepeatFixture()
      const flow = document.flow.map(node => (node.kind === 'grid' && node.repeat !== undefined ? { ...node, rowGap: { unit: 'mm' as const, value: 3 }, splitRows: true as const } : node))
      const edited = { ...document, flow }
      expect(parseTypstDocument(throughJson(edited))).toEqual({ status: 'ok', document: edited, notices: [] })
   })

   it('refuses the array and item rules in a version 1 payload', () => {
      const { press: _press, ...withArray } = throughJson(withFlow(buildTypstFixture(), [{ kind: 'repeat', id: 'r', array: 'items', body: [] }]))
      expect(parseTypstDocument({ ...withArray, version: 1 })).toEqual({ status: 'malformed', path: 'typst.flow[0].array', reason: 'unknown key' })
   })
})

// ###################
// # ROOT ARRAY RULE #
// ###################

describe('the one root-array check', () => {
   it('refuses an array read inside another array for a table row, a Repeat and a grid alike', () => {
      const payload = throughJson(buildRepeatFixture()) as { flow: Record<string, unknown>[] }
      const reason = (edit: (flow: Record<string, unknown>[]) => void): string | null => {
         const copy = structuredClone(payload)
         edit(copy.flow)
         const result = parseTypstDocument(copy)
         return result.status === 'malformed' ? `${result.path}: ${result.reason}` : null
      }
      const refused = 'a repeat reads an array from the root of the data'
      expect(reason(flow => { (flow[2].rowBindings as Record<string, unknown>[])[0].repeat = 'items[].lines' })).toBe(`typst.flow[2].rowBindings[0].repeat: ${refused}`)
      expect(reason(flow => { flow[4].array = 'items[].lines' })).toBe(`typst.flow[4].array: ${refused}`)
      expect(reason(flow => { flow[5].repeat = { array: 'items[].lines' } })).toBe(`typst.flow[5].repeat.array: ${refused}`)
      expect(reason(flow => { flow[4].array = 'items[]' })).toBe(`typst.flow[4].array: ${refused}`)
   })

   it('refuses the same paths when a table row starts repeating', () => {
      const document = buildPressFixture()
      expect(setRowBinding(document, 'items-table', { row: 1, repeat: 'items[].description' }).document).toBe(document)
   })
})

// ##############
// # VALIDATION #
// ##############

describe('validation of repeats', () => {
   const notices = (document: TypstDocument): ValidationNotice[] => validated(document).notices

   it('unwraps a Repeat in a page template, its template in its place', () => {
      const press = buildPressFixture()
      const master: PageMaster = { ...press.masters[0], header: [{ kind: 'repeat', id: 'header-repeat', array: 'items', body: [paragraph('in-header')] }] }
      const result = validated({ ...press, masters: [master] })
      expect(result.notices).toContainEqual({ kind: 'repeatUnwrapped', nodeId: 'header-repeat' })
      expect(result.document.masters[0].header?.map(node => node.id)).toEqual(['in-header'])
   })

   it('unwraps a Repeat inside a template, and stops a table row and a grid row repeating there', () => {
      const press = buildPressFixture()
      const table = findNode(press, 'items-table')?.node as BlockNode
      const repeatingTable: BlockNode = { ...table, rowBindings: [{ row: 0, repeat: 'items', rules: shownWhenPresent('items[].amount') }] }
      const outer: RepeatNode = {
         kind: 'repeat', id: 'outer', array: 'items',
         body: [
            { kind: 'repeat', id: 'inner', array: 'items', body: [paragraph('inner-text')] },
            repeatingTable,
            { kind: 'grid', id: 'inner-grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'inner-cell', body: [] }], repeat: { array: 'items' } },
         ],
      }
      const result = validated(withFlow(press, [outer]))
      expect(result.notices).toEqual(expect.arrayContaining([
         { kind: 'repeatUnwrapped', nodeId: 'inner' },
         { kind: 'rowRepeatDropped', nodeId: 'items-table', row: 0 },
         { kind: 'gridRepeatDropped', nodeId: 'inner-grid' },
      ]))
      const kept = result.document.flow[0] as RepeatNode
      expect(kept.body.map(node => node.id)).toEqual(['inner-text', 'items-table', 'inner-grid'])
      expect((kept.body[1] as BlockNode).rowBindings).toEqual([{ row: 0, rules: shownWhenPresent('items[].amount') }])
      expect((kept.body[2] as GridNode).repeat).toBeUndefined()
   })

   it('moves a title out of a template, right after the node holding it', () => {
      const press = buildPressFixture()
      const title = press.flow[0]
      const cards: RepeatNode = { kind: 'repeat', id: 'cards', array: 'items', body: [paragraph('before'), { kind: 'columns', id: 'cols', count: 2, body: [title] }] }
      const result = validated(withFlow(press, [cards, paragraph('after')]))
      expect(result.notices).toContainEqual({ kind: 'movedOutOfTemplate', nodeId: 'title' })
      expect(result.document.flow.map(node => node.id)).toEqual(['cards', 'title', 'after'])
      expect(((result.document.flow[0] as RepeatNode).body[1] as { body: FlowNode[] }).body).toEqual([])
   })

   it('drops the repeat of a grid with spans, with more than one row, or in a page template', () => {
      const press = buildPressFixture()
      const grid = (id: string, cellCount: number, colSpan?: number): GridNode => ({
         kind: 'grid', id, columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
         cells: Array.from({ length: cellCount }, (_unused, index) => ({ id: `${id}-${index}`, body: [], ...(colSpan === undefined || index > 0 ? {} : { colSpan }) })),
         repeat: { array: 'items' },
      })
      const master: PageMaster = { ...press.masters[0], footer: [grid('footer-grid', 2)] }
      const result = validated({ ...press, masters: [master], flow: [grid('spanning', 1, 2), grid('two-rows', 4), grid('one-row', 2)] })
      expect(result.notices.filter(notice => notice.kind === 'gridRepeatDropped')).toEqual([
         { kind: 'gridRepeatDropped', nodeId: 'footer-grid' },
         { kind: 'gridRepeatDropped', nodeId: 'spanning' },
         { kind: 'gridRepeatDropped', nodeId: 'two-rows' },
      ])
      expect((result.document.flow[2] as GridNode).repeat).toEqual({ array: 'items' })
   })

   it('reports a Repeat or a grid over an array no field declares', () => {
      const press = buildPressFixture()
      const document = withFlow(press, [
         { kind: 'repeat', id: 'r', array: 'missing', body: [] },
         { kind: 'grid', id: 'g', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'gc', body: [] }], repeat: { array: 'client' } },
      ])
      expect(notices(document)).toEqual(expect.arrayContaining([
         { kind: 'unknownFieldPath', nodeId: 'r', path: 'missing' },
         { kind: 'unknownFieldPath', nodeId: 'g', path: 'client' },
      ]))
   })
})

// ##############
// # OPERATIONS #
// ##############

describe('where the operations let a repeat go', () => {
   it('refuses a Repeat in a page template, inside a template, and a repeating table inside a template', () => {
      const document = buildRepeatFixture()
      const repeat: RepeatNode = { kind: 'repeat', id: 'new-repeat', array: 'items', body: [] }
      expect(insertNodes(document, { kind: 'masterRegion', masterId: 'master', region: 'header' }, 0, [repeat]).touched).toEqual([])
      expect(insertNodes(document, { kind: 'body', nodeId: 'cards' }, 0, [repeat]).touched).toEqual([])
      expect(insertNodes(document, { kind: 'body', nodeId: 'card-columns' }, 0, [repeat]).touched).toEqual([])
      expect(insertNodes(document, { kind: 'cell', gridId: 'papers', cellId: 'paper-name' }, 0, [repeat]).touched).toEqual([])
      expect(moveNode(document, 'items-table', { kind: 'body', nodeId: 'cards' }, 0).touched).toEqual([])
      expect(moveNode(document, 'title', { kind: 'body', nodeId: 'cards' }, 0).touched).toEqual([])
      expect(insertNodes(document, { kind: 'flow' }, 0, [repeat]).touched).toEqual(['new-repeat'])
      expect(moveNode(document, 'bill-to', { kind: 'body', nodeId: 'cards' }, 0).touched).toEqual(['bill-to'])
   })
})

// ###########
// # CASCADE #
// ###########

describe('paths of repeats', () => {
   it('are listed as repeat usages and follow a rename; a delete leaves the Repeat with no array and stops the grid', () => {
      const document = buildRepeatFixture()
      expect(pathUsages(document, path => path === 'items').filter(usage => usage.kind === 'repeat').map(usage => usage.nodeId)).toEqual(['items-table', 'cards', 'papers'])
      const renamed = mapDocumentPaths(document, path => path.replace(/^items/, 'lines')).document
      expect((findNode(renamed, 'cards')?.node as RepeatNode).array).toBe('lines')
      expect((findNode(renamed, 'cards')?.node as RepeatNode).itemRules).toEqual(visibility('showWhen', compare('lines[].amount', 'greater', 100)))
      expect((findNode(renamed, 'papers')?.node as GridNode).repeat).toEqual({ array: 'lines' })
      const deleted = mapDocumentPaths(document, path => (path === 'items' ? null : path)).document
      expect((findNode(deleted, 'cards')?.node as RepeatNode).array).toBeUndefined()
      expect((findNode(deleted, 'papers')?.node as GridNode).repeat).toBeUndefined()
   })
})
