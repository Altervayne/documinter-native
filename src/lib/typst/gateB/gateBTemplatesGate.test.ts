import { describe, expect, it } from 'vitest'

import { serializeTemplateFile, parseTemplateFile } from '../../filesystem/templateFile'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from '../emitDocument'
import { expectGolden, GATE_FOLDER } from '../pressGate/goldenFolder'
import { sequentialIds } from '../model/fixtures'
import { walkDocument } from '../model/nodeIndex'
import { isSlot } from '../model/slotSetting'
import { nodeTable } from '../sourceMap'
import { bundleFiles } from '../sourceWriter'
import { instantiateTypstTemplate, type TypstTemplate } from '../templateLibrary/typstTemplate'
import { buildCvTemplate, CV_FILL_ORDER, cvEnvelope } from './cvTemplate'
import { buildLetterTemplate, LETTER_FILL_ORDER, letterEnvelope } from './letterTemplate'
import { GATE_B_TEMPLATE_LEVEL } from './templateParts'
import type { FlowNode, NodeId, TypstDocument } from '../model/types'

// The Gate B templates, the letter and the CV, as the typing test fills them. Each one's preview bundle, node table and
// standalone .typ are written to a checked-in folder the stock check compiles, and the two .mintplate files the
// Binder's templates folder takes are written to src-tauri/tests/gate-b/. Run with UPDATE_PRESS_GATE=1 to write them
// again after a deliberate change.

const GATE_B_FOLDER = new URL('../gate-b/', GATE_FOLDER)

const encoder = new TextEncoder()

interface GateBCase {
   name:     'letter' | 'cv'
   template: TypstTemplate
   envelope: TypstEnvelope
   order:    readonly NodeId[]
}

async function gateBCases(): Promise<GateBCase[]> {
   return [
      { name: 'letter', template: await buildLetterTemplate(), envelope: letterEnvelope(), order: LETTER_FILL_ORDER },
      { name: 'cv', template: buildCvTemplate(), envelope: cvEnvelope(), order: CV_FILL_ORDER },
   ]
}

/** The nodes a Tab walks in Focused: the first page's items by position, their slots, then the flow's text nodes. */
function fillOrderOf(document: TypstDocument): NodeId[] {
   const items = [...(document.masters[0].first?.items ?? [])]
      .filter(item => item.shape === undefined)
      .sort((first, second) => (first.dy.value - second.dy.value) || (first.dx.value - second.dx.value))
   const textual = (node: FlowNode): boolean => node.kind === 'block' && ['p', 'h2', 'h3', 'h4', 'list'].includes(node.type)
   return [...items.flatMap(item => item.body.filter(textual)), ...document.flow.filter(textual)].map(node => node.id)
}

/** An en dash, an em dash or a box-drawing character. */
function isDashOrBoxCharacter(character: string): boolean {
   const code = character.codePointAt(0) ?? 0
   return code === 0x2013 || code === 0x2014 || (code >= 0x2500 && code <= 0x257f)
}

function nodesOf(document: TypstDocument): FlowNode[] {
   const nodes: FlowNode[] = []
   walkDocument(document, ({ node }) => nodes.push(node))
   return nodes
}

describe('the Gate B templates', () => {
   it('write the preview bundle, the node table and the export of each to the checked-in golden folders', async () => {
      for (const { name, template, envelope } of await gateBCases()) {
         const document = template.typst
         const bundle = emitTypstDocument(document, envelope, previewEmitOptions(() => null))
         const files = new Map<string, Uint8Array>(bundleFiles(bundle).map(file => [`bundle${file.path}`, encoder.encode(file.text)]))
         files.set('nodes.json', encoder.encode(`${JSON.stringify(nodeTable(bundle.sourceMap), null, 2)}\n`))
         files.set('standalone.typ', encoder.encode(typstDocumentSource(document, envelope)))
         expectGolden(new URL(`${name}/`, GATE_FOLDER), files)
      }
   })

   it('write the two .mintplate files the Overseer copies into the Binder', async () => {
      const files = new Map<string, Uint8Array>()
      for (const { name, template } of await gateBCases()) files.set(`${name}.mintplate`, encoder.encode(`${serializeTemplateFile(template)}\n`))
      expectGolden(GATE_B_FOLDER, files)
   })

   it('read back from their .mintplate file as the same template', async () => {
      for (const { template } of await gateBCases()) {
         expect(parseTemplateFile(serializeTemplateFile(template))).toEqual(template)
      }
   })

   it('name the Focused level, in the template and in its file', async () => {
      expect(GATE_B_TEMPLATE_LEVEL).toBe('focused')
      for (const { name, template } of await gateBCases()) {
         expect(template.typst.density, name).toBe('focused')
         const file = JSON.parse(serializeTemplateFile(template)) as { typst: { density?: string } }
         expect(file.typst.density, name).toBe('focused')
         expect(parseTemplateFile(serializeTemplateFile(template)), name).toMatchObject({ typst: { density: 'focused' } })
      }
   })

   it('take their look from styles, and still open and print from a copy stored when a raw preamble held it', async () => {
      const preamble = '#set par(justify: true)\n#show heading.where(level: 1): set text(size: 24pt)\n'
      for (const { name, template, envelope } of await gateBCases()) {
         expect(template.typst.preamble, name).toBeUndefined()
         const older: TypstTemplate = { ...template, typst: { ...template.typst, styles: { base: 'plain', text: { lang: 'fr', sizePt: 10 } }, preamble } }
         const opened = parseTemplateFile(serializeTemplateFile(older))
         expect(opened, name).toEqual(older)
         expect(typstDocumentSource(older.typst, envelope), name).toContain(preamble)
         expect(typstDocumentSource(older.typst, envelope), name).toContain('#set text(font: "Inter", fill: rgb("#374151"), size: 10pt, lang: "fr")\n#set document(')
      }
   })

   it('emit the same source whatever level they name', async () => {
      for (const { name, template, envelope } of await gateBCases()) {
         const { density: _level, ...unleveled } = template.typst
         expect(typstDocumentSource(template.typst, envelope), name).toBe(typstDocumentSource(unleveled, envelope))
      }
   })

   it('list the fields a tester fills in the order a Tab walks them', async () => {
      for (const { name, template, order } of await gateBCases()) {
         expect(fillOrderOf(template.typst), name).toEqual([...order])
      }
   })

   it('hold every slot empty or holding data chips, each with a placeholder and a label', async () => {
      for (const { name, template } of await gateBCases()) {
         const slots = nodesOf(template.typst).filter(isSlot)
         expect(slots.length, name).toBeGreaterThan(0)
         for (const node of slots) {
            expect(node.slot?.label.trim(), `${name} ${node.id}`).not.toBe('')
            expect(node.slot?.placeholder.trim(), `${name} ${node.id}`).not.toBe('')
            const runs = node.richText ?? []
            expect(runs.length === 0 || runs.some(run => run.field !== undefined), `${name} ${node.id}`).toBe(true)
         }
      }
   })

   it('hold no table, grid, repeat, columns or link, and no text in a page item that is not a slot', async () => {
      for (const { name, template } of await gateBCases()) {
         const nodes = nodesOf(template.typst)
         for (const node of nodes) {
            expect(['grid', 'columns', 'repeat'].includes(node.kind), `${name} ${node.id}`).toBe(false)
            if (node.kind === 'block') {
               expect(node.type === 'table', `${name} ${node.id}`).toBe(false)
               for (const run of node.richText ?? []) expect(run.link, `${name} ${node.id}`).toBeUndefined()
            }
            if (node.kind === 'placed') {
               for (const inner of node.body) {
                  const allowed = inner.kind === 'pageNumber' || (inner.kind === 'block' && (isSlot(inner) || inner.type === 'image'))
                  expect(allowed, `${name} ${inner.id}`).toBe(true)
               }
            }
         }
      }
   })

   it('print no en dash, em dash or box character, and keep their accents', async () => {
      for (const { name, template } of await gateBCases()) {
         const text = serializeTemplateFile(template) + typstDocumentSource(template.typst, name === 'cv' ? cvEnvelope() : letterEnvelope())
         expect([...text].filter(isDashOrBoxCharacter)).toEqual([])
      }
      const [letter, cv] = await gateBCases()
      expect(JSON.stringify(letter.template.typst.flow)).toContain('Pièce jointe')
      expect(JSON.stringify(cv.template.typst.flow)).toContain('Expérience')
      expect(JSON.stringify(cv.template.typst.masters)).toContain('Coordonnées')
   })

   it('make a document of the same source when a new one is started from them', async () => {
      for (const { name, template, envelope } of await gateBCases()) {
         const made = instantiateTypstTemplate(template, sequentialIds('new'))
         expect(made.typst.masters.length, name).toBe(template.typst.masters.length)
         expect(made.typst.press, name).toEqual(template.typst.press)
         expect(typstDocumentSource(made.typst, envelope), name).toBe(typstDocumentSource(template.typst, envelope))
      }
   })
})
