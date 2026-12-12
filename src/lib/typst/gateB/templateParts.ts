/*
 * The pieces the two Gate B templates (the letter and the CV) share: the density level a template names, the
 * envelope their documents are emitted with, and the small builders for a chip, a paragraph and a page item.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../../inline'
import { typstPageWords } from '../pageWords'

// -- Type Imports --
import type { InlineContent, InlineRun } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { BlockNode, DataField, Length, PlacedNode } from '../model/types'
import type { TypstTemplate } from '../templateLibrary/typstTemplate'

/** The density level both templates name: the level their document had when it was saved. */
export const GATE_B_TEMPLATE_LEVEL = 'focused'

/** The accent both templates carry. */
export const GATE_B_ACCENT = '#2dcea8'

// Fixed, so the same templates write the same files twice.
export const GATE_B_CREATED_AT = 1762646400000

/** The middle dot between two items of a line. */
export const MIDDLE_DOT = String.fromCharCode(0xb7)

/** The data fields a Gate B sample fills, one string each. */
export function stringFields(keys: readonly string[]): DataField[] {
   return keys.map(key => ({ key, type: 'string' }))
}

export function frenchEnvelope(title: string): TypstEnvelope {
   return { title, docTheme: 'light', docAccent: GATE_B_ACCENT, pageWords: typstPageWords('fr', 'fr') }
}

export function chip(path: string, marks: Omit<InlineRun, 'text' | 'field'> = {}): InlineRun {
   return { ...marks, text: FIELD_CHIP_TEXT, field: path }
}

export function millimeters(value: number): Length {
   return { unit: 'mm', value }
}

export function paragraph(id: string, richText: InlineContent, fields: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...fields }
}

/** A page item at (x, y) mm from the page's top left, holding one block. */
export function pageItem(id: string, x: number, y: number, width: number, body: BlockNode, fields: Partial<PlacedNode> = {}): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', dx: millimeters(x), dy: millimeters(y), width: millimeters(width), body: [body], ...fields }
}

/** The space after a block, in em at `sizePt`, from the millimetres a page is laid out in. */
export function spaceAfter(millimetersBelow: number, sizePt: number): number {
   return Math.round((millimetersBelow / (sizePt * 0.35278)) * 10) / 10
}

/** A template as the Binder stores it: a fixed identity and date, no thumbnail, the level the template names. */
export function gateBTemplate(id: string, name: string, typst: TypstTemplate['typst']): TypstTemplate {
   return {
      kind: 'typst', id, name, createdAt: GATE_B_CREATED_AT, updatedAt: GATE_B_CREATED_AT,
      startsWith: 'pageTemplateAndText', docTheme: 'light', docAccent: GATE_B_ACCENT, typst: { ...typst, density: GATE_B_TEMPLATE_LEVEL },
   }
}
