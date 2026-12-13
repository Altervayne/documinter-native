// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { createCompileProgressStore, type CompileProgressStore } from '../hooks/useTypstCompile'
import { createTextCaretStore, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { createPageHostStore, type PageHostStore } from '../lib/typst/pageHosts'
import { TypstPendingChip } from './TypstPendingChip'
import type { FieldGeometry } from '../lib/typst/compilePreview'
import type { EchoCaret } from '../lib/typst/echoSpike/echoPlan'
import type { TypstDocument } from '../lib/typst/model/types'
import type { EchoLayer } from '../organisms/EchoSpike/echoLayer'

// The pending chip over a paragraph printed on one line of page 0: it shows once the oldest pending key is 120 ms
// old, stays 200 ms, says nothing for text the echo draws, and carries an open composition's preedit at once.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SHOWN = 'Bonjour'

const GEOMETRY: FieldGeometry[] = [{
   page:  0,
   node:  'paragraph',
   field: 'body',
   lines: [{ top: 60, baseline: 70, height: 12, clusters: [...'Bonjour'].map((_, index) => [index, index + 1, 60 + index * 10, 10]) }],
}]

const FIELD_DOCUMENT = {} as TypstDocument
const TARGET = { nodeId: 'paragraph', field: { kind: 'richText' }, copy: null } as const

function fieldOf(modelText: string): EditedField {
   return { target: TARGET, key: 'body', modelText, shownText: SHOWN, fields: GEOMETRY, defaultPage: 0, document: FIELD_DOCUMENT }
}

let container: HTMLDivElement
let root: Root
let store: TextCaretStore
let hosts: PageHostStore
let progress: CompileProgressStore
let isEchoCovering = false

/** An echo layer that draws nothing but says whether it stands over the typed text. */
function echoLayer(): EchoLayer {
   return {
      caret:     (): EchoCaret | null => null,
      subscribe: () => () => {},
      covers:    () => isEchoCovering,
   } as unknown as EchoLayer
}

function Page() {
   const [element, setElement] = useState<HTMLDivElement | null>(null)
   useLayoutEffect(() => {
      if (element === null) return
      hosts.set(0, { element, scale: 1 })
      return () => hosts.remove(0, element)
   }, [element])
   return createElement('div', { ref: setElement, 'data-page-index': 0, 'data-page-width-pt': 600, 'data-page-height-pt': 800, 'data-page-density-width': 600 })
}

function render(field: EditedField, echo: EchoLayer | null = null): void {
   const children = createElement(Fragment, null, createElement(Page), createElement(TypstPendingChip, { store, field, hosts, echo, progress }))
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children })))
}

function place(offset: number, preedit?: string): void {
   act(() => store.set({
      target:    TARGET,
      selection: { anchor: offset, caret: { offset, prefersEnd: false, goalX: null } },
      page:      0,
      serial:    (store.get()?.serial ?? 0) + 1,
      ...(preedit === undefined ? {} : { preedit }),
   }))
}

function chip(): HTMLElement | null {
   return container.querySelector<HTMLElement>('[role="status"]')
}

function wait(ms: number): void {
   act(() => { vi.advanceTimersByTime(ms) })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   vi.useFakeTimers()
   Object.assign(window, { devicePixelRatio: 1 })
   store = createTextCaretStore()
   hosts = createPageHostStore()
   progress = createCompileProgressStore()
   isEchoCovering = false
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   vi.useRealTimers()
})

describe('the pending chip', () => {
   it('shows the typed text under the caret once the oldest key is 120 ms old, and tells the compile status', () => {
      place(9)
      render(fieldOf('Bonjour ok'))
      expect(chip()).toBeNull()
      wait(100)
      expect(chip()).toBeNull()
      wait(30)
      expect(chip()?.textContent).toBe(' ok')
      expect(chip()?.title).toBe('Typed, not on the page yet')
      expect(chip()?.style.top).toBe('78px')
      expect(progress.get().isTypingBehind).toBe(true)
   })

   it('never shows for a page that catches up inside the delay', () => {
      place(9)
      render(fieldOf('Bonjour ok'))
      wait(60)
      render(fieldOf(SHOWN))
      wait(300)
      expect(chip()).toBeNull()
      expect(progress.get().isTypingBehind).toBe(false)
   })

   it('stays at least 200 ms after the page catches up, then goes', () => {
      place(9)
      render(fieldOf('Bonjour ok'))
      wait(130)
      render(fieldOf(SHOWN))
      wait(150)
      expect(progress.get().isTypingBehind).toBe(false)
      wait(100)
      expect(chip()).toBeNull()
   })

   it('says nothing for text the echo draws', () => {
      isEchoCovering = true
      place(9)
      render(fieldOf('Bonjour ok'), echoLayer())
      wait(500)
      expect(chip()).toBeNull()
      expect(progress.get().isTypingBehind).toBe(false)
   })

   it('shows the last 20 characters from a word start after an ellipsis past 24', () => {
      place(40)
      render(fieldOf(`Bonjour ${'mots '.repeat(7)}fin`))
      wait(130)
      const text = chip()?.textContent ?? ''
      expect(text.startsWith('...')).toBe(true)
      expect(text.length).toBeLessThanOrEqual(23)
      expect(text.endsWith('fin')).toBe(true)
   })

   it('draws an open composition at once, underlined, with no wait and no status change', () => {
      place(7, 'ê')
      render(fieldOf(SHOWN))
      expect(chip()?.querySelector('u')?.textContent).toBe('ê')
      expect(progress.get().isTypingBehind).toBe(false)
   })
})
