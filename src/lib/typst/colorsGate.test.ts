import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { buildTypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { COLOR_SCHEMA_PATTERN, IMAGE_DATA_URI_SCHEMA_PATTERN, IMAGE_SCHEMA_PATTERN, hexColorOf, isHexColor, isImageDataUri, safeImagePath } from './model/dataValues'
import { jsonSchema } from './model/pressData'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import {
   BRAND_CARDS_ID, buildColorsDocument, CALLOUT_ID, COLOR_SAMPLES, colorsEnvelope, OUTLINE_ID, SWATCH_ID,
} from './pressGate/colorsDocument'
import { valueProbeAnswers, valueProbeData, valueProbeSource } from './pressGate/parityProbe'
import { nodeTable } from './sourceMap'
import { bundleFiles } from './sourceWriter'

// The data-bound colors pass test, first half: the brand sheet (colorsDocument.ts) written to a checked-in folder
// that the native suite (typst_repeat_gate_tests.rs) compiles from each sample, holding every frame, cell, callout
// and table line to the color its data gives or to its own; and the value probe (parityProbe.ts), whose page the
// native suite holds to what dataValues.ts answers. Run with UPDATE_PRESS_GATE=1 to write the folders again after a
// deliberate change.

const encoder = new TextEncoder()

const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/Inter-OFL.txt', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono[wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono-OFL.txt', bytes: new Uint8Array() },
]

function previewMain(): string {
   return emitTypstDocument(buildColorsDocument(), colorsEnvelope(), previewEmitOptions(() => null)).main
}

describe('the colors golden folder', () => {
   it('is the checked-in folder: the preview bundle, the node table, the Single .typ and the Folder export', async () => {
      const document = buildColorsDocument()
      const envelope = colorsEnvelope()
      const bundle = emitTypstDocument(document, envelope, previewEmitOptions(() => null))
      const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`preview${file.path}`, encoder.encode(file.text)]))
      const slug = typstExportSlug(envelope.title)
      files.set(`single/${slug}.typ`, encoder.encode(typstDocumentSource(document, envelope)))
      files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
      for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
      expectGolden(new URL('colors/', GATE_FOLDER), files)
   })

   it('binds the color helpers once and reads each property with its own color as the fallback', () => {
      const main = previewMain()
      // The swatch: its fill and border from the item, its own as fallbacks; the border keeps its stored width.
      expect(main).toContain('stroke: 2pt + color-at("brand", from: row, fallback: rgb("#000000"))')
      expect(main).toContain('fill: color-at("tint", from: row, fallback: rgb("#eeeeee"))')
      // The outline has no border of its own: 1 pt in the data's color, or none at all (never `1pt + none`).
      expect(main).toContain('stroke: { let paint = color-at("brand", from: row); if paint == none { none } else { 1pt + paint } }')
      // The callout: the 12% tint of the data's color over the page, its preset otherwise, border and fill alike.
      expect(main).toMatch(/#block\(fill: \{ let paint = color-at\("brand", from: row\); if paint == none \{ rgb\("#[0-9a-f]{6}"\) \} else \{ color\.mix\(\(paint, 12%\), \(rgb\("#[0-9a-f]{6}"\), 88%\), space: rgb\) \} \}, stroke: \(left: 3pt \+ color-at\("brand", from: row, fallback: rgb\("#[0-9a-f]{6}"\)\)\)/)
      // Cells: from the item (no fill of their own), from the root over their own, from the item itself of a plain array.
      expect(main).toContain('grid.cell(fill: color-at("color", from: row))')
      expect(main).toContain('grid.cell(fill: color-at("sheet.accent", fallback: rgb("#f4f4f4")))')
      expect(main).toContain('grid.cell(fill: color-at(none, from: row))')
      // The accent table: every line from the root, its rule color the fallback.
      expect(main).toContain('stroke: 0.5pt + color-at("sheet.accent", fallback: table-rule)')
      expect(main).not.toContain('#let hex-color')
   })

   it('writes the helpers into the press file once, and no `+ none` anywhere', () => {
      const bundle = emitTypstDocument(buildColorsDocument(), colorsEnvelope(), previewEmitOptions(() => null))
      const press = bundleFiles(bundle).find(file => file.path === '/press.typ')?.text ?? ''
      expect(press.match(/#let hex-color = regex/g)).toHaveLength(1)
      expect(press.match(/#let color-at\(/g)).toHaveLength(1)
      expect(press).toContain('#let value-at(path, from: data) = {\n  if path == none { return from }')
      for (const file of bundleFiles(bundle)) expect(file.text).not.toMatch(/\+ none\b/)
   })

   it('prints the paper table\'s lines per paper where only the paper gives the color, the header rule its own', () => {
      const main = previewMain()
      expect(main).toContain('table.hline(stroke: 1pt + table-ink)')
      expect(main).toContain('table.cell(breakable: false, stroke: (bottom: 0.5pt + color-at("color", from: row, fallback: table-rule)))')
      expect(main).toContain('stroke: (rest: none, left: rgb(0, 0, 0, 0), right: rgb(0, 0, 0, 0), bottom: 0.5pt + table-rule)')
   })

   it('writes no helper and no binding where nothing is bound', () => {
      const plain = buildColorsDocument()
      const unbound = { ...plain, flow: plain.flow.filter(node => node.kind === 'title') }
      const bundle = emitTypstDocument(unbound, colorsEnvelope(), previewEmitOptions(() => null))
      for (const file of bundleFiles(bundle)) expect(file.text).not.toContain('color-at')
   })

   it('carries the Color and Image patterns in the data schema', () => {
      const schema = JSON.stringify(jsonSchema(buildColorsDocument().press!))
      expect(schema).toContain(JSON.stringify(COLOR_SCHEMA_PATTERN))
      const image = jsonSchema({ fields: [{ key: 'logo', type: 'image' }], samples: [] })
      expect(JSON.stringify(image)).toContain(JSON.stringify(IMAGE_SCHEMA_PATTERN))
   })

   it('takes an Image value as a path or a data URI in the data schema, null too when it is optional', () => {
      const schema = jsonSchema({ fields: [{ key: 'logo', type: 'image' }, { key: 'photos', type: 'array', itemType: 'image' }], samples: [] })
      const properties = schema.properties as Record<string, unknown>
      const either = { anyOf: [{ pattern: IMAGE_SCHEMA_PATTERN }, { pattern: IMAGE_DATA_URI_SCHEMA_PATTERN }] }
      expect(properties.logo).toMatchObject({ type: 'string', ...either })
      expect(properties.logo).toHaveProperty('description', expect.stringContaining('data:image/png;base64,'))
      expect(properties.photos).toMatchObject({ type: 'array', items: { type: 'string', ...either } })
      const optional = jsonSchema({ fields: [{ key: 'logo', type: 'image', required: false }], samples: [] })
      expect((optional.properties as Record<string, unknown>).logo).toMatchObject({ type: ['string', 'null'], ...either })
   })

   it('names the node table rows of the Repeat, its frames and its callout', () => {
      const bundle = emitTypstDocument(buildColorsDocument(COLOR_SAMPLES.none), colorsEnvelope(), previewEmitOptions(() => null))
      const ids = nodeTable(bundle.sourceMap).map(row => row.id)
      for (const id of [BRAND_CARDS_ID, SWATCH_ID, OUTLINE_ID, CALLOUT_ID]) expect(ids).toContain(id)
   })
})

describe('the value probe', () => {
   it('is its checked-in folder, with the answers dataValues.ts gives', () => {
      expectGolden(new URL('data-values/', GATE_FOLDER), new Map([
         ['probe.typ', encoder.encode(valueProbeSource())],
         ['data.json', encoder.encode(valueProbeData())],
         ['expected.txt', encoder.encode(`${valueProbeAnswers().join('\n')}\n`)],
      ]))
   })

   it('answers the forms Sable proved', () => {
      const answers = valueProbeAnswers()
      // The color each value gives; the byte order mark is not white space to Typst, so it is kept and refused.
      expect(answers.slice(0, 13).map(answer => answer.split(' ')[1])).toEqual([
         '#1a7f5a', '#1a7f5a', '#aabbcc', '#aabbcc', '#aabbccdd', '#1a7f5a80', '#1a7f5a', '#1a7f5a00', '#1a7f5a', '#aabbcc', '#aabbcc',
         '#aabbcc', 'none',
      ])
      // Sable's paths: the first two read, the hostile ones fall back, and the data URI reads as one.
      const paths = answers.slice(30, 48).map(answer => answer.split(' ')[2])
      expect(paths).toEqual(['yes', 'yes', 'no', 'no', 'no', 'no', 'no', 'no', 'no', 'uri', 'no', 'no', 'no', 'no', 'no', 'no', 'no', 'no'])
   })

   it('reads a data URI of each type the page draws, past the path length limit, and falls back on every other data value', () => {
      const answers = valueProbeAnswers()
      const values = (JSON.parse(valueProbeData()) as { cases: { value?: unknown }[] }).cases.map(entry => entry.value)
      const answerFor = (value: string): string | undefined => answers[values.indexOf(value)]?.split(' ')[2]
      for (const type of ['png', 'jpeg', 'gif', 'webp', 'svg+xml']) {
         const value = values.find(candidate => typeof candidate === 'string' && candidate.startsWith(`data:image/${type};base64,`))
         expect(answerFor(String(value)), type).toBe('uri')
      }
      expect(answerFor(`data:image/png;base64,${'A'.repeat(2048)}`)).toBe('uri')
      for (const value of [
         'data:image/jpg;base64,/9j/4AAQ', 'data:image/bmp;base64,Qk0=', 'data:IMAGE/PNG;base64,iVBORw0KGgo=', 'data:text/plain;base64,aGVsbG8=',
         'data:image/png,iVBORw0KGgo=', 'data:image/png;base64,', 'data:image/png;base64,iVBOR"/>', 'data:image/png;base64,iVBORw0KGgo=\n',
         'data:image/png;base64,iVBORw0K-_go=', '', 5, null, undefined,
      ]) {
         const index = values.findIndex(candidate => candidate === value)
         expect(index, String(value)).toBeGreaterThanOrEqual(0)
         expect(answers[index].split(' ')[2], String(value)).toBe('no')
      }
      // Bare base64 carries no type: it reads as a path.
      expect(answerFor('iVBORw0KGgoAAAANSUhEUgAAAAUAAAAC')).toBe('yes')
   })

   it('keeps the schema patterns inside what the page reads', () => {
      const data = JSON.parse(valueProbeData()) as { cases: { value?: unknown }[] }
      const color = new RegExp(COLOR_SCHEMA_PATTERN, 'u')
      const image = new RegExp(IMAGE_SCHEMA_PATTERN, 'u')
      const dataUri = new RegExp(IMAGE_DATA_URI_SCHEMA_PATTERN, 'u')
      for (const entry of data.cases) {
         if (typeof entry.value !== 'string') continue
         if (color.test(entry.value)) expect(isHexColor(entry.value), entry.value).toBe(true)
         if (entry.value.trim() === entry.value && isHexColor(entry.value)) expect(color.test(entry.value), entry.value).toBe(true)
         if (image.test(entry.value)) expect(safeImagePath(entry.value), entry.value).not.toBeNull()
         expect(dataUri.test(entry.value), entry.value).toBe(isImageDataUri(entry.value))
         if (dataUri.test(entry.value)) expect(image.test(entry.value), entry.value).toBe(false)
      }
      expect(image.test('samples/acme.png')).toBe(true)
      expect(image.test('logos/acme')).toBe(false)
      expect(image.test('samples/con.png')).toBe(false)
      expect(hexColorOf('#abcf')).toBe('#aabbcc')
   })
})
