import { describe, it, expect } from 'vitest'

import { emitTypstDocument, projectEmitOptions, typstDocumentSource } from './emitDocument'
import { buildTypstFolder, typstFolderZip, type TypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { jsonSchema } from './model/pressData'
import { PRESS_FILE } from './pressEmit'
import { buildInvoiceDocument, invoiceEnvelope, INVOICE_LANGUAGES, LONG_SAMPLE_JSON, SHORT_SAMPLE_JSON, type InvoiceLanguage } from './pressGate/invoiceDocument'
import { MAIN_FILE } from './sourceWriter'
import type { JsonObject } from './model/jsonText'

// The Press pass test, first half: the hand-built invoice's Folder export, in English and in French, is written to
// a checked-in folder that the native suite compiles the way stock Typst does (typst_press_gate_tests.rs). Beside
// each Folder sits the preview bundle of the same document, so the native suite can hold the app's compile against
// the stock one. Run with UPDATE_PRESS_GATE=1 to write the folders again after a deliberate change.

interface GoldenFileSystem {
   readFileSync:  (path: URL) => Uint8Array
   writeFileSync: (path: URL, data: Uint8Array) => void
   mkdirSync:     (path: URL, options: { recursive: true }) => void
   rmSync:        (path: URL, options: { recursive: true; force: true }) => void
   readdirSync:   (path: URL, options: { recursive: true }) => string[]
   statSync:      (path: URL) => { isFile: () => boolean }
}

// A variable module name keeps the Node module out of the app's type program, which has no Node types.
const NODE_FILE_SYSTEM = 'node:fs'
const fileSystem = await import(/* @vite-ignore */ NODE_FILE_SYSTEM) as GoldenFileSystem

const GATE_FOLDER = new URL('../../../src-tauri/tests/press-gate/', import.meta.url)
const UPDATE = Boolean((import.meta.env as Record<string, unknown>).UPDATE_PRESS_GATE)

// The fonts folder is packed by the app from the native side; its files never enter the golden folder, only
// their names reach the source's opening comment.
const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/Inter-OFL.txt', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono[wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono-OFL.txt', bytes: new Uint8Array() },
]

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** Every file of the unzipped Folder but the fonts, by path. */
function folderFiles(slug: string, folder: TypstFolder): Map<string, Uint8Array> {
   return new Map([
      [`${slug}.typ`, encoder.encode(folder.source)],
      ...[...folder.dataFiles, ...folder.assets].map(file => [file.path, file.bytes] as const),
   ])
}

/** The preview bundle of the document: the main source and the helpers, the data coming from each sample. */
async function previewFiles(language: InvoiceLanguage, folder: TypstFolder): Promise<Map<string, Uint8Array>> {
   const logo = `/${folder.assets[0].path}`
   const bundle = emitTypstDocument(buildInvoiceDocument(language), invoiceEnvelope(language), projectEmitOptions(() => logo))
   const press = bundle.sideFiles.find(file => file.path === PRESS_FILE)
   return new Map([
      [MAIN_FILE.slice(1), encoder.encode(bundle.main)],
      [PRESS_FILE.slice(1), encoder.encode(press?.text ?? '')],
      ['logo-path.txt', encoder.encode(logo)],
   ])
}

function readGolden(folder: URL): Map<string, Uint8Array> {
   const found = new Map<string, Uint8Array>()
   for (const name of fileSystem.readdirSync(folder, { recursive: true })) {
      const path = name.replaceAll('\\', '/')
      const url = new URL(path, folder)
      if (fileSystem.statSync(url).isFile()) found.set(path, fileSystem.readFileSync(url))
   }
   return found
}

function writeGolden(folder: URL, files: Map<string, Uint8Array>): void {
   fileSystem.rmSync(folder, { recursive: true, force: true })
   for (const [path, bytes] of files) {
      const url = new URL(path, folder)
      fileSystem.mkdirSync(new URL('.', url), { recursive: true })
      fileSystem.writeFileSync(url, bytes)
   }
}

function expectGolden(folder: URL, files: Map<string, Uint8Array>): void {
   if (UPDATE) writeGolden(folder, files)
   const golden = readGolden(folder)
   expect([...golden.keys()].sort()).toEqual([...files.keys()].sort())
   for (const [path, bytes] of files) expect(decoder.decode(golden.get(path)), path).toBe(decoder.decode(bytes))
}

/** The source with its comment lines left out, where the words a developer reads may hold `<path>`. */
function codeLines(source: string): string {
   return source.split('\n').filter(line => !line.trimStart().startsWith('//')).join('\n')
}

function requiredOf(schema: JsonObject, ...path: string[]): unknown {
   let level: JsonObject = schema
   for (const key of path) {
      const property = (level.properties as JsonObject)[key] as JsonObject
      level = property.type === 'array' || (Array.isArray(property.type) && property.type[0] === 'array') ? property.items as JsonObject : property
   }
   return level.required
}

describe.each(INVOICE_LANGUAGES)('the invoice Folder export (%s)', language => {
   const document = buildInvoiceDocument(language)
   const envelope = invoiceEnvelope(language)
   const slug = typstExportSlug(envelope.title)

   it('is the checked-in golden folder, with its preview bundle and its Single .typ beside it', async () => {
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      expectGolden(new URL(`${language}/`, GATE_FOLDER), folderFiles(slug, folder))
      expectGolden(new URL(`${language}-preview/`, GATE_FOLDER), await previewFiles(language, folder))
      expectGolden(new URL(`${language}-single/`, GATE_FOLDER), new Map([[`${slug}.typ`, encoder.encode(typstDocumentSource(document, envelope))]]))
   })

   it('holds the source, the data, the schema, every sample, the README, the logo and the fonts, nothing else', async () => {
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      expect(folder.dataFiles.map(file => file.path)).toEqual(['data.json', 'data.schema.json', 'samples/short.json', 'samples/long.json', 'README.md'])
      expect(folder.assets.map(file => file.path)).toEqual([expect.stringMatching(/^assets\/[0-9a-f]{32}\.png$/)])
      expect(decoder.decode(folder.dataFiles[0].bytes)).toBe(LONG_SAMPLE_JSON)
      expect(decoder.decode(folder.dataFiles[2].bytes)).toBe(SHORT_SAMPLE_JSON)
      expect(decoder.decode(folder.dataFiles[3].bytes)).toBe(LONG_SAMPLE_JSON)
      const archive = decoder.decode(typstFolderZip(slug, folder))
      for (const file of [...folder.dataFiles, ...FONT_FILES]) expect(archive).toContain(file.path)
   })

   it('opens the README with the title, both compile commands and the conventions, then the fields', async () => {
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      const readme = decoder.decode(folder.dataFiles[4].bytes)
      expect(readme.startsWith(`# ${envelope.title}\n`)).toBe(true)
      expect(readme).toContain(`    typst compile --font-path fonts ${slug}.typ\n`)
      expect(readme).toContain(`    typst compile --font-path fonts --input data=your.json ${slug}.typ\n`)
      expect(readme).toContain('| `invoice.purchaseOrder` | string | text | no |  |')
      expect(readme).toContain('| `items[].unitPrice` | number | amount | yes |  |')
      expect(readme).toContain('| `payment.balanceDue` | number | money (EUR) | yes |  |')
   })

   it('names nothing of the app: no app name, no node label, no absolute path, no package', async () => {
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      const { source } = folder
      for (const file of folder.dataFiles) expect(decoder.decode(file.bytes), file.path).not.toMatch(/documinter/i)
      expect(source).not.toMatch(/documinter/i)
      expect(source).not.toContain('blk-')
      expect(codeLines(source)).not.toMatch(/<[\p{L}\p{N}_:.-]+>/u)
      expect(source).not.toMatch(/"\//)
      expect(source).not.toContain('@preview')
      expect(source).not.toMatch(/#(import|include)\b/)
      expect(source).toContain('#let data = json(sys.inputs.at("data", default: "data.json"))')
   })

   it('marks as required exactly what both samples hold, and the payment parts inside the payment', () => {
      const schema = jsonSchema(document.press!, envelope.title)
      expect(requiredOf(schema)).toEqual(['invoice', 'client', 'items', 'subtotal', 'taxes', 'total'])
      expect(requiredOf(schema, 'invoice')).toEqual(['number', 'issueDate', 'dueDate', 'project'])
      expect(requiredOf(schema, 'client')).toEqual(['name', 'street', 'city', 'country'])
      expect(requiredOf(schema, 'payment')).toEqual(['date', 'amount', 'balanceDue'])
      expect(requiredOf(schema, 'items')).toEqual(['description', 'detail', 'quantity', 'unitPrice', 'amount'])
   })

   it('writes the Single .typ with the active sample as its default data, still taking --input', () => {
      const source = typstDocumentSource(document, envelope)
      expect(source).toContain('#let data = json(sys.inputs.at("data", default: bytes("{\\n  \\"invoice\\": {')
      expect(source).not.toContain('default: "data.json"')
      expect(source).not.toMatch(/documinter/i)
   })
})
