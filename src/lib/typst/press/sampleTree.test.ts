import { describe, it, expect } from 'vitest'
import { readJsonObject } from '../model/jsonText'
import { newItemValue } from '../model/pressFieldSeeding'
import { replaceSampleJson } from '../model/pressSampleOperations'
import { printedItems } from '../model/ruleEvaluation'
import { addTreeItem, addTreeSubItem, indentTreeItem, moveTreeItem, outdentTreeItem, removeTreeItem, sampleTreeRows, treeItemSteps } from './sampleTree'
import { sampleRoot, treeStats } from './sampleValues'
import type { DataField, NumberingRules, TableRowBinding, TypstDocument } from '../model/types'

// ############
// # FIXTURES #
// ############

const LINE_FIELDS: DataField[] = [
   { key: 'label', type: 'string' },
   { key: 'qty', type: 'number' },
   { key: 'total', type: 'number', format: 'money', currency: 'EUR' },
   { key: 'sub_lines', type: 'array', itemType: 'object', recursive: true },
]

const FIELDS: DataField[] = [
   { key: 'title', type: 'string' },
   { key: 'lines', type: 'array', itemType: 'object', fields: LINE_FIELDS },
]

const TREE = { array: ['lines'], childKey: 'sub_lines' }

/** Three levels, five items, laid out by hand: odd spacing, keys out of order, an inline item beside multi-line ones. */
const TEXT = [
   '{',
   '  "title": "Quote",',
   '  "lines": [',
   '    {',
   '      "label": "Site",',
   '      "qty": 1,',
   '      "total": 300.00,',
   '      "sub_lines": [',
   '        { "label": "Survey", "qty": 2, "total": 100 },',
   '        {',
   '          "label": "Plans",',
   '          "total":200,',
   '          "qty": 1,',
   '          "sub_lines": [{ "label": "Draft", "qty": 3, "total": 200 }]',
   '        }',
   '      ]',
   '    },',
   '    {',
   '      "qty": 4,',
   '      "label": "Build",',
   '      "total": 1e2',
   '    }',
   '  ]',
   '}',
].join('\n')

const SURVEY = '        { "label": "Survey", "qty": 2, "total": 100 },'
const DRAFT_LINE = '          "sub_lines": [{ "label": "Draft", "qty": 3, "total": 200 }]'
const BUILD = ['    {', '      "qty": 4,', '      "label": "Build",', '      "total": 1e2', '    }']

const NEW_ITEM = newItemValue(LINE_FIELDS, '2026-10-16')

/** A sample whose lines nest `depth` levels deep, one item per level. */
function deepText(depth: number): string {
   let item: Record<string, unknown> = { label: `level ${depth}`, qty: 1, total: 1 }
   for (let level = depth - 1; level >= 1; level -= 1) item = { label: `level ${level}`, qty: 1, total: 1, sub_lines: [item] }
   return JSON.stringify({ title: 'Deep', lines: [item] })
}

function lines(...parts: (string | string[])[]): string {
   return parts.flat().join('\n')
}

// ###########
// # READING #
// ###########

describe('the outline of a sample tree', () => {
   it('lists every item in reading order with its depth, trail, outline and child count', () => {
      const rows = sampleTreeRows(sampleRoot(TEXT), TREE)
      expect(rows.map(row => [row.outline, row.depth, row.trail, row.childCount])).toEqual([
         ['1', 0, [0], 2],
         ['1.1', 1, [0, 0], 0],
         ['1.2', 1, [0, 1], 1],
         ['1.2.1', 2, [0, 1, 0], 0],
         ['2', 0, [1], 0],
      ])
      expect(rows[3].steps).toEqual(['lines', 0, 'sub_lines', 1, 'sub_lines', 0])
      expect(treeItemSteps(TREE, [0, 1, 0])).toEqual(rows[3].steps)
      expect(sampleTreeRows(sampleRoot(TEXT), TREE, 'letters').map(row => row.outline)).toEqual(['1', '1.a', '1.b', '1.b.i', '2'])
   })

   it('numbers the items as the twin numbers the printed rows when nothing hides one', () => {
      const root = sampleRoot(TEXT)!
      const binding: TableRowBinding = { row: 0, repeat: 'lines', nested: 'lines[].sub_lines' }
      const printed = printedItems(FIELDS, binding, root)
      const rows = sampleTreeRows(root, TREE)
      expect(rows.map(row => row.outline)).toEqual(printed.map(context => context.outline))
      expect(rows.map(row => row.trail)).toEqual(printed.map(context => context.trail))
      expect(rows.map(row => row.depth)).toEqual(printed.map(context => context.depth))
      const lettered = printedItems(FIELDS, { ...binding, numbering: 'letters' }, root)
      expect(sampleTreeRows(root, TREE, 'letters').map(row => row.outline)).toEqual(lettered.map(context => context.outline))
   })

   it('writes the outline in custom numbering rules as the twin does', () => {
      const root = sampleRoot(TEXT)!
      const numbering: NumberingRules = { levels: [{ style: 'upperRoman', after: '.' }, { style: 'upperAlpha', parents: true, after: ')' }, { style: 'decimal' }], join: '-' }
      const rows = sampleTreeRows(root, TREE, numbering)
      expect(rows.map(row => row.outline)).toEqual(['I.', 'I-A)', 'I-B)', '1', 'II.'])
      const printed = printedItems(FIELDS, { row: 0, repeat: 'lines', nested: 'lines[].sub_lines', numbering }, root)
      expect(rows.map(row => row.outline)).toEqual(printed.map(context => context.outline))
   })

   it('leaves the number empty for a level that prints none, past the list too, and keeps depth and trail', () => {
      const root = sampleRoot(TEXT)!
      const numbering: NumberingRules = { levels: [{ style: 'decimal', after: '.' }, { style: 'none' }], deeper: 'none' }
      const rows = sampleTreeRows(root, TREE, numbering)
      expect(rows.map(row => [row.outline, row.depth, row.trail])).toEqual([
         ['1.', 0, [0]],
         ['', 1, [0, 0]],
         ['', 1, [0, 1]],
         ['', 2, [0, 1, 0]],
         ['2.', 0, [1]],
      ])
   })

   it('reads an empty or null child array as a leaf, and a sample without the array as no item', () => {
      const root = sampleRoot('{"lines": [{"label": "a", "sub_lines": []}, {"label": "b", "sub_lines": null}]}')
      expect(sampleTreeRows(root, TREE).map(row => [row.outline, row.childCount])).toEqual([['1', 0], ['2', 0]])
      expect(sampleTreeRows(sampleRoot('{}'), TREE)).toEqual([])
   })

   it('walks 62 levels and agrees with the tree stats', () => {
      const root = sampleRoot(deepText(62))
      const rows = sampleTreeRows(root, TREE)
      expect(rows).toHaveLength(62)
      expect(rows[61].depth).toBe(61)
      expect(rows[61].outline).toBe(Array.from({ length: 62 }, () => '1').join('.'))
      expect(treeStats(root, 'lines', 'sub_lines', 4).items).toBe(rows.length)
   })
})

// #########
// # EDITS #
// #########

describe('editing a sample tree', () => {
   it('starts a new item from the field types: empty text, 0 for money, 1 for a plain number', () => {
      expect(NEW_ITEM).toEqual({ label: '', qty: 1, total: 0 })
      expect(Object.keys(NEW_ITEM)).toEqual(['label', 'qty', 'total'])
   })

   it('adds an item below another, laid out like it, and leaves every other byte', () => {
      const edit = addTreeItem(TEXT, TREE, [0, 0], NEW_ITEM)
      expect(edit).toEqual({ trail: [0, 1], count: 1, json: TEXT.replace(SURVEY, `${SURVEY}\n        {"label": "", "qty": 1, "total": 0},`) })
   })

   it('adds an item at the end of the tree, multi-line like the last one, and creates a missing array', () => {
      const edit = addTreeItem(TEXT, TREE, null, NEW_ITEM)
      expect(edit?.trail).toEqual([2])
      expect(edit?.json).toBe(TEXT.replace(lines(BUILD), lines(BUILD.slice(0, -1), '    },', '    {', '      "label": "",', '      "qty": 1,', '      "total": 0', '    }')))
      expect(addTreeItem('{"title": "x"}', TREE, null, NEW_ITEM)).toEqual({ trail: [0], count: 1, json: '{"title": "x", "lines": [{"label": "", "qty": 1, "total": 0}]}' })
   })

   it('adds a sub-item, creating the child array when the item has none', () => {
      const edit = addTreeSubItem(TEXT, TREE, [1], NEW_ITEM)
      expect(edit?.trail).toEqual([1, 0])
      expect(edit?.json).toBe(TEXT.replace(lines(BUILD), lines(
         BUILD.slice(0, 3),
         '      "total": 1e2,',
         '      "sub_lines": [',
         '        {',
         '          "label": "",',
         '          "qty": 1,',
         '          "total": 0',
         '        }',
         '      ]',
         '    }',
      )))
      const appended = addTreeSubItem(TEXT, TREE, [0, 1], NEW_ITEM)
      expect(appended?.trail).toEqual([0, 1, 1])
      expect(appended?.json).toBe(TEXT.replace(DRAFT_LINE, '          "sub_lines": [{ "label": "Draft", "qty": 3, "total": 200 }, {"label": "", "qty": 1, "total": 0}]'))
      const fromNull = addTreeSubItem('{"lines": [{"label": "a", "sub_lines": null}]}', TREE, [0], NEW_ITEM)
      expect(fromNull?.json).toBe('{"lines": [{"label": "a", "sub_lines": [{"label": "", "qty": 1, "total": 0}]}]}')
      expect(addTreeSubItem('{"lines": [{"label": "a", "sub_lines": "none"}]}', TREE, [0], NEW_ITEM)).toBeNull()
   })

   it('indents an item under the one above, with its own text indented again, in one write', () => {
      const edit = indentTreeItem(TEXT, TREE, [1])
      expect(edit?.trail).toEqual([0, 2])
      expect(edit?.count).toBe(1)
      expect(edit?.json).toBe(lines(
         TEXT.split('\n').slice(0, 14),
         '        },',
         '        {',
         '          "qty": 4,',
         '          "label": "Build",',
         '          "total": 1e2',
         '        }',
         '      ]',
         '    }',
         '  ]',
         '}',
      ))
      expect(JSON.parse(edit!.json).lines[0].sub_lines[2]).toEqual({ qty: 4, label: 'Build', total: 100 })
   })

   it('indents an item with its sub-items into an item that has none yet', () => {
      const edit = indentTreeItem(TEXT, TREE, [0, 1])
      expect(edit?.trail).toEqual([0, 0, 0])
      expect(edit?.count).toBe(2)
      const value = JSON.parse(edit!.json)
      expect(value.lines[0].sub_lines).toHaveLength(1)
      expect(value.lines[0].sub_lines[0]).toEqual({ label: 'Survey', qty: 2, total: 100, sub_lines: [{ label: 'Plans', total: 200, qty: 1, sub_lines: [{ label: 'Draft', qty: 3, total: 200 }] }] })
   })

   it('refuses to indent the first item of its array or to outdent a top item', () => {
      expect(indentTreeItem(TEXT, TREE, [0])).toBeNull()
      expect(indentTreeItem(TEXT, TREE, [0, 0])).toBeNull()
      expect(outdentTreeItem(TEXT, TREE, [1])).toBeNull()
      expect(indentTreeItem(TEXT, TREE, [5])).toBeNull()
      expect(indentTreeItem('not json', TREE, [1])).toBeNull()
   })

   it('outdents an item to sit right after its parent, its old array left empty', () => {
      const edit = outdentTreeItem(TEXT, TREE, [0, 1, 0])
      expect(edit?.trail).toEqual([0, 2])
      expect(edit?.json).toBe(lines(
         TEXT.split('\n').slice(0, 13),
         '          "sub_lines": []',
         '        },',
         '        { "label": "Draft", "qty": 3, "total": 200 }',
         TEXT.split('\n').slice(15),
      ))
   })

   it('indents and outdents back to the same tree, each one write and one undo step', () => {
      const document = { press: { fields: FIELDS, samples: [{ id: 'quote', name: 'Quote', json: TEXT }], activeSample: 'quote' } } as unknown as TypstDocument
      const indented = indentTreeItem(TEXT, TREE, [1])!
      const step = replaceSampleJson(document, 'quote', indented.json)
      expect(step.document.press!.samples[0].json).toBe(indented.json)
      expect(step.touched).toEqual([])
      const outdented = outdentTreeItem(indented.json, TREE, indented.trail)!
      expect(outdented.trail).toEqual([1])
      expect(JSON.parse(outdented.json)).toEqual(JSON.parse(TEXT))
   })

   it('moves an item among its siblings, trading places and keeping every separator', () => {
      const edit = moveTreeItem(TEXT, TREE, [0, 1], 0)
      expect(edit?.trail).toEqual([0, 0])
      expect(edit?.count).toBe(2)
      const value = JSON.parse(edit!.json)
      expect(value.lines[0].sub_lines.map((line: { label: string }) => line.label)).toEqual(['Plans', 'Survey'])
      expect(edit!.json.split('\n')).toHaveLength(TEXT.split('\n').length)
      expect(edit!.json.endsWith(lines('        },', SURVEY.slice(0, -1), TEXT.split('\n').slice(15)))).toBe(true)
      expect(moveTreeItem(TEXT, TREE, [0, 1], 1)).toBeNull()
      expect(moveTreeItem(TEXT, TREE, [0, 1], 2)).toBeNull()
   })

   it('removes an item with its sub-items and counts them', () => {
      const edit = removeTreeItem(TEXT, TREE, [0])
      expect(edit?.count).toBe(4)
      expect(edit?.json).toBe(lines('{', '  "title": "Quote",', '  "lines": [', BUILD, '  ]', '}'))
      expect(removeTreeItem(TEXT, TREE, [0, 1, 0])?.json).toBe(TEXT.replace(DRAFT_LINE, '          "sub_lines": []'))
      expect(removeTreeItem(TEXT, TREE, [1])).toEqual({ trail: [1], count: 1, json: lines(TEXT.split('\n').slice(0, 16), '    }', '  ]', '}') })
   })

   it('reads back as a JSON object after every edit', () => {
      const edits = [
         addTreeItem(TEXT, TREE, [0, 1, 0], NEW_ITEM), addTreeSubItem(TEXT, TREE, [0, 0], NEW_ITEM), indentTreeItem(TEXT, TREE, [0, 1]),
         outdentTreeItem(TEXT, TREE, [0, 0]), moveTreeItem(TEXT, TREE, [1], 0), removeTreeItem(TEXT, TREE, [0, 1]),
      ]
      for (const edit of edits) expect(readJsonObject(edit!.json)).not.toBeNull()
   })
})
