import { describe, expect, it } from 'vitest'

import { setCellFill } from './cellFill'
import { flowDocument, leaf } from '../emitTestDocuments'
import { findCell } from './nodeIndex'
import { clearPropertyBinding, setPropertyBinding } from './propertyBindings'
import { withNewValueField } from './pressFieldSeeding'
import { pressOf } from './pressLayer'
import type { DataField, DataSample, GridNode, TypstDocument } from './types'

// A grid cell's fill, and the field made for a bound property.

const FIELDS: DataField[] = [
   { key: 'papers', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'color', type: 'color' }] },
   { key: 'sheet', type: 'object', fields: [{ key: 'accent', type: 'color' }] },
]
const SAMPLES: DataSample[] = [{ id: 's', name: 'Sample', json: '{"papers":[{"name":"A","color":"#ffd8a8"}],"sheet":{"accent":"#1c71d8"}}' }]
const OPTIONS = { today: '2026-10-15', firstSample: { id: 'first', name: 'Sample' }, language: 'en' }

function gridDocument(): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'row', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
      cells: [{ id: 'left', body: [leaf('text', 'p')] }, { id: 'right', fill: '#fafafa', body: [] }],
      repeat: { array: 'papers' },
   }
   return { ...flowDocument([grid]), press: { fields: FIELDS, samples: SAMPLES, activeSample: 's' } }
}

function fillOf(document: TypstDocument, cellId: string): string | undefined {
   return findCell(document, cellId)?.cell.fill
}

describe('setCellFill', () => {
   it('sets a #rrggbb fill and takes it off, each one change', () => {
      const set = setCellFill(gridDocument(), 'left', '#ffd8a8')
      expect(set.touched).toEqual(['row'])
      expect(fillOf(set.document, 'left')).toBe('#ffd8a8')
      const cleared = setCellFill(set.document, 'left', null)
      expect(cleared.touched).toEqual(['row'])
      expect('fill' in (findCell(cleared.document, 'left')?.cell ?? {})).toBe(false)
   })

   it('changes nothing for the value a cell has, a missing cell or a value that is no stored color', () => {
      const document = gridDocument()
      expect(setCellFill(document, 'right', '#fafafa').touched).toEqual([])
      expect(setCellFill(document, 'left', null).touched).toEqual([])
      expect(setCellFill(document, 'missing', '#ffd8a8').touched).toEqual([])
      for (const bad of ['red', 'ffd8a8', '#fff', '#ffd8a8ff', '']) expect(setCellFill(document, 'left', bad).touched, bad).toEqual([])
   })

   it('leaves the fill a cell reads from the data alone, and the data alone the fill beside it', () => {
      const bound = setPropertyBinding(gridDocument(), { nodeId: 'row', cellId: 'right', property: 'fill' }, 'papers[].color')
      expect(bound.touched).toEqual(['row'])
      expect(fillOf(bound.document, 'right')).toBe('#fafafa')
      const changed = setCellFill(bound.document, 'right', '#112233')
      expect(findCell(changed.document, 'right')?.cell.from).toEqual({ fill: 'papers[].color' })
      const cleared = clearPropertyBinding(changed.document, { nodeId: 'row', cellId: 'right', property: 'fill' })
      expect(fillOf(cleared.document, 'right')).toBe('#112233')
   })
})

describe('withNewValueField', () => {
   it('makes a Color field in the item a repeat reads, seeded in every sample, and runs the step on its path', () => {
      const made = withNewValueField(gridDocument(), 'papers', 'color', OPTIONS, (next, path) => setPropertyBinding(next, { nodeId: 'row', cellId: 'left', property: 'fill' }, path))
      expect(made.touched).toEqual(['row'])
      expect(pressOf(made.document).fields[0].fields?.map(field => field.key)).toEqual(['name', 'color', 'color_2'])
      expect(findCell(made.document, 'left')?.cell.from).toEqual({ fill: 'papers[].color_2' })
      expect(pressOf(made.document).samples[0].json).toContain('"color_2"')
   })

   it('makes an Image field at the root outside every repeat, named after its type', () => {
      const made = withNewValueField(gridDocument(), null, 'image', OPTIONS, (next, path) => ({ document: { ...next, preamble: path }, touched: [path] }))
      expect(pressOf(made.document).fields.map(field => field.key)).toEqual(['papers', 'sheet', 'image'])
      expect(made.touched).toEqual(['image'])
   })

   it('changes nothing when the step it runs is refused', () => {
      const document = gridDocument()
      // An Image field cannot give a fill.
      const refused = withNewValueField(document, null, 'image', OPTIONS, (next, path) => setPropertyBinding(next, { nodeId: 'row', cellId: 'left', property: 'fill' }, path))
      expect(refused.touched).toEqual([])
      expect(refused.document).toBe(document)
   })
})
