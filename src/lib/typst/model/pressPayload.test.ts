import { describe, it, expect } from 'vitest'
import { FIELD_CHIP_TEXT } from '../../inline'
import {
   anyOf, buildPressFixture, buildTypstFixture, compare, FRENCH_NOTE, FRENCH_TITLE, NARROW_NO_BREAK_SPACE, NO_BREAK_SPACE,
   PNG_KEY, sequentialIds, SHORT_SAMPLE_JSON, shownWhenPresent, styleRule, visibility,
} from './fixtures'
import { parseTypstDocument } from './parse'
import { serializeTypstDocument } from './serialize'
import type { TypstDocument } from './types'

type PathKey = string | number

const REMOVE = Symbol('remove')

/** The payload as a file holds it: serialized, then through JSON text and back. */
function throughJson(document: TypstDocument): Record<string, unknown> {
   return JSON.parse(JSON.stringify(serializeTypstDocument(document)))
}

function editedPayload(document: TypstDocument, ...edits: [readonly PathKey[], unknown][]): Record<string, unknown> {
   const payload = throughJson(document)
   for (const [path, value] of edits) {
      let target = payload as Record<PathKey, unknown>
      for (const key of path.slice(0, -1)) target = target[key] as Record<PathKey, unknown>
      const last = path[path.length - 1]
      if (value === REMOVE) delete target[last]
      else target[last] = value
   }
   return payload
}

function malformedPath(raw: unknown): string | null {
   const result = parseTypstDocument(raw)
   return result.status === 'malformed' ? result.path : null
}

// ###########
// # VERSION #
// ###########

describe('payload version', () => {
   it('writes a document without a Press as version 1, exactly as before', () => {
      const document = buildTypstFixture()
      const text = JSON.stringify(serializeTypstDocument(document))
      // A version 1 file stores its title as a plain string.
      const flow = [{ kind: 'title', id: 'title', text: FRENCH_TITLE }, ...document.flow.slice(1)]
      const before = JSON.stringify({
         version: 1, styles: document.styles, masters: document.masters, flow,
         assets: { [PNG_KEY]: document.assets[PNG_KEY] },
      })
      expect(text).toBe(before)
      const reread = parseTypstDocument(JSON.parse(text))
      if (reread.status !== 'ok') throw new Error(reread.status)
      expect(JSON.stringify(serializeTypstDocument(reread.document))).toBe(text)
   })

   it('writes a document with a Press as version 2, the Press last, and round-trips it', () => {
      const document = buildPressFixture()
      const payload = serializeTypstDocument(document)
      expect(payload.version).toBe(2)
      expect(Object.keys(payload)).toEqual(['version', 'styles', 'masters', 'flow', 'assets', 'press'])
      expect(Object.keys(payload.press ?? {})).toEqual(['fields', 'samples', 'activeSample'])
      expect(parseTypstDocument(throughJson(document))).toEqual({ status: 'ok', document, notices: [] })
   })

   it('keeps the sample text byte for byte, French spaces and accents included', () => {
      const text = JSON.stringify(serializeTypstDocument(buildPressFixture()))
      const reread = parseTypstDocument(JSON.parse(text))
      if (reread.status !== 'ok') throw new Error(reread.status)
      const short = reread.document.press?.samples.find(sample => sample.id === 'short')
      expect(short?.json).toBe(SHORT_SAMPLE_JSON)
      expect(short?.json).toContain(FRENCH_NOTE)
      expect(short?.json.includes(NARROW_NO_BREAK_SPACE) && short.json.includes(NO_BREAK_SPACE)).toBe(true)
      expect(JSON.stringify(serializeTypstDocument(reread.document))).toBe(text)
   })

   it('writes the Press in a fixed key order, whatever order the model holds', () => {
      const document = buildPressFixture()
      const shuffled = { ...document, press: { activeSample: 'long', samples: document.press!.samples, fields: [{ type: 'string', key: 'x' } as const] } }
      expect(JSON.stringify(serializeTypstDocument(shuffled).press)).toMatch(/^\{"fields":\[\{"key":"x","type":"string"\}\],"samples"/)
   })
})

// ###########
// # REFUSAL #
// ###########

describe('parseTypstDocument, version rules', () => {
   const plain = buildTypstFixture()
   const press = buildPressFixture()

   it('refuses every data key in a version 1 payload', () => {
      expect(malformedPath(editedPayload(plain, [['press'], press.press]))).toBe('typst.press')
      expect(malformedPath(editedPayload(plain, [['flow', 2, 'richText', 0, 'field'], 'a']))).toBe('typst.flow[2].richText[0].field')
      expect(malformedPath(editedPayload(plain, [['flow', 2, 'rules'], shownWhenPresent('a')]))).toBe('typst.flow[2].rules')
      expect(malformedPath(editedPayload(plain, [['flow', 0, 'rules'], shownWhenPresent('a')]))).toBe('typst.flow[0].rules')
      expect(malformedPath(editedPayload(plain, [['flow', 7, 'rowBindings'], [{ row: 0, rules: shownWhenPresent('a') }]]))).toBe('typst.flow[7].rowBindings')
      expect(malformedPath(editedPayload(plain, [['flow', 7, 'cellRules'], []]))).toBe('typst.flow[7].cellRules')
      expect(malformedPath(editedPayload(plain, [['flow', 2, 'ranges'], [{ id: 'r', rules: shownWhenPresent('a') }]]))).toBe('typst.flow[2].ranges')
      expect(malformedPath(editedPayload(plain, [['flow', 2, 'richText', 0, 'range'], 'r']))).toBe('typst.flow[2].richText[0].range')
   })

   it('keeps the column alignment of a table in a version 1 payload, since it is layout, not data', () => {
      const aligned: TypstDocument = { ...plain, flow: plain.flow.map((node, index) => index === 7 && node.kind === 'block' ? { ...node, columnAlign: ['right'] } : node) }
      const payload = throughJson(aligned)
      expect(payload.version).toBe(1)
      const reread = parseTypstDocument(payload)
      expect(reread.status === 'ok' && reread.document.flow[7]).toMatchObject({ columnAlign: ['right'] })
   })

   it('reads a title as a string in version 1, as rich text holding a chip only in version 2', () => {
      expect(throughJson(press).flow).toContainEqual({ kind: 'title', id: 'title', richText: [{ text: 'Facture ' }, { text: FIELD_CHIP_TEXT, field: 'invoice.number' }] })
      expect(malformedPath(editedPayload(plain, [['flow', 0, 'richText'], [{ text: 'x' }]]))).toBe('typst.flow[0].richText')
      expect(malformedPath(editedPayload(press, [['flow', 0, 'text'], 'Facture']))).toBe('typst.flow[0].richText')
      const plainTitle = parseTypstDocument(editedPayload(press, [['flow', 0, 'richText'], REMOVE], [['flow', 0, 'text'], 'Facture']))
      expect(plainTitle.status === 'ok' && plainTitle.document.flow[0]).toEqual({ kind: 'title', id: 'title', richText: [{ text: 'Facture' }] })
   })

   it('requires the Press in a version 2 payload', () => {
      expect(malformedPath(editedPayload(press, [['press'], REMOVE]))).toBe('typst.press')
      expect(malformedPath(editedPayload(plain, [['version'], 2]))).toBe('typst.press')
   })

   it('checks every run key in version 2, and a chip is exactly one U+FFFC with a valid path', () => {
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 0, 'font'], 'x']))).toBe('typst.flow[1].richText[0].font')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 1, 'text'], 'Domaine']))).toBe('typst.flow[1].richText[1].text')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 1, 'text'], FIELD_CHIP_TEXT + FIELD_CHIP_TEXT]))).toBe('typst.flow[1].richText[1].text')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 1, 'field'], 'client..name']))).toBe('typst.flow[1].richText[1].field')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 1, 'field'], 'items[][]']))).toBe('typst.flow[1].richText[1].field')
   })

   it('refuses malformed bindings and alignment', () => {
      expect(malformedPath(editedPayload(press, [['flow', 2, 'rowBindings', 0], { row: 0 }]))).toBe('typst.flow[2].rowBindings[0]')
      expect(malformedPath(editedPayload(press, [['flow', 2, 'rowBindings', 0, 'repeat'], 'items[].tags']))).toBe('typst.flow[2].rowBindings[0].repeat')
      expect(malformedPath(editedPayload(press, [['flow', 2, 'rowBindings', 0, 'row'], -1]))).toBe('typst.flow[2].rowBindings[0].row')
      expect(malformedPath(editedPayload(press, [['flow', 2, 'columnAlign', 1], 'justify']))).toBe('typst.flow[2].columnAlign[1]')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'columnAlign'], ['left']]))).toBe('typst.flow[1].columnAlign')
      expect(malformedPath(editedPayload(press, [['flow', 3, 'rules'], shownWhenPresent('pay ment')]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].path')
   })

   it('refuses malformed fields and samples', () => {
      expect(malformedPath(editedPayload(press, [['press', 'fields', 0, 'key'], 'in voice']))).toBe('typst.press.fields[0].key')
      expect(malformedPath(editedPayload(press, [['press', 'fields', 3, 'format'], 'date']))).toBe('typst.press.fields[3]')
      expect(malformedPath(editedPayload(press, [['press', 'fields', 1, 'fields', 1, 'key'], 'name']))).toBe('typst.press.fields[1].fields[1].key')
      expect(malformedPath(editedPayload(press, [['press', 'fields', 3, 'fields'], []]))).toBe('typst.press.fields[3].fields')
      expect(malformedPath(editedPayload(press, [['press', 'fields', 0, 'fields'], REMOVE]))).toBe('typst.press.fields[0].fields')
      expect(malformedPath(editedPayload(press, [['press', 'samples', 0, 'json'], '[1, 2]']))).toBe('typst.press.samples[0].json')
      expect(malformedPath(editedPayload(press, [['press', 'samples', 0, 'json'], '{"a": 1,}']))).toBe('typst.press.samples[0].json')
      expect(malformedPath(editedPayload(press, [['press', 'samples', 0, 'data'], {}]))).toBe('typst.press.samples[0].data')
   })
})

// ##########
// # REPAIR #
// ##########

describe('parseTypstDocument, Press repairs', () => {
   it('drops bindings past the last row, overlapping or repeating twice, and trims a long alignment', () => {
      const raw = editedPayload(buildPressFixture(),
         [['flow', 2, 'rowBindings'], [{ row: 0, repeat: 'items' }, { row: 0, rules: shownWhenPresent('total') }, { row: 1, repeat: 'items' }, { row: 1, rowCount: 3, rules: shownWhenPresent('total') }]],
         [['flow', 2, 'columnAlign'], ['left', 'left', 'right', 'center']],
      )
      const result = parseTypstDocument(raw)
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([
         { kind: 'rowBindingDropped', nodeId: 'items-table', row: 0 },
         { kind: 'rowBindingDropped', nodeId: 'items-table', row: 1 },
         { kind: 'rowBindingDropped', nodeId: 'items-table', row: 1 },
         { kind: 'columnAlignTrimmed', nodeId: 'items-table' },
      ])
      const table = result.document.flow[2]
      expect(table.kind === 'block' && table.rowBindings).toEqual([{ row: 0, repeat: 'items' }])
      expect(table.kind === 'block' && table.columnAlign).toEqual(['left', 'left', 'right'])
   })

   it('re-ids a duplicate sample, clears a dangling active sample and reports undeclared paths', () => {
      const raw = editedPayload(buildPressFixture(),
         [['press', 'samples', 1, 'id'], 'long'],
         [['press', 'activeSample'], 'gone'],
         [['flow', 3, 'rules'], shownWhenPresent('refund')],
      )
      const result = parseTypstDocument(raw, { newId: sequentialIds('sample') })
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([
         { kind: 'duplicateSampleIdReplaced', id: 'long', replacement: 'sample-1' },
         { kind: 'activeSampleCleared', sampleId: 'gone' },
         { kind: 'unknownFieldPath', nodeId: 'paid', path: 'refund' },
      ])
      expect(result.document.press?.samples.map(sample => sample.id)).toEqual(['long', 'sample-1'])
      expect(result.document.press?.activeSample).toBeUndefined()
      expect(result.document.flow[3]).toMatchObject({ rules: shownWhenPresent('refund') })
   })

   it('drops cell rules outside the body, a run naming a range the node does not hold, and a range no run names', () => {
      const raw = editedPayload(buildPressFixture(),
         [['flow', 2, 'cellRules'], [{ row: 0, column: 2, rules: shownWhenPresent('total') }, { row: 5, column: 0, rules: shownWhenPresent('total') }]],
         [['flow', 1, 'richText', 0, 'range'], 'ghost'],
         [['flow', 1, 'ranges'], [{ id: 'unused', rules: shownWhenPresent('total') }]],
      )
      const result = parseTypstDocument(raw)
      if (result.status !== 'ok') throw new Error(result.status)
      expect(result.notices).toEqual([
         { kind: 'cellRulesDropped', nodeId: 'items-table', row: 5, column: 0 },
         { kind: 'textRangeDropped', nodeId: 'bill-to', range: 'ghost' },
         { kind: 'textRangeDropped', nodeId: 'bill-to', range: 'unused' },
      ])
      const table = result.document.flow[2]
      expect(table.kind === 'block' && table.cellRules).toEqual([{ row: 0, column: 2, rules: shownWhenPresent('total') }])
      expect(result.document.flow[1]).not.toHaveProperty('ranges')
      expect(result.document.flow[1].kind === 'block' && result.document.flow[1].richText?.[0]).toEqual({ text: 'Client : ' })
   })
})

// #########
// # RULES #
// #########

describe('rules in the payload', () => {
   /** The Press fixture with a rule on every target: the callout, a row range, a cell, a chip and a text range. */
   function ruled(): TypstDocument {
      const document = buildPressFixture()
      const flow = document.flow.map(node => {
         if (node.id === 'bill-to' && node.kind === 'block') {
            const [label, name, comma, city] = node.richText ?? []
            return {
               ...node,
               richText: [{ ...label, range: 'lead' }, { ...name, rules: { styles: [styleRule(compare('total', 'greater', 1000), { color: '#b3261e' }, 'big')] } }, comma, city],
               ranges: [{ id: 'lead', rules: visibility('hideWhen', compare('client.name', 'absent')) }],
            }
         }
         if (node.id === 'items-table' && node.kind === 'block') {
            return {
               ...node,
               rowBindings: [{ row: 0, repeat: 'items', rules: { styles: [styleRule(anyOf(compare('items[].amount', 'greaterOrEqual', 1000), { join: 'all', comparisons: [compare('items[].#', 'equals', 1), compare('total', 'less', 5)] }), { bold: true, background: '#fef3c7' })] } }],
               cellRules: [{ row: 1, column: 2, rules: { styles: [styleRule(compare('invoice.issueDate', 'before', { field: 'payment.date' }), { italic: true })] } }],
            }
         }
         return node
      })
      return { ...document, flow }
   }

   it('round-trips a rule on every target, in a fixed key order whatever order the model holds', () => {
      const document = ruled()
      expect(parseTypstDocument(throughJson(document))).toEqual({ status: 'ok', document, notices: [] })
      const shuffled = { ...document, flow: document.flow.map(node => node.id === 'paid' && node.kind === 'block' ? { ...node, rules: { visibility: { condition: { terms: [{ operator: 'present' as const, path: 'payment' }], join: 'all' as const }, mode: 'showWhen' as const, name: 'paid' } } } : node) }
      const written = JSON.stringify(serializeTypstDocument(shuffled))
      expect(written).toContain('"rules":{"visibility":{"name":"paid","mode":"showWhen","condition":{"join":"all","terms":[{"path":"payment","operator":"present"}]}}}')
   })

   it('writes a document holding rules as version 2 even when its last field is gone', () => {
      const { press: _press, ...withoutPress } = buildTypstFixture()
      const document: TypstDocument = { ...withoutPress, flow: withoutPress.flow.map((node, index) => (index === 2 && node.kind === 'block' ? { ...node, rules: shownWhenPresent('gone') } : node)) }
      const payload = serializeTypstDocument(document)
      expect(payload.version).toBe(2)
      expect(payload.press).toEqual({ fields: [], samples: [] })
      expect(parseTypstDocument(JSON.parse(JSON.stringify(payload))).status).toBe('ok')
   })

   it('leaves out a text range no run names any more', () => {
      const document = ruled()
      const edited = { ...document, flow: document.flow.map(node => (node.id === 'bill-to' && node.kind === 'block' ? { ...node, richText: node.richText?.map(run => ({ ...run, range: undefined })) } : node)) }
      expect(throughJson(edited).flow).toContainEqual(expect.not.objectContaining({ ranges: expect.anything() }))
      const billTo = (throughJson(edited).flow as Record<string, unknown>[]).find(node => node.id === 'bill-to')
      expect(billTo).not.toHaveProperty('ranges')
   })

   it('refuses a malformed rule, naming the path of the fault', () => {
      const press = ruled()
      const rules = ['flow', 3, 'rules']
      const condition = [...rules, 'visibility', 'condition']
      expect(malformedPath(editedPayload(press, [[...rules], {}]))).toBe('typst.flow[3].rules')
      expect(malformedPath(editedPayload(press, [[...rules, 'visibility', 'mode'], 'always']))).toBe('typst.flow[3].rules.visibility.mode')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms'], []]))).toBe('typst.flow[3].rules.visibility.condition.terms')
      expect(malformedPath(editedPayload(press, [[...condition, 'join'], 'none']))).toBe('typst.flow[3].rules.visibility.condition.join')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], { join: 'any', comparisons: [{ join: 'all', comparisons: [compare('total', 'present')] }] }]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].comparisons[0].join')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], compare('total', 'greater')]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].operand')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], compare('total', 'greater', '12')]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].operand.value')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], compare('invoice.issueDate', 'before', '2026-02-30')]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].operand.value')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], compare('total', 'present', 1)]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].operand')
      expect(malformedPath(editedPayload(press, [[...condition, 'terms', 0], compare('client.name', 'oneOf', [])]))).toBe('typst.flow[3].rules.visibility.condition.terms[0].operand.values')
      expect(malformedPath(editedPayload(press, [[...rules, 'styles'], [styleRule(compare('total', 'present'), {})]]))).toBe('typst.flow[3].rules.styles[0].effects')
      expect(malformedPath(editedPayload(press, [[...rules, 'styles'], [styleRule(compare('total', 'present'), { color: 'red' })]]))).toBe('typst.flow[3].rules.styles[0].effects.color')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'richText', 2, 'rules'], shownWhenPresent('total')]))).toBe('typst.flow[1].richText[2].rules')
      expect(malformedPath(editedPayload(press, [['flow', 2, 'cellRules'], [{ row: 1, column: 2, rules: shownWhenPresent('total') }, { row: 0, column: 0, rules: shownWhenPresent('total') }]]))).toBe('typst.flow[2].cellRules[1]')
      expect(malformedPath(editedPayload(press, [['flow', 1, 'ranges', 1], { id: 'lead', rules: shownWhenPresent('total') }]))).toBe('typst.flow[1].ranges[1].id')
   })
})
