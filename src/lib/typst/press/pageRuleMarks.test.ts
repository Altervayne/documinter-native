import { describe, it, expect } from 'vitest'
import { rangeAtomTable, splitAtomBoxes } from '../atomBoxes'
import { emitTypstDocument, projectEmitOptions } from '../emitDocument'
import { TEST_ENVELOPE } from '../emitTestDocuments'
import { allOf, buildPressFixture, compare, shownWhenPresent, styleRule } from '../model/fixtures'
import { writeRule } from '../rules/ruleSubject'
import { hiddenMarkersOnPage, ruledRowsOnPage } from './pageRuleMarks'
import type { AtomBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { TypstDocument } from '../model/types'

function withRange(document: TypstDocument): TypstDocument {
   return writeRule(document, { kind: 'span', span: { nodeId: 'bill-to', field: { kind: 'richText' }, start: 0, end: 6 } }, { kind: 'visibility' },
      { mode: 'hideWhen', condition: allOf(compare('payment', 'present')) }).result.document
}

function region(id: string, y: number, height = 20): ClickRegion {
   return { id, page: 0, x: 50, y, width: 400, height } as ClickRegion
}

describe('the rule chrome of a page', () => {
   it('sends the source text of a ruled range as atom rows, and reads its boxes back apart', () => {
      const document = withRange(buildPressFixture())
      const bundle = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null))
      const rows = rangeAtomTable(bundle.sourceMap, document)
      expect(rows.length).toBeGreaterThan(0)
      const text = rows.map(row => (row.file === '/main.typ' ? bundle.main : bundle.sideFiles.find(file => file.path === row.file)?.text ?? '').slice(row.start, row.end)).join('')
      expect(text).toBe('Client')
      const split = splitAtomBoxes([{ ...region(rows[0].id, 100), id: rows[0].id }, region('bill-to', 90)])
      expect(split.rangeBoxes).toEqual([{ nodeId: 'bill-to', range: 'range-1', page: 0, x: 50, y: 100, width: 400, height: 20 }])
      expect(split.clickMap.map(entry => entry.id)).toEqual(['bill-to'])
   })

   it('places a ruled row by the first line printing a value on the page', () => {
      const document = writeRule(buildPressFixture(), { kind: 'target', target: { kind: 'rows', nodeId: 'items-table', row: 0 } }, { kind: 'newStyle' },
         styleRule(compare('items[].amount', 'greater', 10), { bold: true })).result.document
      const box = (row: number, y: number): AtomBox => ({ nodeId: 'items-table', field: { kind: 'cell', row, column: 2, header: false }, offset: 0, page: 0, x: 300, y, width: 40, height: 10 })
      expect(ruledRowsOnPage(document, 'items-table', [box(0, 220), box(0, 200), box(1, 260)], 0).map(row => row.y)).toEqual([205])
      expect(ruledRowsOnPage(document, 'items-table', [box(1, 260)], 0)).toEqual([])
   })

   it('marks a hidden node above the next node of its list, else below the one before', () => {
      const document = buildPressFixture()
      const flowWithHidden = { ...document, flow: document.flow.map(node => (node.id === 'bill-to' ? { ...node, rules: shownWhenPresent('refund') } : node)) }
      const clickMap = [region('title', 40), region('items-table', 120, 60), region('paid', 200)]
      expect(hiddenMarkersOnPage(flowWithHidden, new Set(['bill-to']), clickMap, 0)).toEqual([{ nodeId: 'bill-to', x: 50, y: 117, width: 400 }])
      expect(hiddenMarkersOnPage(flowWithHidden, new Set(['paid']), clickMap.slice(0, 2), 0)).toEqual([{ nodeId: 'paid', x: 50, y: 183, width: 400 }])
   })
})
