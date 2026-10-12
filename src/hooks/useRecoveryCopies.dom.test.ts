// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useRecoveryCopies, type RecoveryCopies } from './useRecoveryCopies'
import { buildRecoveryCopy } from '../lib/recovery/recoveryCopy'
import { restoreEdit, tabContent } from '../lib/recovery/recoveryOffer'
import { clearErrorLog } from '../lib/errors'
import type { RecoveryCopyStore } from '../lib/recovery/recoveryCopy'
import type { KeptCopy, RecoveryLaunch } from '../lib/recovery/recoveryOffer'
import type { OpenDocument, Section } from '../types'

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const SAVED_AT = '2026-10-05T12:12:00.000Z'

function section(title: string): Section {
   return { id: `section-${title}`, title, collapsed: false, blocks: [] }
}

function tab(overrides: Partial<OpenDocument> = {}): OpenDocument {
   return {
      tabKey: 'tab-1', kind: 'documint', meta: { title: 'Invoice', fields: [] }, sections: [section('file')], docTheme: 'light',
      docAccent: '#2dcea8', documentId: 'doc-1', saveStatus: 'clean', pendingNewDocFolderId: null, syncedUpdatedAt: SAVED_AT,
      ...overrides,
   } as OpenDocument
}

function keptCopy(name: string, document: OpenDocument, standing: KeptCopy['standing']): KeptCopy {
   return { name, copy: buildRecoveryCopy({ document, changeCount: 2 }, Date.parse('2026-10-05T12:36:00.000Z'), null, null), standing }
}

let container: HTMLDivElement
let root: Root
let store: RecoveryCopyStore & { remove: ReturnType<typeof vi.fn>; write: ReturnType<typeof vi.fn> }
let recovery: RecoveryCopies

function Harness({ documents }: { documents: readonly OpenDocument[] }) {
   const current = useRecoveryCopies(store, documents)
   useEffect(() => { recovery = current })
   return null
}

function render(documents: readonly OpenDocument[]): void {
   act(() => root.render(createElement(Harness, { documents })))
}

async function settle(): Promise<void> {
   await act(async () => { await Promise.resolve() })
}

function launch(kept: KeptCopy[], extra: Partial<RecoveryLaunch> = {}): RecoveryLaunch {
   return { kept, identical: [], offered: [], reopened: [], ...extra }
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   clearErrorLog()
   store = { read: vi.fn(async () => []), write: vi.fn(async () => {}), remove: vi.fn(async () => {}) }
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
})

describe('useRecoveryCopies', () => {
   it('deletes the copies identical to their file and marks the offered ones, at launch', async () => {
      const fileTab = tab()
      const copy = keptCopy('facture', tab({ sections: [section('edited')] }), { state: 'changes' })
      render([fileTab])
      act(() => recovery.adoptLaunch(launch([copy], { identical: ['same'], offered: ['facture'] })))
      await settle()
      expect(store.remove.mock.calls).toEqual([['same']])
      expect(store.write).toHaveBeenCalledOnce()
      expect(JSON.parse(store.write.mock.calls[0][1] as string).offeredAt).toEqual(expect.any(String))
      expect(recovery.kept.map(entry => entry.name)).toEqual(['facture'])
   })

   it('deletes a restored copy only once the save of the restore lands, never while it is pending or failed', async () => {
      const fileTab = tab()
      const copy = keptCopy('facture', tab({ sections: [section('edited')] }), { state: 'changes' })
      render([fileTab])
      act(() => recovery.adoptLaunch(launch([copy])))
      const edit = restoreEdit(copy.copy)!
      const restored = edit.produce(fileTab)
      act(() => recovery.watchRestore('facture', { tabKey: 'tab-1', syncedAtRestore: SAVED_AT, fileContent: tabContent(fileTab) }, { name: 'facture', changeCount: 2, content: edit.content }))
      render([{ ...restored, saveStatus: 'dirty' }])
      render([{ ...restored, saveStatus: 'saving' }])
      // The save failed: the tab is dirty again on the version it had.
      render([{ ...restored, saveStatus: 'dirty' }])
      await settle()
      expect(store.remove).not.toHaveBeenCalled()
      expect(recovery.restoredBars['tab-1']).toBeDefined()

      render([{ ...restored, saveStatus: 'saved', syncedUpdatedAt: '2026-10-05T15:02:00.000Z' }])
      await settle()
      expect(store.remove.mock.calls).toEqual([['facture']])
      expect(recovery.kept).toEqual([])
      // The bar keeps saying the restore went in until the next edit.
      expect(recovery.restoredBars['tab-1']).toBeDefined()
      render([{ ...restored, sections: [section('typed')], saveStatus: 'dirty' } as OpenDocument])
      expect(recovery.restoredBars['tab-1']).toBeUndefined()
   })

   it('keeps a copy when its restored tab closes before saving, and when the delete fails', async () => {
      const fileTab = tab()
      const copy = keptCopy('facture', tab({ sections: [section('edited')] }), { state: 'changes' })
      render([fileTab])
      act(() => recovery.adoptLaunch(launch([copy])))
      act(() => recovery.watchRestore('facture', { tabKey: 'tab-1', syncedAtRestore: SAVED_AT, fileContent: tabContent(fileTab) }, { name: 'facture', changeCount: 2, content: null }))
      render([])
      await settle()
      expect(store.remove).not.toHaveBeenCalled()
      expect(recovery.kept).toHaveLength(1)

      store.remove.mockRejectedValueOnce(new Error('locked'))
      let discarded = true
      await act(async () => { discarded = await recovery.discard('facture') })
      expect(discarded).toBe(false)
      expect(recovery.kept).toHaveLength(1)
   })

   it('lets a reopened draft\'s copy go once the draft is saved into the Binder', async () => {
      const draftTab = tab({ tabKey: 'draft-tab', documentId: null, syncedUpdatedAt: null })
      const copy = keptCopy('quote', draftTab, { state: 'never-saved' })
      render([draftTab])
      act(() => recovery.adoptLaunch(launch([copy], { reopened: [{ name: 'quote', tab: draftTab, fromCopy: true }] })))
      expect(recovery.reopenedFrom).toEqual({ 'draft-tab': 'quote' })
      render([{ ...draftTab, saveStatus: 'dirty' }])
      await settle()
      expect(store.remove).not.toHaveBeenCalled()
      render([{ ...draftTab, documentId: 'doc-new', saveStatus: 'saved', syncedUpdatedAt: SAVED_AT }])
      await settle()
      expect(store.remove.mock.calls).toEqual([['quote']])
      expect(recovery.reopenedFrom).toEqual({})
   })

   it('marks a tab showing a copy read only at once, before any render', () => {
      render([tab()])
      act(() => recovery.addCopyTab('copy-tab', 'facture'))
      expect(recovery.readOnlyTabsRef.current.has('copy-tab')).toBe(true)
      expect(recovery.copyTabs).toEqual({ 'copy-tab': 'facture' })
   })
})
