// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RootBoundary } from './RootBoundary'
import { clearErrorLog, getErrorSnapshot, rootErrorCaptureOptions } from '../../lib/errors'
import { publishOpenDocuments } from '../../lib/recovery/recoveryMirror'
import { parseRecoveryCopy } from '../../lib/recovery/recoveryCopy'
import { OPEN_DOCUMENTS_KEY } from '../../lib/recovery/restoredTabs'
import type { OpenDocument } from '../../types'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))
vi.mock('@tauri-apps/api/window', () => ({
   getCurrentWindow: () => ({
      isMaximized: () => Promise.resolve(false),
      onResized:   () => Promise.resolve(() => {}),
      minimize:    () => {},
      toggleMaximize: () => {},
      close:       () => {},
   }),
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let container: HTMLDivElement
let root: Root
let consoleError: ReturnType<typeof vi.spyOn>

function Crash(): null {
   throw new TypeError('Cannot read properties of null (reading \'tabKey\')')
}

function tab(tabKey: string, title: string, overrides: Partial<OpenDocument>): OpenDocument {
   return {
      tabKey, kind: 'documint', meta: { title, fields: [] },
      sections: [{ id: `section-${tabKey}`, title: 'Section', collapsed: false, blocks: [] }],
      docTheme: 'light', docAccent: '#2dcea8', documentId: `doc-${tabKey}`, saveStatus: 'clean',
      pendingNewDocFolderId: null, syncedUpdatedAt: '2026-10-05T12:33:00.000Z',
      ...overrides,
   } as OpenDocument
}

function openThreeDocuments(): void {
   publishOpenDocuments([
      tab('tab-1', 'Invoice 2026-0142', {}),
      tab('tab-2', 'Facture 2026-0142', { saveStatus: 'dirty', syncedUpdatedAt: '2026-10-05T12:12:00.000Z' }),
      tab('tab-3', 'Quote Q-2026-058', { documentId: null, syncedUpdatedAt: null }),
   ])
}

async function crash(): Promise<void> {
   await act(async () => {
      root.render(createElement(RootBoundary, null, createElement(Crash)))
      await Promise.resolve()
   })
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
   clearErrorLog()
   invoke.mockReset()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container, rootErrorCaptureOptions())
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   publishOpenDocuments([])
   delete (window as Window & { isTauri?: boolean }).isTauri
   consoleError.mockRestore()
})

describe('RootBoundary', () => {
   it('reports the crash once and shows the whole-app fallback', async () => {
      await crash()
      const { session } = getErrorSnapshot()
      expect(session).toHaveLength(1)
      expect(session[0]).toMatchObject({ operation: 'render.root', context: { surface: 'app' }, shown: 'Documinter stopped working' })
      expect(container.textContent).toContain('Documinter stopped working')
      expect(container.textContent).toContain('Reload Documinter')
   })

   it('draws the shared band: the wordmark in row one, the plain title in row two, no title repeated in the card', async () => {
      await crash()
      expect(container.querySelector('[data-band-row="one"]')?.textContent).toContain('Documinter')
      expect(container.querySelector('[data-band-row="two"]')?.textContent).toContain('Documinter stopped working')
      expect(container.querySelector('[role="alert"]')?.textContent).not.toContain('Documinter stopped working')
   })

   it('never promises safety it does not have when no copy could be written', async () => {
      openThreeDocuments()
      await crash()
      expect(container.textContent).toContain('Invoice 2026-0142')
      expect(container.textContent).toContain('may be lost')
      expect(container.textContent).toContain('Never saved, may be lost')
      expect(container.textContent).toContain('Your documents reopen from their last save.')
      expect(invoke).not.toHaveBeenCalled()
   })

   it('counts a single change in the singular', async () => {
      const dirty = { saveStatus: 'dirty' as const, syncedUpdatedAt: '2026-10-05T12:12:00.000Z' }
      publishOpenDocuments([tab('tab-4', 'Memo', dirty)])
      publishOpenDocuments([tab('tab-4', 'Memo', { ...dirty, sections: [] })])
      await crash()
      expect(container.textContent).toContain('1 change since')
      expect(container.textContent).not.toContain('1 changes')
   })

   it('writes a recovery copy of each document with unsaved changes, then says they are kept', async () => {
      ;(window as Window & { isTauri?: boolean }).isTauri = true
      invoke.mockResolvedValue(undefined)
      openThreeDocuments()
      await crash()
      await act(async () => { await Promise.resolve() })
      const writes = invoke.mock.calls.filter(call => call[0] === 'write_recovery_copy')
      expect(writes.map(call => (call[1] as { name: string }).name).sort()).toEqual(['tab-2', 'tab-3'])
      const copy = parseRecoveryCopy((writes[0][1] as { contents: string }).contents)
      expect(copy).not.toBeNull()
      expect(copy?.entryId).toBe(getErrorSnapshot().session[0].id)
      expect(container.textContent).toContain('kept in a recovery copy')
      expect(container.textContent).toContain('Never saved, kept in a recovery copy')
      expect(container.textContent).toContain('Each recovery copy is offered before it replaces anything.')
   })

   it('reloads with no documents open by forgetting the open tabs', async () => {
      localStorage.setItem(OPEN_DOCUMENTS_KEY, JSON.stringify({ documentIds: ['doc-tab-1'], activeDocumentId: 'doc-tab-1' }))
      await crash()
      const reload = [...container.querySelectorAll('button')].find(element => element.textContent === 'Reload with no documents open')
      act(() => { reload?.click() })
      expect(JSON.parse(localStorage.getItem(OPEN_DOCUMENTS_KEY) ?? '{}')).toEqual({ documentIds: [], activeDocumentId: null })
   })
})
