import { describe, it } from 'vitest'

import { typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, testMaster, TEST_ENVELOPE } from './emitTestDocuments'
import { NAMED_PAPERS, pageSizeMm } from './paperCatalog'
import { scaledMargins } from './paperMargins'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import type { PaperSize } from './model/types'

// The paper pass test, first half: a one-line document on every paper of the catalog in both orientations, and on
// two custom sizes, each exported standalone with margins scaled to its paper and written to a checked-in folder
// with the size its page must print at. The native suite (typst_paper_tests.rs) compiles every file the way the
// preview does and the way the stock `typst` command does, and holds each page to its size. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const PAPERS_FOLDER = new URL('papers/', GATE_FOLDER)

const encoder = new TextEncoder()

interface PaperCase {
   name:      string
   paper:     PaperSize
   landscape: boolean
}

const CASES: PaperCase[] = [
   ...NAMED_PAPERS.flatMap(paper => [
      { name: `${paper}-portrait`, paper, landscape: false },
      { name: `${paper}-landscape`, paper, landscape: true },
   ]),
   { name: 'custom-book', paper: { width: 170, height: 240 }, landscape: false },
   { name: 'custom-strip', paper: { width: 5000, height: 20 }, landscape: false },
]

describe('the paper pass test', () => {
   it('writes a standalone export on every paper, with the page size each prints at', () => {
      const files = new Map<string, Uint8Array>()
      const pages = CASES.map(({ name, paper, landscape }) => {
         const size = pageSizeMm({ paper, landscape })
         const master = testMaster({ paper, margins: scaledMargins(size), ...(landscape ? { landscape: true } : {}) })
         const document = flowDocument([leaf('line', 'p', { richText: [{ text: name }] })], { styles: { base: 'plain' }, masters: [master] })
         files.set(`${name}.typ`, encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
         return { file: `${name}.typ`, widthMm: size.width, heightMm: size.height }
      })
      files.set('pages.json', encoder.encode(`${JSON.stringify(pages, null, 2)}\n`))
      expectGolden(PAPERS_FOLDER, files)
   })
})
