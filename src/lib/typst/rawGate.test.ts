import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, projectEmitOptions, typstDocumentSource, type QuarantinedNode } from './emitDocument'
import { buildTypstFolder } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildRawDocument, RAW_BROKEN_HEIGHT_PT, RAW_BROKEN_ID, RAW_ENVELOPE } from './pressGate/rawDocument'
import { nodeTable } from './sourceMap'
import { bundleFiles, type WrittenSource } from './sourceWriter'
import type { NodeId } from './model/types'

// The raw pass test, first half: raw Typst blocks in a document filled from data (a good block, a broken one, one
// reading the data, one reading the item of a Repeat) written to a checked-in folder in each form. The preview bundle
// holds the broken block as a stub of its last good height in its side file, with its node table; the PDF's project
// bundle, the Single .typ and the Folder export leave it out as empty space of the same height. The native suite
// (typst_raw_press_tests.rs) and the stock check compile every form. Run with UPDATE_PRESS_GATE=1 to write the folder
// again after a deliberate change.

const RAW_FOLDER = new URL('raw/', GATE_FOLDER)

const encoder = new TextEncoder()

const PAGE_STUB = new Map<NodeId, QuarantinedNode>([[RAW_BROKEN_ID, { kind: 'stub', heightPt: RAW_BROKEN_HEIGHT_PT }]])
const OMITTED = new Map<NodeId, QuarantinedNode>([[RAW_BROKEN_ID, { kind: 'omitted', heightPt: RAW_BROKEN_HEIGHT_PT }]])

function bundleEntries(prefix: string, bundle: WrittenSource): [string, Uint8Array][] {
   return bundleFiles(bundle).map(file => [`${prefix}${file.path}`, encoder.encode(file.text)])
}

async function rawFiles(): Promise<Map<string, Uint8Array>> {
   const document = buildRawDocument()
   const slug = typstExportSlug(RAW_ENVELOPE.title)
   const preview = emitTypstDocument(document, RAW_ENVELOPE, previewEmitOptions(() => null, PAGE_STUB))
   const files = new Map<string, Uint8Array>([
      ...bundleEntries('preview', preview),
      ...bundleEntries('export', emitTypstDocument(document, RAW_ENVELOPE, projectEmitOptions(() => null, OMITTED))),
   ])
   files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(preview.sourceMap), null, 2)}\n`))
   files.set(`single/${slug}.typ`, encoder.encode(typstDocumentSource(document, RAW_ENVELOPE, OMITTED)))
   const folder = await buildTypstFolder(document, RAW_ENVELOPE, { quarantine: OMITTED })
   files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
   for (const file of folder.dataFiles) files.set(`folder/${file.path}`, file.bytes)
   return files
}

describe('the raw pass test', () => {
   it('writes the preview bundle, its node table, the PDF bundle, the Single .typ and the Folder to the golden folder', async () => {
      expectGolden(RAW_FOLDER, await rawFiles())
   })

   it('leaves the broken block out of every export as the same empty height', async () => {
      const gap = `#block(width: 100%, height: ${RAW_BROKEN_HEIGHT_PT}pt)[]`
      const document = buildRawDocument()
      const exported = [
         emitTypstDocument(document, RAW_ENVELOPE, projectEmitOptions(() => null, OMITTED)).main,
         typstDocumentSource(document, RAW_ENVELOPE, OMITTED),
         (await buildTypstFolder(document, RAW_ENVELOPE, { quarantine: OMITTED })).source,
      ]
      for (const source of exported) {
         expect(source.split(gap)).toHaveLength(2)
         expect(source).not.toContain('Broken #(1 +')
      }
   })
})
