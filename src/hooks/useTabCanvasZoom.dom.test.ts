// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTabCanvasZoom, type TabCanvasZoom } from './useTabCanvasZoom'
import { useTypstEditingState, type TypstEditingState } from './useTypstEditingState'
import { buildTypstFixture } from '../lib/typst/model/fixtures'

// The page zoom is a view of each open tab, kept beside the tab's editing state (which starts over on a tab switch)
// rather than in it, and never in the document.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let zoom: TabCanvasZoom
let editing: TypstEditingState

const typst = buildTypstFixture()

function Probe({ activeTabKey, openTabKeys }: { activeTabKey: string | null; openTabKeys: string[] }) {
   const current = useTabCanvasZoom(activeTabKey, openTabKeys)
   const editingState = useTypstEditingState(activeTabKey, typst)
   useEffect(() => {
      zoom = current
      editing = editingState
   })
   return null
}

function render(activeTabKey: string | null, openTabKeys: string[]): void {
   act(() => root.render(createElement(Probe, { activeTabKey, openTabKeys })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the zoom of each open tab', () => {
   it('starts at fit width', () => {
      render('first', ['first'])
      expect(zoom.zoom).toEqual({ kind: 'fitWidth' })
   })

   it('is kept per tab across a tab switch, while the selection starts over', () => {
      render('first', ['first', 'second'])
      act(() => zoom.setZoom({ kind: 'percent', percent: 200 }))
      act(() => editing.select('paragraph'))
      render('second', ['first', 'second'])
      expect(zoom.zoom).toEqual({ kind: 'fitWidth' })
      act(() => zoom.setZoom({ kind: 'fitPage' }))
      render('first', ['first', 'second'])
      expect(zoom.zoom).toEqual({ kind: 'percent', percent: 200 })
      expect(editing.selectedId).toBeNull()
      render('second', ['first', 'second'])
      expect(zoom.zoom).toEqual({ kind: 'fitPage' })
   })

   it('goes with its tab when the tab closes', () => {
      render('first', ['first', 'second'])
      act(() => zoom.setZoom({ kind: 'percent', percent: 50 }))
      render('second', ['second'])
      render('first', ['first', 'second'])
      expect(zoom.zoom).toEqual({ kind: 'fitWidth' })
   })
})
