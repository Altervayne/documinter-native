import { describe, it, expect, vi, beforeEach } from 'vitest'

import {
   buildTypstFolder, hasLatexEquation, typstExportSlug, typstFolderAssetSummary, typstFolderContents, typstFolderZip,
} from './exportFolder'
import { emitTypstDocument, typstDocumentSource } from './emitDocument'
import { exportTypstFile, exportTypstFolder } from './exportTypst'
import { contentHash } from './model/assetKeys'
import { flowDocument, imageLeaf, leaf, TEST_ENVELOPE } from './emitTestDocuments'
import { crc32 } from '../zipStore'
import type { BlockNode, TypstDocument } from './model/types'

const saved = vi.hoisted(() => ({ text: [] as { suggestedName: string; contents: string }[], binary: [] as { suggestedName: string; bytes: Uint8Array }[] }))

vi.mock('../platform/fileTransfer', () => ({
   saveTextFile:   async (options: { suggestedName: string; contents: string }) => { saved.text.push(options) },
   saveBinaryFile: async (options: { suggestedName: string; bytes: Uint8Array }) => { saved.binary.push(options) },
}))

// A valid 1x1 grayscale PNG and the first 32 hex digits of its SHA-256.
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='
const PNG_1X1 = `data:image/png;base64,${PNG_BASE64}`
const PNG_HASH = 'a1abfd410973b0111c215baa879b9edc'
const PNG_BYTE_COUNT = 67

const BARS = { type: 'bar' as const, data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] }, options: {} }

function reportDocument(extra: BlockNode[] = []): TypstDocument {
   return flowDocument([
      leaf('intro', 'p', { richText: [{ text: 'Résultats du trimestre' }] }),
      imageLeaf('photo', PNG_1X1, { blockWidth: 60 }),
      leaf('chart', 'graph', { graph: BARS }),
      leaf('equation', 'math', { mathLang: 'typst', typstMath: 'x^2 + 1' }),
      ...extra,
   ])
}

/** The entry names of a stored archive, read from its central directory. */
function zipEntryNames(archive: Uint8Array): string[] {
   const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
   const end = archive.length - 22
   const count = view.getUint16(end + 10, true)
   let cursor = view.getUint32(end + 16, true)
   const names: string[] = []
   for (let index = 0; index < count; index += 1) {
      const nameLength = view.getUint16(cursor + 28, true)
      names.push(new TextDecoder().decode(archive.subarray(cursor + 46, cursor + 46 + nameLength)))
      cursor += 46 + nameLength
   }
   return names
}

beforeEach(() => {
   saved.text.length = 0
   saved.binary.length = 0
})

describe('buildTypstFolder', () => {
   it('puts the image and the graph in assets, named by hash, and links them by relative path', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      const paths = folder.assets.map(file => file.path)

      expect(paths[0]).toBe(`assets/${PNG_HASH}.png`)
      expect(paths[1]).toMatch(/^assets\/[0-9a-f]{32}\.svg$/)
      expect(paths.length).toBe(2)
      expect(folder.assets[0].bytes.length).toBe(PNG_BYTE_COUNT)

      expect(folder.source).toContain(`#image("assets/${PNG_HASH}.png", width: 60%)`)
      expect(folder.source).toContain(`#image("${paths[1]}"`)
      expect(folder.source).not.toContain('base64')
      expect(folder.source).not.toContain('format: "svg"')
      expect(folder.source).not.toContain('"/assets/')
   })

   it('names a figure by the hash of the SVG it holds', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      const figure = folder.assets[1]
      const svg = new TextDecoder().decode(figure.bytes)
      expect(svg.startsWith('<svg')).toBe(true)
      expect(figure.path).toBe(`assets/${await contentHash(new TextEncoder().encode(svg))}.svg`)
   })

   it('keeps a Typst equation inline in the one source, like the single file', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      expect(folder.source).toContain('#block[$ x^2 + 1 $]')
      expect(folder.source).not.toContain('include "/math/')
   })

   it('writes each asset once however often it is shown, and nothing for an asset no node shows', async () => {
      const twice = reportDocument([imageLeaf('again', PNG_1X1)])
      const folder = await buildTypstFolder({ ...twice, assets: { ...twice.assets, ['f'.repeat(32)]: { src: PNG_1X1 } } }, TEST_ENVELOPE)
      expect(folder.assets.filter(file => file.path.endsWith('.png')).length).toBe(1)
   })

   it('leaves out the assets of a node the export omits', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE, new Map([['photo', { kind: 'omitted', heightPt: 40 }]]))
      expect(folder.assets.map(file => file.path).some(path => path.endsWith('.png'))).toBe(false)
      expect(folder.source).toContain('#block(width: 100%, height: 40pt)[]')
   })

   it('matches the single file when the document has no assets', async () => {
      const plain = flowDocument([leaf('p', 'p', { richText: [{ text: 'Only text' }] })])
      const folder = await buildTypstFolder(plain, TEST_ENVELOPE)
      expect(folder.assets).toEqual([])
      expect(folder.source).toBe(typstDocumentSource(plain, TEST_ENVELOPE))
   })
})

describe('the Folder summary and contents box', () => {
   it('counts the asset files and their bytes', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      const summary = typstFolderAssetSummary(folder)
      expect(summary.count).toBe(2)
      expect(summary.bytes).toBe(folder.assets[0].bytes.length + folder.assets[1].bytes.length)
   })

   it('lists the zip, the .typ, the assets folder and its first file, then counts the rest', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      const contents = typstFolderContents('rapport', folder)
      expect(contents.lines).toEqual(['rapport.zip', '  rapport.typ', '  assets/', `    ${PNG_HASH}.png`])
      expect(contents.moreCount).toBe(1)
   })

   it('has no assets line without assets', () => {
      expect(typstFolderContents('notes', { source: '', assets: [] })).toEqual({ lines: ['notes.zip', '  notes.typ'], moreCount: 0 })
   })
})

describe('typstFolderZip', () => {
   it('holds the .typ at the root and the assets under assets/, each with its CRC', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE)
      const archive = typstFolderZip('rapport', folder)
      expect(zipEntryNames(archive)).toEqual(['rapport.typ', ...folder.assets.map(file => file.path)])
      const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
      const typBytes = new TextEncoder().encode(folder.source)
      expect(view.getUint32(14, true)).toBe(crc32(typBytes))
   })
})

describe('the Typst exports', () => {
   it('saves the Single .typ as the inline source, images embedded', async () => {
      const document = reportDocument()
      await exportTypstFile(document, TEST_ENVELOPE)
      expect(saved.text).toHaveLength(1)
      expect(saved.text[0].suggestedName).toBe('doc.typ')
      expect(saved.text[0].contents).toBe(emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone' }).main)
      expect(saved.text[0].contents).toContain(PNG_BASE64.slice(0, 40))
      expect(saved.text[0].contents).not.toContain('assets/')
   })

   it('saves the Folder as one .zip named from the title', async () => {
      await exportTypstFolder(reportDocument(), { ...TEST_ENVELOPE, title: 'Rapport été' })
      expect(saved.binary).toHaveLength(1)
      expect(saved.binary[0].suggestedName).toBe(`${typstExportSlug('Rapport été')}.zip`)
      expect(zipEntryNames(saved.binary[0].bytes)[0]).toBe(`${typstExportSlug('Rapport été')}.typ`)
   })
})

describe('hasLatexEquation', () => {
   it('is true only when a LaTeX equation is in the document', () => {
      expect(hasLatexEquation(reportDocument())).toBe(false)
      expect(hasLatexEquation(reportDocument([leaf('latex', 'math', { latex: '\\frac{a}{b}' })]))).toBe(true)
   })
})
