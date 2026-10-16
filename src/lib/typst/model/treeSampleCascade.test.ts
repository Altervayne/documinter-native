import { describe, it, expect } from 'vitest'
import { reparentField } from './pressFieldMoves'
import { renameField, renameFieldProblem, updateField } from './pressFieldOperations'
import { addSeededField, renameSeededField } from './pressFieldSeeding'
import { sampleSegments } from './sampleReshape'
import type { DataField, TypstDocument } from './types'

// ############
// # FIXTURES #
// ############

const LINE_FIELDS: DataField[] = [
   { key: 'label', type: 'string' },
   { key: 'qty', type: 'number' },
   { key: 'meta', type: 'object', fields: [] },
   { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
]

const FIELDS: DataField[] = [
   { key: 'note', type: 'string' },
   { key: 'lines', type: 'array', itemType: 'object', fields: LINE_FIELDS },
]

/** Three levels laid out by hand: odd spacing, keys out of order, an inline item beside multi-line ones. */
const TEXT = [
   '{',
   '  "lines": [',
   '    {',
   '      "label": "Site",',
   '      "sub_lines": [',
   '        { "label": "Survey", "qty": 2 },',
   '        {',
   '          "qty":1,',
   '          "label": "Plans",',
   '          "sub_lines": [{ "label": "Draft" }]',
   '        }',
   '      ]',
   '    },',
   '    { "qty": 4, "label": "Build" }',
   '  ],',
   '  "note": "Quote"',
   '}',
].join('\n')

function treeDocument(json: string = TEXT, fields: DataField[] = FIELDS): TypstDocument {
   return {
      styles: { base: 'plain' },
      masters: [{ id: 'master', name: 'Main', paper: 'a4', margins: { top: 20, right: 20, bottom: 20, left: 20 }, items: [] }],
      flow: [],
      assets: {},
      press: { fields, samples: [{ id: 'quote', name: 'Quote', json }], activeSample: 'quote' },
   }
}

function sampleText(document: TypstDocument): string {
   return document.press!.samples[0].json
}

const OPTIONS = { today: '2026-10-16', firstSample: { id: 'sample-1', name: 'Sample' }, language: 'en' }

// ###########
// # RENAMES #
// ###########

describe('the sample cascades follow a recursive field to every depth', () => {
   it('names the recursive fields only on the arrays whose items hold one', () => {
      expect(sampleSegments(FIELDS, 'lines[].meta.size')).toEqual([{ key: 'lines', array: true, nested: [['sub_lines']] }, { key: 'meta', array: false }])
      const flat: DataField[] = [{ key: 'lines', type: 'array', itemType: 'object', fields: [{ key: 'label', type: 'string' }] }]
      expect(sampleSegments(flat, 'lines[].label')).toEqual([{ key: 'lines', array: true }])
      const routed: DataField[] = [{ key: 'lines', type: 'array', itemType: 'object', fields: [{ key: 'meta', type: 'object', fields: [{ key: 'children', type: 'array', itemType: 'object', recursive: true }] }] }]
      expect(sampleSegments(routed, 'lines[].label')).toEqual([{ key: 'lines', array: true, nested: [['meta', 'children']] }])
   })

   it('renames a field of the items in the sub-items too, only the key bytes, in one step', () => {
      const result = renameField(treeDocument(), 'lines[].label', 'name')
      expect(sampleText(result.document)).toBe(TEXT.replaceAll('"label"', '"name"'))
      expect(result.touched).toEqual([])
   })

   it('renames the recursive field itself at every depth', () => {
      const result = renameField(treeDocument(), 'lines[].sub_lines', 'children')
      expect(sampleText(result.document)).toBe(TEXT.replaceAll('"sub_lines"', '"children"'))
   })

   it('refuses a rename a sub-item conflicts with', () => {
      const json = '{"lines": [{"label": "a", "sub_lines": [{"label": "b", "name": "taken"}]}]}'
      expect(renameFieldProblem(treeDocument(json), 'lines[].label', 'name')).toBe('sampleConflict')
      expect(renameField(treeDocument(json), 'lines[].label', 'name').document.press!.samples[0].json).toBe(json)
   })

   it('gives a value still at its seed the new key\'s seed in the sub-items too', () => {
      const fields: DataField[] = [{ key: 'lines', type: 'array', itemType: 'object', fields: [{ key: 'remark', type: 'string' }, LINE_FIELDS[3]] }]
      const json = '{"lines": [{"remark": "Remark", "sub_lines": [{"remark": "Remark"}, {"remark": "mine"}]}]}'
      const result = renameSeededField(treeDocument(json, fields), 'lines[].remark', 'comment', OPTIONS.today)
      expect(sampleText(result.document)).toBe('{"lines": [{"comment": "Comment", "sub_lines": [{"comment": "Comment"}, {"comment": "mine"}]}]}')
   })
})

// #########
// # MOVES #
// #########

describe('a moved field takes its values from every depth', () => {
   it('moves a value into an object of each item, at every depth, creating the object where missing', () => {
      const json = '{"lines": [{"qty": 1, "meta": {}, "sub_lines": [{"qty": 2, "sub_lines": [{"qty": 3}]}]}]}'
      const result = reparentField(treeDocument(json), 'lines[].qty', 'lines[].meta', 0)
      expect(sampleText(result.document)).toBe('{"lines": [{"meta": {"qty": 1}, "sub_lines": [{"sub_lines": [{"meta": {"qty": 3}}], "meta": {"qty": 2}}]}]}')
   })

   it('gives every item at every depth the value moved into the items', () => {
      const json = '{"note": "n", "lines": [{"sub_lines": [{}]}]}'
      const result = reparentField(treeDocument(json), 'note', 'lines', 0)
      expect(sampleText(result.document)).toBe('{"lines": [{"sub_lines": [{"note": "n"}], "note": "n"}]}')
   })

   it('keeps the first value in reading order when a field leaves the items, removed at every depth', () => {
      const json = '{"lines": [{"sub_lines": [{"label": "deep"}]}, {"label": "second"}]}'
      const result = reparentField(treeDocument(json), 'lines[].label', null, 0)
      expect(sampleText(result.document)).toBe('{"lines": [{"sub_lines": [{}]}, {}], "label": "deep"}')
   })

   it('moves the recursive field into an object of its item with the sub-items moved inside it', () => {
      const fields: DataField[] = [{ key: 'lines', type: 'array', itemType: 'object', fields: [{ key: 'meta', type: 'object', fields: [] }, LINE_FIELDS[3]] }]
      const json = '{"lines": [{"meta": {}, "sub_lines": [{"sub_lines": [{}]}]}]}'
      const result = reparentField(treeDocument(json, fields), 'lines[].sub_lines', 'lines[].meta', 0)
      expect(result.clearedRecursive).toBeUndefined()
      expect(JSON.parse(sampleText(result.document))).toEqual({ lines: [{ meta: { sub_lines: [{ meta: { sub_lines: [{}] } }] } }] })
   })
})

// ############
// # RESHAPES #
// ############

describe('a change of shape reshapes the values at every depth', () => {
   it('wraps an object into a one-item list in the sub-items too', () => {
      const json = '{"lines": [{"meta": {"a": 1}, "sub_lines": [{"meta": {"a": 2}, "sub_lines": [{"meta": {"a": 3}}]}]}]}'
      const result = updateField(treeDocument(json), 'lines[].meta', { type: 'array' })
      expect(sampleText(result.document)).toBe('{"lines": [{"meta": [{"a": 1}], "sub_lines": [{"meta": [{"a": 2}], "sub_lines": [{"meta": [{"a": 3}]}]}]}]}')
   })

   it('keeps the first item of the recursive field at every depth when it becomes an object', () => {
      const json = '{"lines": [{"sub_lines": [{"label": "a", "sub_lines": [{"label": "b"}, {"label": "c"}]}, {"label": "d"}]}]}'
      const result = updateField(treeDocument(json), 'lines[].sub_lines', { type: 'object' })
      expect(result.clearedRecursive).toBe(1)
      expect(sampleText(result.document)).toBe('{"lines": [{"sub_lines": {"label": "a", "sub_lines": {"label": "b"}}}]}')
   })
})

// ###########
// # SEEDING #
// ###########

describe('a new field of the items is seeded in the sub-items too', () => {
   it('writes the seed in every item at every depth, leaving a value already there', () => {
      const json = '{"lines": [{"sub_lines": [{}, {"remark": "mine"}]}]}'
      const result = addSeededField(treeDocument(json), 'lines', 0, { key: 'remark', type: 'string' }, OPTIONS)
      expect(sampleText(result.document)).toBe('{"lines": [{"sub_lines": [{"remark": "Remark"}, {"remark": "mine"}], "remark": "Remark"}]}')
   })
})
