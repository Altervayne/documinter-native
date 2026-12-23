// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { TypstStylesPanel } from '.'
import { ToastContainer } from '../../atoms/ToastContainer'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstCommitOptions, type TypstEditing } from '../../contexts/TypstEditingContext'
import { TypstShellContext, type TypstShell } from '../../contexts/typstShell'
import { flowDocument, leaf } from '../../lib/typst/emitTestDocuments'
import { setDensity } from '../../lib/typst/model/density'
import { customCardId } from '../../lib/typst/styles/resolve'
import type { ToastAction } from '../../contexts/ToastContext'
import type { Lang } from '../../lib/i18n'
import type { BlockNode, CustomStyle, OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The author's paragraph styles in the Styles panel over a stand-in editing seam that applies and records each commit:
// the list, New style, a rename in place, the menu with its count, and what a delete says and undoes.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const LEGAL: CustomStyle = { id: 'legal', name: 'Legal note', look: { sizePt: 8 } }
const LEAD: CustomStyle = { id: 'lead', name: 'Lead', look: {} }

let container: HTMLDivElement
let root: Root
let commits: { undoKind: string; options?: TypstCommitOptions }[]
const scene: { document: TypstDocument; selectedId: string | null; shell: TypstShell | null } = { document: flowDocument([]), selectedId: null, shell: null }

function keepDocument(next: TypstDocument, show: (document: TypstDocument) => void): void {
   scene.document = next
   show(next)
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const showDocument = (next: TypstDocument): void => keepDocument(next, setDocument)
   const commit = (undoKind: string, operation: (document: TypstDocument) => OperationResult, options?: TypstCommitOptions): readonly string[] => {
      const result = operation(scene.document)
      if (result.document === scene.document) return []
      commits.push({ undoKind, options })
      showDocument(result.document)
      return result.touched
   }
   const offerUndo = (label: string, edit: () => void, toastWith: (action: ToastAction) => number): void => {
      const before = scene.document
      edit()
      toastWith({ label, onClick: () => showDocument(before) })
   }
   const editing = { document, commit, offerUndo, readDocument: () => scene.document, selectedId: scene.selectedId, templateMode: null } as unknown as TypstEditing
   return createElement(TypstShellContext.Provider, { value: scene.shell }, createElement(TypstEditingProvider, { value: editing, children: createElement(TypstStylesPanel) }))
}

function show(document: TypstDocument, { selectedId = null, lang = 'en', shell = null }: { selectedId?: string | null; lang?: Lang; shell?: TypstShell | null } = {}): void {
   Object.assign(scene, { document, selectedId, shell })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: [createElement(Harness, { key: 'panel' }), createElement(ToastContainer, { key: 'toasts' })] }) })))
}

/** Two styles, the first on three paragraphs. */
function sheet(): TypstDocument {
   return flowDocument([...['one', 'two', 'three'].map(id => leaf(id, 'p', { styleId: 'legal' })), leaf('plain', 'p', { color: '#0e7490' })], { styles: { base: 'plain', custom: [LEGAL, LEAD] } })
}

function find<Found extends HTMLElement = HTMLElement>(selector: string): Found {
   const element = document.querySelector<Found>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

const click = (element: HTMLElement): void => { act(() => element.click()) }
const card = (style: CustomStyle): string => `[data-style-card="${customCardId(style.id)}"]`
const ownCards = (): (string | null)[] => Array.from(container.querySelectorAll('[data-style-card^="custom:"]')).map(element => element.textContent)
const names = (): string[] => (scene.document.styles.custom ?? []).map(style => style.name)

function openMenu(style: CustomStyle): string[] {
   click(find(`${card(style)} > button`))
   click(find(`${card(style)} [data-style-menu]`))
   return Array.from(find('[role="menu"]').children).map(entry => entry.textContent ?? '').filter(entry => entry !== '')
}

function choose(label: string): void {
   const entry = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(element => element.textContent === label)
   if (entry === undefined) throw new Error(`no ${label} in the menu`)
   click(entry)
}

function typeName(name: string, key: 'Enter' | 'Escape'): void {
   const input = find<HTMLInputElement>('[data-style-name]')
   act(() => { input.value = name })
   act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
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

describe('the author\'s styles', () => {
   it('are listed under their own head, each with its size, before New style', () => {
      show(sheet())
      expect(find('.style-list-head').textContent).toBe('Your paragraph styles')
      expect(ownCards()).toEqual(['Legal note8 pt', 'Lead11 pt'])
      expect(find('[data-new-style]').textContent).toBe('New style')
   })

   it('open on the fields of a paragraph and what uses them, an edit going to the style in one step', () => {
      show(sheet())
      click(find(`${card(LEGAL)} > button`))
      expect(Array.from(container.querySelectorAll<HTMLElement>('[data-style-field]')).map(field => field.dataset.styleField)).toEqual(['font', 'sizePt', 'weight', 'italic', 'color', 'spaceAbovePt', 'spaceBelowPt'])
      expect(find(card(LEGAL)).textContent).toContain('Used by 3 paragraphs.')
      click(find('[data-style-field="sizePt"] [data-field-reset]'))
      expect(scene.document.styles.custom).toEqual([{ ...LEGAL, look: {} }, LEAD])
      expect(commits).toHaveLength(1)
   })

   it('show the function they are written as in Pro', () => {
      show(setDensity(sheet(), 'pro').document)
      click(find(`${card(LEGAL)} > button`))
      expect(find(card(LEGAL)).textContent).toContain('#let style-legal-note(body) =')
   })
})

describe('New style', () => {
   it('adds one step with an empty style, opens it and puts the focus in its name', () => {
      show(sheet())
      click(find('[data-new-style]'))
      expect(names()).toEqual(['Legal note', 'Lead', 'New style'])
      expect(scene.document.flow).toEqual(sheet().flow)
      expect(document.activeElement).toBe(find('[data-style-name]'))
      typeName('Caption', 'Enter')
      expect(names()).toEqual(['Legal note', 'Lead', 'Caption'])
      expect(container.querySelector('[data-style-name]')).toBeNull()
      expect(commits.map(commit => commit.options)).toEqual([{ coalesce: false }, { coalesce: false }])
   })

   it('starts from the selected paragraph, in the same step', () => {
      show(sheet(), { selectedId: 'plain' })
      click(find('[data-new-style]'))
      const made = scene.document.styles.custom?.at(-1)
      expect(made?.look).toEqual({ color: '#0e7490' })
      expect((scene.document.flow[3] as BlockNode).styleId).toBe(made?.id)
      expect(commits).toHaveLength(1)
   })
})

describe('the menu of a style', () => {
   it('renames it in place, Escape and the same name changing nothing', () => {
      show(sheet())
      expect(openMenu(LEGAL)).toEqual(['Legal note', 'Rename', 'Delete', '3 paragraphs go back to Body'])
      choose('Rename')
      expect(find<HTMLInputElement>('[data-style-name]').value).toBe('Legal note')
      typeName('Other', 'Escape')
      expect(commits).toEqual([])
      click(find(`${card(LEGAL)} [data-style-menu]`))
      choose('Rename')
      typeName('Lead', 'Enter')
      expect(names()).toEqual(['Lead 2', 'Lead'])
      expect(commits).toHaveLength(1)
   })

   it('deletes it in one step, says how many paragraphs went back, and undoes it', () => {
      show(sheet())
      openMenu(LEGAL)
      choose('Delete')
      expect(names()).toEqual(['Lead'])
      expect(scene.document.flow.some(node => 'styleId' in node)).toBe(false)
      expect(commits).toHaveLength(1)
      expect(document.body.textContent).toContain('"Legal note" deleted. 3 paragraphs are back to Body.')
      const undo = Array.from(document.querySelectorAll<HTMLElement>('button')).find(button => button.textContent === 'Undo')
      click(undo!)
      expect(scene.document).toEqual(sheet())
   })

   it('leaves the count out for a style nothing uses', () => {
      show(sheet())
      expect(openMenu(LEAD)).toEqual(['Lead', 'Rename', 'Delete'])
      choose('Delete')
      expect(document.body.textContent).toContain('"Lead" deleted.')
      expect(document.body.textContent).not.toContain('back to Body')
   })

   it('says the same in French', () => {
      show(sheet(), { lang: 'fr' })
      expect(find('.style-list-head').textContent).toBe('Vos styles de paragraphe')
      expect(openMenu(LEGAL).at(-1)).toBe('3 paragraphes reviennent au style Corps')
      choose('Supprimer')
      expect(document.body.textContent).toContain('"Legal note" supprimé. 3 paragraphes sont revenus au style Corps.')
   })
})

describe('a style asked for from elsewhere', () => {
   it.each([[true, 1], [false, 0]])('opens its card, on its name when that was asked: %s', (styleNameRequested, fields) => {
      let taken = 0
      show(sheet(), { shell: { styleCardRequest: customCardId('lead'), styleNameRequested, takeStyleCard: () => { taken += 1 } } as unknown as TypstShell })
      expect(find(card(LEAD)).querySelector('[data-style-field]')).not.toBeNull()
      expect(container.querySelectorAll('[data-style-name]')).toHaveLength(fields)
      expect(taken).toBe(1)
   })
})
