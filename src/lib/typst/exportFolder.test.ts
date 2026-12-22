import { describe, it, expect, vi, beforeEach } from 'vitest'

import folderFixture from './folderExport.fixture.typ?raw'
import serifFixture from './serifExport.fixture.typ?raw'
import {
   buildTypstFolder, hasLatexEquation, typstFolderAssetSummary, typstFolderContents, typstFolderZip, type TypstFolderAsset,
} from './exportFolder'
import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { typstExportHeader, typstExportSlug } from './exportHeader'
import { FONT_FACES } from './styles/fontFaces'
import { exportTypstFile, exportTypstFolder } from './exportTypst'
import { contentHash } from './model/assetKeys'
import { buildPressFixture, buildRichDocumintSource } from './model/fixtures'
import { buildInvoiceDocument } from './pressGate/invoiceDocument'
import { documintSource, flowDocument, imageLeaf, leaf, promotedDocument, testMaster, TEST_ENVELOPE } from './emitTestDocuments'
import { bundleFiles } from './sourceWriter'
import { buildFixtureDocument } from '../../test/fixtures'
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

// An SVG drawing, its data URL, and a payload labeled SVG whose text is not one.
const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><circle cx="10" cy="10" r="8" fill="#e5b84c"/></svg>'
const SVG_DRAWING = `data:image/svg+xml;base64,${btoa(SVG_TEXT)}`
const MISLABELED_SVG = `data:image/svg+xml;base64,${btoa('not a drawing')}`

const BARS = { type: 'bar' as const, data: { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] }, options: {} }

// Stand-ins for the fonts folder's files: the folder only packs them.
const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array([1, 2, 3]) },
   { path: 'fonts/Inter-OFL.txt', bytes: new TextEncoder().encode('licence') },
]

function reportDocument(extra: BlockNode[] = []): TypstDocument {
   return flowDocument([
      leaf('intro', 'p', { richText: [{ text: 'Résultats du trimestre' }] }),
      imageLeaf('photo', PNG_1X1, { blockWidth: 60 }),
      leaf('chart', 'graph', { graph: BARS }),
      leaf('equation', 'math', { mathLang: 'typst', typstMath: 'x^2 + 1' }),
      ...extra,
   ])
}

/** A document using every face the fonts folder ships: body text, headings, code and an equation, with a page
 *  number in its footer. */
function fontsDocument(): TypstDocument {
   return flowDocument([
      leaf('title', 'h2', { richText: [{ text: 'Fonts' }] }),
      leaf('body', 'p', { richText: [{ text: 'Body text in ' }, { text: 'bold', bold: true }, { text: ' and ' }, { text: 'italic', italic: true }, { text: '.' }] }),
      leaf('label', 'h4', { richText: [{ text: 'Code' }] }),
      leaf('code', 'code', { code: 'let total = 42' }),
      leaf('equation', 'math', { mathLang: 'typst', typstMath: 'sum_(i=1)^n x_i = integral_0^1 f(t) dif t' }),
   ], { masters: [testMaster({ footer: [{ kind: 'pageNumber', id: 'number', style: 'pageOf' }] })] })
}

/** A document set in the serif, each of its faces printed: semibold in the heading, then upright, bold, italic and
 *  bold italic in one paragraph. */
function serifDocument(): TypstDocument {
   return flowDocument([
      leaf('title', 'h2', { richText: [{ text: 'Serif' }] }),
      leaf('body', 'p', { richText: [{ text: 'Upright, ' }, { text: 'bold', bold: true }, { text: ', ' }, { text: 'italic', italic: true }, { text: ' and ' }, { text: 'both', bold: true, italic: true }, { text: '.' }] }),
   ], { styles: { base: 'documint', text: { font: FONT_FACES.serif.family } } })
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

   it('writes an SVG drawing as its own text in assets, named by its hash, and leaves a mislabeled one inline', async () => {
      const folder = await buildTypstFolder(flowDocument([imageLeaf('vector', SVG_DRAWING, { blockWidth: 50 }), imageLeaf('mislabeled', MISLABELED_SVG)]), TEST_ENVELOPE)
      const svgBytes = new TextEncoder().encode(SVG_TEXT)
      const path = `assets/${await contentHash(svgBytes)}.svg`
      expect(folder.assets).toEqual([{ path, bytes: svgBytes }])
      expect(folder.source).toContain(`#image("${path}", width: 50%)`)
      expect(folder.source).not.toContain(SVG_TEXT.slice(0, 20))
      expect(folder.source).toContain(`href=\\"${MISLABELED_SVG}\\"`)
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
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE, { quarantine: new Map([['photo', { kind: 'omitted', heightPt: 40 }]]) })
      expect(folder.assets.map(file => file.path).some(path => path.endsWith('.png'))).toBe(false)
      expect(folder.source).toContain('#block(width: 100%, height: 40pt)[]')
   })

   it('matches the single file when the document has no assets and no fonts travel', async () => {
      const plain = flowDocument([leaf('p', 'p', { richText: [{ text: 'Only text' }] })])
      const folder = await buildTypstFolder(plain, TEST_ENVELOPE)
      expect(folder.assets).toEqual([])
      expect(folder.fonts).toEqual([])
      expect(folder.source).toBe(typstDocumentSource(plain, TEST_ENVELOPE))
   })

   it('opens with the fonts it ships and the command that compiles with them', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE, { fonts: FONT_FILES })
      expect(folder.fonts).toEqual(FONT_FILES)
      expect(folder.source.startsWith(typstExportHeader(reportDocument(), 'doc', 'fonts'))).toBe(true)
      expect(folder.source).toContain('// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).\n')
      expect(folder.source).toContain('typst compile --font-path fonts doc.typ\n')
   })

   it('is the checked-in Folder source the native suite compiles with only the shipped fonts', async () => {
      const folder = await buildTypstFolder(fontsDocument(), { ...TEST_ENVELOPE, title: 'Fonts' }, { fonts: FONT_FILES })
      expect(folder.assets).toEqual([])
      expect(folder.source).toBe(folderFixture)
   })
})

describe('the Single .typ', () => {
   it('names the fonts it expects, since it cannot carry them', () => {
      const source = typstDocumentSource(reportDocument(), TEST_ENVELOPE)
      expect(source.startsWith('// Fonts: Inter (text), JetBrains Mono (code), New Computer Modern Math (equations).\n')).toBe(true)
      expect(source).toContain('install them, or compile with typst compile --font-path <their folder> doc.typ\n')
      expect(source).not.toContain('--font-path fonts')
   })

   it('embeds an SVG drawing as its own text, and a mislabeled one through the raster wrapper as before', () => {
      const source = typstDocumentSource(flowDocument([imageLeaf('vector', SVG_DRAWING, { blockWidth: 50 }), imageLeaf('mislabeled', MISLABELED_SVG)]), TEST_ENVELOPE)
      expect(source).toContain(`#image(bytes("${SVG_TEXT.replaceAll('"', '\\"')}"), format: "svg", width: 50%)`)
      expect(source).not.toContain(`href=\\"${SVG_DRAWING}\\"`)
      expect(source).toContain(`href=\\"${MISLABELED_SVG}\\"`)
   })

   it('names a font the styles set instead of the bundled one, on one line', () => {
      const document = flowDocument([], { styles: { base: 'plain', text: { font: 'Libertinus\nSerif' } } })
      expect(typstDocumentSource(document, TEST_ENVELOPE).split('\n')[0]).toBe('// Fonts: Libertinus Serif (text), JetBrains Mono (code), New Computer Modern Math (equations).')
   })
})

describe('a document set in the serif', () => {
   const note = 'Libertinus Serif needs no file: the official Typst compiler includes it.'

   it('writes the source the native export test compiles, with no serif file in the folder', async () => {
      const folder = await buildTypstFolder(serifDocument(), TEST_ENVELOPE, { fonts: FONT_FILES })
      expect(folder.source).toBe(serifFixture.replaceAll('\r\n', '\n'))
      expect(folder.fonts).toEqual(FONT_FILES)
      expect(folder.source.split('\n')[2]).toBe(`// ${note}`)
   })

   it('says so in the README of a folder filled from data, and only then', async () => {
      const readmeOf = async (document: TypstDocument): Promise<string> => {
         const folder = await buildTypstFolder({ ...document, press: buildPressFixture().press }, TEST_ENVELOPE, { fonts: FONT_FILES })
         return new TextDecoder().decode(folder.dataFiles.find(file => file.path === 'README.md')?.bytes)
      }
      expect(await readmeOf(serifDocument())).toContain(`\n${note}\n`)
      expect(await readmeOf(reportDocument())).not.toContain(note)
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
      expect(typstFolderContents('notes', { source: '', dataFiles: [], assets: [], fonts: [] })).toEqual({ lines: ['notes.zip', '  notes.typ'], moreCount: 0 })
   })

   it('lists the fonts folder before the assets, and never counts the fonts as images', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE, { fonts: FONT_FILES })
      expect(typstFolderContents('rapport', folder).lines).toEqual(['rapport.zip', '  rapport.typ', '  fonts/', '  assets/', `    ${PNG_HASH}.png`])
      expect(typstFolderAssetSummary(folder).count).toBe(2)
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

   it('packs the fonts folder after the assets', async () => {
      const folder = await buildTypstFolder(reportDocument(), TEST_ENVELOPE, { fonts: FONT_FILES })
      expect(zipEntryNames(typstFolderZip('rapport', folder))).toEqual([
         'rapport.typ', ...folder.assets.map(file => file.path), 'fonts/Inter[opsz,wght].ttf', 'fonts/Inter-OFL.txt',
      ])
   })
})

describe('the Typst exports', () => {
   it('saves the Single .typ as the inline source, images embedded', async () => {
      const document = reportDocument()
      await exportTypstFile(document, TEST_ENVELOPE, undefined, true)
      expect(saved.text).toHaveLength(1)
      expect(saved.text[0].suggestedName).toBe('doc.typ')
      expect(saved.text[0].contents).toBe(typstExportHeader(document, 'doc', null) + emitTypstDocument(document, TEST_ENVELOPE, { layout: 'standalone' }).main)
      expect(saved.text[0].contents).toContain(PNG_BASE64.slice(0, 40))
      expect(saved.text[0].contents).not.toContain('assets/')
   })

   it('saves the Folder as one .zip named from the title', async () => {
      await exportTypstFolder(reportDocument(), { ...TEST_ENVELOPE, title: 'Rapport été' })
      expect(saved.binary).toHaveLength(1)
      expect(saved.binary[0].suggestedName).toBe(`${typstExportSlug('Rapport été')}.zip`)
      expect(zipEntryNames(saved.binary[0].bytes)[0]).toBe(`${typstExportSlug('Rapport été')}.typ`)
   })

   it('never name the app, in any export form of the shared fixtures, data files and README included', async () => {
      const fixture = buildFixtureDocument()
      const documents = [
         promotedDocument(documintSource(fixture.meta, fixture.sections)),
         promotedDocument(buildRichDocumintSource()),
         reportDocument([leaf('latex', 'math', { latex: '\\frac{a}{b}' })]),
         fontsDocument(),
         buildPressFixture(),
         buildInvoiceDocument('en'),
         buildInvoiceDocument('fr'),
      ]
      for (const document of documents) {
         const preview = bundleFiles(emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null)))
         const folder = await buildTypstFolder(document, TEST_ENVELOPE, { fonts: FONT_FILES })
         const forms = [
            typstDocumentSource(document, TEST_ENVELOPE),
            folder.source,
            ...folder.dataFiles.map(file => new TextDecoder().decode(file.bytes)),
            ...preview.map(file => file.text),
         ]
         for (const form of forms) expect(form).not.toMatch(/documinter/i)
      }
   })

   it('adds the data files of a document filled from data to the archive, after the source', async () => {
      const folder = await buildTypstFolder(buildPressFixture(), { ...TEST_ENVELOPE, title: 'Facture' }, { fonts: FONT_FILES })
      expect(zipEntryNames(typstFolderZip('facture', folder))).toEqual([
         'facture.typ', 'data.json', 'data.schema.json', 'samples/two-pages.json', 'samples/one-page.json', 'README.md',
         'fonts/Inter[opsz,wght].ttf', 'fonts/Inter-OFL.txt',
      ])
   })

   it('names two samples of one name apart', async () => {
      const document = buildPressFixture()
      const twins: TypstDocument = { ...document, press: { ...document.press!, samples: document.press!.samples.map(sample => ({ ...sample, name: 'Client' })) } }
      const folder = await buildTypstFolder(twins, TEST_ENVELOPE)
      expect(folder.dataFiles.map(file => file.path)).toEqual(['data.json', 'data.schema.json', 'samples/client.json', 'samples/client-2.json', 'README.md'])
      expect(new TextDecoder().decode(folder.dataFiles[4].bytes)).toContain('    typst compile doc.typ\n')
   })
})

describe('hasLatexEquation', () => {
   it('is true only when a LaTeX equation is in the document', () => {
      expect(hasLatexEquation(reportDocument())).toBe(false)
      expect(hasLatexEquation(reportDocument([leaf('latex', 'math', { latex: '\\frac{a}{b}' })]))).toBe(true)
   })
})

describe('typstFolderContents with data', () => {
   it('names data.json and the schema, and counts the other entries', () => {
      const bytes = new Uint8Array([1])
      const folder = {
         source: '',
         dataFiles: [
            { path: 'data.json', bytes }, { path: 'data.schema.json', bytes }, { path: 'samples/long.json', bytes },
            { path: 'samples/short.json', bytes }, { path: 'README.md', bytes },
         ],
         assets: [{ path: 'assets/a.png', bytes }],
         fonts: [{ path: 'fonts/Inter.ttf', bytes }],
      }
      expect(typstFolderContents('invoice', folder)).toEqual({
         lines: ['invoice.zip', '  invoice.typ', '  data.json', '  data.schema.json'],
         moreCount: 4,
      })
   })
})
