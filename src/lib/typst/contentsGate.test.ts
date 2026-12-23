import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from './emitDocument'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { buildTypstFolder } from './exportFolder'
import { FIELD_CHIP_TEXT } from '../inline'
import { insertCatalogNode, newCatalogNode } from './catalogInsertion'
import { cardEntersBands, cardEntersBodies } from './catalogDropTarget'
import { pasteNodes, pasteRefusal, representativeKind } from './clipboard/paste'
import { buildNodesPayload, parseNodesText, serializeNodesPayload, type VerifiedNodesPayload } from './clipboard/payload'
import { blockPanelSections } from './blockPanelSections'
import { bodiesNodeEnters } from './moveDropTarget'
import { compare, visibility } from './model/fixtures'
import { duplicateNode, insertNodes, moveNode, updateNode } from './model/operations'
import { parseTypstDocument } from './model/parse'
import { canEverWrap, wrapInRepeat } from './model/repeatOperations'
import { serializeTypstDocument } from './model/serialize'
import { insertRefusal } from './insertRefusal'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import { textLeafTable } from './textLeafTable'
import { translations } from '../i18n'
import type { InsertionPlace } from './catalogInsertion'
import type { BlockNode, ContentsNode, FlowNode, ParentRef, TypstDocument, TypstStyles } from './model/types'

// The contents pass test, first half: tables of contents written into a checked-in folder the native suite
// (typst_contents_tests.rs) and the stock check compile. The report has headings of three levels over four pages, one
// colored, one with a chip, one hidden by a rule, one per item of a Repeat and one in the page's header. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const envelope: TypstEnvelope = { title: 'Report', docTheme: 'light', docAccent: '#b3261e' }
const encoder = new TextEncoder()

const DOCUMINT: TypstStyles = { base: 'documint', headingNumbering: 'all', text: { justify: true } }

function contents(fields: Partial<ContentsNode> = {}): ContentsNode {
   return { kind: 'contents', id: 'toc', ...fields }
}

function heading(id: string, type: 'h2' | 'h3' | 'h4', text: string, fields: Partial<BlockNode> = {}): BlockNode {
   return leaf(id, type, { richText: [{ text }], ...fields })
}

function body(id: string): BlockNode {
   return leaf(id, 'p', { richText: [{ text: 'The roof loses a third of the heat, and the walls a quarter.' }] })
}

function pageBreak(id: string): FlowNode {
   return { kind: 'break', id, break: 'page' }
}

function report(fields: Partial<ContentsNode> = {}, methodTitle = 'Method'): TypstDocument {
   const document = flowDocument([
      { kind: 'title', id: 'title', richText: [{ text: 'Energy survey' }] },
      contents(fields),
      heading('summary', 'h2', 'Summary'),
      body('summary-text'),
      pageBreak('break-1'),
      heading('method', 'h2', methodTitle, { color: '#1c71d8' }),
      heading('instruments', 'h3', 'Instruments'),
      heading('camera', 'h4', 'Thermal camera'),
      pageBreak('break-2'),
      leaf('site', 'h2', { richText: [{ text: 'Results at ' }, { text: FIELD_CHIP_TEXT, field: 'site' }] }),
      heading('draft', 'h2', 'Draft notes', { rules: visibility('showWhen', compare('site', 'equals', 'Nowhere')) }),
      leaf('blank', 'h2', { richText: [] }),
      pageBreak('break-3'),
      { kind: 'repeat', id: 'buildings', array: 'buildings', body: [
         leaf('building', 'h3', { richText: [{ text: 'Building ' }, { text: FIELD_CHIP_TEXT, field: 'buildings[].name' }] }),
      ] },
   ], { styles: DOCUMINT, masters: [testMaster({ header: [heading('running-head', 'h4', 'Running head')] })] })
   return {
      ...document,
      press: {
         fields:  [{ key: 'site', type: 'string' }, { key: 'buildings', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }] }],
         samples: [{ id: 'sample', name: 'Sample', json: JSON.stringify({ site: 'Les Tilleuls', buildings: [{ name: 'A' }, { name: 'B' }] }) }],
         activeSample: 'sample',
      },
   }
}

function chapters(fields: Partial<ContentsNode>, styles: TypstStyles): TypstDocument {
   return flowDocument([contents(fields), heading('first', 'h2', 'First chapter'), heading('part', 'h3', 'A part'), heading('second', 'h2', 'Second chapter')], { styles })
}

const PLAIN: TypstStyles = { base: 'plain', headingNumbering: 'documint-sections' }

const DOCUMENTS: Record<string, TypstDocument> = {
   'report':       report(),
   'renamed':      report({}, 'How it was measured'),
   'levels':       report({ levels: 2, title: 'In this report' }),
   'french':       chapters({}, { ...PLAIN, text: { lang: 'fr', color: '#1f2a44' }, named: { h1: { color: '#7f1d1d', sizePt: 18 } } }),
   'narrow':       chapters({ title: 'Plan', levels: 1, blockWidth: 50, align: 'right', spaceAbovePt: 20, spaceBelowPt: 30 }, PLAIN),
   'untitled':     chapters({ title: '' }, PLAIN),
   'no-headings':  flowDocument([contents(), body('text')], { styles: PLAIN }),
   'nothing':      flowDocument([contents({ title: '' }), body('text')], { styles: PLAIN }),
}

function mainOf(document: TypstDocument): string {
   return emitTypstDocument(document, envelope, previewEmitOptions(() => null)).main
}

function bundleJson(document: TypstDocument): Uint8Array {
   const written = emitTypstDocument(document, envelope, previewEmitOptions(() => null))
   return encoder.encode(`${JSON.stringify({ files: bundleFiles(written), nodes: nodeTable(written.sourceMap), leaves: textLeafTable(written.sourceMap) })}\n`)
}

function parsed(fields: object, wrap: (node: object) => object = node => node): boolean {
   const payload = serializeTypstDocument(flowDocument([body('text')]))
   return parseTypstDocument({ ...payload, flow: [wrap({ kind: 'contents', id: 'toc', ...fields })] }).status === 'ok'
}

describe('the contents golden folder', () => {
   it('is the checked-in folder', async () => {
      const files = new Map(Object.entries(DOCUMENTS).map(([name, document]): [string, Uint8Array] => [`${name}.typ`, encoder.encode(typstDocumentSource(document, envelope))]))
      for (const name of ['report', 'renamed', 'narrow', 'nothing']) files.set(`${name}.json`, bundleJson(DOCUMENTS[name]))
      const folder = await buildTypstFolder(DOCUMENTS.report, envelope, { fonts: [] })
      files.set('folder/report.typ', encoder.encode(folder.source))
      for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
      expectGolden(new URL('contents/', GATE_FOLDER), files)
   })
})

describe('a table of contents in the source', () => {
   it('calls its list with the title and the depth', () => {
      expect(mainOf(chapters({}, PLAIN))).toContain('#block(width: 100%)[#contents-list(auto, 3)] <toc-toc>')
      expect(mainOf(chapters({ title: 'A "plan"', levels: 2 }, PLAIN))).toContain('#contents-list("A \\"plan\\"", 2)')
      expect(mainOf(chapters({ title: '' }, PLAIN))).toContain('#contents-list(none, 3)')
   })

   it('sets its width, side and space on its own block, labelled in the preview alone', () => {
      expect(mainOf(DOCUMENTS.narrow)).toContain('#block(width: 100%, above: 20pt, below: 30pt)[#align(right)[#block(width: 50%)[#contents-list("Plan", 1)] <toc-toc>]]')
      expect(typstDocumentSource(DOCUMENTS.narrow, envelope)).not.toContain('<toc-')
   })

   it('leaves a document without one as it was, its page headings listed', () => {
      const { flow, ...rest } = report()
      const without = { ...rest, flow: flow.filter(node => node.kind !== 'contents') }
      const source = typstDocumentSource(without, envelope)
      expect(source).not.toContain('contents-list')
      expect(source).not.toContain('set heading(outlined: false')
      expect(typstDocumentSource(report(), envelope)).toContain('header: { set heading(outlined: false, bookmarked: true); [')
   })
})

describe('a table of contents in the model', () => {
   it('arrives from the catalog with nothing set', () => {
      expect(newCatalogNode('contents', translations.en, () => 'toc')).toEqual({ kind: 'contents', id: 'toc' })
   })

   it('round trips every field', () => {
      for (const fields of [{}, { title: '' }, { title: 'Plan', levels: 1 }, { levels: 2, align: 'center', blockWidth: 60, spaceAbovePt: 0, spaceBelowPt: 12 }] satisfies Partial<ContentsNode>[]) {
         const result = parseTypstDocument(serializeTypstDocument(flowDocument([contents(fields)])))
         expect(result.status === 'ok' && result.document.flow[0]).toEqual(contents(fields))
      }
   })

   it('refuses a field out of bounds, unknown or of another kind', () => {
      expect(parsed({ title: 'Plan', levels: 2 })).toBe(true)
      for (const fields of [{ levels: 0 }, { levels: 3 }, { levels: '1' }, { title: 4 }, { align: 'justify' }, { blockWidth: 0 }, { spaceAbovePt: '4' }, { rules: {} }, { keepWithNext: true }]) {
         expect(parsed(fields), JSON.stringify(fields)).toBe(false)
      }
   })

   it('refuses one stored anywhere but the top level of the flow', () => {
      const zero = { unit: 'mm', value: 0 }
      expect(parsed({}, node => ({ kind: 'columns', id: 'holder', count: 2, body: [node] }))).toBe(false)
      expect(parsed({}, node => ({ kind: 'repeat', id: 'holder', body: [node] }))).toBe(false)
      expect(parsed({}, node => ({ kind: 'placed', id: 'holder', dx: zero, dy: zero, body: [node] }))).toBe(false)
      expect(parsed({}, node => ({ kind: 'grid', id: 'holder', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [node] }] }))).toBe(false)
      const payload = serializeTypstDocument(flowDocument([body('text')]))
      const masters = [{ ...payload.masters[0], header: [{ kind: 'contents', id: 'toc' }] }]
      expect(parseTypstDocument({ ...payload, masters }).status).not.toBe('ok')
   })

   it('is patched and duplicated as any block', () => {
      const document = flowDocument([contents()])
      expect(updateNode(document, 'toc', 'contents', { title: 'Plan', levels: 1 }).document.flow[0]).toEqual(contents({ title: 'Plan', levels: 1 }))
      expect(duplicateNode(flowDocument([contents({ levels: 2 })]), 'toc', () => 'copy').document.flow).toHaveLength(2)
   })
})

describe('where a table of contents may sit', () => {
   const zero = { unit: 'mm', value: 0 } as const
   const document = flowDocument([
      contents(),
      { kind: 'columns', id: 'columns', count: 2, body: [body('in-columns')] },
      { kind: 'repeat', id: 'cards', array: 'cards', body: [body('card')] },
      { kind: 'placed', id: 'stamp', dx: zero, dy: zero, body: [body('in-stamp')] },
      { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [body('in-cell')] }] },
   ], { masters: [testMaster({ header: [body('head')] })] })
   const holders: ParentRef[] = [
      { kind: 'body', nodeId: 'columns' }, { kind: 'body', nodeId: 'cards' }, { kind: 'body', nodeId: 'stamp' }, { kind: 'cell', gridId: 'grid', cellId: 'cell' },
      { kind: 'masterRegion', masterId: 'master', region: 'header' },
   ]

   it('is refused in every container and page template, with the page break\'s reason', () => {
      for (const parent of holders) {
         expect(insertNodes(document, parent, 0, [contents({ id: 'new' })]).touched, JSON.stringify(parent)).toEqual([])
         expect(insertRefusal(document, 'contents', parent, 0, translations.en)).toBe('topLevelOnly')
         expect(moveNode(document, 'toc', parent, 0).touched).toEqual([])
      }
      expect(insertRefusal(document, 'contents', { kind: 'flow' }, 1, translations.en)).toBeNull()
   })

   it('is dragged between the blocks of the flow only', () => {
      expect(cardEntersBodies('contents')).toBe(false)
      expect(cardEntersBands('contents')).toBe(false)
      const box = { left: 0, top: 0, right: 10, bottom: 10 }
      const drops = holders.slice(0, 4).map(parent => ({ parent, page: 0, box, children: [] })) as unknown as Parameters<typeof bodiesNodeEnters>[3]
      expect(bodiesNodeEnters(document, 'toc', 'content', drops)).toEqual([])
   })

   it('is never wrapped in a Repeat', () => {
      expect(canEverWrap(contents())).toBe(false)
      expect(wrapInRepeat(document, 'toc', 'around').touched).toEqual([])
   })

   it('lands after the block holding a refused spot, from the catalog and from the clipboard', () => {
      const place: InsertionPlace = { kind: 'body', parent: holders[0], index: 0, replaces: null }
      const inserted = insertCatalogNode(document, contents({ id: 'new' }), { kind: 'after', nodeId: 'in-columns' })
      expect(inserted.document.flow.map(node => node.id)).toContain('new')
      const built = buildNodesPayload(document, 'toc')
      if (built === null) throw new Error('a table of contents copies')
      const read = parseNodesText(serializeNodesPayload(built))
      if (read.status !== 'ok') throw new Error(read.status)
      const payload = { ...read.payload, assetsVerified: true } as VerifiedNodesPayload
      expect(representativeKind(payload)).toBe('contents')
      expect(pasteNodes(document, payload, { kind: 'after', nodeId: 'in-columns' }, () => 'pasted').document.flow[2]).toEqual(contents({ id: 'pasted' }))
      expect(pasteRefusal(document, payload, place)).toBe('topLevelOnly')
      const onPage = { kind: 'pageItem', masterId: 'master', itemId: 'item', dx: zero, dy: zero } as const
      expect(pasteRefusal(document, payload, onPage)).not.toBeNull()
   })
})

describe('the panel of a table of contents', () => {
   it('shows Contents and Layout, marked once set, and never Data', () => {
      const sections = (fields: Partial<ContentsNode>) => blockPanelSections(flowDocument([contents(fields)]), 'toc', { isFilled: false, hasFields: true, mode: 'content' })
      expect(sections({}).map(section => section.id)).toEqual(['content', 'layout', 'placedItems'])
      expect(sections({}).some(section => section.changed)).toBe(false)
      expect(sections({ levels: 1, spaceAbovePt: 4 }).filter(section => section.changed).map(section => section.id)).toEqual(['content', 'layout'])
   })
})
