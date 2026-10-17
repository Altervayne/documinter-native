// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { DocumentCardMeta } from './DocumentCardMeta'
import { LangProvider } from '../../contexts/LangContext'
import type { BinderDocumentRecord } from '../../types'

// The kind mark on a Binder card: Press only when the stored record says so.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

function markOf(overrides: Partial<BinderDocumentRecord>): string | undefined {
   const record: BinderDocumentRecord = {
      id: 'doc', kind: 'typst', meta: { title: 'Invoice', fields: [] }, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
      lastOpenedAt: undefined, folderId: '0', sortOrder: 0, sectionTitles: [], contentText: '', previewSections: [], docTheme: 'light',
      docAccent: '#2dcea8', schemaVersion: 4, ...overrides,
   }
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(DocumentCardMeta, { record }) })))
   return host.querySelector<HTMLElement>('[data-kind-mark]')?.dataset.kindMark
}

describe('DocumentCardMeta kind mark', () => {
   it('shows Press for a stored Press record, Typst for a plain or unknown one, and Documint for a block document', () => {
      expect(markOf({ press: true })).toBe('press')
      expect(markOf({ press: false })).toBe('typst')
      expect(markOf({})).toBe('typst')
      expect(markOf({ kind: 'documint', press: false })).toBe('documint')
   })
})
