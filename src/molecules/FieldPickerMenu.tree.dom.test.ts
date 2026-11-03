// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { translations, type Lang } from '../lib/i18n'
import { fieldPickerModel, type FieldPickerEntry } from '../lib/typst/press/fieldPicker'
import { ruleFieldEntries } from '../lib/typst/rules/ruleFieldEntries'
import { stopNesting } from '../lib/typst/model/bindingOperations'
import { buildTreeInvoiceDocument, TREE_TABLE_ID } from '../lib/typst/pressGate/invoiceTreeDocument'
import { FieldPickerMenu } from './FieldPickerMenu'
import { RuleFieldPicker } from './RuleFieldPicker'

// The field picker of a cell in a tree table's row template: the row's fields with the array shown and refused, then
// Built in with the item number, the outline number and the level; the rule picker lists the same two it can test.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let chosen: FieldPickerEntry[]
let picked: string[]

const FIELDS = buildTreeInvoiceDocument().press?.fields ?? []

function mountMenu(lang: Lang, query = ''): void {
   const t = translations[lang]
   const model = fieldPickerModel(FIELDS, query, 'lines', true, 'table', { rowNumber: t.typstFieldRowNumber, outline: t.typstTreeChipOutline, level: t.typstTreeChipLevel })
   const menu = createElement(FieldPickerMenu, {
      model, query, activeIndex: 0, anchorRect: new DOMRect(0, 0, 10, 10), valueOf: () => '', itemCount: () => 18,
      onChoose: entry => chosen.push(entry), onChooseNew: () => {},
   })
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: menu })))
}

function rows(): string[] {
   const box = document.body.querySelector('[role="listbox"]')
   return Array.from(box?.querySelectorAll('button, div.uppercase') ?? []).map(element => element.textContent ?? '')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   chosen = []
   picked = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the picker of a tree table\'s row template', () => {
   it('draws This row with the array refused and its reason, then Built in with the three built-ins and their meanings', () => {
      mountMenu('en')
      const lines = rows()
      expect(lines.slice(0, 7)).toEqual([
         'This row', 'label', 'qty', 'total', 'billed', 'sub_linesArrays repeat; they do not print',
         'Built in',
      ])
      expect(lines.slice(7, 10)).toEqual(['#1, 2, 3 under each row', 'outlineOutline number, 1.2.1', 'levelLevel, 1 to 6 and deeper'])
      const array = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).find(button => button.textContent?.startsWith('sub_lines'))
      expect(array?.disabled).toBe(true)
   })

   it('chooses a built-in by its stored path', () => {
      mountMenu('en')
      const level = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).find(button => button.textContent?.startsWith('level'))
      act(() => level?.click())
      const outline = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).find(button => button.textContent?.startsWith('outline'))
      act(() => outline?.click())
      expect(chosen.map(entry => entry.path)).toEqual(['lines[].#level', 'lines[].#outline'])
   })

   it('says it in French, accents kept', () => {
      mountMenu('fr')
      const lines = rows()
      expect(lines).toContain('Intégrés')
      expect(lines).toContain('outlineNuméro hiérarchique, 1.2.1')
      expect(lines).toContain('levelNiveau, 1 à 6 et plus profond')
      expect(lines).toContain('sub_linesLes tableaux se répètent ; ils ne s\'impriment pas')
    })

   it('is the flat row picker for a table that does not nest or holds no recursive field', () => {
      const flat = stopNesting(buildTreeInvoiceDocument(), TREE_TABLE_ID).document
      expect(flat.press?.fields).toEqual(FIELDS)
      const model = fieldPickerModel(FIELDS.map(field => (field.key === 'lines' ? { ...field, fields: (field.fields ?? []).filter(child => child.key !== 'sub_lines') } : field)), '', 'lines', true)
      expect(model.entries.filter(entry => entry.section !== 'fields').map(entry => entry.kind)).toEqual(['field', 'field', 'field', 'field', 'rowNumber'])
    })
})

describe('the picker of a rule in a tree table', () => {
   function mountRulePicker(numbered: boolean): void {
      const entriesFor = (query: string) => ruleFieldEntries(FIELDS, query, { repeated: 'lines', numbered, rowNumberMatches: true, outlineMatches: true, levelMatches: true })
      const picker = createElement(RuleFieldPicker, {
         anchorRect: new DOMRect(0, 0, 10, 10), entriesFor, valueOf: entry => (entry.builtIn === 'level' ? 'Level, 1 to 6 and deeper' : ''),
         onPick: path => picked.push(path), onCancel: () => {},
      })
      act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: picker })))
   }

   it('lists level and outline beside the row number, and picks them by their stored path', () => {
      mountRulePicker(true)
      const buttons = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button'))
      const names = buttons.map(button => button.textContent ?? '')
      expect(names.some(name => name.startsWith('outline'))).toBe(true)
      const level = buttons.find(button => button.textContent?.startsWith('level'))
      act(() => level?.click())
      expect(picked).toEqual(['lines[].#level'])
    })

   it('leaves the outline number out where the items are not yet numbered', () => {
      mountRulePicker(false)
      const names = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).map(button => button.textContent ?? '')
      expect(names.some(name => name.startsWith('level'))).toBe(true)
      expect(names.some(name => name.startsWith('outline'))).toBe(false)
    })

   it('says under the list, and on the outline row, that the outline path is always decimal', () => {
      mountRulePicker(true)
      const note = document.body.querySelector('[data-outline-path-note]')
      expect(note?.textContent).toBe('Always decimal, whatever the numbering prints.')
      const outline = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).find(button => button.textContent?.startsWith('outline'))
      expect(outline?.title).toBe('Always decimal, whatever the numbering prints.')
      const level = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] button')).find(button => button.textContent?.startsWith('level'))
      expect(level?.title).toBe('')
    })

   it('leaves the note out when the outline row is not among the rows', () => {
      mountRulePicker(false)
      expect(document.body.querySelector('[data-outline-path-note]')).toBeNull()
    })
})
