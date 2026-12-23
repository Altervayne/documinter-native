import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from './emitDocument'
import { buildTypstFolder, type TypstFolderAsset } from './exportFolder'
import { typstExportSlug } from './exportHeader'
import { translations } from '../i18n'
import { setRowColor } from './model/bindingOperations'
import { findNode } from './model/nodeIndex'
import { boundTextColor, boundValueOf, ruleTextColor } from './press/boundValue'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { buildTextColorsDocument, JOB_ROW_COLOR, JOB_TABLE_ID, PLAIN_TABLE_ID, TEXT_COLOR_SAMPLES, textColorsEnvelope } from './pressGate/textColorsDocument'
import { bundleFiles } from './sourceWriter'
import { documentAccent, shownStyles, styleColorHex } from './styles/accent'
import { resolvedBlock, resolvedStyle } from './styles/resolve'
import type { CopyTrail } from './copyRegions'
import type { BlockNode, TitleNode, TypstDocument } from './model/types'

// The text colors from data pass test, first half: the work sheet (textColorsDocument.ts) written in each form beside
// the color the panels say each of its words prints in, per sample. The native suite (typst_text_colors_tests.rs)
// compiles each form and reads the page back. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate
// change.

const encoder = new TextEncoder()
const FONT_FILES: TypstFolderAsset[] = [{ path: 'fonts/Inter[opsz,wght].ttf', bytes: new Uint8Array() }]

const SAMPLES = Object.values(TEXT_COLOR_SAMPLES)

// ############
// # EXPECTED #
// ############

/** The color a text block or the title prints in: a rule's, else the data's, else its own over its style's. */
function shownColor(document: TypstDocument, nodeId: string, copy: CopyTrail | null = null): string {
   const node = findNode(document, nodeId)?.node as BlockNode | TitleNode
   const own = resolvedBlock(document, node.kind === 'title' ? 'title' : node.type, node).color.value
   return ruleTextColor(document, nodeId, undefined, copy) ?? boundTextColor(document, node, copy) ?? styleColorHex(shownStyles(document.styles, document.press), own)
}

interface Job {
   name:   string
   line:   string
   state?: string
   steps:  Omit<Job, 'name' | 'steps'>[]
}

/** The color each word of the sheet prints in. */
function expectedColors(sample: string): Record<string, string> {
   const document = buildTextColorsDocument(sample)
   const styles = shownStyles(document.styles, document.press)
   const bodyColor = styleColorHex(styles, resolvedBlock(document, 'table', {}).color.value)
   const colors: Record<string, string> = {
      Worksheet: shownColor(document, 'title'),
      Accented:  styleColorHex(styles, resolvedStyle(document, 'h1').color.value),
      Owned:     shownColor(document, 'own'),
      Picked:    '#aa1100',
      Followed:  shownColor(document, 'body'),
      Quoted:    shownColor(document, 'quote'),
      Ruled:     shownColor(document, 'ruled'),
      // The header and the closing row are the table's, never its repeated rows'.
      Heading:   bodyColor,
      Closing:   bodyColor,
      Topped:    bodyColor,
      Plainly:   documentAccent(styles),
      Ended:     bodyColor,
   }
   const jobs = JSON.parse(document.press!.samples.find(entry => entry.id === sample)!.json).jobs as Job[]
   const nameRow = (job: Omit<Job, 'name' | 'steps'>, copy: CopyTrail): void => {
      const target = { nodeId: JOB_TABLE_ID, row: 0, property: 'color' } as const
      colors[job.line] = ruleTextColor(document, JOB_TABLE_ID, 0, copy) ?? boundValueOf(document, target, 'jobs[].color', copy, translations.en).swatch ?? JOB_ROW_COLOR
      // The last cell's own rule goes over the row's.
      colors[`State ${job.line}`] = job.state === 'late' ? '#4a148c' : colors[job.line]
   }
   jobs.forEach((job, index) => {
      colors[job.name] = shownColor(document, 'job-name', [index])
      nameRow(job, [index])
      job.steps.forEach((step, position) => nameRow(step, [index, position]))
   })
   return colors
}

describe('the text colors golden folder', () => {
   it('is the checked-in folder: the previews, the Single .typ, the Folder export and the colors expected', async () => {
      const envelope = textColorsEnvelope()
      const files = new Map<string, Uint8Array>()
      for (const sample of SAMPLES) {
         const bundle = emitTypstDocument(buildTextColorsDocument(sample), envelope, previewEmitOptions(() => null))
         for (const file of bundleFiles(bundle)) files.set(`preview-${sample}${file.path}`, encoder.encode(file.text))
      }
      const slug = typstExportSlug(envelope.title)
      for (const sample of SAMPLES) files.set(`single/${slug}-${sample}.typ`, encoder.encode(typstDocumentSource(buildTextColorsDocument(sample), envelope)))
      const folder = await buildTypstFolder(buildTextColorsDocument(), envelope, { fonts: FONT_FILES })
      files.set(`folder/${slug}.typ`, encoder.encode(folder.source))
      for (const file of [...folder.dataFiles, ...folder.assets]) files.set(`folder/${file.path}`, file.bytes)
      const expected = Object.fromEntries(SAMPLES.map(sample => [sample, expectedColors(sample)]))
      files.set('expected.json', encoder.encode(`${JSON.stringify(expected, null, 2)}\n`))
      expectGolden(new URL('text-colors/', GATE_FOLDER), files)
   })

   it('names the colors of the data where they read, and the document\'s own everywhere they do not', () => {
      expect(expectedColors('colors')).toMatchObject({
         Worksheet: '#1c71d8', Accented: '#b3261e', Owned: '#1c71d8', Ruled: '#e65100', Binding: '#1f5f4f', Gilding: '#1a5fb4', Casing: '#22303c',
         StepA: '#7f1d1d', StepB: '#aabbcc', StepC: '#00695c', 'State StepC': '#4a148c', StepD: '#5d4037', LineA: '#1f5f4f', LineB: '#00695c', 'State LineB': '#4a148c', LineC: '#5d4037', LineD: '#00695c', Heading: '#22303c', Closing: '#22303c', Topped: '#22303c', Plainly: '#b3261e',
      })
      expect(expectedColors('unusable')).toMatchObject({
         Worksheet: '#33691e', Accented: '#33691e', Owned: '#445566', Followed: '#22303c', Quoted: '#44506b', Binding: '#22303c', LineA: '#5d4037', StepA: '#5d4037', Heading: '#22303c', Closing: '#22303c', Plainly: '#33691e', Ended: '#22303c',
      })
   })
})

describe('the source of a bound text color', () => {
   const main = (document: TypstDocument): string => emitTypstDocument(document, textColorsEnvelope(), previewEmitOptions(() => null)).main

   it('sets a fill only where the value reads, over the block\'s own', () => {
      expect(main(buildTextColorsDocument())).toContain(
         '#text(fill: rgb("#445566"))[#text(..{ let paint = color-at("sheet.ink"); if paint != none { (fill: paint) } })[',
      )
   })

   it('reads the item of a Repeat, and the item of a table row before the row\'s rules', () => {
      const source = main(buildTextColorsDocument())
      expect(source.match(/color-at\("color", from: \w+\)/g)?.length).toBeGreaterThanOrEqual(2)
      const line = source.slice(source.indexOf('#text(fill: rgb("#5d4037"))'))
      expect(line.indexOf('let paint = color-at("color"')).toBeGreaterThan(0)
      expect(line.indexOf('let paint = color-at("color"')).toBeLessThan(line.indexOf('#00695c'))
      expect(line.indexOf('#00695c')).toBeLessThan(line.indexOf('#4a148c'))
   })

   it('never holds a value of the data: only the data file does', () => {
      const bundle = emitTypstDocument(buildTextColorsDocument('unusable'), textColorsEnvelope(), previewEmitOptions(() => null))
      for (const file of bundleFiles(bundle)) {
         if (!file.path.endsWith('.json')) expect(file.text, file.path).not.toContain('panic("read')
      }
   })
})

describe('the source of a repeated row\'s own color', () => {
   const main = (document: TypstDocument): string => emitTypstDocument(document, textColorsEnvelope(), previewEmitOptions(() => null)).main
   const opening = `#text(fill: rgb("${JOB_ROW_COLOR}"))[`

   it('is on the cells of the repeated rows, under the item\'s, and on neither the header nor the closing row', () => {
      const source = main(buildTextColorsDocument())
      expect(source.split(`${opening}#text(..{ let paint = color-at("color"`)).toHaveLength(3)
      expect(source.split(opening)).toHaveLength(3)
      for (const word of ['Heading', 'Closing', 'Topped', 'Ended']) {
         const line = source.split('\n').find(candidate => candidate.includes(word))
         expect(line, word).toBeDefined()
         expect(line, word).not.toContain('#text(fill:')
      }
   })

   it('is the rows\' plain color with nothing bound, and nothing at all once unset', () => {
      expect(main(buildTextColorsDocument())).toMatch(/#text\(fill: accent\)\[[^\n]*Plainly/)
      const document = buildTextColorsDocument()
      const plain = setRowColor(document, PLAIN_TABLE_ID, 0, undefined).document
      const table = findNode(plain, PLAIN_TABLE_ID)?.node as BlockNode
      expect(table.rowBindings).toEqual([{ row: 0, repeat: 'jobs' }])
      expect(main(plain)).not.toMatch(/#text\(fill: accent\)\[[^\n]*Plainly/)
   })
})

describe('the source of a bound accent', () => {
   it('reads it with the document\'s own as the fallback, after the helpers alone and through the press file in a bundle', () => {
      const single = typstDocumentSource(buildTextColorsDocument(), textColorsEnvelope())
      const accent = '#let accent = color-at("sheet.accent", fallback: rgb("#33691e"))'
      expect(single.split(accent)).toHaveLength(2)
      expect(single.indexOf('#let color-at(')).toBeGreaterThan(0)
      expect(single.indexOf('#let color-at(')).toBeLessThan(single.indexOf(accent))
      const template = bundleFiles(emitTypstDocument(buildTextColorsDocument(), textColorsEnvelope(), previewEmitOptions(() => null))).find(file => file.path === '/template.typ')
      expect(template?.text).toContain(accent)
      expect(template?.text.indexOf('#import "/press.typ"')).toBeLessThan(template!.text.indexOf(accent))
   })

   it('leaves the template of an accent not bound without the press file', () => {
      const document = buildTextColorsDocument()
      const { from: _from, ...styles } = document.styles
      const bundle = emitTypstDocument({ ...document, styles }, textColorsEnvelope(), previewEmitOptions(() => null))
      const template = bundleFiles(bundle).find(file => file.path === '/template.typ')?.text ?? ''
      expect(template).toContain('#let accent = rgb("#33691e")')
      expect(template).not.toContain('press.typ')
      const single = typstDocumentSource({ ...document, styles }, textColorsEnvelope())
      expect(single.indexOf('#let accent = ')).toBeLessThan(single.indexOf('#let color-at('))
   })

   it('is the active sample\'s on screen', () => {
      for (const [sample, accent] of [['colors', '#b3261e'], ['unusable', '#33691e']]) {
         const { styles, press } = buildTextColorsDocument(sample)
         expect(documentAccent(shownStyles(styles, press))).toBe(accent)
      }
      const { styles, press } = buildTextColorsDocument()
      expect(shownStyles(styles, press)).toBe(shownStyles(styles, press))
      expect(shownStyles({ base: 'plain' }, press)).toEqual({ base: 'plain' })
   })
})
