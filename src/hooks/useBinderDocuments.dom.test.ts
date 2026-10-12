// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

import { useBinderDocuments } from './useBinderDocuments'
import { useToast } from '../contexts/ToastContext'
import { mountHook, type MountedHook } from '../test/hookHarness'
import { clearErrorLog, getErrorSnapshot } from '../lib/errors'
import type { BinderDocumentRecord } from '../types'
import type { LoadedDocument } from '../lib/documentRecord'

// Deleting a document offers Undo, which writes the snapshot back. A write that fails there is the document
// staying deleted: it must be said, with a Try again, never dropped as an unhandled rejection.

const RECORD = { id: 'doc-1', kind: 'documint', meta: { title: 'Invoice', fields: [] }, folderId: '0' } as unknown as BinderDocumentRecord
const SNAPSHOT = {
   kind: 'documint', meta: { title: 'Invoice', fields: [] }, sections: [], docTheme: 'light', docAccent: '#2dcea8', updatedAt: '',
} as unknown as LoadedDocument

let mounted: MountedHook<{ documents: ReturnType<typeof useBinderDocuments>; toast: ReturnType<typeof useToast> }>

const backend = {
   listDocuments:  vi.fn(async () => [RECORD]),
   loadDocument:   vi.fn(async () => SNAPSHOT),
   deleteDocument: vi.fn(async () => undefined),
   saveDocument:   vi.fn(async (): Promise<string> => { throw 'Access is denied. (os error 5)' }),
}

beforeEach(async () => {
   clearErrorLog()
   const onChanged = vi.fn()
   const filter = { folderId: '0', sortBy: 'updatedAt' as const, sortDir: 'desc' as const }
   mounted = await mountHook(() => ({ documents: useBinderDocuments(filter, 0, onChanged), toast: useToast() }), backend)
})

afterEach(() => { mounted.unmount() })

describe('useBinderDocuments delete Undo', () => {
   it('reports an Undo that cannot write the document back, with a Try again', async () => {
      await act(async () => { await mounted.current().documents.handleDelete('doc-1') })
      const undo = mounted.current().toast.toasts.find(toast => toast.action !== undefined)?.action
      expect(undo).toBeDefined()

      await act(async () => {
         undo!.onClick()
         for (let step = 0; step < 5; step++) await Promise.resolve()
      })

      const entry = getErrorSnapshot().session.find(candidate => candidate.operation === 'binder.document.delete-undo')
      expect(entry?.shown).toBe('Couldn\'t bring back "Invoice". It is still deleted.')
      expect(entry?.message).toContain('os error 5')
      const errorToast = mounted.current().toast.toasts.find(toast => toast.error?.entry.id === entry?.id)
      expect(errorToast?.error?.retry).toBeTypeOf('function')
   })
})
