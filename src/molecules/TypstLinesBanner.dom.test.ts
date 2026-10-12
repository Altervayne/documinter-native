// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstLinesBanner } from './TypstLinesBanner'
import type { TypstTableLinesMode } from '../hooks/useTypstTableLinesMode'
import type { Lang } from '../lib/i18n'

// The lines mode strip's Color toggle: Custom is a paint palette, never a swatch of the color, with the picked color
// as a dot on its corner once one is picked, and a tooltip saying it opens a picker.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function mode(pickedHex: string | null): TypstTableLinesMode {
   return {
      tableName: 'Items', tool: 'select', setTool: () => {}, weight: 'thin', setWeight: () => {}, color: 'rule',
      pickColor: () => {}, customHex: pickedHex ?? '#b5673f', pickedHex, setCustomHex: () => {}, swatchAnchor: null,
      closeSwatch: () => {}, canApply: false, rangeText: null, applyMenu: null, openApplyMenu: () => {},
      closeApplyMenu: () => {}, apply: () => {}, leave: () => {},
   } as unknown as TypstTableLinesMode
}

function render(pickedHex: string | null, lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children:
      createElement(TypstLinesBanner, { mode: mode(pickedHex), paintOf: style => (style.color === 'custom' ? style.hex ?? '' : '#888888') }) })))
}

function custom(): HTMLButtonElement {
   const option = container.querySelector<HTMLButtonElement>('[role="radio"]:has([data-line-color-custom])')
   if (option === null) throw new Error('no Custom option')
   return option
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

describe('the Custom line color', () => {
   it('is a palette without a dot before any pick, named as opening a picker', () => {
      render(null)
      expect(custom().getAttribute('title')).toBe('Custom color...')
      expect(custom().querySelector('svg.lucide-palette')).not.toBeNull()
      expect(custom().querySelector('.line-color-dot')).toBeNull()
   })

   it('carries the picked color as a dot on the palette\'s corner', () => {
      render('#3366cc')
      const dot = custom().querySelector<HTMLElement>('.line-color-dot')
      expect(dot?.style.background).toBe('rgb(51, 102, 204)')
   })

   it('speaks French', () => {
      render(null, 'fr')
      expect(custom().getAttribute('title')).toBe('Couleur personnalisée...')
   })
})
