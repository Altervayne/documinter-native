/*
 * The paragraph styles pass test document: one custom style per field, one setting them all, one setting none, and
 * names that come to the same function or hold no Latin letter. Each style is printed bare, inside every layout a block
 * can put around it, and between two paragraphs in Body, so its space shows. A header prints in a style too. Test
 * support only.
 */

// -- Utils Imports --
import { flowDocument, leaf, testMaster } from '../emitTestDocuments'

// -- Type Imports --
import type { FlowNode, LeafBlock, TextLook, TypstDocument, TypstStyles } from '../model/types'

const LOOKS: [string, TextLook][] = [
   ['Mono', { font: 'mono' }],
   ['Large', { sizePt: 17 }],
   ['Small', { sizePt: 7.5 }],
   ['Bold', { weight: 'bold' }],
   ['Medium serif', { font: 'serif', weight: 'medium' }],
   ['Slanted', { italic: true }],
   ['Red', { color: '#b91c1c' }],
   ['Accented', { color: 'accent' }],
   ['Raised', { spaceAbovePt: 22 }],
   ['Tight', { spaceAbovePt: 2, spaceBelowPt: 3.5 }],
   ['L\u00e9gende longue', { font: 'serif', sizePt: 9, weight: 'bold', italic: true, color: '#1e3a8a', spaceAbovePt: 18, spaceBelowPt: 26 }],
   ['Nothing', {}],
   ['Small print', { sizePt: 8 }],
   ['Small-print', { sizePt: 12 }],
   ['\u6ce8\u91c8', { color: '#14532d' }],
   ['\u5f15\u7528', { color: '#7f1d1d' }],
]

/** What Body and the accent set, by case. */
export const PARAGRAPH_STYLE_CASES: Record<string, TypstStyles> = {
   plain:    { base: 'plain', accent: '#1f5f4f' },
   documint: { base: 'documint', accent: '#8a1c5b', text: { font: 'serif', sizePt: 10, color: '#22303c', paragraphSpacingPt: 7, lineSpacing: 1.3, justify: true } },
}

const PLACINGS: [string, Partial<LeafBlock>][] = [
   ['bare', {}],
   ['kept', { keepWithNext: true, keepTogether: true }],
   ['narrow', { blockWidth: 60 }],
   ['centered', { align: 'center' }],
   ['own', { spaceAbovePt: 5, color: '#0e7490' }],
]

/** The styled paragraphs in order, each between its Body neighbours. `text` stands in for their words. */
export function buildParagraphStylesDocument(caseName: string, text: ((mark: string) => string) = mark => mark): TypstDocument {
   const custom = LOOKS.map(([name, look], index) => ({ id: `style-id-${index}`, name, look }))
   const flow = custom.flatMap((style, styleIndex) => PLACINGS.flatMap(([placing, fields], index): FlowNode[] => {
      const mark = `Mark${styleIndex}${placing}.`
      const words = text(mark)
      return [
         leaf(`styled-${styleIndex}-${placing}`, 'p', { styleId: style.id, richText: words === '' ? [] : [{ text: words }], ...fields }),
         leaf(`after-${styleIndex}-${placing}`, 'p', { richText: [{ text: `After${styleIndex}x${index}.` }] }),
      ]
   }))
   return flowDocument([leaf('first', 'p', { richText: [{ text: 'First.' }] }), ...flow], {
      styles:  { ...PARAGRAPH_STYLE_CASES[caseName], custom },
      masters: [testMaster({ paper: { width: 210, height: 1600 }, header: [leaf('running', 'p', { styleId: 'style-id-6', richText: [{ text: 'Running.' }] })] })],
   })
}
