import { describe, expect, it } from 'vitest'

import { regionKey } from '../copyRegions'
import { tableColumnCount } from '../model/bindingOperations'
import { findNode } from '../model/nodeIndex'
import { repeatedRangeOf } from '../model/tableLines'
import { TREE_INDENT_DEPTH_CAP, treeIndentColumn } from '../model/treeBinding'
import { readTestsFile } from '../pressGate/goldenFolder'
import { buildTreeInvoiceDocument, CUSTOM_NUMBERING, TREE_SAMPLES, TREE_TABLE_ID, type TreeInvoiceOptions } from '../pressGate/invoiceTreeDocument'
import { distinctSorted } from '../tableLinesGeometry'
import { hiddenPillGroupWidth, hiddenPillPlacement, treeChromeByPage, treeColumnAt, type PageTreeChrome } from './treeChrome'
import { hiddenTreeCues, treePrintedLines } from './repeatChrome'
import type { AtomBox } from '../atomBoxes'
import type { ClickRegion } from '../compilePreview'
import type { BlockNode, SampleId, TypstDocument } from '../model/types'

// The canvas chrome of a tree table held to the boxes a real compile gives it. The native suite
// (typst_repeat_regions_tests.rs, under UPDATE_PRESS_GATE=1) walks the checked-in tree goldens with the app's own
// region walk and writes the boxes to src-tauri/tests/tree-regions.json: the pages' sizes, the click map and the
// label cells' value boxes. These tests build the same documents, feed those boxes to treeChromeByPage and check the
// rings, the cap line and the hidden-row pills against what the page drew. Page points throughout.

interface Fixture {
   pages:      { widthPt: number; heightPt: number }[]
   clickMap:   ClickRegion[]
   labelAtoms: ClickRegion[]
}

const FIXTURES = JSON.parse(readTestsFile('tree-regions.json')) as Record<string, Fixture>

const SAMPLE_OF_FILE: Record<string, SampleId | undefined> = {
   'march-invoice.json': TREE_SAMPLES.march,
   'full-order.json':    TREE_SAMPLES.full,
   'deep-scope.json':    TREE_SAMPLES.deep,
   'sweep.json':         undefined,
}

// The options each golden folder is built with (treeGate.test.ts).
const OPTIONS_OF_CASE: Record<string, TreeInvoiceOptions> = {
   'tree-invoice':             { sceneRules: true },
   'tree-filter-and-rule':     { filterAndRule: true },
   'tree-hidden-and-filtered': { builtInRules: true },
   'tree-no-strokes':          { sceneRules: true, lines: 'none' },
   'tree-fr':                  { language: 'fr', numbering: 'letters', sceneRules: true },
   'tree-sweep-keep':          { sweep: true, sceneRules: true },
   'tree-sweep-open':          { sweep: true, sceneRules: true, keeps: { repeatOpen: true } },
   'tree-numbering':           { numbering: CUSTOM_NUMBERING, outlineRule: true },
}

interface Stage {
   key:       string
   document:  TypstDocument
   fixture:   Fixture
   atomBoxes: AtomBox[]
   table:     BlockNode
   columns:   number
   indent:    number
}

function stageOf(key: string): Stage {
   const [caseName, sampleFile] = key.split('/')
   const sample = SAMPLE_OF_FILE[sampleFile]
   const document = buildTreeInvoiceDocument({ ...OPTIONS_OF_CASE[caseName], ...(sample === undefined ? {} : { activeSample: sample }) })
   const found = findNode(document, TREE_TABLE_ID)?.node
   if (found === undefined || found.kind !== 'block') throw new Error('the tree table')
   const binding = repeatedRangeOf(found)
   if (binding === null) throw new Error('the tree binding')
   const columns = tableColumnCount(found)
   const indent = treeIndentColumn(binding, found.richRows ?? [], columns)
   const fixture = FIXTURES[key]
   const atomBoxes = fixture.labelAtoms.map((region): AtomBox => ({
      nodeId: TREE_TABLE_ID, field: { kind: 'cell', row: 0, column: indent, header: false }, offset: 0, page: region.page,
      x: region.x, y: region.y, width: region.width, height: region.height, ...(region.copy === undefined ? {} : { copy: region.copy }),
   }))
   return { key, document, fixture, atomBoxes, table: found, columns, indent }
}

const KEYS = Object.keys(FIXTURES)
const STAGES = new Map(KEYS.map(key => [key, stageOf(key)]))

function stage(key: string): Stage {
   const found = STAGES.get(key)
   if (found === undefined) throw new Error(`no fixture ${key}`)
   return found
}

function chromeOf(
   current: Stage,
   options: { selectedCopy?: readonly number[] | null; column?: number | null; isWindowOpen?: boolean; selected?: boolean } = {},
): ReadonlyMap<number, PageTreeChrome> {
   return treeChromeByPage({
      document:     current.document,
      clickMap:     current.fixture.clickMap,
      atomBoxes:    current.atomBoxes,
      selectedId:   options.selected === false ? null : TREE_TABLE_ID,
      selectedCopy: options.selectedCopy ?? null,
      column:       options.column ?? null,
      isWindowOpen: options.isWindowOpen ?? false,
   })
}

function linesOnPages(current: Stage): ClickRegion[] {
   return current.fixture.clickMap.filter(region => region.id === TREE_TABLE_ID && region.copy !== undefined)
}

function wholeOn(current: Stage, page: number): ClickRegion {
   const whole = current.fixture.clickMap.find(region => region.id === TREE_TABLE_ID && region.page === page && region.copy === undefined)
   if (whole === undefined) throw new Error(`no table box on page ${page}`)
   return whole
}

function dotted(trail: readonly number[] | undefined): string {
   return (trail ?? []).join('.')
}

describe('the real tree boxes', () => {
   it.each(KEYS)('%s: the lines the compile boxed are the lines the twin prints, in its order', key => {
      const current = stage(key)
      const boxed: string[] = []
      for (const region of linesOnPages(current).sort((first, second) => first.page - second.page || first.y - second.y)) {
         if (!boxed.includes(dotted(region.copy))) boxed.push(dotted(region.copy))
      }
      const printed = (treePrintedLines(current.document, TREE_TABLE_ID) ?? []).map(line => dotted(line.trail))
      expect(boxed).toEqual(printed)
      expect(printed.length).toBeGreaterThan(0)
   })

   it.each(KEYS)('%s: the page gives every column edge of the table, the keep column\'s collapsed one included', key => {
      const current = stage(key)
      const pages = new Set(linesOnPages(current).map(region => region.page))
      for (const page of pages) {
         const edges = distinctSorted(wholeOn(current, page).columnLines ?? [])
         expect(edges, `page ${page}`).toHaveLength(current.columns + 1)
      }
   })
})

describe('the ring on the cell clicked, on real boxes', () => {
   it.each(KEYS)('%s: lands on the clicked cell, between the page\'s column edges, in the clicked line\'s row', key => {
      const current = stage(key)
      const lines = treePrintedLines(current.document, TREE_TABLE_ID) ?? []
      const trail = lines[Math.min(2, lines.length - 1)].trail
      const region = linesOnPages(current).find(candidate => dotted(candidate.copy) === dotted(trail))
      if (region === undefined) throw new Error('the picked line is boxed')
      const whole = wholeOn(current, region.page)
      const edges = distinctSorted(whole.columnLines ?? [])
      for (let column = 0; column < current.columns; column += 1) {
         const centre = (edges[column] + edges[column + 1]) / 2
         expect(treeColumnAt(current.fixture.clickMap, current.document, TREE_TABLE_ID, region.page, centre), `x ${centre}`).toBe(column)
         const picked = treeChromeByPage({
            document: current.document, clickMap: current.fixture.clickMap, atomBoxes: current.atomBoxes,
            selectedId: TREE_TABLE_ID, selectedCopy: trail, column, isWindowOpen: false,
         }).get(region.page)?.picked
         expect(picked, `column ${column}`).toBeDefined()
         if (picked === undefined || picked === null) continue
         expect(picked.x).toBeCloseTo(edges[column], 1)
         expect(picked.x + picked.width).toBeCloseTo(edges[column + 1], 1)
         // The row's band holds the line's own box and is no taller than a row of the table.
         expect(picked.y).toBeLessThanOrEqual(region.y + 0.05)
         expect(picked.y + picked.height).toBeGreaterThanOrEqual(region.y + region.height - 0.05)
         expect(picked.height).toBeLessThan(region.height + 12)
      }
   })

   it.each(KEYS)('%s: rings the whole row when the click gave no column', key => {
      const current = stage(key)
      const trail = (treePrintedLines(current.document, TREE_TABLE_ID) ?? [])[0].trail
      const region = linesOnPages(current).find(candidate => dotted(candidate.copy) === dotted(trail))
      if (region === undefined) throw new Error('the picked line is boxed')
      const picked = chromeOf(current, { selectedCopy: trail, column: null }).get(region.page)?.picked
      const whole = wholeOn(current, region.page)
      expect(picked?.x).toBeCloseTo(whole.x, 1)
      expect(picked?.width).toBeCloseTo(whole.width, 1)
   })

   it.each(KEYS)('%s: the rings counted are the lines printed, the picked line once, no line ringed twice', key => {
      const current = stage(key)
      const lines = treePrintedLines(current.document, TREE_TABLE_ID) ?? []
      const trail = lines[Math.floor(lines.length / 2)].trail
      const chrome = chromeOf(current, { selectedCopy: trail, column: 1 })
      let picked = 0
      const linkedKeys: string[] = []
      for (const page of chrome.values()) {
         if (page.picked !== null) picked += 1
         linkedKeys.push(...page.linked.map(cell => cell.key))
      }
      expect(picked).toBe(1)
      expect(linkedKeys).toHaveLength(lines.length - 1)
      expect(new Set(linkedKeys).size).toBe(linkedKeys.length)
      const trails = linkedKeys.map(linkedKey => linkedKey.split('#')[1])
      expect(trails).not.toContain(dotted(trail))
      expect(new Set(trails).size).toBe(trails.length)
   })
})

describe('the open rows printed again, on real boxes', () => {
   const current = stage('tree-sweep-open/sweep.json')

   it('are boxed on more than one page, and the rings still count each line once', () => {
      const pagesOf = new Map<string, number[]>()
      for (const region of linesOnPages(current)) pagesOf.set(dotted(region.copy), [...(pagesOf.get(dotted(region.copy)) ?? []), region.page])
      const repeated = [...pagesOf].filter(([, pages]) => pages.length > 1)
      expect(repeated.length).toBeGreaterThan(0)
      for (const [trailText] of repeated) {
         const trail = trailText.split('.').map(Number)
         const chrome = chromeOf(current, { selectedCopy: trail, column: 1 })
         const rings: string[] = []
         for (const [page, pageChrome] of chrome) {
            if (pageChrome.picked !== null) rings.push(`${trailText}@${page}`)
            for (const cell of pageChrome.linked) rings.push(cell.key)
         }
         const lineCount = (treePrintedLines(current.document, TREE_TABLE_ID) ?? []).length
         expect(rings, trailText).toHaveLength(lineCount)
         // The repeated line is ringed on the earliest page only, never again on the later ones it prints on again.
         const ofRepeated = rings.filter(ring => ring === `${trailText}@${Math.min(...(pagesOf.get(trailText) ?? []))}` || ring.endsWith(`#${trailText}`))
         expect(ofRepeated, trailText).toHaveLength(1)
      }
   })

   it('rings a line on the page it prints on first when a repeat of a line above it is picked', () => {
      const keys = new Set(linesOnPages(current).map(region => regionKey(region)))
      const lines = treePrintedLines(current.document, TREE_TABLE_ID) ?? []
      const chrome = chromeOf(current, { selectedCopy: lines[0].trail, column: 2 })
      for (const pageChrome of chrome.values()) for (const cell of pageChrome.linked) expect(keys.has(cell.key)).toBe(true)
   })
})

describe('the indent cap, on real boxes', () => {
   it.each(['tree-invoice/deep-scope.json', 'tree-no-strokes/deep-scope.json'])('%s: runs down the lines at or past the cap, left of their text', key => {
      const current = stage(key)
      const lines = treePrintedLines(current.document, TREE_TABLE_ID) ?? []
      const deepTrails = lines.filter(line => line.depth >= TREE_INDENT_DEPTH_CAP).map(line => dotted(line.trail))
      expect(deepTrails.length).toBeGreaterThan(0)
      const cap = chromeOf(current).get(0)?.cap
      expect(cap).toBeDefined()
      if (cap === undefined || cap === null) return
      const deepBoxes = linesOnPages(current).filter(region => deepTrails.includes(dotted(region.copy)))
      const first = current.atomBoxes.find(box => dotted(box.copy) === deepTrails[0])
      const whole = wholeOn(current, 0)
      const edges = distinctSorted(whole.columnLines ?? [])
      expect(cap.level).toBe(TREE_INDENT_DEPTH_CAP + 1)
      expect(first).toBeDefined()
      expect(cap.x).toBeLessThan(first?.x ?? 0)
      expect(cap.x).toBeGreaterThan(edges[current.indent])
      expect(cap.top).toBeLessThanOrEqual(Math.min(...deepBoxes.map(region => region.y)))
      expect(cap.bottom).toBeGreaterThanOrEqual(Math.max(...deepBoxes.map(region => region.y + region.height)))
      expect(cap.tagRight).toBeCloseTo(edges[current.indent + 1], 1)
      expect(cap.tagRight).toBeLessThan(current.fixture.pages[0].widthPt)
   })

   it.each(['tree-invoice/march-invoice.json', 'tree-no-strokes/march-invoice.json', 'tree-fr/march-invoice.json'])('%s: draws none on a sample that never reaches level 6', key => {
      expect(chromeOf(stage(key)).get(0)?.cap ?? null).toBeNull()
   })

   it('draws none while the table is not selected', () => {
      expect(chromeOf(stage('tree-invoice/deep-scope.json'), { selected: false, isWindowOpen: true }).get(0)?.cap ?? null).toBeNull()
   })
})

describe('the hidden-row cues, on real boxes', () => {
   const HIDING = KEYS.filter(key => hiddenTreeCues(stage(key).document, TREE_TABLE_ID).length > 0)

   it('are present in the cases the rules hide a row in', () => {
      expect(HIDING).toContain('tree-invoice/march-invoice.json')
      expect(HIDING).toContain('tree-sweep-open/sweep.json')
   })

   it.each(HIDING)('%s: a hairline across the table at a row edge of its page, a pill per hidden row', key => {
      const current = stage(key)
      const cues = hiddenTreeCues(current.document, TREE_TABLE_ID)
      const chrome = chromeOf(current)
      const marks = [...chrome.entries()].flatMap(([page, pageChrome]) => pageChrome.hidden.map(mark => ({ page, mark })))
      expect(marks.flatMap(({ mark }) => mark.rows)).toHaveLength(cues.length)
      for (const { page, mark } of marks) {
         const whole = wholeOn(current, page)
         expect(mark.x).toBeCloseTo(whole.x, 1)
         expect(mark.width).toBeCloseTo(whole.width, 1)
         expect(mark.y).toBeGreaterThanOrEqual(whole.y - 0.05)
         expect(mark.y).toBeLessThanOrEqual(whole.y + whole.height + 0.05)
         const edges = whole.rowLines ?? []
         expect(edges.some(edge => Math.abs(edge - mark.y) < 0.06), `row edge near ${mark.y}`).toBe(true)
      }
   })

   it.each(HIDING)('%s: the pills stay inside the page at every zoom, right of the table when the margin holds them', key => {
      const current = stage(key)
      const marks = [...chromeOf(current).entries()].flatMap(([page, pageChrome]) => pageChrome.hidden.map(mark => ({ page, mark })))
      for (const { page, mark } of marks) {
         const pageWidthPt = current.fixture.pages[page].widthPt
         for (const scale of [0.6, 1, 1.5, 2.5]) {
            const placement = hiddenPillPlacement(mark, pageWidthPt, scale)
            const tableRight = (mark.x + mark.width) * scale
            const width = Math.min(hiddenPillGroupWidth(mark), placement.maxWidth)
            if (placement.isInside) {
               // Ending on the table's right edge: the group's left edge falls inside the table, however many pills.
               expect(placement.left).toBeLessThanOrEqual(tableRight)
               expect(placement.left - width).toBeGreaterThanOrEqual(mark.x * scale)
            } else {
               expect(placement.left).toBeGreaterThan(tableRight)
               expect(placement.left + width).toBeLessThanOrEqual(pageWidthPt * scale)
            }
         }
      }
   })

   it('end on the table\'s edge at the sweep\'s narrow margin, whatever the zoom', () => {
      const current = stage('tree-sweep-open/sweep.json')
      const marks = [...chromeOf(current).values()].flatMap(pageChrome => pageChrome.hidden)
      expect(marks.length).toBeGreaterThan(0)
      for (const mark of marks) {
         for (const scale of [1, 2]) expect(hiddenPillPlacement(mark, current.fixture.pages[0].widthPt, scale).isInside).toBe(true)
      }
   })

   it('sit right of the table when the page has the room', () => {
      const current = stage('tree-invoice/march-invoice.json')
      const [mark] = [...chromeOf(current).values()].flatMap(pageChrome => pageChrome.hidden)
      expect(hiddenPillPlacement(mark, current.fixture.pages[0].widthPt + 400, 1).isInside).toBe(false)
   })

   it('show for every tree table while the Sample data window is open, with no table selected', () => {
      const current = stage('tree-invoice/march-invoice.json')
      const open = chromeOf(current, { selected: false, isWindowOpen: true })
      expect([...open.values()].flatMap(pageChrome => pageChrome.hidden).length).toBeGreaterThan(0)
      expect([...chromeOf(current, { selected: false }).values()].flatMap(pageChrome => pageChrome.hidden)).toHaveLength(0)
   })
})
