// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useTypingSpikeInput } from './useTypingSpikeInput'
import { spikeKeyAction } from '../../lib/typst/typingSpike/caretKeys'
import type { TextSplice } from '../../lib/typst/model/textEdits'

// The spike's input on a surface wired like the page canvas: the canvas's own keydown handler (Delete and Backspace
// remove the selected block, the arrows nudge it) is a recording stand-in. With a caret, no key reaches it, wherever
// the focus is; without one, it has its keys back. jsdom has no EditContext, so the input is the hidden textarea.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const TEXT = 'abcd'
const OFFSET = 2

let container: HTMLDivElement
let root: Root
let canvasKeys: string[]
let splices: TextSplice[]

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   canvasKeys = []
   splices = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

function Canvas({ hasCaret }: { hasCaret: boolean }) {
   const [canvas, setCanvas] = useState<HTMLDivElement | null>(null)
   const { attach, textareaProps } = useTypingSpikeInput({
      rootRef:  { current: canvas },
      offset:   hasCaret ? OFFSET : null,
      text:     hasCaret ? TEXT : null,
      onSplice: splice => splices.push(splice),
      onOffset: () => {},
      onKey:    (event, edit) => {
         const action = spikeKeyAction(event, { offset: OFFSET, prefersEnd: false, goalX: null }, { modelText: TEXT, shownText: TEXT, printing: null })
         if (action?.kind === 'splice') edit(action.splice)
         return action !== null
      },
      boundsOf: () => null,
   })
   return createElement('div', { ref: setCanvas, tabIndex: -1, 'data-canvas': '', onKeyDown: (event: { key: string }) => canvasKeys.push(event.key) },
      createElement('button', { type: 'button', 'data-region-id': 'p1' }, 'region'),
      hasCaret ? createElement('textarea', { ref: attach, ...textareaProps }) : null)
}

function render(hasCaret: boolean): void {
   act(() => root.render(createElement(Canvas, { hasCaret })))
}

/** Presses `key` on `target` and reports whether its default was prevented. */
function press(target: Element, key: string): boolean {
   const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
   act(() => { target.dispatchEvent(event) })
   return event.defaultPrevented
}

function element(selector: string): Element {
   const found = container.querySelector(selector)
   if (found === null) throw new Error(`no ${selector}`)
   return found
}

describe('the typing spike input', () => {
   it('keeps Backspace from the canvas when the focus is on a region, removes one character and takes the focus back', () => {
      render(true)
      expect(press(element('button'), 'Backspace')).toBe(true)
      expect(canvasKeys).toEqual([])
      expect(splices).toEqual([{ offset: 1, deleteLength: 1, insert: '' }])
      expect(document.activeElement).toBe(element('textarea'))
   })

   it('keeps the arrows from the canvas, pressed on it or on nothing', () => {
      render(true)
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
         expect(press(element('[data-canvas]'), key)).toBe(true)
         expect(press(document.body, key)).toBe(true)
      }
      expect(canvasKeys).toEqual([])
   })

   it('stops every key at the input itself', () => {
      render(true)
      const input = element('textarea')
      for (const key of ['Delete', 'ArrowDown', 'Enter', 'Home', 'x']) press(input, key)
      expect(canvasKeys).toEqual([])
      expect(splices).toEqual([{ offset: 2, deleteLength: 1, insert: '' }, { offset: 2, deleteLength: 0, insert: '\n' }])
   })

   it('types a character pressed off the input at the caret', () => {
      render(true)
      press(element('button'), 'x')
      expect(splices).toEqual([{ offset: 2, deleteLength: 0, insert: 'x' }])
      expect(canvasKeys).toEqual([])
   })

   it('leaves a key aimed at a field outside the canvas alone', () => {
      render(true)
      const outside = document.createElement('input')
      document.body.appendChild(outside)
      expect(press(outside, 'Backspace')).toBe(false)
      expect(splices).toEqual([])
      outside.remove()
   })

   it('gives the canvas its keys back once the caret is gone', () => {
      render(true)
      render(false)
      press(element('button'), 'Backspace')
      press(element('[data-canvas]'), 'ArrowUp')
      expect(canvasKeys).toEqual(['Backspace', 'ArrowUp'])
      expect(splices).toEqual([])
   })
})
