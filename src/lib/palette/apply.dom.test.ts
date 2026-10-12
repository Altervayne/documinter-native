// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PALETTE_STYLE_ID, applyPalette, paletteStyleText } from './apply'
import { DEFAULT_INPUTS, type PaletteInputs } from './inputs'
import { ROLES, roleVariable } from './roles'
import { solvePalette } from './solver'
import { APP_PALETTE_CHOICE, bootAppPalette, closeAppColors, getAppPalette, openAppColors, setAppPalette, subscribeToAppPalette } from './store'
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

   it('opens and closes the window', () => {
      bootAppPalette()
      openAppColors()
      expect(getAppPalette().windowOpen).toBe(true)
      closeAppColors()
      expect(getAppPalette().windowOpen).toBe(false)
   })
})
