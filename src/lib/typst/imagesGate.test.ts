import { describe, it, expect } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { buildTypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { isImageDataUri, safeImagePath } from './model/dataValues'
import { validateSample } from './model/pressData'
import { namedImagePaths, unknownImagePaths } from './model/sampleImages'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import {
   buildImagesDocument, DATA_URIS, FALLBACK_PNG, IMAGE_KEYS, IMAGE_PATHS, IMAGE_SAMPLES, imagesAssetPath, imagesEnvelope, INLINE_SAMPLE_JSON, LOGO_SVG,
   MISSING_SAMPLE_JSON, SPRING_SAMPLE_JSON, UNKNOWN_LOGO,
} from './pressGate/imagesDocument'
import { bundleFiles } from './sourceWriter'
import { svgTextOf } from './sampleImageFiles'

import type { JsonValue } from './model/jsonText'

// The images from data pass test, first half: the logo sheet (imagesDocument.ts) written to a checked-in folder
// that the native suite (typst_repeat_gate_tests.rs) compiles: the Folder from each sample (the one naming a missing
// file stops, the documented limit), the Single .typ alone with its sample and, without it, from the folder, and the
// preview through the app's compile with the images registered as assets.json says. Run with UPDATE_PRESS_GATE=1 to
// write the folder again after a deliberate change.

const encoder = new TextEncoder()

const FONT_FILES: TypstFolderAsset[] = [
   { path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/Inter-OFL.txt', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono[wght].ttf', bytes: new Uint8Array() },
   { path: 'fonts/JetBrainsMono-OFL.txt', bytes: new Uint8Array() },
]

const FALLBACK_FILE = `/assets/${IMAGE_KEYS.fallback}.png`
const FRAME = 'width: 100%, height: 100%, fit: "contain"'

function previewFiles(activeSample?: string): Map<string, string> {
   const bundle = emitTypstDocument(buildImagesDocument(activeSample), imagesEnvelope(), previewEmitOptions(imagesAssetPath))
   return new Map(bundleFiles(bundle).map(file => [file.path, file.text]))
}

describe('the images golden folder', () => {
   it('is the checked-in folder: the preview bundle and its assets, the Single .typ in both forms and the Folder export', async () => {
      const document = buildImagesDocument()
      const envelope = imagesEnvelope()
      const slug = typstExportSlug(envelope.title)
      const files = new Map<string, Uint8Array>([...previewFiles()].map(([path, text]) => [`preview${path}`, encoder.encode(text)]))
      files.set(`single/${slug}.typ`, encoder.encode(typstDocumentSource(document, envelope)))
      files.set(`single-input/${slug}.typ`, encoder.encode(typstDocumentSource(document, envelope, undefined, false)))
      const folder = await buildTypstFolder(document, envelope, { fonts: FONT_FILES })
      files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
      for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
      // The rasters the preview names, each with the file of the Folder holding its bytes, for the native suite to
      // register before it compiles the bundle.
      const assets = {
         [FALLBACK_FILE]: `folder/assets/${IMAGE_KEYS.fallback}.png`,
         [`/assets/${IMAGE_KEYS.logoPng}.png`]: `folder/${IMAGE_PATHS.logoPng}`,
         [`/assets/${IMAGE_KEYS.poster}.png`]: `folder/${IMAGE_PATHS.poster}`,
      }
      for (const path of Object.values(assets)) expect(files.has(path), path).toBe(true)
      files.set('assets.json', encoder.encode(`${JSON.stringify(assets, null, 2)}\n`))
      expectGolden(new URL('images/', GATE_FOLDER), files)
   })

   it('reads each image through data-image, its own image the fallback and the frame\'s fit kept', () => {
      const main = previewFiles().get('/main.typ') ?? ''
      // The poster has no image of its own: nothing prints when the data names none.
      expect(main).toContain('#align(center)[#data-image("fair.poster", fallback: none, width: 30%)]')
      // The logo frame: the item's logo filling the frame by its fit, the gray image the fallback.
      expect(main).toContain(`#data-image("logo", from: row, fallback: image("${FALLBACK_FILE}", ${FRAME}), ${FRAME})`)
      // A photo: the item itself of the plain array.
      expect(main).toContain(`#data-image(none, from: row, fallback: image("${FALLBACK_FILE}", width: 50%), width: 50%)`)
   })

   it('binds the image helpers once in the press file, the preview holding every sample image and printing the fallback for any other path', () => {
      const press = previewFiles().get('/press.typ') ?? ''
      expect(press.match(/#let image-path-at\(/g)).toHaveLength(1)
      expect(press.match(/#let data-image\(/g)).toHaveLength(1)
      expect(press).toContain(`  "${IMAGE_PATHS.logoPng}": "/assets/${IMAGE_KEYS.logoPng}.png",`)
      expect(press).toContain(`  "${IMAGE_PATHS.poster}": "/assets/${IMAGE_KEYS.poster}.png",`)
      expect(press).toContain(`  "${IMAGE_PATHS.logoSvg}": bytes("${svgTextOf(LOGO_SVG)?.replaceAll('"', '\\"')}"),`)
      expect(press).toContain('if held == none { return fallback }')
      expect(press).not.toContain('{ image(file')
      expect(press).toContain('#let value-at(path, from: data) = {\n  if path == none { return from }')
   })

   it('reads every path from the folder in the Folder export and in a Single .typ without its sample', async () => {
      const document = buildImagesDocument()
      const folder = await buildTypstFolder(document, imagesEnvelope())
      for (const source of [folder.source, typstDocumentSource(document, imagesEnvelope(), undefined, false)]) {
         expect(source).toContain('#let image-files = (:)')
         expect(source).toContain('if held == none { image(file, ..settings) }')
         for (const path of Object.values(IMAGE_PATHS)) expect(source).not.toContain(`"${path}":`)
      }
      expect(folder.source).not.toMatch(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/]/)
      expect(folder.source).toContain(`fallback: image("assets/${IMAGE_KEYS.fallback}.png", ${FRAME})`)
   })

   it('embeds the active sample\'s images in a Single .typ, used only while no --input data= is given', () => {
      const spring = typstDocumentSource(buildImagesDocument(), imagesEnvelope())
      expect(spring).toContain('#let image-files = if "data" in sys.inputs { (:) } else { (')
      for (const path of Object.values(IMAGE_PATHS)) expect(spring).toContain(`  "${path}": bytes("<svg`)
      // A raster rides in an SVG wrapping its bytes, sized by its own pixels.
      expect(spring).toContain('viewBox=\\"0 0 4 2\\"><image href=\\"data:image/png;base64,')
      // The Missing logo sample names the PNG logo only, and a path no image holds prints the fallback in the Single .typ alone.
      const missing = typstDocumentSource(buildImagesDocument(IMAGE_SAMPLES.missing), imagesEnvelope())
      expect(missing).toContain(`  "${IMAGE_PATHS.logoPng}": bytes("<svg`)
      expect(missing).not.toContain(`  "${IMAGE_PATHS.poster}":`)
      expect(missing).not.toContain(`"${UNKNOWN_LOGO}":`)
      // While no --input data= is given an unheld path prints the fallback, as the preview does; with it the file is read.
      const embeddedRule = 'if held == none { if "data" in sys.inputs { image(file, ..settings) } else { fallback } }'
      expect(spring).toContain(embeddedRule)
      expect(missing).toContain(embeddedRule)
      expect(spring).not.toContain('if held == none { image(file, ..settings) }')
      // The No images sample names none: nothing is embedded.
      const none = typstDocumentSource(buildImagesDocument(IMAGE_SAMPLES.none), imagesEnvelope())
      expect(none).toContain('#let image-files = (:)')
      expect(none).toContain(embeddedRule)
   })

   it('writes each sample image at its path beside the sample files, its fallback in assets/', async () => {
      const folder = await buildTypstFolder(buildImagesDocument(), imagesEnvelope())
      const paths = folder.dataFiles.map(file => file.path)
      expect(paths).toEqual([
         'data.json', 'data.schema.json', 'samples/spring-fair.json', 'samples/missing-logo.json', 'samples/no-images.json',
         'samples/inline-images.json', IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg, IMAGE_PATHS.poster, 'README.md',
      ])
      expect(new TextDecoder().decode(folder.dataFiles.find(file => file.path === IMAGE_PATHS.logoSvg)?.bytes)).toBe(svgTextOf(LOGO_SVG))
      expect(folder.assets.map(file => file.path)).toEqual([`assets/${IMAGE_KEYS.fallback}.png`])
      expect(FALLBACK_PNG.startsWith('data:image/png')).toBe(true)
   })

   it('flags the sample naming an image the document does not hold, and only that one', () => {
      const press = buildImagesDocument().press!
      expect(validateSample(press, MISSING_SAMPLE_JSON).filter(problem => problem.kind === 'unknownImage')).toEqual([
         { kind: 'unknownImage', path: 'exhibitors[1].logo', fieldPath: 'exhibitors[].logo', file: UNKNOWN_LOGO },
      ])
      for (const sample of press.samples.filter(candidate => candidate.id !== IMAGE_SAMPLES.missing)) {
         expect(validateSample(press, sample.json).some(problem => problem.kind === 'unknownImage'), sample.name).toBe(false)
      }
   })

   it('falls back, by dataValues.ts, on exactly the values the native suite sees print the fallback', () => {
      // The native suite counts Spring fair's images by size: 2 PNG logos, 1 SVG logo, 2 posters, 12 fallbacks.
      const data = JSON.parse(SPRING_SAMPLE_JSON) as { fair: { poster?: JsonValue }; exhibitors: { logo?: JsonValue }[]; photos: JsonValue[] }
      const held = new Map<string, string>([[IMAGE_PATHS.logoPng, 'logoPng'], [IMAGE_PATHS.logoSvg, 'logoSvg'], [IMAGE_PATHS.poster, 'poster']])
      const printed = (value: JsonValue | undefined): string => held.get(safeImagePath(value) ?? '') ?? 'fallback'
      const counts = new Map<string, number>()
      for (const value of [data.fair.poster, ...data.exhibitors.map(exhibitor => exhibitor.logo), ...data.photos]) counts.set(printed(value), (counts.get(printed(value)) ?? 0) + 1)
      expect(Object.fromEntries(counts)).toEqual({ poster: 2, logoPng: 2, logoSvg: 1, fallback: 12 })
   })

   it('draws a data URI through its SVG wrapper in every form, before the table of held images', async () => {
      const document = buildImagesDocument()
      const folder = await buildTypstFolder(document, imagesEnvelope())
      const sources = [previewFiles().get('/press.typ') ?? '', folder.source, typstDocumentSource(document, imagesEnvelope()), typstDocumentSource(document, imagesEnvelope(), undefined, false)]
      for (const source of sources) {
         expect(source.match(/#let data-uri-image\(/g)).toHaveLength(1)
         expect(source).toContain('#let data-uri-image(uri, ..settings) = image(bytes("<svg xmlns=\\"http://www.w3.org/2000/svg\\"><image href=\\"" + uri + "\\"/></svg>"), format: "svg", ..settings)')
         expect(source).toContain('  if file == none { return fallback }\n  if file.starts-with("data:") { return data-uri-image(file, ..settings) }\n  let held = image-files.at(file, default: none)')
      }
   })

   it('never names a data URI an unknown image, nor embeds one as a sample image', () => {
      const press = buildImagesDocument(IMAGE_SAMPLES.inline).press!
      expect(unknownImagePaths(press, INLINE_SAMPLE_JSON)).toEqual([])
      expect(namedImagePaths(press, INLINE_SAMPLE_JSON)).toEqual([IMAGE_PATHS.poster])
      expect(validateSample(press, INLINE_SAMPLE_JSON).some(problem => problem.kind === 'unknownImage')).toBe(false)
      // The data URIs that fall back are values of the wrong form, as a path that leaves the folder is.
      expect(validateSample(press, INLINE_SAMPLE_JSON).filter(problem => problem.kind === 'type').map(problem => problem.path)).toEqual(
         [4, 5, 6, 7, 8, 9, 10].map(index => `exhibitors[${index}].logo`),
      )
      const single = typstDocumentSource(buildImagesDocument(IMAGE_SAMPLES.inline), imagesEnvelope())
      expect(single).toContain(`  "${IMAGE_PATHS.poster}": bytes("<svg`)
      expect(single).not.toContain(`  "${IMAGE_PATHS.logoPng}":`)
   })

   it('draws, by dataValues.ts, each data URI the native suite sees printed and the fallback for the others', () => {
      // The native suite counts Inline images' images by size: each type's own, the poster's path, 7 fallbacks.
      const data = JSON.parse(INLINE_SAMPLE_JSON) as { fair: { poster?: JsonValue }; exhibitors: { logo?: JsonValue }[]; photos: JsonValue[] }
      const types = new Map<string, string>(Object.entries(DATA_URIS).map(([type, uri]) => [uri, type]))
      const printed = (value: JsonValue | undefined): string => {
         const image = safeImagePath(value)
         if (image === null) return 'fallback'
         return isImageDataUri(image) ? types.get(image) ?? 'unknown' : image
      }
      const counts = new Map<string, number>()
      for (const value of data.exhibitors.map(exhibitor => exhibitor.logo)) counts.set(printed(value), (counts.get(printed(value)) ?? 0) + 1)
      for (const value of [data.fair.poster, ...data.photos]) counts.set(printed(value), (counts.get(printed(value)) ?? 0) + 1)
      expect(Object.fromEntries(counts)).toEqual({ png: 2, jpeg: 1, gif: 1, webp: 1, svg: 2, [IMAGE_PATHS.poster]: 1, fallback: 7 })
   })

   it('writes no image helper where no image reads the data', () => {
      const plain = buildImagesDocument()
      const unbound = { ...plain, flow: plain.flow.filter(node => node.kind === 'title') }
      const bundle = emitTypstDocument(unbound, imagesEnvelope(), previewEmitOptions(imagesAssetPath))
      for (const file of bundleFiles(bundle)) expect(file.text).not.toMatch(/data-image|image-files|image-path-at|data-uri-image/)
   })
})
