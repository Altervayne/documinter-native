// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { MathBuilderModal } from './MathBuilderModal'

// The math builder opened from inside an editor window, which keeps a transform and clips: it must sit on the
// app's modal layer, not inside the window.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let windowBody: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   windowBody = document.createElement('div')
   windowBody.style.transform = 'scale(1)'
   windowBody.style.overflow = 'hidden'
   document.body.appendChild(windowBody)
   root = createRoot(windowBody)
})

afterEach(() => {
   act(() => root.unmount())
   windowBody.remove()
})

describe('MathBuilderModal', () => {
   it('renders on the body at the modal layer, outside the window that opened it', () => {
      const modal = createElement(MathBuilderModal, { kind: 'matrix', onInsert: () => {}, onClose: () => {} })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: modal })))
      const overlay = Array.from(document.body.querySelectorAll('div')).find(element => element.classList.contains('z-[10000]'))
      expect(overlay).toBeDefined()
      expect(windowBody.contains(overlay ?? null)).toBe(false)
      expect(overlay?.parentElement).toBe(document.body)
   })
})
