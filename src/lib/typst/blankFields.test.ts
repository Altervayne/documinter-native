import { describe, expect, it } from 'vitest'

import { echoGate, planEcho } from './echo/echoPlan'
import { readTestsFile } from './pressGate/goldenFolder'
import { caretRectAt, offsetAtPoint, printingsOf } from './textGeometry'
import { readingOrder, tabLanding, tabTarget } from './typableFields'
import { buildBlanksDocument } from './typingFixtures'
import type { FieldGeometry } from './compilePreview'

// Empty fields as the caret meets them, over the geometry the native walk gives the blanks fixture
// (typst_text_geometry_tests.rs writes it to typing-geometry/captured/): each empty field prints one line holding one
// zero-width cluster at offset 0, from the hidden marker the preview prints in it.

const FIELDS = (JSON.parse(readTestsFile('typing-geometry/captured/blanks.json')) as { fields: FieldGeometry[] }).fields
const DOCUMENT = buildBlanksDocument()
const empty = (): string => ''

function blankOf(node: string, key: string): FieldGeometry {
   const geometry = FIELDS.find(field => field.node === node && field.field === key)
   if (geometry === undefined) throw new Error(`${node} ${key} prints no line`)
   return geometry
}

describe('an empty field', () => {
   it('has a caret at its start on a line of its own', () => {
      for (const [node, key] of [['empty', 'body'], ['slot', 'body'], ['title', 'body'], ['list', 'item:1'], ['checks', 'item:1'], ['table', 'cell:1:1']]) {
         const geometry = blankOf(node, key)
         const [printing] = printingsOf(FIELDS, node, key)
         const rect = caretRectAt(printing, 0)
         expect(rect, `${node} ${key}`).toEqual({ page: geometry.page, x: geometry.lines[0].clusters[0][2], top: geometry.lines[0].top, height: geometry.lines[0].height })
      }
   })

   it('takes a click anywhere right of its start in its cell, not the next cell\'s text', () => {
      const blank = blankOf('table', 'cell:1:0').lines[0]
      const next = blankOf('table', 'cell:1:1').lines[0]
      const filled = blankOf('table', 'cell:0:0').lines[0]
      const y = blank.top + blank.height / 2
      for (const x of [blank.clusters[0][2] + 1, (blank.clusters[0][2] + next.clusters[0][2]) / 2, next.clusters[0][2] - 1]) {
         expect(offsetAtPoint(FIELDS, 0, { x, y }, empty, 'table'), `x ${x}`).toMatchObject({ field: 'cell:1:0', offset: 0 })
      }
      expect(offsetAtPoint(FIELDS, 0, { x: next.clusters[0][2] + 4, y }, empty, 'table')).toMatchObject({ field: 'cell:1:1', offset: 0 })
      const beside = blankOf('table', 'cell:0:1').lines[0]
      expect(offsetAtPoint(FIELDS, 0, { x: beside.clusters[0][2] + 4, y: filled.top + filled.height / 2 }, empty, 'table')).toMatchObject({ field: 'cell:0:1', offset: 0 })
   })

   it('is a Tab stop in row order, landing with its caret drawn', () => {
      const cells = readingOrder(DOCUMENT, FIELDS).flatMap(stop => (stop.kind === 'field' && stop.nodeId === 'table' ? [stop.field] : []))
      expect(cells.slice(0, 6)).toEqual([
         { kind: 'tableHeader', column: 0 }, { kind: 'tableHeader', column: 1 },
         { kind: 'tableCell', row: 0, column: 0 }, { kind: 'tableCell', row: 0, column: 1 },
         { kind: 'tableCell', row: 1, column: 0 }, { kind: 'tableCell', row: 1, column: 1 },
      ])
      const stop = tabTarget(DOCUMENT, 'focused', FIELDS, { nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 0 } }, 1)
      expect(stop).toMatchObject({ nodeId: 'table', field: { kind: 'tableCell', row: 0, column: 1 } })
      if (stop === null) return
      expect(tabLanding(stop)).toBe('select')
      expect(caretRectAt(printingsOf(FIELDS, 'table', 'cell:0:1')[0], 0)).not.toBeNull()
   })

   it('plans the echo of its first character at its start, and holds it: a single line shows no setting yet', () => {
      // The captured geometry leaves the echo's runs out: the marker's own run, as the walk gives it, has no width.
      const [printing] = printingsOf(FIELDS, 'empty', 'body')
      const withRun = printing.map(entry => ({ ...entry, lines: entry.lines.map(line => ({ ...line, runs: [{ x: line.clusters[0][2], width: 0, font: 0, size: 10.5, fill: '#000000' }] })) }))
      const plan = planEcho(withRun, 1, '', 'a')
      if (typeof plan === 'string') throw new Error(plan)
      expect(plan.caretX).toBe(blankOf('empty', 'body').lines[0].clusters[0][2])
      expect(echoGate(plan, 5, undefined, 400)).toEqual({ shows: false, reason: 'setting not seen yet' })
   })
})
