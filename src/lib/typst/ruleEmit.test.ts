import { describe, it, expect } from 'vitest'

import { FIELD_CHIP_TEXT } from '../inline'
import { emitTypstDocument, projectEmitOptions } from './emitDocument'
import { buildPressFixture, compare, shownWhenPresent, styleRule, visibility } from './model/fixtures'
import { stateAfterSyntax, markerPositionState } from './markupEscape'
import { PRESS_FILE } from './pressEmit'
import { ruleEmitter, typstNumberLiteral } from './ruleEmit'
import { documentRuleSites } from './model/ruleSites'
import { TEST_ENVELOPE } from './emitTestDocuments'
import type { QuarantinedNode } from './emitBlock'
import type { BlockNode, DataField, FlowNode, TypstDocument } from './model/types'

function withFlow(document: TypstDocument, ...flow: FlowNode[]): TypstDocument {
   return { ...document, flow }
}

function bundle(document: TypstDocument, quarantine?: ReadonlyMap<string, QuarantinedNode>) {
   const written = emitTypstDocument(document, TEST_ENVELOPE, projectEmitOptions(() => null, quarantine))
   return { main: written.main, press: written.sideFiles.find(file => file.path === PRESS_FILE)?.text ?? '' }
}

const chip = (path: string) => ({ text: FIELD_CHIP_TEXT, field: path })

function paragraph(id: string, richText: BlockNode['richText'], extra: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...extra }
}

const RED = '#b3261e'

// ##############
// # CONDITIONS #
// ##############

describe('named conditions', () => {
   it('takes the developer name, slugged, never a keyword or a name the source uses, and numbers the others', () => {
      const document = withFlow(buildPressFixture(),
         paragraph('a', [{ text: 'A' }], { rules: visibility('showWhen', compare('total', 'greater', 10), 'Grand total!') }),
         paragraph('b', [{ text: 'B' }], { rules: visibility('showWhen', compare('total', 'greater', 20), 'table') }),
         paragraph('c', [{ text: 'C' }], { rules: visibility('showWhen', compare('total', 'greater', 30), 'r\u{e9}duction') }),
         paragraph('d', [{ text: 'D' }], { rules: visibility('showWhen', compare('total', 'greater', 40), 'grand-total') }),
         paragraph('e', [{ text: 'E' }], { rules: visibility('showWhen', compare('total', 'greater', 50), '2nd') }),
         paragraph('f', [{ text: 'F' }], { rules: visibility('showWhen', compare('total', 'greater', 60)) }),
         paragraph('g', [{ text: 'G' }], { rules: visibility('showWhen', compare('total', 'greater', 10), 'Grand total!') }),
         paragraph('h', [{ text: 'H' }], { rules: visibility('showWhen', compare('total', 'greater', 60)) }),
      )
      const { main, press } = bundle(document)
      expect(press).toContain([
         '#let grand-total = above(number-at("total"), 10)',
         '#let table-rule = above(number-at("total"), 20)',
         '#let reduction = above(number-at("total"), 30)',
         '#let grand-total-2 = above(number-at("total"), 40)',
         '#let rule-2nd = above(number-at("total"), 50)',
         '#let rule-1 = above(number-at("total"), 60)',
      ].join('\n'))
      expect(main).toContain('#if grand-total [A]\n\n#if table-rule [B]')
      expect(main).toContain('#if rule-1 [F]\n\n#if grand-total [G]\n\n#if rule-1 [H]')
   })

   it('writes numbers as the literal of the same value, never a decimal', () => {
      expect(typstNumberLiteral(1000)).toBe('1000')
      expect(typstNumberLiteral(-0.5)).toBe('-0.5')
      expect(typstNumberLiteral(1e-7)).toBe('1e-7')
      expect(typstNumberLiteral(1e21)).toBe('1e21')
      expect(typstNumberLiteral(1e15)).toBe('1000000000000000')
      expect(typstNumberLiteral(2 ** 60)).toBe('1152921504606847000.0')
   })

   it('compiles every operator by the type of its field, with a one-item set closed by its comma', () => {
      const fields: DataField[] = [
         { key: 'status', type: 'string' }, { key: 'total', type: 'number' }, { key: 'due', type: 'date' },
         { key: 'paid', type: 'boolean' }, { key: 'days', type: 'array', itemType: 'date' }, { key: 'tags', type: 'array', itemType: 'string' },
         { key: 'other', type: 'string' },
      ]
      const expression = (comparison: ReturnType<typeof compare>): string => {
         const rules = { visibility: visibility('showWhen', comparison).visibility! }
         return ruleEmitter(fields, [{ target: { kind: 'node', nodeId: 'x' }, rules, scope: { array: null, numbered: true }, visibilityScope: { array: null, numbered: true } }]).definitions[0].expression
      }
      expect(expression(compare('status', 'oneOf', ['paid']))).toBe('text-at("status") in ("paid",)')
      expect(expression(compare('status', 'notOneOf', ['a', 'b']))).toBe('text-at("status") not in ("a", "b",)')
      expect(expression(compare('status', 'notEquals', { field: 'other' }))).toBe('not same(text-at("status"), text-at("other"))')
      expect(expression(compare('total', 'lessOrEqual', 5.5))).toBe('at-most(number-at("total"), 5.5)')
      expect(expression(compare('due', 'notOn', '2026-10-14'))).toBe('date-at("due") != "2026-10-14"')
      expect(expression(compare('due', 'onOrAfter', { field: 'due' }))).toBe('at-least(date-at("due"), date-at("due"))')
      expect(expression(compare('paid', 'isFalse'))).toBe('value-at("paid") == false')
      expect(expression(compare('paid', 'absent'))).toBe('not present("paid")')
      expect(expression(compare('days', 'contains', '2026-10-14'))).toBe('includes(value-at("days"), "2026-10-14", read: date-of)')
      expect(expression(compare('tags', 'notContains', { field: 'other' }))).toBe('not includes(value-at("tags"), text-at("other"))')
   })

   it('writes a flagged comparison as its result on missing data, and leaves an incomplete style rule out', () => {
      const document = withFlow(buildPressFixture(),
         paragraph('a', [{ text: 'A' }], { rules: shownWhenPresent('refund') }),
         paragraph('b', [{ text: 'B' }], { rules: visibility('hideWhen', { join: 'all', terms: [compare('refund', 'absent'), compare('total', 'greater', 5)] }) }),
         paragraph('c', [{ text: 'C' }], { rules: visibility('showWhen', compare('items[].amount', 'greater', 5)) }),
         paragraph('d', [{ text: 'D' }], { rules: { styles: [styleRule(compare('refund', 'absent'), { bold: true })] } }),
      )
      const { main, press } = bundle(document)
      expect(press).toContain('#let rule-1 = false\n#let rule-2 = true and above(number-at("total"), 5)\n#let rule-3 = false\n')
      expect(main).toContain('#if rule-1 [A]\n\n#if not rule-2 [B]\n\n#if rule-3 [C]\n\nD\n')
      expect(ruleEmitter(document.press!.fields, documentRuleSites(document)).definitions).toHaveLength(3)
   })
})

// ###########
// # TARGETS #
// ###########

describe('rules on each target', () => {
   it('writes a node looks inside each of its leaves, a heading and a list item included, and its background as an outset block', () => {
      const looks = { styles: [styleRule(compare('total', 'greater', 5), { color: RED, bold: true }, 'big'), styleRule(compare('total', 'greater', 9), { background: '#fef3c7' }, 'huge')] }
      const document = withFlow(buildPressFixture(),
         { kind: 'block', id: 'h', type: 'h3', richText: [{ text: 'Total' }], rules: looks },
         { kind: 'block', id: 'l', type: 'list', items: [{ id: 'i1', richText: [{ text: 'one' }], children: [] }], rules: looks },
      )
      const { main } = bundle(document)
      expect(main).toContain('#block(sticky: true, width: 100%, outset: (x: 4pt, y: 3pt), radius: 2pt, ..if huge { (fill: rgb("#fef3c7")) })[== #when(big, fill: rgb("#b3261e"), bold: true)[Total]]')
      expect(main).toContain('[#when(big, fill: rgb("#b3261e"), bold: true)[one]]')
   })

   it('carries a grid\'s looks down to the leaves inside it, the leaf\'s own rules inner', () => {
      const document = withFlow(buildPressFixture(), {
         kind: 'grid', id: 'g', columns: [{ kind: 'fr', value: 1 }], rules: { styles: [styleRule(compare('total', 'greater', 5), { italic: true }, 'outer')] },
         cells: [{ id: 'c', body: [paragraph('p', [{ text: 'in' }], { rules: { styles: [styleRule(compare('total', 'less', 5), { color: RED }, 'inner')] } })] }],
      })
      expect(bundle(document).main).toContain('[#when(outer, italic: true)[#when(inner, fill: rgb("#b3261e"))[in]]]')
   })

   it('writes a row range\'s and a cell\'s looks inside each cell and their backgrounds as the cell fill, the cell\'s last', () => {
      const document = buildPressFixture()
      const table = document.flow[2] as BlockNode
      const ruled = withFlow(document, {
         ...table,
         rowBindings: [{ row: 0, repeat: 'items', rules: { styles: [styleRule(compare('items[].amount', 'greater', 100), { bold: true, background: '#eeeeee' }, 'large')] } }],
         cellRules: [
            { row: 0, column: 2, rules: { visibility: visibility('hideWhen', compare('items[].amount', 'equals', 0), 'free').visibility!, styles: [styleRule(compare('items[].#', 'equals', 1), { background: '#fef3c7', color: RED }, 'first')] } },
         ],
      })
      const { main } = bundle(ruled)
      expect(main).toContain('  ..for (row-number, row) in rows("items").enumerate(start: 1) {(\n')
      expect(main).toContain('    table.cell(breakable: false, ..if large(row) { (fill: rgb("#eeeeee")) })[#when(large(row), bold: true)[#field("description", from: row)]],')
      expect(main).toContain('    table.cell(breakable: false, ..if large(row) { (fill: rgb("#eeeeee")) }, ..if first(row, row-number) { (fill: rgb("#fef3c7")) })[#when(free(row), hide: true)[#when(large(row), bold: true)[#when(first(row, row-number), fill: rgb("#b3261e"))[#field("amount", from: row, format: "money", currency: "EUR")]]]],')
   })

   it('numbers a repeat whose rules read the row number even when no chip prints it', () => {
      const document = buildPressFixture()
      const table = document.flow[2] as BlockNode
      const unnumbered = withFlow(document, {
         ...table,
         richRows: [[[], [chip('items[].description')], []], table.richRows![1]],
         rowBindings: [{ row: 0, repeat: 'items', rules: { styles: [styleRule(compare('items[].#', 'equals', 1), { bold: true }, 'first')] } }],
      })
      expect(bundle(unnumbered).main).toContain('..for (row-number, row) in rows("items").enumerate(start: 1) {(')
   })

   it('writes a chip\'s visibility outside its marks and its looks inside them, a hidden chip followed by "else" still closed', () => {
      const styled = { ...chip('client.name'), bold: true, rules: { visibility: visibility('hideWhen', compare('client.name', 'equals', 'x'), 'anonymous').visibility!, styles: [styleRule(compare('total', 'greater', 5), { color: RED, background: '#fef3c7' }, 'big')] } }
      const document = withFlow(buildPressFixture(), paragraph('p', [{ text: 'Dear ' }, styled, { text: ' else' }]))
      expect(bundle(document).main).toContain('Dear #when(anonymous, hide: true)[#strong[#when(big, fill: rgb("#b3261e"), background: rgb("#fef3c7"))[#field("client.name")]]] else')
   })

   it('writes a text range as the same wrappers on each of its runs, the chip inside it innermost', () => {
      const document = withFlow(buildPressFixture(), paragraph('p', [
         { text: 'Pay ' }, { text: 'now ', range: 'r', italic: true }, { ...chip('total'), range: 'r', rules: { styles: [styleRule(compare('total', 'greater', 5), { bold: true }, 'big')] } },
      ], { ranges: [{ id: 'r', rules: { visibility: visibility('showWhen', compare('payment', 'absent'), 'unpaid').visibility!, styles: [styleRule(compare('total', 'greater', 1), { underline: true }, 'owed')] } }] }))
      expect(bundle(document).main).toContain('Pay #when(not unpaid, hide: true)[#emph[#when(owed, underline: true)[now ]]]#when(not unpaid, hide: true)[#when(owed, underline: true)[#when(big, bold: true)[#field("total", format: "money", currency: "EUR")]]]')
   })

   it('filters the items of an array of plain values and prints the item itself', () => {
      const document = buildPressFixture()
      const withRates: TypstDocument = { ...document, press: { ...document.press!, fields: [...document.press!.fields, { key: 'rates', type: 'array', itemType: 'number', format: 'percent' }] } }
      const table: BlockNode = {
         kind: 'block', id: 't', type: 'table', richRows: [[[chip('rates[].#')], [chip('rates[]')]]],
         rowBindings: [{ row: 0, repeat: 'rates', rules: visibility('showWhen', compare('rates[]', 'greater', 0), 'positive') }],
      }
      const { main, press } = bundle(withFlow(withRates, table))
      expect(main).toContain('  ..for (row-number, row) in rows("rates").filter(positive).enumerate(start: 1) {(\n    table.cell(breakable: false)[#str(row-number)],\n    table.cell(breakable: false)[#field(none, from: row, format: "percent")],')
      expect(press).toContain('#let positive(item) = above(number-at(none, from: item), 0)')
      expect(press).toContain('  if path == none { return from }\n')
   })

   it('defines the conditions of a stand-in written in place of a quarantined node', () => {
      const document = withFlow(buildPressFixture(), paragraph('p', [{ text: 'now' }]))
      const lastGood = paragraph('p', [{ text: 'then' }], { rules: visibility('showWhen', compare('total', 'greater', 5), 'earlier') })
      const { main, press } = bundle(document, new Map([['p', { kind: 'lastGood', node: lastGood }]]))
      expect(main).toContain('#if earlier [then]')
      expect(press).toContain('#let earlier = above(number-at("total"), 5)')
   })
})

// #############
// # HARDENING #
// #############

describe('hardening', () => {
   it('escapes text right after a closing brace as it does after a parenthesis', () => {
      expect(stateAfterSyntax(markerPositionState(), '#{ x }').afterExpression).toBe(true)
      expect(stateAfterSyntax(markerPositionState(), '#f(x)').afterExpression).toBe(true)
      expect(stateAfterSyntax(markerPositionState(), '#x ').afterExpression).toBe(false)
   })

   it('refuses an impossible date in the date formatter, as the date reader does', () => {
      const { press } = bundle(buildPressFixture())
      expect(press).toContain('let days = (31, if leap { 29 } else { 28 }, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)')
      expect(press).toContain('#let format-date(value) = {\n  let date = date-of(value)\n  if date == none { return none }')
   })
})
