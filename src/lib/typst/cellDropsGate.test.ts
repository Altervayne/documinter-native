import { describe, it } from 'vitest'

import { atomTable } from './atomBoxes'
import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { cellDropsDocument } from './pressGate/cellDropsDocument'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'

// The cell drops pass test, first half: the document of cellDropsDocument.ts, emitted exactly as the live preview
// emits it, is written to a checked-in folder with its node table. The native suite (typst_cell_drops_tests.rs)
// compiles it with the app's own compile and region walk and holds the click map to the checked-in preview.json,
// which the DOM test (cellDrops.dom.test.ts) draws as the canvas draws it to resolve drops into cells and placed
// bodies against real boxes. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const CELL_DROPS_SOURCE = new URL('cell-drops/source/', GATE_FOLDER)

const encoder = new TextEncoder()

describe('the cell drops pass test', () => {
   it('writes the preview bundle and its node table to the checked-in golden folder', () => {
      const bundle = emitTypstDocument(cellDropsDocument(), TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      const nodes = [...nodeTable(bundle.sourceMap), ...atomTable(bundle.sourceMap)]
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodes, null, 2)}\n`))
      expectGolden(CELL_DROPS_SOURCE, files)
   })
})
