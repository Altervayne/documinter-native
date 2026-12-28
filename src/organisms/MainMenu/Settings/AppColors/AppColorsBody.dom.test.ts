// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { AppColorsBody } from './AppColorsBody'
import { LangProvider } from '../../../../contexts/LangContext'
import { DEFAULT_INPUTS, PALETTE_STYLE_ID, bootAppPalette, getAppPalette, setAppPalette, solvePalette } from '../../../../lib/palette'
import { SHOW_ALL, type SettingsFilter } from '../settingsFilter'

// App colors, inline in the Appearance page: every control acting on the live palette, and a search drawing only the
// rows it matched.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root

function renderBody(filter: SettingsFilter = SHOW_ALL): void {
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(AppColorsBody, { theme: 'dark', filter }) })))
}

function openWindow(): void {
   renderBody()
}

function windowElement(): HTMLElement {
   return container
}

function button(label: string): HTMLButtonElement {
   const found = [...windowElement().querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent?.trim() === label || element.getAttribute('aria-label') === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function radio(groupLabel: string, label: string): HTMLButtonElement {
   const group = windowElement().querySelector(`[role="radiogroup"][aria-label="${groupLabel}"]`)
   const found = [...group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []].find(element => element.textContent?.includes(label))
   if (found === undefined) throw new Error(`no ${label} in ${groupLabel}`)
   return found
}

function switchFor(label: string): HTMLButtonElement {
   const found = windowElement().querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} switch`)
   return found
}

function input(label: string): HTMLInputElement {
   const found = windowElement().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} field`)
   return found
}

/** Types into a controlled React input the way a user does. */
function typeInto(field: HTMLInputElement, text: string): void {
   const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
   act(() => {
      setValue.call(field, text)
      field.dispatchEvent(new Event('input', { bubbles: true }))
   })
}

function press(element: HTMLElement, key: string): void {
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
}

function click(element: HTMLElement): void {
   act(() => { element.click() })
}

function shareString(): string {
   return input('Palette string').value
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   bootAppPalette()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.getElementById(PALETTE_STYLE_ID)?.remove()
   delete document.documentElement.dataset.band
   delete document.documentElement.dataset.tone
})

/** A color as the DOM reports it back from a style, so a hex compares with a rendered background. */
function rendered(color: string): string {
   const probe = document.createElement('i')
   probe.style.background = color
   return probe.style.background
}

describe('App colors in the page', () => {
   it('shows the presets first with Mint selected and every text passing', () => {
      renderBody()
      expect(windowElement().textContent).toContain('App colors')
      const presets = [...windowElement().querySelectorAll<HTMLButtonElement>('[data-palette-preset]')]
      expect(presets.map(preset => preset.textContent)).toEqual(['Mint', 'Sage', 'Graphite', 'Rose', 'Forest', 'High contrast'])
      expect(presets[0].getAttribute('aria-pressed')).toBe('true')
      expect(windowElement().querySelector('[data-palette-legible]')).not.toBeNull()
      expect(shareString()).toBe('dmp1.2dcea8.-.170.0.0')
   })

   it('applies a preset at once, keeping the band mode', () => {
      openWindow()
      click(radio('Title bar and tabs', 'Mono'))
      click(windowElement().querySelector<HTMLButtonElement>('[data-palette-preset="rose"]')!)
      expect(getAppPalette().inputs).toEqual({ accent: '#d9468f', darkAccent: null, tintHue: 350, tintStrength: 25, contrast: 0, mono: true, accentTint: false })
      expect(document.getElementById(PALETTE_STYLE_ID)).not.toBeNull()
      expect(windowElement().querySelector('[data-palette-preset="rose"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(shareString()).toBe('dmp1.d9468f.-.350.25.0.m')
   })

   it('turns Mono on and off for the title bar and tabs', () => {
      openWindow()
      expect(radio('Title bar and tabs', 'Color').getAttribute('aria-checked')).toBe('true')
      click(radio('Title bar and tabs', 'Mono'))
      expect(document.documentElement.dataset.band).toBe('mono')
      expect(shareString().endsWith('.m')).toBe(true)
      click(radio('Title bar and tabs', 'Color'))
      expect(document.documentElement.dataset.band).toBeUndefined()
   })

   it('sets the contrast in three steps', () => {
      openWindow()
      click(radio('Contrast', 'High'))
      expect(getAppPalette().inputs.contrast).toBe(1)
      click(radio('Contrast', 'Soft'))
      expect(getAppPalette().inputs.contrast).toBe(-1)
   })

   it('takes an accent from its code, a quick pick, and warns near a protected hue with a fix', () => {
      openWindow()
      typeInto(input('Accent: Accent color code'), '#3b8')
      expect(getAppPalette().inputs.accent).toBe('#2dcea8')
      typeInto(input('Accent: Accent color code'), '#3B82F6')
      expect(getAppPalette().inputs.accent).toBe('#3b82f6')
      expect(windowElement().querySelector('[data-palette-clash="template"]')?.textContent).toContain('Close to the template blue')
      click(button('Use the nearest safe hue'))
      expect(getAppPalette().inputs.accent).not.toBe('#3b82f6')
      expect(windowElement().querySelector('[data-palette-clash]')).toBeNull()
      click(button('#4c9a2a'))
      expect(getAppPalette().inputs.accent).toBe('#4c9a2a')
   })

   it('opens a separate accent in dark, on the dark panel, and closes it', () => {
      openWindow()
      const toggle = [...windowElement().querySelectorAll<HTMLButtonElement>('[role="checkbox"]')].find(element => element.textContent?.includes('A separate accent in dark'))!
      click(toggle)
      expect(getAppPalette().inputs.darkAccent).toMatch(/^#[0-9a-f]{6}$/)
      const field = windowElement().querySelector<HTMLElement>('[data-palette-dark-accent]')!
      expect(field.textContent).toContain('Accent in dark')
      expect(field.style.getPropertyValue('--color-panel')).toMatch(/^#[0-9a-f]{6}$/)
      click(button('#f08cc0'))
      expect(getAppPalette().inputs.darkAccent).toBe('#f08cc0')
      click(toggle)
      expect(getAppPalette().inputs.darkAccent).toBeNull()
      expect(windowElement().querySelector('[data-palette-dark-accent]')).toBeNull()
   })

   it('moves the neutral tint and its strength from the keyboard', () => {
      openWindow()
      const strength = windowElement().querySelector<HTMLElement>('[role="slider"][aria-label="Strength"]')!
      press(strength, 'ArrowRight')
      expect(getAppPalette().inputs.tintStrength).toBe(5)
      press(strength, 'End')
      expect(getAppPalette().inputs.tintStrength).toBe(100)
      const hue = windowElement().querySelector<HTMLElement>('[role="slider"][aria-label="Neutral tint"]')!
      press(hue, 'Home')
      expect(getAppPalette().inputs.tintHue).toBe(0)
   })

   it('lists what the solver adjusted, in both themes', () => {
      act(() => setAppPalette({ ...DEFAULT_INPUTS, accent: '#f5b316' }))
      openWindow()
      const adjusted = [...windowElement().querySelectorAll('[data-palette-adjustment]')].map(row => row.textContent)
      expect(adjusted.some(row => row?.includes('Buttons (Light)'))).toBe(true)
      expect(windowElement().querySelector('[data-palette-legible]')).not.toBeNull()
   })

   it('names a surface step the solver moved, and draws a card in each mini shell', () => {
      act(() => setAppPalette({ ...DEFAULT_INPUTS, accent: '#3b82f6', tintStrength: 50 }))
      openWindow()
      const adjusted = [...windowElement().querySelectorAll('[data-palette-adjustment]')].map(row => row.textContent)
      expect(adjusted.some(row => row?.includes('Surfaces ('))).toBe(true)
      expect(windowElement().querySelectorAll('[data-palette-mini-card]').length).toBeGreaterThan(0)
   })

   it('applies a pasted palette string and names one that is not', () => {
      openWindow()
      const paste = input('Paste a palette')
      typeInto(paste, 'dmp1.zz')
      press(paste, 'Enter')
      expect(windowElement().textContent).toContain('Not a palette string.')
      typeInto(paste, 'dmp1.1f8a96.3fb8c4.210.50.0.m')
      expect(getAppPalette().inputs).toEqual({ accent: '#1f8a96', darkAccent: '#3fb8c4', tintHue: 210, tintStrength: 50, contrast: 0, mono: true, accentTint: false })
      expect(document.documentElement.dataset.band).toBe('mono')
      expect(windowElement().textContent).not.toContain('Not a palette string.')
   })

   it('goes back to Mint, the default Documinter identity: the mint band, Mono included', () => {
      openWindow()
      click(radio('Title bar and tabs', 'Mono'))
      click(windowElement().querySelector<HTMLButtonElement>('[data-palette-preset="forest"]')!)
      click(button('Back to Mint'))
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
      expect(document.documentElement.dataset.band).not.toBe('mono')
      expect(document.getElementById(PALETTE_STYLE_ID)).toBeNull()
      expect(button('Back to Mint').disabled).toBe(true)
      expect(windowElement().textContent).not.toContain('Done')
   })

   it('offers Back to Mint on the default colors when only the band is Mono', () => {
      openWindow()
      click(radio('Title bar and tabs', 'Mono'))
      expect(button('Back to Mint').disabled).toBe(false)
      click(button('Back to Mint'))
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
   })

   it('offers the accent tint as a switch under the Neutral tint, off by default, and applies it at once', () => {
      openWindow()
      const rowIds = [...windowElement().querySelectorAll('[data-setting-id]')].map(row => row.getAttribute('data-setting-id'))
      expect(rowIds.indexOf('colorsAccentTint')).toBe(rowIds.indexOf('colorsStrength') + 1)
      expect(windowElement().textContent).toContain('Also tints the panels in light and the bars in dark.')
      expect(switchFor('Tint fields and borders with the accent').getAttribute('aria-checked')).toBe('false')
      click(switchFor('Tint fields and borders with the accent'))
      expect(switchFor('Tint fields and borders with the accent').getAttribute('aria-checked')).toBe('true')
      expect(getAppPalette().inputs.accentTint).toBe(true)
      expect(document.documentElement.dataset.tone).toBe('accent')
      expect(shareString()).toBe('dmp1.2dcea8.-.170.0.0.t')
      expect(button('Back to Mint').disabled).toBe(false)
      click(switchFor('Tint fields and borders with the accent'))
      expect(document.documentElement.dataset.tone).toBeUndefined()
      expect(button('Back to Mint').disabled).toBe(true)
   })

   it('draws the mini shells in the current tone, and a preset or Back to Mint turns the tint off', () => {
      openWindow()
      const frameOfFirstPreview = (): string => windowElement().querySelectorAll<HTMLElement>('.palette-mini-shell')[6].style.background
      expect(frameOfFirstPreview()).toBe(rendered(solvePalette(DEFAULT_INPUTS, 'dark').table.frame))
      click(switchFor('Tint fields and borders with the accent'))
      const tinted = { ...DEFAULT_INPUTS, accentTint: true }
      expect(frameOfFirstPreview()).toBe(rendered(solvePalette(tinted, 'dark').table.frame))
      expect(frameOfFirstPreview()).not.toBe(rendered(solvePalette(DEFAULT_INPUTS, 'dark').table.frame))
      click(windowElement().querySelector<HTMLButtonElement>('[data-palette-preset="rose"]')!)
      expect(getAppPalette().inputs.accentTint).toBe(false)
      click(switchFor('Tint fields and borders with the accent'))
      click(radio('Title bar and tabs', 'Mono'))
      click(button('Back to Mint'))
      expect(getAppPalette().inputs).toEqual(DEFAULT_INPUTS)
      expect(document.documentElement.dataset.tone).toBeUndefined()
   })

   it('keeps the page and the live palette in step across both themes', () => {
      openWindow()
      expect(windowElement().querySelectorAll('.palette-mini-shell').length).toBe(6 + 2)
      click(windowElement().querySelector<HTMLButtonElement>('[data-palette-preset="forest"]')!)
      expect(document.getElementById(PALETTE_STYLE_ID)).not.toBeNull()
      expect(windowElement().querySelector('[data-palette-preset="forest"]')?.getAttribute('aria-pressed')).toBe('true')
   })

   it('draws only the rows a search matched, without the group title or the scope line', () => {
      renderBody({ ids: new Set(['colorsBandMode']), query: 'tabs' })
      expect([...windowElement().querySelectorAll('[data-setting-id]')].map(row => row.getAttribute('data-setting-id'))).toEqual(['colorsBandMode'])
      expect(windowElement().querySelector('mark')?.textContent).toBe('tabs')
      expect(windowElement().textContent).not.toContain('Changes the app only')
      expect(windowElement().textContent).not.toContain('Presets')
   })

   it('draws nothing when no App colors row matched', () => {
      renderBody({ ids: new Set(['launchTabs']), query: 'x' })
      expect(windowElement().innerHTML).toBe('')
   })
})
