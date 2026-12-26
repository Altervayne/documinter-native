// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LangProvider } from '../contexts/LangContext'
import { translations, type Lang } from '../lib/i18n'
import { ColorPicker } from './ColorPicker'

const SOURCES = import.meta.glob<string>('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true })

const TABS = ['hex', 'rgb', 'hsl', 'cmyk']

let host: HTMLElement
let root: Root

beforeEach(() => {
   ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.append(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

function show(lang: Lang, value: string | null): void {
   act(() => root.render(createElement(LangProvider, {
      lang,
      setLang:  () => {},
      children: createElement(ColorPicker, { value, alpha: true, onChange: () => {}, onClear: () => {} }),
   })))
}

/** Every accessible name and value text the picker gives, over its four formats. */
function spokenNames(): Set<string> {
   const names = new Set<string>()
   for (const tab of TABS) {
      act(() => [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find(button => button.textContent === tab)?.click())
      for (const element of host.querySelectorAll('[aria-label], [aria-valuetext]')) {
         for (const attribute of ['aria-label', 'aria-valuetext']) {
            const text = element.getAttribute(attribute)
            if (text !== null) names.add(text)
         }
      }
   }
   return names
}

describe('the color picker', () => {
   it('is named in French when the app is', () => {
      show('fr', '#ff0000')
      const names = spokenNames()
      for (const name of ['Saturation et luminosité', 'Saturation 100 %, luminosité 100 %', 'Teinte', 'Opacité', 'Format de couleur', 'Couleur hexadécimale', 'Copier le code hexadécimal', 'Rouge', 'Vert', 'Bleu', 'Clarté', 'Noir', 'Effacer la couleur']) {
         expect(names, name).toContain(name)
      }
      const t = translations.en
      for (const english of [t.colorPickerSquare, t.colorPickerHue, t.colorPickerOpacity, t.colorPickerFormat, t.colorPickerHex, t.colorPickerCopyHex, t.colorPickerRed, t.colorPickerLightness, t.colorPickerBlack, t.colorPickerClear]) {
         expect(names, english).not.toContain(english)
      }
   })

   it('says there is no color in the app\'s language', () => {
      show('fr', null)
      expect(spokenNames()).toContain('Aucune couleur')
   })

   it('is the only way the app reaches the package\'s picker', () => {
      const importers = Object.keys(SOURCES).filter(path => /import (type )?\{[^}]*\} from 'react-piqua-color'/.test(SOURCES[path]))
      expect(importers).toEqual(['/src/atoms/ColorPicker.tsx'])
   })
})
