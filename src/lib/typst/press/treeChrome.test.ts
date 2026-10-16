import { describe, expect, it } from 'vitest'

import { buildTreeInvoiceDocument, TREE_SAMPLES, TREE_TABLE_ID } from '../pressGate/invoiceTreeDocument'
import { hiddenTreeCues, treePrintedLines } from './repeatChrome'
import { treeChromeByPage, treeChromeOn, treeColumnAt } from './treeChrome'
import type { AtomBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { TableRowBinding, TypstDocument } from '../model/types'

// The tree invoice's chrome over a stand-in compile: the table boxed once on its page with its column edges and row
// edges, and each printed line boxed as a copy, the label's text drawn indented by its depth. Page points.

const COLUMNS = [50, 100, 380, 450, 540]
const TABLE_TOP = 100
const ROW_HEIGHT = 20
const INDENT_PT = 14

function rowTop(index: number): number {
   return TABLE_TOP + ROW_HEIGHT * (index + 1)
}

interface Drawn {
   clickMap:  ClickRegion[]
   atomBoxes: AtomBox[]
}

/** The page the walk would draw for `document`: one row per printed line under a header row, all on page 0. */
function drawn(document: TypstDocument, options: { edges?: boolean } = {}): Drawn {
   const lines = treePrintedLines(document, TREE_TABLE_ID) ?? []
   const hasEdges = options.edges !== false
   const table: ClickRegion = {
      id: TREE_TABLE_ID, page: 0, x: COLUMNS[0], y: TABLE_TOP, width: COLUMNS[4] - COLUMNS[0], height: ROW_HEIGHT * (lines.length + 1),
      ...(hasEdges ? { columnLines: COLUMNS, rowLines: Array.from({ length: lines.length + 2 }, (_unused, index) => TABLE_TOP + index * ROW_HEIGHT) } : {}),
   }
   const regions = lines.map((line, index): ClickRegion => ({
      id: TREE_TABLE_ID, page: 0, x: COLUMNS[0] + 4, y: rowTop(index) + 5, width: COLUMNS[4] - COLUMNS[0] - 8, height: 10, copy: [...line.trail],
   }))
   const atomBoxes = lines.map((line, index): AtomBox => ({
      nodeId: TREE_TABLE_ID, field: { kind: 'cell', row: 0, column: 1, header: false }, offset: 0, page: 0,
      x: COLUMNS[1] + 4 + Math.min(line.depth, 5) * INDENT_PT, y: rowTop(index) + 5, width: 90, height: 10, copy: [...line.trail],
   }))
   return { clickMap: [table, ...regions], atomBoxes }
}

function chromeOf(document: TypstDocument, stage: Drawn, selectedCopy: readonly number[] | null, options: { selected?: boolean; column?: number | null; isWindowOpen?: boolean } = {}) {
   return treeChromeByPage({
      document,
      clickMap:     stage.clickMap,
      atomBoxes:    stage.atomBoxes,
      selectedId:   options.selected === false ? null : TREE_TABLE_ID,
      selectedCopy,
      column:       options.column ?? null,
      isWindowOpen: options.isWindowOpen ?? false,
   })
}

/** The document with the range's hide rule moved to its items filter: the same rows leave, with no cue. */
function withRuleAsFilter(document: TypstDocument): TypstDocument {
   return {
      ...document,
      flow: document.flow.map(node => {
         if (node.id !== TREE_TABLE_ID || node.kind !== 'block') return node
         const bindings = (node.rowBindings ?? []).map((binding): TableRowBinding => {
            if (binding.rules?.visibility === undefined) return binding
            const { visibility, ...rules } = binding.rules
            return { ...binding, rules, filter: visibility }
         })
         return { ...node, rowBindings: bindings }
      }),
   }
}

const MARCH = buildTreeInvoiceDocument({ sceneRules: true })
const DEEP = buildTreeInvoiceDocument({ sceneRules: true, activeSample: TREE_SAMPLES.deep })

describe('the ring on the cell clicked in a line of a tree', () => {
   const stage = drawn(MARCH)
   const page = treeChromeOn(chromeOf(MARCH, stage, [0, 1], { column: 3 }), 0)

   it('rings the cell between the column edges and the row edges the page drew', () => {
      expect(page.picked).toEqual({ x: COLUMNS[3], y: rowTop(2), width: COLUMNS[4] - COLUMNS[3], height: ROW_HEIGHT })
   })

   it('shows a dashed linked ring on the same cell of every other printed line, at every level', () => {
      expect(treePrintedLines(MARCH, TREE_TABLE_ID)?.length).toBe(14)
      expect(page.linked).toHaveLength(13)
      expect(page.linked.every(cell => cell.box.x === COLUMNS[3] && cell.box.width === COLUMNS[4] - COLUMNS[3])).toBe(true)
      expect(page.linked.map(cell => cell.box.y)).not.toContain(rowTop(2))
   })

   it('rings the whole line, snapped to its row, where the page gives no cell edges or no column was clicked', () => {
      const unclicked = treeChromeOn(chromeOf(MARCH, stage, [0, 1]), 0)
      expect(unclicked.picked).toEqual({ x: COLUMNS[0], y: rowTop(2), width: COLUMNS[4] - COLUMNS[0], height: ROW_HEIGHT })
      const bare = drawn(MARCH, { edges: false })
      const edgeless = treeChromeOn(chromeOf(MARCH, bare, [0, 1], { column: 3 }), 0)
      expect(edgeless.picked).toEqual({ x: COLUMNS[0], y: rowTop(2) + 5, width: COLUMNS[4] - COLUMNS[0], height: 10 })
   })

   it('draws nothing for the picked line on a table not selected, or selected whole', () => {
      expect(treeChromeOn(chromeOf(MARCH, stage, [0, 1], { selected: false }), 0).picked).toBeNull()
      const whole = treeChromeOn(chromeOf(MARCH, stage, null), 0)
      expect([whole.picked, whole.linked]).toEqual([null, []])
   })

   it('counts the lines the pages compiled so far hold, never more', () => {
      const first = drawn(MARCH)
      const onlyFirstLines: Drawn = { atomBoxes: first.atomBoxes, clickMap: first.clickMap.filter(region => region.copy === undefined || region.copy[0] === 0) }
      const partial = treeChromeOn(chromeOf(MARCH, onlyFirstLines, [0, 1], { column: 1 }), 0)
      expect(partial.linked).toHaveLength(5)
   })
})

describe('the column clicked', () => {
   const stage = drawn(MARCH)

   it('is read from the column edges the page drew', () => {
      const at = (x: number): number | null => treeColumnAt(stage.clickMap, MARCH, TREE_TABLE_ID, 0, x)
      expect([at(60), at(200), at(400), at(500), at(539)]).toEqual([0, 1, 2, 3, 3])
   })

   it('is unknown where the page drew no edges, or the table is not there', () => {
      expect(treeColumnAt(drawn(MARCH, { edges: false }).clickMap, MARCH, TREE_TABLE_ID, 0, 200)).toBeNull()
      expect(treeColumnAt(stage.clickMap, MARCH, TREE_TABLE_ID, 3, 200)).toBeNull()
   })
})

describe('the rows a hide rule keeps off the page', () => {
   const stage = drawn(MARCH)

   it('are named by the twin: their label, what goes with them, and the line they would have followed', () => {
      expect(hiddenTreeCues(MARCH, TREE_TABLE_ID)).toEqual([
         { after: [1, 1], name: 'Die engraving', subItems: 0 },
         { after: [1, 2], name: 'Proofs and samples', subItems: 2 },
      ])
   })

   it('get a hairline under the line before the place they would have held, and a pill naming each, while the table is selected', () => {
      const page = treeChromeOn(chromeOf(MARCH, stage, null), 0)
      const afterFoil = stage.clickMap.findIndex(region => region.copy?.join('.') === '1.1')
      expect(afterFoil).toBeGreaterThan(0)
      expect(page.hidden.map(mark => [mark.y, mark.rows.map(row => row.name)])).toEqual([
         [rowTop(afterFoil - 1) + ROW_HEIGHT, ['Die engraving']],
         [rowTop(afterFoil + 1) + ROW_HEIGHT, ['Proofs and samples']],
      ])
      expect(page.hidden[0]).toMatchObject({ x: COLUMNS[0], width: COLUMNS[4] - COLUMNS[0] })
      expect(page.hidden[1].rows[0].subItems).toBe(2)
   })

   it('show while the Sample data window is open, for a table not selected, and not otherwise', () => {
      expect(treeChromeOn(chromeOf(MARCH, stage, null, { selected: false, isWindowOpen: true }), 0).hidden).toHaveLength(2)
      expect(treeChromeOn(chromeOf(MARCH, stage, null, { selected: false }), 0).hidden).toEqual([])
   })

   it('leave no mark when the items filter drops them: the same rows leave a filter without a cue', () => {
      const filtered = withRuleAsFilter(MARCH)
      expect(treePrintedLines(filtered, TREE_TABLE_ID)).toHaveLength(14)
      expect(hiddenTreeCues(filtered, TREE_TABLE_ID)).toEqual([])
      expect(treeChromeOn(chromeOf(filtered, drawn(filtered), null), 0).hidden).toEqual([])
   })

   it('wait for the page holding the line they follow', () => {
      const first = drawn(MARCH)
      const withoutFoil: Drawn = { atomBoxes: first.atomBoxes, clickMap: first.clickMap.filter(region => region.copy?.join('.') !== '1.1') }
      expect(treeChromeOn(chromeOf(MARCH, withoutFoil, null), 0).hidden.map(mark => mark.rows[0].name)).toEqual(['Proofs and samples'])
   })
})

describe('the indent cap', () => {
   it('draws no line on a sample that never reaches level 6', () => {
      expect(treeChromeOn(chromeOf(MARCH, drawn(MARCH), null), 0).cap).toBeNull()
   })

   it('is an amber line at the text of the first line at the cap, running down the lines at or past it', () => {
      const stage = drawn(DEEP)
      const lines = treePrintedLines(DEEP, TREE_TABLE_ID) ?? []
      const deepIndexes = lines.flatMap((line, index) => (line.depth >= 5 ? [index] : []))
      expect(deepIndexes).toHaveLength(5)
      const cap = treeChromeOn(chromeOf(DEEP, stage, null), 0).cap
      expect(cap).not.toBeNull()
      expect(cap?.level).toBe(6)
      expect(cap?.x).toBe(COLUMNS[1] + 4 + 5 * INDENT_PT - 2)
      expect(cap?.top).toBeLessThan(rowTop(deepIndexes[0]) + 5)
      expect(cap?.bottom).toBeGreaterThan(rowTop(deepIndexes[4]) + 10)
      expect(cap?.tagRight).toBe(COLUMNS[2])
   })

   it('shows only while the table is selected', () => {
      const stage = drawn(DEEP)
      expect(treeChromeOn(chromeOf(DEEP, stage, null, { selected: false, isWindowOpen: true }), 0).cap).toBeNull()
   })
})
