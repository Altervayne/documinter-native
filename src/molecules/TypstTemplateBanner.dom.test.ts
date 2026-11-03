// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { TypstTemplateBanner } from './TypstTemplateBanner'
import { translations, type Lang } from '../lib/i18n'
import type { TypstPenMode } from '../contexts/TypstEditingContext'

// The template strip with the pen off and out: off, it says a change reaches every page and Esc leaves; with the
// pen armed or drawing, the way to leave is dimmed and the Escape stack says what Esc does first.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function render(pen: TypstPenMode | undefined, lang: Lang = 'en'): void {
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children:
      createElement(TypstTemplateBanner, { onDone: () => {}, ...(pen === undefined ? {} : { pen }) }) })))
}

function text(selector: string): string | null {
   return container.querySelector(selector)?.textContent ?? null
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

describe('TypstTemplateBanner', () => {
   const t = translations.en

   it('says a change reaches every page and Esc leaves, with the pen off', () => {
      render(undefined)
      expect(container.textContent).toContain(t.typstTemplateBannerRest)
      expect(container.querySelector('[data-banner-escape-stack]')).toBeNull()
      expect(container.querySelector('[data-banner-leave]')).toBeNull()
   })

   it('dims the way to leave and shows the stack while the pen is armed', () => {
      render('armed')
      expect(container.textContent).not.toContain(t.typstTemplateBannerRest)
      expect(container.querySelector('[data-banner-leave]')?.className).toContain('opacity-45')
      expect(text('[data-banner-leave]')).toBe(`${t.typstTemplateBannerKey} ${t.typstTemplateBannerLeave}`)
      expect(text('[data-banner-escape-stack]')).toBe(`${t.typstTemplateBannerKey} ${t.typstPenBannerArmed}`)
   })

   it('names the path first while one is drawn, in French too', () => {
      render('drawing')
      expect(text('[data-banner-escape-stack]')).toBe(`Esc ${t.typstPenBannerDrawing}`)
      render('drawing', 'fr')
      expect(text('[data-banner-escape-stack]')).toBe(`Échap ${translations.fr.typstPenBannerDrawing}`)
      expect(translations.fr.typstPenBannerDrawing).toBe('annule le tracé, puis la plume, puis le modèle')
   })
})
