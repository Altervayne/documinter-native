import { describe, expect, it } from 'vitest'

import { emitTypstDocument, projectEmitOptions } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE, testMaster } from './emitTestDocuments'
import { masterFilePath } from './emitPageSetup'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { bundleFiles } from './sourceWriter'
import { TEMPLATE_IMPORT } from './templateModule'
import type { BlockNode, FlowNode, PressLayer, TypstDocument } from './model/types'

// The colors a page template names that only the template module binds: the accent and the two line colors of a table.
// Each header is a file of its own in the project layout, so it has to import the module. The native suite
// (typst_page_template_colors_tests.rs) compiles every case. Run with UPDATE_PRESS_GATE=1 to write the folder again
// after a deliberate change.

const WORDS = [{ text: 'Header' }]

function table(fields: Partial<BlockNode> = {}): BlockNode {
   return leaf('header', 'table', { richHeaders: [[{ text: 'Header' }]], richRows: [[[{ text: 'Cell' }]]], ...fields })
}

const PRESS: PressLayer = {
   fields:       [{ key: 'ink', type: 'color' }, { key: 'jobs', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }] }],
   samples:      [{ id: 'one', name: 'One', json: '{ "jobs": [{ "name": "Binding" }] }\n' }],
   activeSample: 'one',
}

/** What each header holds, all of it printing in the accent or in a table's own line colors. */
const NAMED: Record<string, FlowNode[]> = {
   'block':         [leaf('header', 'p', { richText: WORDS, color: 'accent' })],
   'words':         [leaf('header', 'p', { richText: [{ text: 'Header', color: 'accent' }] })],
   'list-words':    [leaf('header', 'list', { items: [{ id: 'item', richText: [{ text: 'Header', color: 'accent' }], children: [] }] })],
   'divider':       [leaf('header', 'hr', { divider: { color: 'accent' } })],
   'accent-lines':  [table({ lines: 'custom', lineEdges: [{ axis: 'horizontal', line: 'top', column: 0, weight: 'thick', color: 'accent' }] })],
   'table':         [table()],
   'in-a-grid':     [{ kind: 'grid', id: 'grid', columns: [{ kind: 'auto' }], cells: [{ id: 'cell', body: [leaf('header', 'p', { richText: WORDS, color: 'accent' })] }] }],
   'in-a-frame':    [{ kind: 'placed', id: 'frame', dx: { value: 0, unit: 'mm' }, dy: { value: 0, unit: 'mm' }, frame: { fill: '#eef2f7' }, body: [leaf('header', 'p', { richText: WORDS, color: 'accent' })] }],
}

/** Titles printing in the accent of the Title style, which the node itself does not name. */
const TITLES: Record<string, FlowNode[]> = {
   'title-style':          [{ kind: 'title', id: 'header', richText: WORDS }],
   'title-style-in-frame': [{ kind: 'placed', id: 'frame', dx: { value: 0, unit: 'mm' }, dy: { value: 0, unit: 'mm' }, body: [{ kind: 'title', id: 'header', richText: WORDS }] }],
}

/** The same beside data: a color read from it falls back to the accent, and rows repeat in it. */
const FROM_DATA: Record<string, FlowNode[]> = {
   'data-fallback': [leaf('header', 'p', { richText: WORDS, color: 'accent', from: { color: 'ink' } })],
   'data-rows':     [table({ lines: 'none', rowBindings: [{ row: 0, repeat: 'jobs', color: 'accent' }] })],
}

/** Headers that name no color of the module, one of them saying the word. */
const PLAIN: Record<string, FlowNode[]> = {
   'plain-block':   [leaf('header', 'p', { richText: [{ text: 'accent', color: '#b3261e' }], color: '#1f5f4f' })],
   'plain-divider': [leaf('header', 'hr')],
   'plain-table':   [table({ lines: 'none' })],
   'plain-lines':   [table({ lines: 'custom', lineEdges: [{ axis: 'horizontal', line: 'top', column: 0, weight: 'thick', color: 'custom', hex: '#1f5f4f' }] })],
}

function documentWith(header: FlowNode[], press?: PressLayer): TypstDocument {
   const document = flowDocument([leaf('body', 'p', { richText: [{ text: 'Body.' }] })], {
      styles: { base: 'plain', accent: '#8a1c5b' }, masters: [testMaster({ margins: { top: 50, right: 20, bottom: 20, left: 20 }, header })],
   })
   return press === undefined ? document : { ...document, press }
}

/** `document` with the accent as the color of its Title style. */
function withAccentTitles(document: TypstDocument): TypstDocument {
   return { ...document, styles: { ...document.styles, named: { title: { color: 'accent' } } } }
}

function filesOf(document: TypstDocument): Map<string, string> {
   return new Map(bundleFiles(emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))).map(file => [file.path, file.text]))
}

const headerOf = (document: TypstDocument): string => filesOf(document).get(masterFilePath('master', 'every', 'header')) ?? ''

const CASES: [string, TypstDocument][] = [
   ...Object.entries({ ...NAMED, ...PLAIN }).map(([name, header]): [string, TypstDocument] => [name, documentWith(header)]),
   ...Object.entries(FROM_DATA).map(([name, header]): [string, TypstDocument] => [name, documentWith(header, PRESS)]),
   ...Object.entries(TITLES).map(([name, header]): [string, TypstDocument] => [name, withAccentTitles(documentWith(header))]),
]

describe('the colors of a page template', () => {
   it.each([...Object.keys(NAMED), ...Object.keys(FROM_DATA), ...Object.keys(TITLES)])('import the module that binds them: %s', name => {
      expect(headerOf(new Map(CASES).get(name)!).startsWith(`${TEMPLATE_IMPORT}\n`)).toBe(true)
   })

   it.each(Object.keys(PLAIN))('import nothing where none is named: %s', name => {
      expect(headerOf(new Map(CASES).get(name)!)).not.toContain('#import')
   })

   it('import nothing for an accent title style where the header holds no title', () => {
      expect(headerOf(withAccentTitles(documentWith(PLAIN['plain-block'])))).not.toContain('#import')
   })

   it('are written to the golden folder', () => {
      const encoder = new TextEncoder()
      const files = CASES.flatMap(([name, document]) => [...filesOf(document)].map(([path, text]): [string, Uint8Array] => [`${name}${path}`, encoder.encode(text)]))
      expectGolden(new URL('page-template-colors/', GATE_FOLDER), new Map(files))
   })
})
