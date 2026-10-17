import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeNewDocumentKindPreference, writeNewDocumentPaperPreference } from './appSettings'
import { readNewDocumentDefaults, rememberNewDocument } from './newDocumentDefaults'

// What the New document dialog opens on: the last type made and the last Blank Typst paper, safe when storage is
// missing or refuses.

let store: Map<string, string>

function stubStorage(): void {
   store = new Map()
   vi.stubGlobal('localStorage', {
      getItem:    (key: string) => store.get(key) ?? null,
      setItem:    (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
   })
}

beforeEach(stubStorage)
afterEach(() => { vi.unstubAllGlobals() })

describe('readNewDocumentDefaults', () => {
   it('opens on Documint and A4 portrait the first time', () => {
      expect(readNewDocumentDefaults()).toEqual({ kind: 'documint', blankTypstPage: { paper: 'a4', landscape: false } })
   })

   it('opens on the type made last and the paper of the last Blank Typst document', () => {
      rememberNewDocument('typst', { paper: 'presentation-16-9', landscape: true })
      expect(readNewDocumentDefaults()).toEqual({ kind: 'typst', blankTypstPage: { paper: 'presentation-16-9', landscape: true } })
      rememberNewDocument('documint', null)
      expect(readNewDocumentDefaults()).toEqual({ kind: 'documint', blankTypstPage: { paper: 'presentation-16-9', landscape: true } })
   })

   it('keeps the Blank paper when a document is made from a template', () => {
      rememberNewDocument('typst', { paper: 'a5', landscape: false })
      rememberNewDocument('typst', null)
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'a5', landscape: false })
   })

   it('remembers a custom paper, never as landscape', () => {
      rememberNewDocument('typst', { paper: { width: 170, height: 240 }, landscape: false })
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: { width: 170, height: 240 }, landscape: false })
   })

   it('falls back to A4 on a stored paper it cannot draw', () => {
      for (const stored of ['not json', '{"paper":"a9","landscape":false}', '{"paper":{"width":10,"height":240},"landscape":false}', '{"paper":"a4"}', 'null']) {
         store.set('documinter-new-typst-paper', stored)
         expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'a4', landscape: false })
      }
   })

   it('opens on the first-run choices when storage refuses, and remembering never throws', () => {
      vi.stubGlobal('localStorage', {
         getItem: () => { throw new Error('denied') },
         setItem: () => { throw new Error('denied') },
      })
      expect(() => rememberNewDocument('typst', { paper: 'a5', landscape: false })).not.toThrow()
      expect(readNewDocumentDefaults()).toEqual({ kind: 'documint', blankTypstPage: { paper: 'a4', landscape: false } })
   })
})

// Settings can fix the type and the paper; "last used" is the preference until one is picked, and the last one made is
// remembered whatever the preference says.
describe('the preferences of Settings', () => {
   it('open the dialog on a fixed type instead of the last one made, which keeps being remembered', () => {
      rememberNewDocument('typst', { paper: 'a5', landscape: false })
      writeNewDocumentKindPreference('documint')
      expect(readNewDocumentDefaults().kind).toBe('documint')
      rememberNewDocument('typst', null)
      expect(store.get('documinter-new-document-kind')).toBe('typst')
      writeNewDocumentKindPreference('last')
      expect(readNewDocumentDefaults().kind).toBe('typst')
   })

   it('open a Blank Typst document on a fixed paper, portrait, instead of the last one made', () => {
      rememberNewDocument('typst', { paper: 'presentation-16-9', landscape: true })
      writeNewDocumentPaperPreference('us-letter')
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'us-letter', landscape: false })
      writeNewDocumentPaperPreference('a4')
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'a4', landscape: false })
      writeNewDocumentPaperPreference('last')
      expect(readNewDocumentDefaults().blankTypstPage).toEqual({ paper: 'presentation-16-9', landscape: true })
      expect(store.get('documinter-new-typst-paper')).toBe(JSON.stringify({ paper: 'presentation-16-9', landscape: true }))
   })
})
