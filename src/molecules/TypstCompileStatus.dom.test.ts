// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { failedPreviewResult } from '../lib/typst/compilePreview'
import { TypstCompileStatus } from './TypstCompileStatus'

// A failed compile that leaves the last good page on screen: the status turns red, and a click on it shows Typst's
// message and what the failure means for what was typed.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function render(hasLastGoodResult: boolean): void {
   const children = createElement(TypstCompileStatus, { result: failedPreviewResult(['error: unknown variable: nom']), hasLastGoodResult, isCompileSlow: false })
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children })))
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

describe('the failed status', () => {
   it('opens Typst\'s message and the kept-typing sentence on a click, and closes on Escape', () => {
      render(true)
      const status = container.querySelector<HTMLElement>('[role="status"]')
      expect(status?.textContent).toBe('Failed: showing last good version')
      expect(document.body.textContent).not.toContain('Everything typed since is kept')

      act(() => status?.click())
      expect(document.body.textContent).toContain('error: unknown variable: nom')
      expect(document.body.textContent).toContain('The page shows the last version that compiled. Everything typed since is kept and lands with the next good compile.')

      act(() => { document.body.querySelector('[role="dialog"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(document.body.textContent).not.toContain('Everything typed since is kept')
   })

   it('is a plain status with no last good page to keep', () => {
      render(false)
      expect(container.querySelector('button')).toBeNull()
   })
})
