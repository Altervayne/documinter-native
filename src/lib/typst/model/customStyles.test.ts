import { describe, expect, it } from 'vitest'

import { flowDocument, leaf, testMaster } from '../emitTestDocuments'
import { customStyleIdsIn, customStyleUses, freeStyleName } from './customStyles'
import { findNode } from './nodeIndex'
import { updateLeaf } from './operations'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import { MAX_CUSTOM_STYLES, MAX_STYLE_NAME_LENGTH } from './styleFields'
import { applyStyle, createStyle, deleteStyle, renameStyle, setCustomField } from './styleOperations'
import type { BlockNode, CustomStyle, FlowNode, TypstDocument } from './types'

const LEGAL: CustomStyle = { id: 'legal', name: 'Legal note', look: { sizePt: 8, color: '#475569' } }
const LEAD: CustomStyle = { id: 'lead', name: 'Lead', look: { weight: 'medium' } }

const legal = (id: string) => leaf(id, 'p', { styleId: 'legal' })

/** Four paragraphs in the legal style: in the flow, in a grid cell inside a Repeat, in a placed item, in a header. */
function sheet(custom: CustomStyle[] = [LEGAL, LEAD]): TypstDocument {
   const nested: FlowNode = {
      kind: 'repeat', id: 'repeat', array: 'lines',
      body: [{ kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }], cells: [{ id: 'cell', body: [legal('nested')] }] }],
   }
   const placed: FlowNode = { kind: 'placed', id: 'placed', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, body: [legal('boxed')] }
   return flowDocument([leaf('plain', 'p', { color: '#0e7490', spaceAbovePt: 4 }), legal('first'), leaf('heading', 'h2'), nested, placed], {
      styles: { base: 'plain', custom }, masters: [testMaster({ header: [legal('running')] })],
   })
}

const styleIdOf = (document: TypstDocument, id: string): string | undefined => (findNode(document, id)?.node as BlockNode).styleId
const names = (document: TypstDocument): string[] => (document.styles.custom ?? []).map(style => style.name)

describe('making a style', () => {
   it('adds an empty one, its name numbered while another has it, whatever its case and accents', () => {
      const once = createStyle(sheet([]), 'a', 'Légende').document
      const twice = createStyle(createStyle(once, 'b', 'legende').document, 'c', ' LÉGENDE ').document
      expect(names(twice)).toEqual(['Légende', 'legende 2', 'LÉGENDE 3'])
      expect(twice.styles.custom?.[0]).toEqual({ id: 'a', name: 'Légende', look: {} })
   })

   it('from a paragraph takes its color into the look and puts it in the style, in one result', () => {
      const result = createStyle(sheet(), 'new', 'New style', 'plain')
      expect(result.touched).toEqual(['plain'])
      expect(result.document.styles.custom?.at(-1)).toEqual({ id: 'new', name: 'New style', look: { color: '#0e7490' } })
      const paragraph = findNode(result.document, 'plain')?.node
      expect(paragraph).toMatchObject({ styleId: 'new', spaceAbovePt: 4 })
      expect(paragraph).toMatchObject({ color: undefined })
   })

   it('from a paragraph already in a style starts from that style\'s look', () => {
      const { document } = createStyle(sheet(), 'new', 'New style', 'nested')
      expect(document.styles.custom?.at(-1)?.look).toEqual(LEGAL.look)
      expect([styleIdOf(document, 'nested'), styleIdOf(document, 'first')]).toEqual(['new', 'legal'])
   })

   it('leaves a heading out of it, and refuses an empty name, a taken id and one style too many', () => {
      const document = sheet()
      expect(createStyle(document, 'new', 'New style', 'heading').touched).toEqual([])
      expect(createStyle(document, 'new', '  ').document).toBe(document)
      expect(createStyle(document, 'legal', 'Other').document).toBe(document)
      const full = sheet(Array.from({ length: MAX_CUSTOM_STYLES }, (_, index) => ({ id: `s${index}`, name: `Style ${index}`, look: {} })))
      expect(createStyle(full, 'new', 'New style').document).toBe(full)
   })

   it('cuts a long name so its number still fits', () => {
      const long = 'x'.repeat(MAX_STYLE_NAME_LENGTH + 20)
      const document = createStyle(createStyle(sheet([]), 'a', long).document, 'b', long).document
      expect(names(document).map(name => name.length)).toEqual([MAX_STYLE_NAME_LENGTH, MAX_STYLE_NAME_LENGTH])
      expect(names(document)[1].endsWith(' 2')).toBe(true)
   })
})

describe('editing a style', () => {
   it('renames it alone, numbering a taken name and keeping its own', () => {
      const document = sheet()
      expect(names(renameStyle(document, 'legal', ' Small print ').document)).toEqual(['Small print', 'Lead'])
      expect(names(renameStyle(document, 'legal', 'lead').document)).toEqual(['lead 2', 'Lead'])
      expect(names(renameStyle(document, 'legal', 'LEGAL NOTE').document)).toEqual(['LEGAL NOTE', 'Lead'])
      expect(renameStyle(document, 'legal', '').document).toBe(document)
      expect(renameStyle(document, 'legal', 'Legal note').document).toBe(document)
      expect(freeStyleName(document.styles, 'Lead', 'lead')).toBe('Lead')
   })

   it('sets and resets one field, the flow untouched', () => {
      const document = sheet()
      const set = setCustomField(document, 'legal', 'italic', true).document
      expect(set.styles.custom).toEqual([{ ...LEGAL, look: { ...LEGAL.look, italic: true } }, LEAD])
      expect(set.flow).toBe(document.flow)
      expect(setCustomField(set, 'legal', 'italic', undefined).document.styles).toEqual(document.styles)
      expect(setCustomField(document, 'legal', 'sizePt', 8).document).toBe(document)
   })
})

describe('deleting a style', () => {
   it('puts its paragraphs back in Body everywhere, in one result, and leaves the rest', () => {
      const document = sheet()
      expect(customStyleUses(document, 'legal')).toBe(4)
      const { document: next } = deleteStyle(document, 'legal')
      expect(next.styles).toEqual({ base: 'plain', custom: [LEAD] })
      for (const id of ['first', 'nested', 'boxed', 'running']) expect(findNode(next, id)?.node, id).not.toHaveProperty('styleId')
      expect(next.flow[2]).toBe(document.flow[2])
      expect(deleteStyle(next, 'lead').document.styles).toEqual({ base: 'plain' })
      expect(deleteStyle(next, 'legal').document).toBe(next)
   })
})

describe('putting a paragraph in a style', () => {
   it('applies and takes back a style the document holds, on a paragraph alone', () => {
      const document = sheet()
      const applied = applyStyle(document, 'plain', 'lead')
      expect(applied.touched).toEqual(['plain'])
      expect(findNode(applied.document, 'plain')?.node).toMatchObject({ styleId: 'lead', color: '#0e7490' })
      expect(styleIdOf(applyStyle(applied.document, 'plain', null).document, 'plain')).toBeUndefined()
      expect(applyStyle(document, 'plain', 'missing').document).toBe(document)
      expect(applyStyle(document, 'heading', 'lead').document).toBe(document)
   })

   it('goes when the paragraph becomes another block', () => {
      expect(findNode(updateLeaf(sheet(), 'first', { type: 'h2' }).document, 'first')?.node).not.toHaveProperty('styleId')
   })

   it('is read from nodes at any depth', () => {
      expect([...customStyleIdsIn(sheet().flow)]).toEqual(['legal'])
      expect([...customStyleIdsIn([leaf('plain', 'p')])]).toEqual([])
   })
})

describe('styles in a file', () => {
   const raw = (document: TypstDocument): Record<string, unknown> => JSON.parse(JSON.stringify(serializeTypstDocument(document)))
   const withCustom = (custom: unknown) => {
      const payload = raw(sheet())
      payload.styles = { base: 'plain', custom }
      return parseTypstDocument(payload)
   }

   it('come back as they were written', () => {
      const result = parseTypstDocument(raw(sheet()))
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.document.styles).toEqual(sheet().styles)
      expect(result.document.flow).toEqual(sheet().flow)
      expect(result.document.masters).toEqual(sheet().masters)
      expect(result.notices.some(notice => notice.kind === 'paragraphStyleCleared')).toBe(false)
   })

   it.each<[string, unknown, string]>([
      ['no list', {}, ''],
      ['an empty list', [], ''],
      ['too many', Array.from({ length: MAX_CUSTOM_STYLES + 1 }, (_, index) => ({ id: `s${index}`, name: `S${index}`, look: {} })), ''],
      ['a key it does not know', [{ ...LEGAL, theme: 'dark' }], '[0].theme'],
      ['no id', [{ name: 'A', look: {} }], '[0].id'],
      ['an id used twice', [LEGAL, { ...LEAD, id: 'legal' }], '[1].id'],
      ['an empty name', [{ ...LEGAL, name: '' }], '[0].name'],
      ['a name with spaces around it', [{ ...LEGAL, name: ' A' }], '[0].name'],
      ['a name too long', [{ ...LEGAL, name: 'x'.repeat(MAX_STYLE_NAME_LENGTH + 1) }], '[0].name'],
      ['a name used twice', [LEGAL, { ...LEAD, name: 'LÉGAL NOTE' }], '[1].name'],
      ['no look', [{ id: 'a', name: 'A' }], '[0].look'],
      ['a heading\'s field', [{ ...LEGAL, look: { sideBar: true } }], '[0].look.sideBar'],
      ['a font it does not have', [{ ...LEGAL, look: { font: '"); #read("x' } }], '[0].look.font'],
      ['a size out of range', [{ ...LEGAL, look: { sizePt: -1 } }], '[0].look.sizePt'],
      ['a color that is none', [{ ...LEGAL, look: { color: 'red' } }], '[0].look.color'],
   ])('are refused with %s', (_reason, custom, path) => {
      expect(withCustom(custom)).toMatchObject({ status: 'malformed', path: `typst.styles.custom${path}` })
   })

   it('are refused on any block but a paragraph', () => {
      const payload = raw(sheet())
      ;(payload.flow as Record<string, unknown>[])[2].styleId = 'legal'
      expect(parseTypstDocument(payload)).toMatchObject({ status: 'malformed', path: 'typst.flow[2].styleId' })
   })

   it('leave a paragraph naming a missing one in Body, with a notice', () => {
      const result = parseTypstDocument(raw(sheet([LEAD])))
      if (result.status !== 'ok') throw new Error(result.status)
      expect(customStyleUses(result.document, 'legal')).toBe(0)
      expect(result.notices.filter(notice => notice.kind === 'paragraphStyleCleared')).toHaveLength(4)
      expect(result.notices).toContainEqual({ kind: 'paragraphStyleCleared', nodeId: 'nested', styleId: 'legal' })
   })
})
