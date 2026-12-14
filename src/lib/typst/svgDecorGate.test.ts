import { describe, it, expect } from 'vitest'

import { collectImageDataUrls, createTypstAssetTable, hashedAssetPath } from './assetTable'
import { decodeAssetDataUrl } from '../imageData'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { buildTypstFolder } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { computeAssetKey } from './model/assetKeys'
import { imageFrameAspect } from './model/placedOperations'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'
import type { AssetHash, Length, PageMaster, PlacedNode, TypstDocument } from './model/types'

// The SVG decor pass test, first half: a letterhead whose template places an imported SVG drawing behind the text, in
// a frame of the drawing's own shape. Its preview bundle (the drawing named by its file in the compiler's store), node
// table, Single .typ (the drawing embedded as its own text) and Folder export (the drawing as its own file under
// assets/) are written to a checked-in folder the native suite (typst_svg_decor_tests.rs) compiles: the drawing stays
// an SVG, never a raster, and fills its frame exactly. The stock check compiles the Folder with the official binary and
// probes its pixels and its PDF. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const SVG_DECOR_FOLDER = new URL('svg-decor/', GATE_FOLDER)

const encoder = new TextEncoder()

/** The drawing: a pale panel, a navy triangle and a gold disc, 160 x 90 by its size and its viewBox. */
const EMBLEM_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">'
   + '<rect width="160" height="90" fill="#dbe7f3"/>'
   + '<path d="M10 80 L50 20 L90 80 Z" fill="#1b365d"/>'
   + '<circle cx="120" cy="55" r="22" fill="#e5b84c"/>'
   + '</svg>'

const EMBLEM_DATA_URL = `data:image/svg+xml;base64,${btoa(EMBLEM_SVG)}`

// The frame: 144 mm wide, as tall as the drawing's shape makes it, centered across the page.
const FRAME_WIDTH_MM = 144
const FRAME_HEIGHT_MM = 81

const TEXT = 'The emblem sits on the page template behind the text. It is drawn from its own file as a vector image, '
   + 'so the panel, the triangle and the disc stay sharp at any zoom and print as paths in the PDF.'

function millimetres(value: number): Length {
   return { unit: 'mm', value }
}

function emblem(key: AssetHash): PlacedNode {
   return {
      kind: 'placed', id: 'emblem', align: 'top-left', dx: millimetres(33), dy: millimetres(40),
      width: millimetres(FRAME_WIDTH_MM), height: millimetres(FRAME_HEIGHT_MM), layer: 'background', lock: 'position',
      body: [leaf('emblem-image', 'image', { asset: key })],
   }
}

function letterhead(key: AssetHash): PageMaster {
   return { id: 'letterhead', name: 'Letterhead', paper: 'a4', margins: { top: 45, right: 25, bottom: 50, left: 25 }, items: [emblem(key)] }
}

async function svgDecorDocument(): Promise<TypstDocument> {
   const key = await computeAssetKey(EMBLEM_DATA_URL)
   const document = flowDocument([leaf('text', 'p', { richText: [{ text: TEXT }] })], { masters: [letterhead(key)], styles: { base: 'plain', headingNumbering: 'none' } })
   return { ...document, assets: { [key]: { src: EMBLEM_DATA_URL } } }
}

/** The path the compiler's store holds the drawing under, as the asset table names it. */
async function storePath(): Promise<string> {
   const payload = decodeAssetDataUrl(EMBLEM_DATA_URL)
   if (payload === null) throw new Error('the drawing decodes')
   return hashedAssetPath(payload)
}

describe('the SVG decor pass test', () => {
   it('writes the preview bundle, its node table, its asset, the Single .typ and the Folder to the checked-in folder', async () => {
      const document = await svgDecorDocument()
      const assetPathFor = await createTypstAssetTable(() => Promise.resolve()).prepare(collectImageDataUrls(document))
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(assetPathFor))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      files.set('standalone.typ', encoder.encode(typstDocumentSource(document, TEST_ENVELOPE)))
      const folder = await buildTypstFolder(document, TEST_ENVELOPE)
      files.set(`folder/${typstExportSlug(TEST_ENVELOPE.title)}.typ`, encoder.encode(folder.source))
      for (const file of folder.assets) files.set(`folder/${file.path}`, file.bytes)
      // The drawing the preview names, with the file of the Folder holding its bytes, for the native suite to register
      // before it compiles the bundle.
      const path = await storePath()
      const assets = { [path]: `folder${path}` }
      for (const file of Object.values(assets)) expect(files.has(file), file).toBe(true)
      files.set('assets.json', encoder.encode(`${JSON.stringify(assets, null, 2)}\n`))
      expectGolden(SVG_DECOR_FOLDER, files)
   })

   it('names the drawing by its file in the preview and the Folder, and embeds its own text in the Single .typ', async () => {
      const document = await svgDecorDocument()
      const path = await storePath()
      const assetPathFor = await createTypstAssetTable(() => Promise.resolve()).prepare(collectImageDataUrls(document))
      const main = bundleFiles(emitTypstDocument(document, TEST_ENVELOPE, previewEmitOptions(assetPathFor))).map(file => file.text).join('\n')
      expect(main).toContain(`#image("${path}", width: 100%, height: 100%, fit: "cover")`)
      expect(main).not.toContain('<svg')

      const folder = await buildTypstFolder(document, TEST_ENVELOPE)
      expect(folder.assets.map(file => file.path)).toEqual([path.slice(1)])
      expect(new TextDecoder().decode(folder.assets[0].bytes)).toBe(EMBLEM_SVG)
      expect(folder.source).toContain(`#image("${path.slice(1)}", width: 100%, height: 100%, fit: "cover")`)
      expect(folder.source).not.toContain('<svg')

      const single = typstDocumentSource(document, TEST_ENVELOPE)
      expect(single).toContain(`#image(bytes("${EMBLEM_SVG.replaceAll('"', '\\"')}"), format: "svg", width: 100%, height: 100%, fit: "cover")`)
      expect(single).not.toContain('href=')
   })

   it('reads the drawing\'s shape off the SVG, the shape the frame is given', async () => {
      const document = await svgDecorDocument()
      expect(imageFrameAspect(document, emblem(Object.keys(document.assets)[0]))).toBeCloseTo(160 / 90, 9)
      expect(FRAME_WIDTH_MM / FRAME_HEIGHT_MM).toBeCloseTo(160 / 90, 9)
   })
})
