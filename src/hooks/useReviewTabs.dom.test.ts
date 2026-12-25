// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { BinderBackendProvider } from '../contexts/BinderBackendContext'
import { useReviewTabs } from './useReviewTabs'
import { followingDocument, invoiceSchema } from '../lib/filesystem/schemaTestSupport'
import { parseTypstDocument } from '../lib/typst/model/parse'
import { serializeTypstDocument } from '../lib/typst/model/serialize'

import type { BinderBackend } from '../lib/binderBackend'
import type { ReviewTabs } from '../lib/schemaReview'
import type { OpenDocument } from '../types'
import type { TypstDocument } from '../lib/typst/model/types'

// An update of an open tab says "saved" only when the file holds it.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const DATE = '2026-01-01T00:00:00.000Z'
const plain = followingDocument(invoiceSchema(), 2)
const updated: TypstDocument = { ...plain, press: { ...plain.press!, schema: { ...plain.press!.schema!, revision: 'revision-3' } } }
const revisionOf = (typst: TypstDocument): string | undefined => typst.press?.schema?.revision

/** What a file gives back of a document written to it. */
function readBack(typst: TypstDocument): TypstDocument {
   const read = parseTypstDocument(JSON.parse(JSON.stringify(serializeTypstDocument(typst))))
   if (read.status !== 'ok') throw new Error('does not read back')
   return read.document
}

let root: Root
let tabs: ReviewTabs
let mirror: { current: OpenDocument[] }
let stored: TypstDocument
let persisted: number
/** What the save puts in the file, given what the mirror holds. */
let save: (typst: TypstDocument) => TypstDocument

const typstIn = (documents: OpenDocument[]): TypstDocument => {
   const [document] = documents
   if (document.kind !== 'typst') throw new Error('not a Typst document')
   return document.typst
}

function Host(props: { onEdit: (before: OpenDocument[]) => void; onReady: (made: ReviewTabs) => void }) {
   const made = useReviewTabs({
      openDocumentsRef:     mirror,
      hasUnmirroredEditRef: { current: false },
      readOnlyTabsRef:      { current: new Set() },
      openingIdsRef:        { current: new Set() },
      commitTabEdit:        (tabKey, _kind, produceNext) => {
         const before = mirror.current
         mirror.current = before.map(document => (document.tabKey === tabKey ? produceNext(document) : document))
         props.onEdit(before)
      },
      persistTab: async () => {
         persisted += 1
         stored = save(typstIn(mirror.current))
         return 'one'
      },
      skippedRevision: () => undefined,
      skip:            () => {},
   })
   useEffect(() => props.onReady(made))
   return null
}

function start(onEdit: (before: OpenDocument[]) => void = () => {}): void {
   const backend = { readFollower: async () => ({ status: 'ok', title: 'One', updatedAt: DATE, typst: readBack(stored), hasCopy: false }) } as unknown as BinderBackend
   act(() => root.render(createElement(BinderBackendProvider, { backend, children: createElement(Host, { onEdit, onReady: made => { tabs = made } }) })))
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   mirror = { current: [{
      kind: 'typst', typst: plain, tabKey: 'tab-1', meta: { title: 'One', fields: [] }, docTheme: 'light', docAccent: '#2dcea8',
      documentId: 'one', saveStatus: 'clean', pendingNewDocFolderId: null, syncedUpdatedAt: DATE, syncedTypst: plain,
   }] }
   stored = plain
   persisted = 0
   save = typst => typst
   root = createRoot(document.createElement('div'))
})

afterEach(() => act(() => root.unmount()))

describe('an open tab updated by the review', () => {
   it('is saved with the update, and is unsaved work until then', async () => {
      const statuses: string[] = []
      start(() => { statuses.push(mirror.current[0].saveStatus) })
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'updated', isSaved: true })
      expect(statuses).toEqual(['dirty'])
      expect(revisionOf(stored)).toBe('revision-3')
   })

   it('waits while an earlier render has put the list from before back in the mirror', async () => {
      start(before => {
         const after = mirror.current
         mirror.current = before
         setTimeout(() => { mirror.current = after }, 60)
      })
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'updated', isSaved: true })
      expect(persisted).toBe(1)
      expect(revisionOf(stored)).toBe('revision-3')
   })

   it('is not called saved when the file does not hold the update', async () => {
      save = () => plain
      start()
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'updated', isSaved: false })
   })

   it('is updated when its file holds an id twice, and still left alone when that file was edited', async () => {
      const [first] = plain.flow
      const twice: TypstDocument = { ...plain, flow: [first, ...plain.flow] }
      expect(readBack(twice).flow[1].id).not.toBe(readBack(twice).flow[1].id)
      stored = twice
      mirror.current = mirror.current.map(document => (document.kind === 'typst' ? { ...document, typst: readBack(twice), syncedTypst: readBack(twice) } : document))
      start()
      stored = { ...twice, flow: twice.flow.slice(0, -1) }
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'changed' })
      stored = twice
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'updated', isSaved: true })
   })

   it('is left alone when the file was edited outside with its date kept', async () => {
      stored = { ...plain, flow: plain.flow.slice(1) }
      start()
      expect(await tabs.update('tab-1', () => updated)).toEqual({ status: 'changed' })
      expect(typstIn(mirror.current)).toBe(plain)
      expect(persisted).toBe(0)
   })
})
