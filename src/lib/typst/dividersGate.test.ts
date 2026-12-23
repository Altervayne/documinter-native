import { describe, expect, it } from 'vitest'

import { emitTypstDocument, previewEmitOptions, typstDocumentSource, type TypstEnvelope } from './emitDocument'
import { flowDocument, leaf } from './emitTestDocuments'
import { newCatalogNode } from './catalogInsertion'
import { updateLeaf } from './model/operations'
import { parseTypstDocument } from './model/parse'
import { serializeTypstDocument } from './model/serialize'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { blockPanelSections } from './blockPanelSections'
import { resolvedDivider, storedDivider } from './styles/divider'
import { translations } from '../i18n'
import type { BlockNode, DividerLook, TypstDocument } from './model/types'

// The dividers pass test, first half: one document per form, width and alignment, written as a Single .typ into a
// checked-in folder the native suite (typst_dividers_tests.rs) compiles and reads the shapes of. Run with
// UPDATE_PRESS_GATE=1 to write the folder again after a deliberate change.

const envelope: TypstEnvelope = { title: 'Divider', docTheme: 'light', docAccent: '#b3261e' }

const CASES: Record<string, Partial<BlockNode>> = {
   'untouched':  {},
   'new':        { divider: { color: '#9ca3af' } },
   'line':       { divider: { weightPt: 1, color: 'accent' }, blockWidth: 30 },
   'dashed':     { divider: { weightPt: 0.8, color: '#6b7280', dash: 'dashed' } },
   'dotted':     { divider: { weightPt: 1.6, color: '#6b7280', dash: 'dotted' } },
   'double':     { divider: { form: 'double', weightPt: 0.6, color: '#374151' } },
   'dots':       { divider: { form: 'ornament', color: 'accent' } },
   'diamond':    { divider: { form: 'ornament', ornament: 'diamond', weightPt: 0.8, color: 'accent' }, blockWidth: 60 },
   'stars':      { divider: { form: 'ornament', ornament: 'stars', color: 'accent' } },
   'line-left':  { divider: { color: '#9ca3af' }, blockWidth: 30, align: 'left' },
   'line-right': { divider: { color: '#9ca3af' }, blockWidth: 30, align: 'right' },
   'dots-left':  { divider: { form: 'ornament', color: 'accent' }, align: 'left' },
   'dots-right': { divider: { form: 'ornament', color: 'accent' }, blockWidth: 30, align: 'right' },
}

function divider(fields: Partial<BlockNode>): TypstDocument {
   return flowDocument([leaf('rule', 'hr', fields)])
}

function mainOf(fields: Partial<BlockNode>): string {
   return emitTypstDocument(divider(fields), envelope, previewEmitOptions(() => null)).main
}

function ruleOf(document: TypstDocument): BlockNode {
   return document.flow[0] as BlockNode
}

function parsed(node: object): boolean {
   const payload = serializeTypstDocument(divider({}))
   return parseTypstDocument({ ...payload, flow: [{ kind: 'block', id: 'rule', ...node }] }).status === 'ok'
}

describe('the dividers golden folder', () => {
   it('is the checked-in folder', () => {
      const encoder = new TextEncoder()
      const files = Object.entries(CASES).map(([name, fields]): [string, Uint8Array] => [`${name}.typ`, encoder.encode(typstDocumentSource(divider(fields), envelope))])
      expectGolden(new URL('dividers/', GATE_FOLDER), new Map(files))
   })
})

describe('a divider in the source', () => {
   it('writes a divider with no look of its own as a thin rule in the border color', () => {
      expect(mainOf({})).toContain('#line(length: 100%, stroke: 0.5pt + rgb("#e5e7eb"))')
      expect(mainOf({})).not.toContain('#align(')
   })

   it('centers a divider with a look of its own unless it says otherwise', () => {
      expect(mainOf(CASES.new)).toContain('#align(center)[#line(length: 100%, stroke: 0.5pt + rgb("#9ca3af"))]')
      expect(mainOf(CASES['line-right'])).toContain('#align(right)[')
   })

   it('draws the ornaments as shapes, with no text', () => {
      expect(mainOf(CASES.dots)).toContain('circle(radius: 1.7pt, fill: accent)')
      expect(mainOf(CASES.stars)).toContain('polygon(fill: accent, ')
      expect(mainOf(CASES.diamond)).toContain('line(length: 50% - 8.4pt, stroke: 0.8pt + accent)')
   })

   it('keeps the border color where only another field is set', () => {
      expect(mainOf({ divider: { weightPt: 2 } })).toContain('stroke: 2pt + rgb("#e5e7eb")')
   })
})

describe('a divider in the model', () => {
   it('arrives from the catalog in the new color', () => {
      expect(newCatalogNode('divider', translations.en, () => 'rule')).toMatchObject({ type: 'hr', divider: { color: '#9ca3af' } })
   })

   it('round trips every case', () => {
      for (const fields of Object.values(CASES)) {
         const result = parseTypstDocument(serializeTypstDocument(divider(fields)))
         expect(result.status === 'ok' && ruleOf(result.document).divider).toEqual(fields.divider)
      }
   })

   it('writes its fields in one order and leaves the default weight out', () => {
      const stored = serializeTypstDocument(divider({ divider: { ornament: 'stars', color: 'accent', weightPt: 0.5, form: 'ornament' } }))
      expect(JSON.stringify((stored.flow[0] as BlockNode).divider)).toBe('{"form":"ornament","color":"accent","ornament":"stars"}')
      expect(serializeTypstDocument(divider({ divider: { weightPt: 0.5 } })).flow[0]).not.toHaveProperty('divider')
      expect(storedDivider({ form: 'line', dash: 'solid', ornament: 'dots' })).toBeUndefined()
   })

   it('refuses a look out of bounds, unknown or on another block', () => {
      expect(parsed({ type: 'hr', divider: { color: '#112233' } })).toBe(true)
      const refused: object[] = [
         {}, { form: 'line' }, { dash: 'solid' }, { ornament: 'dots' }, { weightPt: 0 }, { weightPt: 21 }, { color: 'red' }, { width: 3 },
      ]
      for (const look of refused) expect(parsed({ type: 'hr', divider: look }), JSON.stringify(look)).toBe(false)
      expect(parsed({ type: 'p', divider: { color: '#112233' } })).toBe(false)
   })

   it('is dropped when the block changes type', () => {
      const result = updateLeaf(divider(CASES.dashed), 'rule', { type: 'p' })
      expect(result.document.flow[0]).not.toHaveProperty('divider')
   })

   it('shows the new color as the default and marks its section only off the defaults', () => {
      expect(resolvedDivider({ color: '#9ca3af' }).color.source).toBe('default')
      expect(resolvedDivider(undefined).color).toEqual({ value: '#e5e7eb', source: 'default' })
      const changed = (look: DividerLook): boolean | undefined => blockPanelSections(divider({ divider: look }), 'rule', { isFilled: false, hasFields: false, mode: 'content' })
         .find(section => section.id === 'divider')?.changed
      expect(changed({ color: '#9ca3af' })).toBe(false)
      expect(changed({ form: 'double' })).toBe(true)
   })
})
