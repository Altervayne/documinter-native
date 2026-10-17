// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { KindMark } from './KindMark'
import { kindMarkColored, kindMarkHue, type KindMarkTone } from '../lib/kindMark'
import { LangProvider } from '../contexts/LangContext'
import type { DocumentKind } from '../types'
import type { Lang } from '../lib/i18n'

// The kind mark: three silhouettes, one color rule.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

interface MarkProps {
   kind:   DocumentKind
   press?: boolean
   tone?:  KindMarkTone
   size?:  number
   title?: string | null
}

function renderMark(props: MarkProps, lang: Lang = 'en'): HTMLElement {
   const noop = () => {}
   const mark = createElement(KindMark, props)
   act(() => root.render(createElement(LangProvider, { lang, setLang: noop, children: mark })))
   return host.querySelector<HTMLElement>('[data-kind-mark]')!
}

describe('the kind mark silhouettes', () => {
   it('draws the Documinter logo for Documint, a page for Typst and a page with a back page for Press', () => {
      const documint = renderMark({ kind: 'documint' })
      expect(documint.dataset.kindMark).toBe('documint')
      expect(documint.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 253.01 273.36')

      const typst = renderMark({ kind: 'typst' })
      expect(typst.dataset.kindMark).toBe('typst')
      expect(typst.querySelectorAll('rect')).toHaveLength(0)
      expect(typst.querySelectorAll('path')).toHaveLength(3)
      expect(typst.querySelector('mask')).toBeNull()
   })

   it('gives Press the offset back page, masked by the front page, and a heavier front', () => {
      const press = renderMark({ kind: 'typst', press: true })
      expect(press.dataset.kindMark).toBe('press')
      const mask = press.querySelector('mask')!
      const back = press.querySelector<SVGPathElement>('path[opacity]')!
      expect(back.getAttribute('mask')).toBe(`url(#${mask.id})`)
      const strokes = [...press.querySelectorAll('g')].map(group => group.getAttribute('stroke-width'))
      expect(strokes).toEqual(['1.7'])
   })

   it('lets only a Typst document be Press', () => {
      expect(renderMark({ kind: 'documint', press: true }).dataset.kindMark).toBe('documint')
   })

   it('draws the glyph at the asked size', () => {
      const mark = renderMark({ kind: 'typst', size: 14 })
      expect(mark.style.width).toBe('14px')
      expect(mark.querySelector('svg')!.getAttribute('width')).toBe('14')
   })
})

describe('the kind mark color rule', () => {
   it('colors the active tab and lists, never an idle tab', () => {
      expect(kindMarkColored('active')).toBe(true)
      expect(kindMarkColored('list')).toBe(true)
      expect(kindMarkColored('idle')).toBe(false)
   })

   it('takes the kind token: grey for Documint, cyan for Typst, the data violet for Press', () => {
      expect(kindMarkHue('documint', false)).toBe('kind-documint')
      expect(kindMarkHue('typst', false)).toBe('kind-typst')
      expect(kindMarkHue('typst', true)).toBe('kind-press')
   })

   it('sets the hue inline on the active tab and in a list', () => {
      expect(renderMark({ kind: 'typst', tone: 'active' }).style.color).toBe('var(--color-kind-typst)')
      expect(renderMark({ kind: 'typst', press: true, tone: 'list' }).style.color).toBe('var(--color-kind-press)')
      expect(renderMark({ kind: 'documint', tone: 'list' }).style.color).toBe('var(--color-kind-documint)')
   })

   it('names the idle tab text color on an idle tab, never inheriting the band text color', () => {
      for (const kind of ['documint', 'typst'] as const) {
         expect(renderMark({ kind, tone: 'idle' }).style.color).toBe('var(--color-tab-idle-text)')
      }
      expect(renderMark({ kind: 'typst', press: true, tone: 'idle' }).style.color).toBe('var(--color-tab-idle-text)')
   })
})

describe('the kind mark tooltip', () => {
   it('names the kind in the language', () => {
      expect(renderMark({ kind: 'documint' }).title).toBe('Documint document')
      expect(renderMark({ kind: 'typst' }).title).toBe('Typst document')
      expect(renderMark({ kind: 'typst', press: true }).title).toBe('Typst document with data')
      expect(renderMark({ kind: 'typst', press: true }, 'fr').title).toBe('Document Typst avec données')
   })

   it('lets the caller replace it or draw none', () => {
      expect(renderMark({ kind: 'typst', title: 'Mine' }).title).toBe('Mine')
      expect(renderMark({ kind: 'typst', title: null }).hasAttribute('title')).toBe(false)
   })
})
