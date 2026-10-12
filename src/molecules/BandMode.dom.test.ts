// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { PreferencesMenu } from './PreferencesMenu'
import { translations } from '../lib/i18n'

// Mono: the setting in Preferences, the mark it puts on the root, and the band values index.css gives it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// The test runner hands a stylesheet back empty, so index.css is read from disk, from the project root.
const FILE_SYSTEM = 'node:fs'
const { readFileSync } = await import(/* @vite-ignore */ FILE_SYSTEM) as { readFileSync: (path: string, encoding: 'utf8') => string }
const PROJECT_ROOT = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd()
const INDEX_CSS = readFileSync(`${PROJECT_ROOT}/src/index.css`, 'utf8')

let container: HTMLDivElement
let root: Root

function openPreferences(): void {
   act(() => root.render(createElement(PreferencesMenu, { theme: 'dark', onToggleTheme: () => {}, lang: 'en', onLangChange: () => {}, t: translations.en })))
   const trigger = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('Preferences'))
   act(() => { trigger?.click() })
}

function bandOptions(): HTMLButtonElement[] {
   const group = container.querySelector('[role="radiogroup"][aria-label="Title bar and tabs"]')
   return [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
}

/** The declarations of the one rule with exactly this selector, as a property map. */
function ruleValues(selector: string): Record<string, string> {
   const bare = INDEX_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
   const match = Array.from(bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)).find(rule => rule[1].trim() === selector)
   if (!match) throw new Error(`No rule ${selector}`)
   return Object.fromEntries(match[2].split(';').map(declaration => declaration.split(':').map(part => part.trim())).filter(pair => pair[0] !== ''))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   delete document.documentElement.dataset.band
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   delete document.documentElement.dataset.band
})

describe('Title bar and tabs in Preferences', () => {
   it('offers Color and Mono, Color by default', () => {
      openPreferences()
      expect(bandOptions().map(option => option.textContent)).toEqual(['Color', 'Mono'])
      expect(bandOptions()[0].getAttribute('aria-checked')).toBe('true')
   })

   it('turns Mono on at once and keeps it', () => {
      openPreferences()
      act(() => { bandOptions()[1].click() })
      expect(document.documentElement.dataset.band).toBe('mono')
      expect(localStorage.getItem('documinter-band-mode')).toBe('"mono"')
      act(() => { bandOptions()[0].click() })
      expect(document.documentElement.dataset.band).toBeUndefined()
      expect(localStorage.getItem('documinter-band-mode')).toBe('"color"')
   })

   it('opens on the stored choice', () => {
      localStorage.setItem('documinter-band-mode', '"mono"')
      openPreferences()
      expect(bandOptions()[1].getAttribute('aria-checked')).toBe('true')
   })
})

describe('the Mono band', () => {
   it('is the darkest neutral of each theme, with its labels', () => {
      expect(ruleValues('html[data-band="mono"]')).toEqual({
         '--color-band': '#121315', '--color-band-text': '#e8e9eb', '--color-band-muted': '#a1a4a9',
         '--color-band-hover': '#222326', '--color-band-border': '#2e3034',
      })
      expect(ruleValues('html[data-theme="light"][data-band="mono"]')).toEqual({
         '--color-band': '#44474d', '--color-band-text': '#ffffff', '--color-band-muted': '#d3d6da',
         '--color-band-hover': '#3a3d42', '--color-band-border': '#5d6067',
      })
   })
})
