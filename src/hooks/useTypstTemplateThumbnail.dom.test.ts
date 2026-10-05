// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../contexts/LangContext'
import { emitTypstDocument } from '../lib/typst/emitDocument'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import { isSlot } from '../lib/typst/model/slotSetting'
import { mapEveryNode } from '../lib/typst/model/treeUpdate'
import { useTypstTemplateThumbnail, type TypstTemplateThumbnail } from './useTypstTemplateThumbnail'
import type { TypstDocument } from '../lib/typst/model/types'
import type { TypstEnvelope } from '../lib/typst/emitDocument'
import type { TypstTemplateSource, TypstTemplateStart } from '../lib/typst/templateLibrary/typstTemplate'

// Save as template's thumbnail is page one of the template's own content, not of the document on screen: a slot
// filled in the document is empty in what is compiled, and the text goes with "Page template only".

const compiled = vi.hoisted(() => [] as { document: TypstDocument; envelope: TypstEnvelope }[])

vi.mock('../lib/platform', () => ({ isTauri: () => true }))
vi.mock('../lib/typst/compilePreview', () => ({
   compileTypstPreview: async (document: TypstDocument, envelope: TypstEnvelope) => {
      compiled.push({ document, envelope })
      return { ok: true, pages: [{ hash: `page-${compiled.length}`, widthPt: 595, heightPt: 842 }] }
   },
}))
vi.mock('../lib/typst/templateLibrary/templateThumbnail', () => ({
   capturePageThumbnail: async (page: { hash: string }) => `data:image/png;base64,${page.hash}`,
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const ADDRESS = 'Jane Doe, 12 rue des Lilas'

let container: HTMLDivElement
let root: Root
let latest: TypstTemplateThumbnail

function filledDocument(): TypstDocument {
   return mapEveryNode(buildTypstFixture(), node => isSlot(node) ? { ...node, richText: [{ text: ADDRESS }] } : node)
}

function Probe({ source, startsWith }: { source: TypstTemplateSource; startsWith: TypstTemplateStart }) {
   const thumbnail = useTypstTemplateThumbnail(source, startsWith)
   useEffect(() => { latest = thumbnail })
   return null
}

async function render(source: TypstTemplateSource, startsWith: TypstTemplateStart): Promise<void> {
   await act(async () => {
      root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(Probe, { source, startsWith }) }))
   })
}

function emittedText(document: TypstDocument, envelope: TypstEnvelope): string {
   const written = emitTypstDocument(document, envelope, { layout: 'project' })
   return [written.main, ...written.sideFiles.map(file => file.text)].join('\n')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   compiled.length = 0
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('useTypstTemplateThumbnail', () => {
   it('compiles the template\'s content: the filled slot comes back empty, the title is left out', async () => {
      const source: TypstTemplateSource = { typst: filledDocument(), docTheme: 'light', docAccent: '#2dcea8' }
      expect(emittedText(source.typst, { title: '', docTheme: 'light', docAccent: '#2dcea8' })).toContain(ADDRESS)
      await render(source, 'pageTemplateAndText')
      expect(compiled).toHaveLength(1)
      const [{ document, envelope }] = compiled
      expect(envelope.title).toBe('')
      expect(emittedText(document, envelope)).not.toContain(ADDRESS)
      expect(JSON.stringify(document)).not.toContain(ADDRESS)
      expect(document.flow.length).toBe(source.typst.flow.length)
      expect(await latest.whenReady()).toBe('data:image/png;base64,page-1')
      expect(latest.thumbnail).toBe('data:image/png;base64,page-1')
   })

   it('is taken again when what new documents start with changes, and the save waits for the latest', async () => {
      const source: TypstTemplateSource = { typst: filledDocument(), docTheme: 'light', docAccent: '#2dcea8' }
      await render(source, 'pageTemplateAndText')
      await render(source, 'pageTemplate')
      expect(compiled).toHaveLength(2)
      expect(compiled[1].document.flow).toEqual([{ kind: 'block', id: 'template-thumbnail-paragraph', type: 'p', richText: [] }])
      expect(await latest.whenReady()).toBe('data:image/png;base64,page-2')
   })
})
