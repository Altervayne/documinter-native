// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstEditingProvider, type TypstColumnFacts, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstColumnWidthsField } from './TypstColumnWidthsField'
import { TypstGridInspector } from './TypstGridInspector'
import { findNode } from '../lib/typst/model/nodeIndex'
import { flowDocument, leaf } from '../lib/typst/emitTestDocuments'
import type { NodeOperations } from '../hooks/useTypstNodeOperations'
import type { GridNode, NodeId, OperationResult, TrackSize, TypstDocument } from '../lib/typst/model/types'

// The Block panel's Column widths list on a table (Auto, Share, a percentage) and the grid panel's column count,
// over a stand-in editing seam that applies each commit.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const MM = 72 / 25.4

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

function start(): TypstDocument {
   const grid: GridNode = {
      kind: 'grid', id: 'parties', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
      cells: [{ id: 'left', body: [leaf('bill', 'p')] }, { id: 'right', body: [leaf('details', 'p')] }],
   }
   return flowDocument([grid, leaf('items', 'table', {
      richHeaders: [[{ text: '#' }], [{ text: 'Description' }], [{ text: 'Share' }]],
      columnWidths: [{ kind: 'auto' }, { kind: 'fr', value: 1 }, { kind: 'percent', value: 20 }],
   })])
}

/** Runs a commit on the latest document and records it, as the app's edit choke point does. */
function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly NodeId[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness({ nodeId, facts }: { nodeId: NodeId; facts: TypstColumnFacts | null }) {
   const [document, setDocument] = useState(scene.document)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      canvasFacts: { pageMasterIds: [], warnOverflowCount: 0, columns: facts },
   } as unknown as TypstEditing
   const grid = findNode(document, 'parties')?.node as GridNode
   const body = nodeId === 'parties'
      ? createElement(TypstGridInspector, { grid, operations: { patchNode: () => {} } as unknown as NodeOperations })
      : createElement(TypstColumnWidthsField, { nodeId, hint: 'Hint' })
   return createElement(TypstEditingProvider, { value: editing, children: body })
}

function render(nodeId: NodeId, facts: TypstColumnFacts | null = null): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness, { nodeId, facts }) })))
}

function row(column: number): Element {
   const element = container.querySelector(`[data-column-width-row="${column}"]`)
   if (element === null) throw new Error(`no row ${column}`)
   return element
}

function click(scope: Element, label: string): void {
   const button = Array.from(scope.querySelectorAll('button')).find(candidate => candidate.textContent === label)
   if (button === undefined) throw new Error(`no ${label} button`)
   act(() => button.click())
}

function tracksOf(id: NodeId): TrackSize[] | undefined {
   const node = findNode(scene.document, id)?.node
   return node?.kind === 'grid' ? node.columns : node?.kind === 'block' ? node.columnWidths : undefined
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   scene.document = start()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the Column widths list', () => {
   it('names each column and shows its kind and number, a percentage as Fixed in percent, auto without a number', () => {
      render('items')
      expect(row(1).textContent).toContain('Description')
      const selected = (column: number): string | null | undefined => row(column).querySelector('[aria-checked="true"]')?.textContent
      expect([0, 1, 2].map(selected)).toEqual(['Auto', 'Share', 'Fixed'])
      expect((row(0).querySelector('input') as HTMLInputElement).disabled).toBe(true)
      expect(row(2).textContent).toContain('%')
   })

   it('sets a column Fixed at the width the page shows, one undo step', () => {
      render('items', { nodeId: 'items', widthsPt: [21.3 * MM, 120 * MM, 34 * MM], previewTracks: null })
      click(row(0), 'Fixed')
      expect(commits).toEqual(['typst-prop:items:columns'])
      expect(tracksOf('items')?.[0]).toEqual({ kind: 'length', length: { unit: 'mm', value: 21 } })
   })

   it('follows the widths a divider drag is previewing', () => {
      render('items', { nodeId: 'items', widthsPt: [null, null, null], previewTracks: [{ kind: 'length', length: { unit: 'mm', value: 12 } }, { kind: 'fr', value: 1 }, { kind: 'auto' }] })
      expect((row(0).querySelector('input') as HTMLInputElement).value).toBe('12')
   })
})

describe('the grid panel', () => {
   it('adds a column from the column count, keeping every cell', () => {
      render('parties')
      click(container, '3')
      expect(tracksOf('parties')).toHaveLength(3)
      expect((findNode(scene.document, 'parties')?.node as GridNode).cells.map(cell => cell.body.length)).toEqual([1, 1, 1])
      expect(commits).toEqual(['typst-structure'])
   })
})
