// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstColumnDividers } from './TypstColumnDividers'
import type { ColumnDividersView } from '../lib/typst/columnDividerView'

// A table part on a page at one pixel per point: a resolved divider and an unresolved one.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let started: number[]
let resets: number[]

const TABLE: ColumnDividersView = {
   kind:     'table',
   box:      { x: 50, y: 200, width: 480, height: 300 },
   dividers: [
      { index: 0, x: 70, resolved: false, isDragging: false, leftChip: '#: auto', rightChip: 'Description: 1fr' },
      { index: 1, x: 470, resolved: true, isDragging: false, leftChip: 'Description: 1fr, 141.1 mm', rightChip: 'Qty: auto, 21.2 mm' },
   ],
   columnChips:  [],
   cellOutlines: [],
   chipY:        null,
}

const GRID: ColumnDividersView = {
   kind:         'grid',
   box:          { x: 50, y: 100, width: 480, height: 60 },
   dividers:     [{ index: 0, x: 290, resolved: true, isDragging: false, leftChip: '1fr, 79.7 mm', rightChip: '1fr, 79.7 mm' }],
   columnChips:  [{ centerX: 163, text: '1fr, 79.7 mm' }, { centerX: 417, text: '1fr, 79.7 mm' }],
   cellOutlines: [{ x: 50, width: 225.8 }, { x: 304.2, width: 225.8 }],
   chipY:        null,
}

function render(view: ColumnDividersView): void {
   act(() => root.render(createElement(TypstColumnDividers, {
      view,
      scale:          1,
      dividerTitle:   'Drag to change the column widths.',
      unresolvedHint: 'Set this column to Share or Fixed in the Block panel to drag it',
      onDragStart:    index => started.push(index),
      onReset:        index => resets.push(index),
   })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   started = []
   resets = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('TypstColumnDividers', () => {
   it('gives a resolved boundary a grip and an unresolved one a dimmed line that explains itself on hover', () => {
      render(TABLE)
      expect(container.querySelectorAll('[data-column-divider]')).toHaveLength(1)
      const dimmed = container.querySelector('[data-column-divider-unresolved="0"]')
      expect(dimmed).not.toBeNull()
      expect(container.textContent).not.toContain('Share or Fixed')
      act(() => { dimmed?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
      expect(container.textContent).toContain('Set this column to Share or Fixed in the Block panel to drag it')
   })

   it('shows a table divider its two chips on hover, and hands on a press and a double-click', () => {
      render(TABLE)
      const divider = container.querySelector('[data-column-divider="1"]')
      act(() => { divider?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
      expect(container.textContent).toContain('Description: 1fr, 141.1 mm')
      expect(container.textContent).toContain('Qty: auto, 21.2 mm')
      act(() => { divider?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })) })
      act(() => { divider?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
      expect(started).toEqual([1])
      expect(resets).toEqual([1])
   })

   it('puts a grid chip under each column and outlines its cells, at rest', () => {
      render(GRID)
      expect(container.querySelectorAll('[data-column-cell]')).toHaveLength(2)
      expect(Array.from(container.querySelectorAll('[data-column-chip]')).map(chip => chip.textContent)).toEqual(['1fr, 79.7 mm', '1fr, 79.7 mm'])
   })
})
