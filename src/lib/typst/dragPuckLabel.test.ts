import { describe, it, expect } from 'vitest'

import { translations } from '../i18n'
import { cardPuckLabel, nodePuckLabel, puckPreview } from './dragPuckLabel'
import type { FlowNode } from './model/types'

const en = translations.en
const fr = translations.fr

function paragraph(text: string): FlowNode {
   return { kind: 'block', id: 'p', type: 'p', richText: text === '' ? [] : [{ text }] }
}

function table(columns: number): FlowNode {
   return { kind: 'block', id: 'table', type: 'table', richHeaders: Array.from({ length: columns }, () => [{ text: 'Head' }]), richRows: [] }
}

describe('the drag puck preview', () => {
   it('keeps a short text whole, whitespace folded', () => {
      expect(puckPreview('  Two\n\n lines. ')).toBe('Two lines.')
   })

   it('cuts a long text back to its last space and marks the cut', () => {
      expect(puckPreview('The reserve for major works is funded at forty percent.')).toBe('The reserve for major works...')
   })

   it('drops the punctuation the cut leaves at the end', () => {
      expect(puckPreview('Revenue rose, costs fell; margins widened a lot')).toBe('Revenue rose, costs fell...')
   })

   it('keeps the full length when the last space would leave less than 16 characters', () => {
      expect(puckPreview('Tiny word verylongwordthatgoeson and on')).toBe('Tiny word verylongwordthatgo...')
      expect(puckPreview('Supercalifragilisticexpialidocious')).toBe('Supercalifragilisticexpialid...')
   })
})

describe('the drag puck label', () => {
   it('names a text block by its kind and the start of its text, in both languages', () => {
      const label = nodePuckLabel(paragraph('The reserve for major works is funded at forty percent.'), en)
      expect(label).toEqual({ kind: 'paragraph', kindText: 'Paragraph', detail: '- The reserve for major works...', text: 'Paragraph - The reserve for major works...' })
      expect(nodePuckLabel(paragraph('Bonjour.'), fr).text).toBe('Paragraphe - Bonjour.')
   })

   it('says an empty block is empty', () => {
      expect(nodePuckLabel(paragraph(''), en).text).toBe('Paragraph - empty')
      expect(nodePuckLabel(paragraph('   '), fr).text).toBe('Paragraphe - vide')
   })

   it('counts the columns of a table and of a grid row', () => {
      expect(nodePuckLabel(table(5), en).text).toBe('Table - 5 columns')
      expect(nodePuckLabel(table(5), fr).text).toBe('Tableau - 5 colonnes')
      expect(nodePuckLabel(table(1), en).text).toBe('Table - 1 column')
      expect(nodePuckLabel(table(1), fr).text).toBe('Tableau - 1 colonne')
      expect(nodePuckLabel(table(0), en).text).toBe('Table - empty')
      const grid: FlowNode = { kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], cells: [] }
      expect(nodePuckLabel(grid, en).text).toBe('Grid row - 2 columns')
      expect(nodePuckLabel(grid, fr).text).toBe('Rangée de grille - 2 colonnes')
   })

   it('names an image by its alt text, else its caption, else its kind alone', () => {
      const image: FlowNode = { kind: 'block', id: 'image', type: 'image', alt: 'Harbour at dawn', caption: 'Figure 1' }
      expect(nodePuckLabel(image, en).text).toBe('Image - Harbour at dawn')
      expect(nodePuckLabel({ ...image, alt: '' }, en).text).toBe('Image - Figure 1')
      const bare = nodePuckLabel({ ...image, alt: undefined, caption: undefined }, en)
      expect(bare).toMatchObject({ text: 'Image', detail: '' })
   })

   it('names a page break, a divider and a catalog card by their kind alone', () => {
      expect(nodePuckLabel({ kind: 'break', id: 'break', break: 'page' }, en)).toMatchObject({ kind: 'page-break', text: 'Page break', detail: '' })
      expect(nodePuckLabel({ kind: 'break', id: 'break', break: 'page' }, fr).text).toBe('Saut de page')
      expect(nodePuckLabel({ kind: 'block', id: 'rule', type: 'hr' }, fr).text).toBe('Séparateur')
      expect(cardPuckLabel('paragraph', en)).toEqual({ kind: 'paragraph', kindText: 'Paragraph', detail: '', text: 'Paragraph' })
      expect(cardPuckLabel('grid-row', fr).text).toBe('Rangée de grille')
   })
})
