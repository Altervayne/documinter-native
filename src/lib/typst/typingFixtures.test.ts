import { describe, expect, it } from 'vitest'

import { atomTable, rangeAtomTable } from './atomBoxes'
import { emitTypstDocument, previewEmitOptions, type TypstEnvelope } from './emitDocument'
import { editText } from './model/textEdits'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import { textLeafTable } from './textLeafTable'
import { buildBandsDocument, buildBlanksDocument, buildCellsDocument, buildMemoirDocument, cellsEnvelope, typingFixture, type TypingFixtureName } from './typingFixtures'
import type { TypstDocument } from './model/types'

// The typing fixtures as the preview compiles them: each one's bundle (its files, its node table, and its leaf table
// with every leaf's model text beside it, but for the 100-page memoir, which is only timed) written to a checked-in
// folder, before and after its recorded edit, the cells fixture (a title over a table of plain text), and the blanks
// fixture (every kind of empty field) with its caret markers and without them (no line probes either), and the bands
// fixture (header and footer text, grid cells and page items). The native
// suite (typst_text_geometry_tests.rs) compiles them, walks their text geometry, round-trips every character boundary
// and writes what it walked to typing-geometry/captured/, which caretGeometry.test.ts reads back. Images are embedded, so the native suite registers none. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const BUNDLE_FOLDER = new URL('../typing-geometry/bundles/', GATE_FOLDER)

const encoder = new TextEncoder()

function bundleJson(document: TypstDocument, envelope: TypstEnvelope, withModelText: boolean, lineProbes = true): string {
   const written = emitTypstDocument(document, envelope, { ...previewEmitOptions(() => null), lineProbes })
   const map = written.sourceMap
   const modelTexts = map.leaves.filter(leaf => leaf.segments.length > 0).map(leaf => leaf.modelText)
   return `${JSON.stringify({
      files:  bundleFiles(written),
      nodes:  [...nodeTable(map), ...atomTable(map), ...rangeAtomTable(map, document)],
      leaves: textLeafTable(map).map((entry, index) => (withModelText ? { ...entry, modelText: modelTexts[index] } : entry)),
   })}\n`
}

const FIXTURES: TypingFixtureName[] = ['letter', 'tree', 'memoir-20', 'memoir-100', 'styled', 'styled-own', 'styled-captions', 'contents']
const EDITED: TypingFixtureName[] = ['letter', 'tree', 'memoir-20', 'styled', 'styled-own', 'styled-captions', 'contents']

describe('the typing fixtures', () => {
   it('give the memoir its chapters of nine French paragraphs, one per four pages', () => {
      for (const [pages, chapters] of [[20, 5], [100, 25]] as const) {
         const memoir = buildMemoirDocument(pages)
         expect(memoir.flow.filter(node => node.kind === 'block' && node.type === 'h2')).toHaveLength(chapters)
         expect(memoir.flow.filter(node => node.kind === 'block' && node.type === 'p')).toHaveLength(chapters * 9)
         expect(memoir.flow.filter(node => node.kind === 'break')).toHaveLength(chapters - 1)
      }
      const text = JSON.stringify(buildMemoirDocument(20).flow)
      for (const accented of ['entré', 'maître', 'fraîchement', 'réparer', 'l\'œil']) expect(text).toContain(accented)
   })

   it('show the tree invoice with its 136 lines', () => {
      const tree = typingFixture('tree').document
      const sample = tree.press?.samples.find(entry => entry.id === tree.press?.activeSample)
      const count = (lines: { sub_lines: unknown[] }[]): number => lines.reduce((total, line) => total + 1 + count(line.sub_lines as { sub_lines: unknown[] }[]), 0)
      expect(count((JSON.parse(sample?.json ?? '{}') as { lines: { sub_lines: unknown[] }[] }).lines)).toBe(136)
   })

   it('apply each recorded edit to a field the fixture prints', () => {
      for (const name of FIXTURES) {
         const { document, edit } = typingFixture(name)
         expect(editText(document, edit).touched, name).toEqual([edit.nodeId])
      }
   })

   it('are the checked-in bundles the native suite compiles', () => {
      const files = new Map<string, Uint8Array>()
      for (const name of FIXTURES) {
         const { document, envelope, edit } = typingFixture(name)
         const isRoundTripped = EDITED.includes(name)
         files.set(`${name}.json`, encoder.encode(bundleJson(document, envelope, isRoundTripped)))
         if (isRoundTripped) files.set(`${name}-edited.json`, encoder.encode(bundleJson(editText(document, edit).document, envelope, true)))
      }
      files.set('cells.json', encoder.encode(bundleJson(buildCellsDocument(), cellsEnvelope(), true)))
      files.set('bands.json', encoder.encode(bundleJson(buildBandsDocument(), cellsEnvelope(), true)))
      files.set('blanks.json', encoder.encode(bundleJson(buildBlanksDocument(), cellsEnvelope(), true)))
      files.set('blanks-unmarked.json', encoder.encode(bundleJson(buildBlanksDocument(), cellsEnvelope(), true, false)))
      expectGolden(BUNDLE_FOLDER, files)
   })
})
