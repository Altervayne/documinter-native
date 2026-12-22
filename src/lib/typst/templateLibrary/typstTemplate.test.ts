import { describe, expect, it } from 'vitest'

import { buildPressFixture, buildTypstFixture, PNG_DATA_URL, PNG_KEY, sequentialIds } from '../model/fixtures'
import { walkDocument } from '../model/nodeIndex'
import { serializeTypstDocument } from '../model/serialize'
import { isSlot } from '../model/slotSetting'
import {
   captureTypstTemplate, dataFieldCount, instantiateTypstTemplate, readTypstTemplateBody, storedTypstTemplateBody, templateContent,
   type TypstTemplate, type TypstTemplateStart,
} from './typstTemplate'
import type { FlowNode, NodeId, TypstDocument } from '../model/types'

// What a Typst template keeps from the document it is saved from, how a new document is made from it, and the
// body a `.mintplate` and a Tin carry.

const THUMBNAIL = PNG_DATA_URL
const LOGO_KEY = '0123456789abcdef0123456789abcdef'
const UNUSED_KEY = 'fedcba9876543210fedcba9876543210'

/** The fixture with a letterhead's slot holding a name, a placed image in the page template and a flow image. */
function letterDocument(): TypstDocument {
   const document = buildTypstFixture()
   const master = document.masters[0]
   master.items = [
      ...master.items,
      {
         kind: 'placed', id: 'logo', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, lock: 'locked', layer: 'background',
         body: [{ kind: 'block', id: 'logo-image', type: 'image', asset: LOGO_KEY }],
      },
      {
         kind: 'placed', id: 'address', align: 'top-right', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 40 }, lock: 'position',
         body: [{ kind: 'block', id: 'address-slot', type: 'p', richText: [{ text: '12 rue des Lilas', bold: true }], align: 'right', spaceBelowPt: 5.5, slot: { label: 'Address', placeholder: 'Recipient address' } }],
      },
   ]
   document.assets[LOGO_KEY] = { src: 'data:image/svg+xml;base64,PHN2Zy8+', widthPx: 10, heightPx: 10 }
   document.assets[UNUSED_KEY] = { src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }
   document.flow = document.flow.map(node => (isSlot(node) ? { ...node, richText: [{ text: 'Mme Brune' }] } : node))
   return document
}

function capture(document: TypstDocument, startsWith: TypstTemplateStart, thumbnail: string | null = THUMBNAIL): TypstTemplate {
   return captureTypstTemplate({
      name: 'Letter', source: { typst: document, docTheme: 'light', docAccent: '#2dcea8' }, startsWith, thumbnail,
      id: 'template-letter', createdAt: 100, now: 200, newId: sequentialIds('kept'),
   })
}

function nodesOf(document: TypstDocument): FlowNode[] {
   const nodes: FlowNode[] = []
   walkDocument(document, ({ node }) => nodes.push(node))
   return nodes
}

function idsOf(document: TypstDocument): NodeId[] {
   const ids: NodeId[] = document.masters.map(master => master.id)
   walkDocument(document, ({ node }) => ids.push(node.id), ({ cell }) => ids.push(cell.id))
   return ids
}

describe('templateContent', () => {
   it('keeps every page template, the styles and the preamble, with every slot empty and its placeholder kept', () => {
      const source = { ...letterDocument(), preamble: '#let brand = rgb("#2dcea8")' }
      const kept = templateContent(source, 'pageTemplateAndText', sequentialIds('kept'))
      expect(kept.masters.map(master => master.id)).toEqual(['master-main', 'master-wide'])
      expect(kept.masters[0].firstContentTop).toEqual({ unit: 'mm', value: 51 })
      expect(kept.masters[0].following?.items?.[0].id).toBe('folio')
      expect(kept.styles).toEqual(source.styles)
      expect(kept.preamble).toBe(source.preamble)
      const slots = nodesOf(kept).filter(isSlot)
      expect(slots.map(slot => slot.id)).toEqual(['address-slot', 'slot'])
      for (const slot of slots) expect(slot.richText).toEqual([])
      const address = nodesOf(kept).find(node => node.id === 'address-slot')
      expect(address).toMatchObject({ type: 'p', align: 'right', spaceBelowPt: 5.5, slot: { label: 'Address', placeholder: 'Recipient address' } })
      const logo = nodesOf(kept).find(node => node.id === 'logo')
      expect(logo).toMatchObject({ lock: 'locked', layer: 'background' })
   })

   it('empties both texts of a quote slot, keeping its placeholders, and leaves a plain quote whole', () => {
      const slot = { label: 'Testimonial', placeholder: 'What they said', sourcePlaceholder: 'Who said it' }
      const source = letterDocument()
      const document: TypstDocument = {
         ...source,
         flow: [
            ...source.flow,
            { kind: 'block', id: 'quote-slot', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }], slot },
            { kind: 'block', id: 'quote-plain', type: 'quote', richText: [{ text: 'Passage' }], richAttribution: [{ text: 'Author' }] },
         ],
      }
      const kept = nodesOf(templateContent(document, 'pageTemplateAndText', sequentialIds('kept')))
      expect(kept.find(node => node.id === 'quote-slot')).toEqual({ kind: 'block', id: 'quote-slot', type: 'quote', richText: [], slot })
      expect(kept.find(node => node.id === 'quote-plain')).toEqual(document.flow[document.flow.length - 1])
   })

   it('blanks a plain title and keeps one that prints data', () => {
      const plain = templateContent(letterDocument(), 'pageTemplateAndText', sequentialIds('kept'))
      expect(nodesOf(plain).find(node => node.kind === 'title')).toMatchObject({ richText: [] })
      const press = templateContent(buildPressFixture(), 'pageTemplateAndText', sequentialIds('kept'))
      const title = nodesOf(press).find(node => node.kind === 'title')
      expect(title?.kind === 'title' && title.richText.some(run => run.field === 'invoice.number')).toBe(true)
   })

   it('keeps the flow with the text, and only one empty paragraph without it', () => {
      const source = letterDocument()
      expect(templateContent(source, 'pageTemplateAndText', sequentialIds('kept')).flow.map(node => node.id)).toEqual(source.flow.map(node => node.id))
      const layout = templateContent(source, 'pageTemplate', sequentialIds('kept'))
      expect(layout.flow).toEqual([{ kind: 'block', id: 'kept-1', type: 'p', richText: [] }])
   })

   it('keeps only the images the kept content shows', () => {
      const source = letterDocument()
      expect(Object.keys(templateContent(source, 'pageTemplateAndText', sequentialIds('kept')).assets).sort()).toEqual([LOGO_KEY, PNG_KEY].sort())
      expect(Object.keys(templateContent(source, 'pageTemplate', sequentialIds('kept')).assets)).toEqual([LOGO_KEY])
   })

   it('keeps the whole Press with the text', () => {
      const source = buildPressFixture()
      expect(templateContent(source, 'pageTemplateAndText', sequentialIds('kept')).press).toEqual(source.press)
   })

   it('keeps only the fields the page template reads without the text, the samples reshaped to them', () => {
      const kept = templateContent(buildPressFixture(), 'pageTemplate', sequentialIds('kept'))
      expect(kept.press?.fields).toEqual([{ key: 'invoice', type: 'object', fields: [{ key: 'number', type: 'string', label: 'Invoice number' }] }])
      expect(kept.press?.activeSample).toBe('long')
      expect(kept.press?.samples.map(sample => JSON.parse(sample.json))).toEqual([
         { invoice: { number: '2026-0142' } },
         { invoice: { number: '2026-0157' } },
      ])
   })

   it('drops the Press when the page template reads no field', () => {
      const source = buildPressFixture()
      source.masters[0].footer = []
      expect(templateContent(source, 'pageTemplate', sequentialIds('kept')).press).toBeUndefined()
   })

   it('leaves the source document untouched', () => {
      const source = letterDocument()
      const before = structuredClone(source)
      capture(source, 'pageTemplate')
      expect(source).toEqual(before)
   })
})

describe('captureTypstTemplate', () => {
   it('names the template, never keeps the document title, and keeps a PNG thumbnail', () => {
      const template = capture(letterDocument(), 'pageTemplateAndText')
      expect(template).toMatchObject({
         kind: 'typst', id: 'template-letter', name: 'Letter', createdAt: 100, updatedAt: 200,
         startsWith: 'pageTemplateAndText', docTheme: 'light', docAccent: '#2dcea8', thumbnail: THUMBNAIL,
      })
      expect(JSON.stringify(template)).not.toContain('Rapport')
   })

   it('leaves out a thumbnail that is not a PNG data URL', () => {
      expect(capture(letterDocument(), 'pageTemplate', null).thumbnail).toBeUndefined()
      expect(capture(letterDocument(), 'pageTemplate', 'data:image/jpeg;base64,AAAA').thumbnail).toBeUndefined()
   })

   it('counts the data fields a document fills', () => {
      expect(dataFieldCount(buildPressFixture())).toBe(13)
      expect(dataFieldCount(capture(buildPressFixture(), 'pageTemplate').typst)).toBe(1)
      expect(dataFieldCount(letterDocument())).toBe(0)
   })
})

describe('instantiateTypstTemplate', () => {
   it('gives every node, cell, list item and page template a fresh id, and breaks follow their page template', () => {
      const template = capture(letterDocument(), 'pageTemplateAndText')
      const made = instantiateTypstTemplate(template, sequentialIds('new'))
      const templateIds = new Set(idsOf(template.typst))
      const madeIds = idsOf(made.typst)
      expect(madeIds.length).toBe(templateIds.size)
      for (const id of madeIds) expect(templateIds.has(id)).toBe(false)
      expect(new Set(madeIds).size).toBe(madeIds.length)
      const pageBreak = made.typst.flow.find(node => node.kind === 'break')
      expect(pageBreak?.kind === 'break' ? pageBreak.master : null).toBe(made.typst.masters[1].id)
   })

   it('keeps slots empty, copies the images and the Press, and never shares structure with the template', () => {
      const template = capture(buildPressFixture(), 'pageTemplateAndText')
      const made = instantiateTypstTemplate(template, sequentialIds('new'))
      expect(made.typst.press).toEqual(template.typst.press)
      expect(made.typst.press).not.toBe(template.typst.press)
      expect(made.typst.assets).toEqual(template.typst.assets)
      expect(made.typst.assets).not.toBe(template.typst.assets)
      expect(made).toMatchObject({ docTheme: 'light', docAccent: '#2dcea8' })
      const letter = instantiateTypstTemplate(capture(letterDocument(), 'pageTemplate'), sequentialIds('new'))
      for (const node of nodesOf(letter.typst).filter(isSlot)) expect(node.richText).toEqual([])
   })
})

describe('the stored body', () => {
   it('round-trips through its written form, the payload as a Typst .mint writes it', () => {
      const template = capture(buildPressFixture(), 'pageTemplateAndText')
      const stored = JSON.parse(JSON.stringify(storedTypstTemplateBody(template))) as Record<string, unknown>
      expect(Object.keys(stored)).toEqual(['kind', 'startsWith', 'typst', 'docTheme', 'docAccent', 'thumbnail'])
      expect(stored.typst).toEqual(JSON.parse(JSON.stringify(serializeTypstDocument(template.typst))))
      const read = readTypstTemplateBody(stored)
      expect(read).toEqual({
         startsWith: template.startsWith, typst: template.typst, docTheme: template.docTheme, docAccent: template.docAccent, thumbnail: THUMBNAIL,
      })
   })

   it('refuses a body this build cannot open', () => {
      const stored = JSON.parse(JSON.stringify(storedTypstTemplateBody(capture(letterDocument(), 'pageTemplate')))) as Record<string, unknown>
      expect(readTypstTemplateBody({ ...stored, startsWith: 'everything' })).toBeNull()
      expect(readTypstTemplateBody({ ...stored, docTheme: 'sepia' })).toBeNull()
      expect(readTypstTemplateBody({ ...stored, typst: { ...(stored.typst as object), version: 99 } })).toBeNull()
      expect(readTypstTemplateBody({ ...stored, sections: [] })).toBeNull()
      const { typst: _typst, ...withoutPayload } = stored
      expect(readTypstTemplateBody(withoutPayload)).toBeNull()
      expect(readTypstTemplateBody({ ...stored, thumbnail: 'not an image' })).not.toHaveProperty('thumbnail')
   })
})
