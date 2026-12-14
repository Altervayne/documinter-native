// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import cardSource from './DocumentCard.tsx?raw'
import binderSource from './index.tsx?raw'
import { DocumentCardBand } from './DocumentCardBand'
import { DocumentCardMeta } from './DocumentCardMeta'
import { DocumentRowBody } from './DocumentRowBody'
import { BinderBackendProvider } from '../../contexts/BinderBackendContext'
import { LangProvider } from '../../contexts/LangContext'
import type { BinderDocumentRecord, DocumentPreviewFacts } from '../../types'
import type { BinderBackend } from '../../lib/binderBackend'
import type { Lang } from '../../lib/i18n'

// The head and foot of a Binder card by kind: a Typst document draws its stored page and its page count, a Documint
// document keeps its mini preview and its section count.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const UPDATED = '2026-10-01T00:00:00Z'
const FACTS: DocumentPreviewFacts = { pageCount: 3, widthPt: 595, heightPt: 842, hash: 'h1', forUpdatedAt: UPDATED, renderVersion: 1 }

let host: HTMLDivElement
let root: Root
let revoked: string[]

function record(overrides: Partial<BinderDocumentRecord>): BinderDocumentRecord {
   return {
      id: 'doc', kind: 'typst', meta: { title: 'Invoice', fields: [] }, createdAt: UPDATED, updatedAt: UPDATED, lastOpenedAt: undefined,
      folderId: '0', sortOrder: 0, sectionTitles: ['One', 'Two'], contentText: '', previewSections: [], docTheme: 'light',
      docAccent: '#2dcea8', schemaVersion: 4, preview: FACTS, ...overrides,
   }
}

type Read = (id: string) => Promise<Uint8Array | null>

function show(component: typeof DocumentCardBand | typeof DocumentCardMeta | typeof DocumentRowBody, value: BinderDocumentRecord, read: Read = async () => new Uint8Array([1, 2, 3]), lang: Lang = 'en'): Promise<void> {
   const backend = { readDocumentPreview: read } as unknown as BinderBackend
   return act(async () => {
      root.render(createElement(BinderBackendProvider, { backend, children:
         createElement(LangProvider, { lang, setLang: () => {}, children: createElement(component, { record: value }) }) }))
   })
}

const pageKind = () => host.querySelector<HTMLElement>('[data-page-image]')?.dataset.pageImage
const imageSource = () => host.querySelector('img')?.getAttribute('src')

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   revoked = []
   let counter = 0
   URL.createObjectURL = () => `blob:page-${counter += 1}`
   URL.revokeObjectURL = (url: string) => { revoked.push(url) }
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

describe('the head of a Typst card', () => {
   it('draws the stored page when the preview is current', async () => {
      await show(DocumentCardBand, record({ id: 'page-current' }))
      expect(pageKind()).toBe('page')
      expect(imageSource()).toMatch(/^blob:page-/)
   })

   it('sizes the page box from the stored page, a landscape page included', async () => {
      await show(DocumentCardBand, record({ id: 'page-portrait' }))
      expect(host.querySelector<HTMLElement>('[data-page-image]')?.style.aspectRatio).toBe('595 / 842')
      await show(DocumentCardBand, record({ id: 'page-landscape', preview: { ...FACTS, widthPt: 842, heightPt: 595, hash: 'h2' } }))
      expect(host.querySelector<HTMLElement>('[data-page-image]')?.style.aspectRatio).toBe('842 / 595')
   })

   it('draws the paper outline when nothing is stored', async () => {
      await show(DocumentCardBand, record({ id: 'page-none', preview: undefined }))
      expect(pageKind()).toBe('outline')
      expect(host.querySelector('img')).toBeNull()
   })

   it('draws the outline for a preview kept with no image, and for a read that fails', async () => {
      await show(DocumentCardBand, record({ id: 'page-empty', preview: { ...FACTS, hash: 'h3' } }), async () => null)
      expect(pageKind()).toBe('outline')
      await show(DocumentCardBand, record({ id: 'page-broken', preview: { ...FACTS, hash: 'h4' } }), async () => { throw new Error('unreadable') })
      expect(pageKind()).toBe('outline')
   })

   it('keeps drawing the last stored page of a stale preview', async () => {
      await show(DocumentCardBand, record({ id: 'page-stale', updatedAt: '2026-10-02T00:00:00Z' }))
      expect(pageKind()).toBe('page')
   })

   it('shows the page of a preview written while the Binder is open, without a reload', async () => {
      await show(DocumentCardBand, record({ id: 'page-live', preview: undefined }))
      expect(pageKind()).toBe('outline')
      await show(DocumentCardBand, record({ id: 'page-live', preview: { ...FACTS, hash: 'fresh' } }))
      expect(pageKind()).toBe('page')
      expect(imageSource()).toMatch(/^blob:page-/)
   })

   it('reads again when page one changes', async () => {
      const read = vi.fn<Read>(async () => new Uint8Array([1]))
      await show(DocumentCardBand, record({ id: 'page-edit', preview: { ...FACTS, hash: 'v1' } }), read)
      const first = imageSource()
      await show(DocumentCardBand, record({ id: 'page-edit', preview: { ...FACTS, hash: 'v2' } }), read)
      expect(read).toHaveBeenCalledTimes(2)
      expect(imageSource()).not.toBe(first)
   })
})

describe('the head of a Documint card', () => {
   it('keeps the mini preview and never reads a page', async () => {
      const read = vi.fn<Read>(async () => null)
      await show(DocumentCardBand, record({ id: 'mint', kind: 'documint', preview: undefined }), read)
      expect(host.querySelector('[data-page-image]')).toBeNull()
      expect(host.firstElementChild?.className).toContain('h-44')
      expect(read).not.toHaveBeenCalled()
   })
})

describe('the page count in the foot and the row', () => {
   const footText = () => host.textContent ?? ''

   it('says pages for a Typst document, one page in the singular', async () => {
      await show(DocumentCardMeta, record({}))
      expect(footText()).toContain('3 pages')
      await show(DocumentCardMeta, record({ preview: { ...FACTS, pageCount: 1 } }))
      expect(footText()).toContain('1 page')
      expect(footText()).not.toContain('1 pages')
   })

   it('says no count for an unknown Typst document, never zero pages or its sections', async () => {
      await show(DocumentCardMeta, record({ preview: undefined }))
      expect(footText()).not.toMatch(/page|section|\b0\b|\b2\b/)
   })

   it('keeps the stored count while the preview is stale', async () => {
      await show(DocumentCardMeta, record({ updatedAt: '2026-10-02T00:00:00Z' }))
      expect(footText()).toContain('3 pages')
   })

   it('keeps the section count for a Documint document', async () => {
      await show(DocumentCardMeta, record({ kind: 'documint', preview: undefined }))
      expect(footText()).toContain('2 sections')
   })

   it('says pages in French', async () => {
      await show(DocumentCardMeta, record({}), undefined, 'fr')
      expect(footText()).toContain('3 pages')
      await show(DocumentCardMeta, record({ preview: { ...FACTS, pageCount: 1 } }), undefined, 'fr')
      expect(footText()).toContain('1 page')
   })

   it('puts the count in a Typst list row, and none in a Documint one', async () => {
      await show(DocumentRowBody, record({}))
      expect(footText()).toContain('3 pages')
      await show(DocumentRowBody, record({ kind: 'documint' }))
      expect(footText()).not.toContain('pages')
      await show(DocumentRowBody, record({ preview: undefined }))
      expect(footText()).not.toContain('page')
   })
})

describe('the drag clone', () => {
   it('draws its head through the same selector as the card', () => {
      for (const source of [cardSource, binderSource]) {
         expect(source).toContain('<DocumentCardBand')
         expect(source).not.toContain('<DocumentCardPreview')
      }
   })
})
