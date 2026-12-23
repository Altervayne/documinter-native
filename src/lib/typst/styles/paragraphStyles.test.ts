import { describe, expect, it } from 'vitest'

import { resolveColors } from '../documintStyle'
import { emitTypstDocument, previewEmitOptions, typstDocumentSource } from '../emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE, testMaster } from '../emitTestDocuments'
import { TEXT_LOOK_FIELDS } from '../model/styleFields'
import { deleteStyle, renameStyle, setCustomField } from '../model/styleOperations'
import { bundleFiles } from '../sourceWriter'
import { paragraphStyleNames, paragraphStyleSource } from './paragraphStyles'
import { customCardId, resolvedBlock } from './resolve'
import type { BlockNode, CustomStyle, FlowNode, TypstDocument, TypstStyles } from '../model/types'

const style = (id: string, name: string, look: CustomStyle['look'] = {}): CustomStyle => ({ id, name, look })
const styles = (...custom: CustomStyle[]): TypstStyles => ({ base: 'plain', custom })
const text = (id: string, extra: Partial<BlockNode> = {}) => leaf(id, 'p', { richText: [{ text: `Text of ${id}.` }], ...extra })
const exported = (document: TypstDocument): string => typstDocumentSource(document, TEST_ENVELOPE)
const preview = (document: TypstDocument, cache = true) => emitTypstDocument(document, TEST_ENVELOPE, { ...previewEmitOptions(() => null), cache })

describe('what a paragraph in a style of its own inherits', () => {
   const document: TypstDocument = {
      ...flowDocument([]),
      styles: { base: 'plain', text: { sizePt: 10, color: '#22303c', paragraphSpacingPt: 7 }, custom: [style('note', 'Note', { color: '#1e3a8a', spaceAbovePt: 18 })] },
   }

   it('is its style\'s value where that sets one, Body\'s where it does not, named by the paragraph\'s own style', () => {
      const block = resolvedBlock(document, 'p', { styleId: 'note' })
      expect(block.styleId).toBe(customCardId('note'))
      expect(block.color).toEqual({ value: '#1e3a8a', source: 'default' })
      expect(block.spaceAbovePt).toEqual({ value: 18, source: 'default' })
      expect(block.spaceBelowPt).toEqual({ value: 7, source: 'default' })
   })

   it('gives way to what the paragraph sets itself, and to Body for a style the document lacks', () => {
      expect(resolvedBlock(document, 'p', { styleId: 'note', color: '#0e7490' }).color).toEqual({ value: '#0e7490', source: 'set' })
      expect(resolvedBlock(document, 'p', { styleId: 'gone' })).toEqual(resolvedBlock(document, 'p', {}))
   })
})

describe('the function of a style', () => {
   it('is named after it, numbered on a collision and against a rule\'s condition', () => {
      const names = paragraphStyleNames(styles(style('a', 'Légende'), style('b', 'legende!'), style('c', '注释'), style('d', '引用'), style('e', '2')), ['style-2'])
      expect([...names]).toEqual([['a', 'style-legende'], ['b', 'style-legende-2'], ['c', 'style-text'], ['d', 'style-text-2'], ['e', 'style-2-2']])
   })

   it('writes nothing for an empty look and something for each field', () => {
      const source = (look: CustomStyle['look']): string => paragraphStyleSource(styles(style('a', 'Note', look)), 'a', resolveColors('light'))
      const values: Required<CustomStyle['look']> = { font: 'serif', sizePt: 9, weight: 'bold', italic: true, color: '#1e3a8a', spaceAbovePt: 3, spaceBelowPt: 4 }
      expect(source({})).toBe('#let style-note(body) = body')
      for (const field of TEXT_LOOK_FIELDS) expect(source({ [field]: values[field] }), field).not.toBe(source({}))
      expect(source(values)).toBe('#let style-note(body) = block(above: 3pt, below: 4pt, text(font: "Libertinus Serif", size: 9pt, weight: 700, fill: rgb("#1e3a8a"), style: "italic", body))')
   })
})

describe('a document\'s source', () => {
   const custom = [style('note', 'Note', { sizePt: 9, spaceAbovePt: 18 }), style('spare', 'Spare', { italic: true })]
   const plain = flowDocument([text('one'), text('two')], { styles: { base: 'plain' } })
   const noted = flowDocument([text('one', { styleId: 'note' }), text('two')], { styles: styles(...custom) })

   it('is the same bytes with styles nobody uses', () => {
      const unused = { ...plain, styles: styles(...custom) }
      expect(exported(unused)).toBe(exported(plain))
      expect(preview(unused).main).toBe(preview(plain).main)
   })

   it('defines the styles in use alone and calls them on their paragraphs', () => {
      const source = exported(noted)
      expect(source.match(/#let style-[\w-]+/g)).toEqual(['#let style-note'])
      expect(source).toContain('#style-note[Text of one.]')
      expect(source).not.toContain('[Text of two.]')
   })

   it('keeps the space of the style on the wrapper a layout setting adds, under the paragraph\'s own', () => {
      const wrapped = (extra: Partial<BlockNode>): string => exported(flowDocument([text('one', { styleId: 'note', ...extra })], { styles: styles(...custom) }))
      expect(wrapped({ keepTogether: true })).toMatch(/#block\([^\n]*above: 18pt[^\n]*\)\[#style-note\[Text of one\.\]\]/)
      expect(wrapped({ spaceAbovePt: 2 })).toMatch(/#block\([^\n]*above: 2pt[^\n]*\)\[#style-note\[/)
      expect(wrapped({ color: '#0e7490' })).toContain('#style-note[#text(fill: rgb("#0e7490"))[Text of one.]]')
   })

   it('calls the style around an empty line too, its blank twin included', () => {
      const empty = flowDocument([leaf('one', 'p', { styleId: 'note' })], { styles: styles(...custom) })
      const { main } = preview(empty)
      expect(main).toMatch(/#style-note\[#place\([^\n]*#hide\[[^\n]*\]\]/)
      expect(main).not.toMatch(/^#hide\[/m)
   })

   it('imports the definitions into a page template\'s own file', () => {
      const header: FlowNode[] = [text('running', { styleId: 'note' })]
      const bundle = preview(flowDocument([text('one')], { styles: styles(...custom), masters: [testMaster({ header })] }))
      const file = bundle.sideFiles.find(entry => entry.text.includes('#style-note['))
      expect(file?.path).toContain('header')
      expect(file?.text).toContain('#import "/template.typ": *')
   })

   it('follows an edit, a rename and a delete of the style through the emit cache', () => {
      preview(noted)
      for (const next of [
         setCustomField(noted, 'note', 'spaceAbovePt', 30).document,
         setCustomField(noted, 'note', 'sizePt', 12).document,
         renameStyle(noted, 'note', 'Aside').document,
         deleteStyle(noted, 'note').document,
      ]) {
         expect(preview(next)).toStrictEqual(preview(next, false))
         expect(bundleFiles(preview(next))).not.toEqual(bundleFiles(preview(noted)))
      }
      expect(exported(deleteStyle(noted, 'note').document)).toBe(exported(plain))
   })
})
