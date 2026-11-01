// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ACCENT_TONE_SELECTORS, PALETTE_STYLE_ID, applyPalette, paletteStyleText } from './apply'
import { DEFAULT_INPUTS, type PaletteInputs } from './inputs'
import { BAND_ROLES, ROLES, roleVariable } from './roles'
import { solvePalette } from './solver'
import { APP_PALETTE_CHOICE, bootAppPalette, getAppPalette, setAppPalette, setSurfaceTone, subscribeToAppPalette } from './store'
import { applySurfaceTone } from '../appSettings'
import MAIN_SOURCE from '../../main.tsx?raw'

const ROSE: PaletteInputs = { accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 25, contrast: 0, mono: false }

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
         const leaned = solvePalette(ROSE, theme, 'accent').table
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

   it('leaves the tone mark alone: the tone is an app setting, not a palette input', () => {
      document.documentElement.dataset.tone = 'accent'
      applyPalette(ROSE)
      applyPalette(DEFAULT_INPUTS)
      expect(document.documentElement.dataset.tone).toBe('accent')
      applySurfaceTone('neutral')
      expect(document.documentElement.dataset.tone).toBeUndefined()
      applySurfaceTone('accent')
      expect(document.documentElement.dataset.tone).toBe('accent')
      applySurfaceTone('neutral')
   })

   it('touches only the app roles: no document variable, no page selector', () => {
      const text = paletteStyleText({ ...ROSE, mono: true })!
      expect(text).not.toMatch(/--doc-|\.doc-|@page/)
      const properties = Array.from(text.matchAll(/(--[\w-]+):/g), match => match[1])
      expect(properties.every(property => property.startsWith('--color-'))).toBe(true)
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

   it('boots the stored surface tone onto the root, and Neutral gray when nothing or something unreadable is stored', () => {
      bootAppPalette()
      expect(getAppPalette().tone).toBe('neutral')
      expect(document.documentElement.dataset.tone).toBeUndefined()
      localStorage.setItem('documinter-surface-tone', JSON.stringify('accent'))
      bootAppPalette()
      expect(getAppPalette().tone).toBe('accent')
      expect(document.documentElement.dataset.tone).toBe('accent')
      localStorage.setItem('documinter-surface-tone', JSON.stringify('lilac'))
      bootAppPalette()
      expect(getAppPalette().tone).toBe('neutral')
      expect(document.documentElement.dataset.tone).toBeUndefined()
   })

   it('stores, marks and publishes a tone change without touching the palette', () => {
      localStorage.setItem(APP_PALETTE_CHOICE.key, JSON.stringify('dmp1.d9468f.-.350.25.0'))
      bootAppPalette()
      const before = paletteStyle()!.textContent
      const listener = vi.fn()
      const unsubscribe = subscribeToAppPalette(listener)
      setSurfaceTone('accent')
      expect(localStorage.getItem('documinter-surface-tone')).toBe(JSON.stringify('accent'))
      expect(document.documentElement.dataset.tone).toBe('accent')
      expect(getAppPalette()).toEqual({ inputs: ROSE, tone: 'accent' })
      expect(paletteStyle()!.textContent).toBe(before)
      expect(localStorage.getItem(APP_PALETTE_CHOICE.key)).toBe(JSON.stringify('dmp1.d9468f.-.350.25.0'))
      expect(listener).toHaveBeenCalledTimes(1)
      setAppPalette(DEFAULT_INPUTS)
      expect(getAppPalette().tone).toBe('accent')
      unsubscribe()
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
