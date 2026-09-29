import { describe, it } from 'vitest'

import { atomTable } from './atomBoxes'
import { emitTypstDocument, previewEmitOptions } from './emitDocument'
import { TEST_ENVELOPE } from './emitTestDocuments'
import { BAND_NODE_IDS, bandOverflowDocument } from './pressGate/bandOverflowDocument'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'

// The band overflow pass test, first half: the document of bandOverflowDocument.ts, emitted exactly as the live
// preview emits it, is written to a checked-in folder with its node table and the ids of the blocks its bands
// hold. The native suite (typst_band_overflow_tests.rs) compiles it with the app's own compile and region walk and
// holds every band block inside its page: an image with no file, a real image far taller than the band, a graph,
// an empty equation and an empty diagram, in margins of 20 mm and of 8 mm. Run with UPDATE_PRESS_GATE=1 to write
// the folder again after a deliberate change.

const BAND_OVERFLOW_FOLDER = new URL('band-overflow/', GATE_FOLDER)

const encoder = new TextEncoder()

describe('the band overflow pass test', () => {
   it('writes the preview bundle, its node table and the band blocks to the checked-in golden folder', async () => {
      const bundle = emitTypstDocument(await bandOverflowDocument(), TEST_ENVELOPE, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      const nodes = [...nodeTable(bundle.sourceMap), ...atomTable(bundle.sourceMap)]
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodes, null, 2)}\n`))
      files.set('band-nodes.json', encoder.encode(`${JSON.stringify(BAND_NODE_IDS, null, 2)}\n`))
      expectGolden(BAND_OVERFLOW_FOLDER, files)
   })
})
