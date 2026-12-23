// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstStylesPanel } from './index'
import { LangProvider } from '../../contexts/LangContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { setDensity } from '../../lib/typst/model/density'
import { flowDocument } from '../../lib/typst/emitTestDocuments'
import { documentPreamble } from '../../lib/typst/styles/emitStyles'
import { resolveColors } from '../../lib/typst/documintStyle'
import { buildTextColorsDocument } from '../../lib/typst/pressGate/textColorsDocument'
import { resolvedStyle } from '../../lib/typst/styles/resolve'
import type { CatalogDensity } from '../../lib/typst/blockKinds'
import type { OperationResult, TypstDocument, TypstStyles } from '../../lib/typst/model/types'

// The Styles panel over a stand-in editing seam that applies each commit and records its undo kind: what each card
// shows, what an edit and a reset write, and what a level or a face leaves out.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

interface RecordedCommit {
   undoKind: string
   options?: TypstCommitOptions
}

let container: HTMLDivElement
let root: Root
let commits: RecordedCommit[]
const scene: { document: TypstDocument } = { document: flowDocument([]) }

function applyCommit(record: RecordedCommit, operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push(record)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const commit = (undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions): readonly string[] =>
      applyCommit({ undoKind, options }, operation, setDocument)
   return createElement(TypstEditingProvider, { value: { document, commit } as unknown as TypstEditing, children: createElement(TypstStylesPanel) })
}

function render(styles: TypstStyles, density: CatalogDensity = 'standard', lang: 'en' | 'fr' = 'en'): void {
   scene.document = setDensity({ ...flowDocument([]), styles }, density).document
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(Harness) })))
}

function renderDocument(document: TypstDocument): void {
   scene.document = document
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Harness) })))
}

function find<Found extends HTMLElement = HTMLElement>(selector: string, inside: ParentNode = container): Found {
   const element = inside.querySelector<Found>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

const row = (cardId: string): HTMLButtonElement => find(`[data-style-card="${cardId}"] > button`)
const field = (name: string): HTMLElement => find(`[data-style-field="${name}"]`)
const fieldNames = (): (string | undefined)[] => Array.from(container.querySelectorAll<HTMLElement>('[data-style-field]')).map(element => element.dataset.styleField)
const click = (element: HTMLElement): void => { act(() => element.click()) }
const open = (cardId: string): void => click(row(cardId))
const option = (name: string, text: string): HTMLElement => {
   const found = Array.from(field(name).querySelectorAll<HTMLElement>('[role="radio"]')).find(element => element.textContent === text)
   if (found === undefined) throw new Error(`no ${text} in ${name}`)
   return found
}
const resetOf = (name: string): HTMLElement => find('[data-field-reset]', field(name))
const sourceOf = (name: string): string | undefined => field(name).querySelector('[data-style-source]')?.textContent ?? undefined

function type(name: string, text: string): void {
   const input = find<HTMLInputElement>('input', field(name))
   act(() => input.focus())
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
   act(() => input.blur())
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('the cards', () => {
   it('list the accent and the styles that print, each with its size from the resolver', () => {
      render({ base: 'documint', accent: '#1f5f4f', text: { sizePt: 10 } })
      expect(Array.from(container.querySelectorAll<HTMLElement>('[data-style-card]')).map(card => [card.dataset.styleCard, card.textContent])).toEqual([
         ['accent', 'Accent#1f5f4f'], ['body', 'Body10 pt'], ['title', 'Title19 pt'], ['h1', 'Heading 116.8 pt'], ['h2', 'Heading 211.4 pt'], ['h3', 'Heading 37.2 pt'],
         ['caption', 'Caption8.5 pt'],
         ['quote', 'Quote10 pt'],
      ])
      expect(Array.from(container.querySelectorAll('[data-set-dot]')).map(dot => dot.closest<HTMLElement>('[data-style-card]')?.dataset.styleCard)).toEqual(['accent', 'body'])
   })

   it('draw each sample in its look, the accent as its color', () => {
      render({ base: 'documint', accent: '#1f5f4f', text: { font: 'serif' }, named: { h2: { color: 'accent', italic: true } } })
      const sample = (cardId: string): CSSStyleDeclaration => find('.style-paper > span', row(cardId)).style
      expect(sample('h2').color).toBe('rgb(31, 95, 79)')
      expect(sample('h2').fontStyle).toBe('italic')
      expect(sample('h2').fontFamily).toContain('Libertinus Serif')
      expect(sample('h3').textTransform).toBe('uppercase')
      expect(sample('h1').borderLeft).toContain('rgb(31, 95, 79)')
   })

   it('open one at a time from a button that says so', () => {
      render({ base: 'plain' })
      expect(row('h1').tagName).toBe('BUTTON')
      expect(row('h1').getAttribute('aria-expanded')).toBe('false')
      open('h1')
      expect(row('h1').getAttribute('aria-expanded')).toBe('true')
      open('quote')
      expect([row('h1'), row('quote')].map(button => button.getAttribute('aria-expanded'))).toEqual(['false', 'true'])
      open('quote')
      expect(fieldNames()).toEqual([])
   })
})

describe('the fields', () => {
   const NAMED = ['font', 'sizePt', 'weight', 'italic', 'color', 'spaceAbovePt', 'spaceBelowPt']

   it.each([
      ['body', 'documint', ['font', 'sizePt', 'lineSpacing', 'color', 'paragraphSpacingPt', 'justify', 'hyphenate', 'headingNumbering']],
      ['title', 'documint', NAMED],
      ['h1', 'documint', [...NAMED, 'lineBelow', 'sideBar']],
      ['h2', 'documint', [...NAMED, 'lineBelow']],
      ['h3', 'documint', [...NAMED, 'lineBelow', 'capitals']],
      ['h1', 'plain', [...NAMED, 'lineBelow']],
      ['quote', 'plain', NAMED],
      ['caption', 'plain', [...NAMED, 'captionNumbers']],
   ] as const)('of %s in the %s look are the ones that print', (cardId, base, names) => {
      render({ base })
      open(cardId)
      expect(fieldNames()).toEqual(names)
   })

   it('are the font, the size and the color in Focused; Pro adds the emitted rule', () => {
      render({ base: 'documint' }, 'focused')
      open('h2')
      expect(fieldNames()).toEqual(['font', 'sizePt', 'color'])
      expect(container.querySelector('[data-style-rule]')).toBeNull()
      act(() => root.unmount())
      root = createRoot(container)
      const styles: TypstStyles = { base: 'documint', named: { h2: { sizePt: 13 } } }
      render(styles, 'pro')
      open('h2')
      const rule = find('[data-style-rule]').textContent ?? ''
      expect(rule).toContain('size: 13pt')
      expect(documentPreamble({ title: '', styles, colors: resolveColors('light'), hasQuote: false, hasCaption: false })).toContain(rule)
   })

   it('name every control', () => {
      render({ base: 'documint' }, 'pro')
      for (const cardId of ['accent', 'body', 'h1', 'h3']) {
         open(cardId)
         for (const control of container.querySelectorAll('button, input, [role="radiogroup"]')) {
            expect(control.getAttribute('aria-label') ?? control.textContent, control.outerHTML).not.toBe('')
         }
      }
   })
})

describe('the caption numbers', () => {
   it('are on until turned off, one step each way, only the off stored', () => {
      render({ base: 'plain' })
      open('caption')
      expect(field('captionNumbers').parentElement?.textContent).toBe("Number captionsDefaultFigure 1, Table 1, in the document's language.")
      const box = (): HTMLElement => find('[role="checkbox"]', field('captionNumbers'))
      expect(box().getAttribute('aria-checked')).toBe('true')
      click(box())
      expect(scene.document.styles).toEqual({ base: 'plain', captionNumbers: false })
      expect(row('caption').querySelector('[data-set-dot]')).not.toBeNull()
      expect(resetOf('captionNumbers').title).toBe('Reset to Default')
      click(resetOf('captionNumbers'))
      expect(scene.document.styles).toEqual({ base: 'plain' })
      expect(commits).toEqual(Array(2).fill({ undoKind: 'typst-style:caption-numbers', options: { coalesce: false } }))
   })

   it('read in French, and are left out in Focused', () => {
      render({ base: 'plain' }, 'standard', 'fr')
      open('caption')
      expect(find('[data-style-card="caption"]').textContent).toContain("S'applique à toutes les légendes de ce document.")
      expect(field('captionNumbers').parentElement?.textContent).toBe('Numéroter les légendesDéfautFigure 1, Tableau 1, dans la langue du document.')
      act(() => root.unmount())
      root = createRoot(container)
      render({ base: 'plain' }, 'focused')
      open('caption')
      expect(fieldNames()).toEqual(['font', 'sizePt', 'color'])
   })
})

describe('an edit', () => {
   it.each([
      ['font', () => click(option('font', 'Serif')), 'serif', 'Body'],
      ['sizePt', () => type('sizePt', '13'), 13, 'Body'],
      ['weight', () => click(option('weight', 'Regular')), 'regular', 'Default'],
      ['italic', () => click(find('[role="checkbox"]', field('italic'))), true, 'Body'],
      ['color', () => click(find('[data-style-accent-chip]', field('color'))), 'accent', 'Default'],
      ['spaceAbovePt', () => type('spaceAbovePt', '9'), 9, 'Body'],
      ['spaceBelowPt', () => type('spaceBelowPt', '4'), 4, 'Body'],
      ['lineBelow', () => click(find('[role="checkbox"]', field('lineBelow'))), true, 'Default'],
   ] as const)('of %s sets it in one step, and its arrow puts back what it followed', (name, edit, value, source) => {
      render({ base: 'documint' })
      open('h2')
      const followed = resolvedStyle(scene.document, 'h2')[name]
      expect(sourceOf(name)).toBe(source)
      edit()
      expect(scene.document.styles.named?.h2).toEqual({ [name]: value })
      expect(sourceOf(name)).toBeUndefined()
      expect(find('[data-set-dot]', field(name))).toBeTruthy()
      expect(resetOf(name).title).toContain(source)
      click(resetOf(name))
      expect(scene.document.styles).toEqual({ base: 'documint' })
      expect(resolvedStyle(scene.document, 'h2')[name]).toEqual(followed)
      expect(commits.map(commit => commit.undoKind)).toEqual([`typst-style:h2:${name}`, `typst-style:h2:${name}`])
      expect(commits[1].options?.coalesce).toBe(false)
   })

   it('of Body names the value it goes back to', () => {
      render({ base: 'plain', text: { sizePt: 12, justify: true } })
      open('body')
      expect(resetOf('sizePt').title).toBe('Reset to 11 pt, Default')
      expect(resetOf('justify').title).toBe('Reset to Default')
      click(option('headingNumbering', 'All levels, 1.1.1'))
      expect(scene.document.styles.headingNumbering).toBe('all')
      click(resetOf('headingNumbering'))
      expect(scene.document.styles.headingNumbering).toBeUndefined()
   })

   it('offers only the weights the face has', () => {
      render({ base: 'plain' })
      open('h1')
      const weights = (): (string | null)[] => Array.from(field('weight').querySelectorAll('[role="radio"]')).map(element => element.textContent)
      expect(weights()).toEqual(['Regular', 'Medium', 'Semibold', 'Bold'])
      click(option('font', 'Serif'))
      expect(weights()).toEqual(['Regular', 'Semibold', 'Bold'])
   })

   it('of the line spacing keeps the multiple when the face changes, and holds the least the lines need', () => {
      render({ base: 'plain' })
      open('body')
      click(option('lineSpacing', '1.15'))
      expect(find<HTMLInputElement>('input', field('lineSpacing')).value).toBe('1.15')
      click(option('font', 'Mono'))
      expect(scene.document.styles.text).toEqual({ lineSpacing: 1.15, font: 'mono' })
      type('lineSpacing', '0.2')
      expect(scene.document.styles.text?.lineSpacing).toBe(0.7)
      type('lineSpacing', '1')
      expect(find<HTMLInputElement>('input', field('lineSpacing')).value).toBe('1.0')
   })
})

describe('a color', () => {
   function openPicker(): HTMLElement {
      click(find('[data-color-swatch-trigger]'))
      return find('.pqc-root', document.body)
   }

   function typeHex(picker: HTMLElement, hex: string): HTMLInputElement {
      const input = find<HTMLInputElement>('.pqc-hex-input', picker)
      act(() => input.focus())
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, hex)
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      return input
   }

   it('is committed once, when it is released', () => {
      render({ base: 'documint' })
      open('accent')
      const input = typeHex(openPicker(), '#b3261e')
      expect(commits).toEqual([])
      expect(find('[data-color-swatch-trigger]').style.background).toBe('rgb(179, 38, 30)')
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      act(() => input.blur())
      expect(commits).toEqual([{ undoKind: 'typst-style:accent', options: { coalesce: false } }])
      expect(scene.document.styles.accent).toBe('#b3261e')
      expect(resetOf('accent').title).toBe('Reset to #2dcea8, Default')
      click(resetOf('accent'))
      expect(scene.document.styles.accent).toBeUndefined()
   })

   it('still being typed when its popover closes is kept', () => {
      render({ base: 'documint' })
      open('accent')
      typeHex(openPicker(), '#b3261e')
      act(() => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
      expect(scene.document.styles.accent).toBe('#b3261e')
      expect(commits.length).toBe(1)
   })

   it('takes the accent from the top of its popover, which the accent itself does not offer', () => {
      render({ base: 'documint' })
      open('h1')
      openPicker()
      click(find('[data-style-accent-choice]', document.body))
      expect(scene.document.styles.named?.h1).toEqual({ color: 'accent' })
      expect(find('[data-style-color]').textContent).toBe('Accent')
      expect(document.querySelector('.pqc-root')).toBeNull()
      open('accent')
      openPicker()
      expect(document.querySelector('[data-style-accent-choice]')).toBeNull()
   })
})

describe('the accent read from the data', () => {
   const warning = (): string | undefined => container.querySelector('[data-bound-unusable]')?.textContent ?? undefined
   const sampleColor = (cardId: string): string => find('.style-paper > span', row(cardId)).style.color

   it('is offered once the document has fields, one step to bind and one to stop, the stored accent kept', () => {
      render({ base: 'plain', accent: '#33691e' })
      open('accent')
      expect(container.querySelector('[data-field-data]')).toBeNull()
      const { from: _from, ...styles } = buildTextColorsDocument().styles
      renderDocument({ ...buildTextColorsDocument(), styles })
      open('accent')
      click(find('[data-field-data]', field('accent')))
      const option = Array.from(document.body.querySelectorAll<HTMLElement>('[role="listbox"] button')).find(button => button.textContent?.includes('sheet.accent'))
      click(option!)
      expect(commits.map(commit => commit.options)).toEqual([{ coalesce: false }])
      expect(scene.document.styles).toEqual({ ...styles, from: { accent: 'sheet.accent' } })
      click(find('[data-bound-clear]'))
      expect(commits).toHaveLength(2)
      expect(scene.document.styles).toEqual(styles)
   })

   it('shows the sample\'s on its row and in every sample line that follows it, the stored one as the fallback', () => {
      renderDocument(buildTextColorsDocument())
      expect(row('accent').textContent).toContain('#b3261e')
      expect(row('accent').querySelector('[data-style-bound]')).not.toBeNull()
      expect(row('accent').querySelector('[data-set-dot]')).toBeNull()
      expect(sampleColor('h1')).toBe('rgb(179, 38, 30)')
      open('accent')
      expect(find('[data-bound-value]').textContent).toBe('In this sample: #b3261e')
      expect(find('[data-fallback]').textContent).toContain('Fallback accent')
      expect(find('[data-fallback]').textContent).toContain('#33691e')
      expect(container.querySelector('[data-field-reset]')).toBeNull()
      expect(warning()).toBeUndefined()
   })

   it('shows the fallback and quotes the value where the sample gives no color', () => {
      renderDocument(buildTextColorsDocument('unusable'))
      expect(row('accent').textContent).toContain('#33691e')
      expect(sampleColor('h1')).toBe('rgb(51, 105, 30)')
      open('accent')
      expect(warning()).toBe('"#000") + panic("read" is not a hex color. The fallback prints.')
   })
})

describe('the French panel', () => {
   it('says the same in French', () => {
      render({ base: 'plain', text: { sizePt: 12 } }, 'standard', 'fr')
      open('body')
      expect(row('title').textContent).toContain('Titre du document')
      expect(container.textContent).toContain("S'applique \u00e0 tout le texte de ce document.")
      expect(container.textContent).toContain('Num\u00e9rotation des titres')
      expect(resetOf('sizePt').title).toBe('R\u00e9tablir : 11 pt, D\u00e9faut')
   })
})
