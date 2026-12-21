// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import type { DiagnosticLine } from '../lib/typst/blockDiagnostics'
import { TypstDiagnosticsStrip } from './TypstDiagnosticsStrip'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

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

function draw(lines: DiagnosticLine[]) {
   const onGoToError = vi.fn()
   const onReplacePageBreak = vi.fn()
   const strip = createElement(TypstDiagnosticsStrip, { tone: 'error', title: '1 block quarantined', lines, onGoToError, onReplacePageBreak })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: strip })))
   return { onGoToError, onReplacePageBreak }
}

function buttonNamed(name: string): HTMLButtonElement | undefined {
   return Array.from(container.querySelectorAll('button')).find(button => button.textContent === name)
}

describe('the error strip of a raw block', () => {
   it('offers Replace with Page break block beside Go to error on a line that carries the action', () => {
      const { onGoToError, onReplacePageBreak } = draw([{ message: 'Page breaks belong to the flow.', blockId: 'raw', canReplacePageBreak: true }])
      act(() => buttonNamed('Replace with Page break block')?.click())
      expect(onReplacePageBreak).toHaveBeenCalledWith('raw')
      act(() => buttonNamed('Go to error')?.click())
      expect(onGoToError).toHaveBeenCalledWith('raw')
   })

   it('offers only Go to error on a line without the action', () => {
      draw([{ message: 'unclosed delimiter', blockId: 'raw' }])
      expect(buttonNamed('Replace with Page break block')).toBeUndefined()
      expect(buttonNamed('Go to error')).toBeDefined()
   })
})
