// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACCENT_TONE_SELECTORS, PALETTE_STYLE_ID, applyPalette, paletteStyleText } from './apply'
import { CONTRAST_STEPS, DEFAULT_INPUTS, type PaletteInputs } from './inputs'
import { BAND_ROLES, ROLES, roleVariable } from './roles'
import { solvePalette } from './solver'
import { APP_PALETTE_CHOICE, bootAppPalette, getAppPalette, setAppPalette, subscribeToAppPalette } from './store'
import MAIN_SOURCE from '../../main.tsx?raw'

const ROSE: PaletteInputs = { accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 25, contrast: 0, mono: false, accentTint: false }

function paletteStyle(): HTMLStyleElement | null {
   return document.getElementById(PALETTE_STYLE_ID) as HTMLStyleElement | null
}

/** The declarations of one rule of the generated sheet, as a property map. */
function generatedRule(selector: string): Record<string, string> {
   const text = paletteStyle()?.textContent ?? ''
   const match = Array.from(text.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(rule => rule[1].trim() === selector)
   if (!match) throw new Error(`No rule ${selector}`)
   return Object.fromEntries(match[2].split(';').map(declaration => declaration.split(':').map(part => part.trim())).filter(pair => pair[0] !== ''))
}

beforeEach(() => {
   localStorage.clear()
   paletteStyle()?.remove()
   delete document.documentElement.dataset.band
})

afterEach(() => {
   paletteStyle()?.remove()
   delete document.documentElement.dataset.band
   delete document.documentElement.dataset.tone
   vi.restoreAllMocks()
})

describe('the generated style', () => {
   it('is nothing for the default palette, so index.css applies', () => {
      expect(paletteStyleText(DEFAULT_INPUTS)).toBeNull()
      expect(paletteStyleText({ ...DEFAULT_INPUTS, mono: true })).toBeNull()
   })

   it('overrides every role in both themes and the band in both Mono rules', () => {
      applyPalette(ROSE)
      const dark = solvePalette(ROSE, 'dark').table
      const light = solvePalette(ROSE, 'light').table
      const darkMono = solvePalette({ ...ROSE, mono: true }, 'dark').table
      for (const role of ROLES) {
         expect(generatedRule(':root')[roleVariable(role)], role).toBe(dark[role])
         expect(generatedRule('html[data-theme="light"]')[roleVariable(role)], role).toBe(light[role])
      }
      expect(generatedRule('html[data-band="mono"]')['--color-band']).toBe(darkMono.band)
      expect(Object.keys(generatedRule('html[data-theme="light"][data-band="mono"]'))).toHaveLength(5)
   })

   it('writes the Accent tint of both themes under the index.css tone selectors, leaving the band to the Mono rules', () => {
      applyPalette(ROSE)
      for (const theme of ['dark', 'light'] as const) {
         const leaned = solvePalette({ ...ROSE, accentTint: true }, theme).table
         const declared = generatedRule(ACCENT_TONE_SELECTORS[theme])
         for (const role of ROLES) {
            if ((BAND_ROLES as readonly string[]).includes(role)) expect(declared[roleVariable(role)], `${theme} ${role}`).toBeUndefined()
            else expect(declared[roleVariable(role)], `${theme} ${role}`).toBe(leaned[role])
         }
      }
      // The tone rules come before the Mono rules, so at equal specificity the Mono band still wins.
      const text = paletteStyle()!.textContent!
      expect(text.indexOf(ACCENT_TONE_SELECTORS.light)).toBeLessThan(text.indexOf('html[data-theme="light"][data-band="mono"]'))
   })

   it('is the same sheet whichever tone the inputs name, so switching tone is only the mark', () => {
      expect(paletteStyleText({ ...ROSE, accentTint: true })).toBe(paletteStyleText(ROSE))
   })

   it('is nothing for the Mint colors in the Accent tint too, since index.css holds both tones', () => {
      expect(paletteStyleText({ ...DEFAULT_INPUTS, accentTint: true })).toBeNull()
      expect(paletteStyleText({ ...DEFAULT_INPUTS, mono: true, accentTint: true })).toBeNull()
   })

   it('gives the paper marks the light accent in both themes and both tones, a separate dark accent aside', () => {
      const paperAccent = (inputs: PaletteInputs) => /^:root \{\s*--paper-accent: (#[0-9a-f]{6});\s*\}$/m.exec(paletteStyleText(inputs)!)?.[1]
      for (const accent of ['#d9468f', '#f5b316', '#ffffff', '#0000ff']) {
         for (const contrast of CONTRAST_STEPS) {
            const inputs: PaletteInputs = { ...ROSE, accent, darkAccent: '#f08cc0', contrast }
            for (const accentTint of [false, true]) {
               expect(paperAccent({ ...inputs, accentTint }), `${accent} ${contrast} ${accentTint}`).toBe(solvePalette({ ...inputs, accentTint }, 'light').table.accentFill)
            }
         }
      }
   })

   it('touches only the app roles and the paper accent: no document variable, no page selector', () => {
      const text = paletteStyleText({ ...ROSE, mono: true })!
      expect(text).not.toMatch(/--doc-|\.doc-|@page/)
      const properties = Array.from(text.matchAll(/(--[\w-]+):/g), match => match[1])
      expect(properties.filter(property => !property.startsWith('--color-'))).toEqual(['--paper-accent'])
   })
})

describe('applying a palette', () => {
   it('adds one style as the last of <head>, and removes it for the default', () => {
      const later = document.createElement('style')
      later.textContent = '/* injected after */'
      applyPalette(ROSE)
      document.head.appendChild(later)
      applyPalette({ ...ROSE, tintStrength: 40 })
      expect(document.querySelectorAll(`#${PALETTE_STYLE_ID}`)).toHaveLength(1)
      expect(document.head.lastElementChild?.id).toBe(PALETTE_STYLE_ID)
      applyPalette(DEFAULT_INPUTS)
      expect(paletteStyle()).toBeNull()
      later.remove()
   })

   it('marks the accent tint on the root and clears it for Neutral gray, with or without a style', () => {
      applyPalette({ ...ROSE, accentTint: true })
      expect(document.documentElement.dataset.tone).toBe('accent')
      applyPalette(ROSE)
      expect(document.documentElement.dataset.tone).toBeUndefined()
      applyPalette({ ...DEFAULT_INPUTS, accentTint: true })
      expect(document.documentElement.dataset.tone).toBe('accent')
      expect(paletteStyle()).toBeNull()
      applyPalette(DEFAULT_INPUTS)
      expect(document.documentElement.dataset.tone).toBeUndefined()
   })

   it('marks Mono on the root and clears it for Color', () => {
      applyPalette({ ...ROSE, mono: true })
      expect(document.documentElement.dataset.band).toBe('mono')
      applyPalette(ROSE)
      expect(document.documentElement.dataset.band).toBeUndefined()
      applyPalette({ ...DEFAULT_INPUTS, mono: true })
      expect(document.documentElement.dataset.band).toBe('mono')
   })
})

describe('the stored palette', () => {
   it('boots from storage before anything renders: the style and the Mono mark are in place', () => {
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp1.d9468f.-.350.25.0.m'))
      bootAppPalette()
      expect(paletteStyle()).not.toBeNull()
      expect(document.documentElement.dataset.band).toBe('mono')
      expect(getAppPalette().inputs).toEqual({ ...ROSE, mono: true })
   })

   it('is applied by main.tsx after index.css and before the first render', () => {
      const indexCss = MAIN_SOURCE.indexOf("import './index.css'")
      const boot = MAIN_SOURCE.indexOf('bootAppPalette()')
      const render = MAIN_SOURCE.indexOf('createRoot(')
      expect(indexCss).toBeGreaterThan(-1)
      expect(boot).toBeGreaterThan(indexCss)
      expect(render).toBeGreaterThan(boot)
   })

   it('boots the stored accent tint onto the root, and Neutral gray from a string without the mark', () => {
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp1.d9468f.-.350.25.0.t'))
      bootAppPalette()
      expect(getAppPalette().inputs).toEqual({ ...ROSE, accentTint: true })
      expect(document.documentElement.dataset.tone).toBe('accent')
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp1.d9468f.-.350.25.0'))
      bootAppPalette()
      expect(getAppPalette().inputs.accentTint).toBe(false)
      expect(document.documentElement.dataset.tone).toBeUndefined()
   })

   it('boots the accent tint of the Mint colors with no style, the mark alone choosing the tone', () => {
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp1.2dcea8.-.170.0.0.t'))
      bootAppPalette()
      expect(paletteStyle()).toBeNull()
      expect(document.documentElement.dataset.tone).toBe('accent')
   })

   it('stores the tone in the share string, marks it and publishes it', () => {
      bootAppPalette()
      const listener = vi.fn()
      const unsubscribe = subscribeToAppPalette(listener)
      setAppPalette({ ...ROSE, accentTint: true })
      expect(localStorage.getItem(APP_PALETTE_CHOICE.key)).toBe(JSON.stringify('dmp1.d9468f.-.350.25.0.t'))
      expect(document.documentElement.dataset.tone).toBe('accent')
      expect(listener).toHaveBeenCalledTimes(1)
      setAppPalette(DEFAULT_INPUTS)
      expect(getAppPalette().inputs.accentTint).toBe(false)
      expect(document.documentElement.dataset.tone).toBeUndefined()
      unsubscribe()
   })

   it('does not read the removed surface tone key', () => {
      localStorage.setItem('documinter-surface-tone', JSON.stringify('accent'))
      bootAppPalette()
      expect(getAppPalette().inputs.accentTint).toBe(false)
      expect(document.documentElement.dataset.tone).toBeUndefined()
   })

   it('boots on the default when nothing, or something unreadable, is stored', () => {
      bootAppPalette()
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
      expect(paletteStyle()).toBeNull()
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp9.zzz'))
      bootAppPalette()
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
      localStorage.setItem(APP_PALETTE_CHOICE.key, '{not json')
      bootAppPalette()
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
   })

   it('stores the share string, applies and tells the subscribers', () => {
      bootAppPalette()
      const listener = vi.fn()
      const unsubscribe = subscribeToAppPalette(listener)
      setAppPalette(ROSE)
      expect(localStorage.getItem(APP_PALETTE_CHOICE.key)).toBe(JSON.stringify('dmp1.d9468f.-.350.25.0'))
      expect(paletteStyle()).not.toBeNull()
      expect(listener).toHaveBeenCalledTimes(1)
      unsubscribe()
   })
})
