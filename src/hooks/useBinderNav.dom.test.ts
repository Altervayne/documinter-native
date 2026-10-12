// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

import { useBinderNav } from './useBinderNav'
import { mountHook, type MountedHook } from '../test/hookHarness'
import { clearErrorLog, getErrorSnapshot } from '../lib/errors'
import type { BinderFolderRecord } from '../types'

// A folder move or reorder shows its result before the disk has it. When the disk refuses, the failure is said
// and the view re-reads, so the folder comes back instead of vanishing until the next refresh.

const DRAFTS = { id: 'Drafts', name: 'Drafts', parentId: '0', sortOrder: 0, createdAt: '', updatedAt: '' } as BinderFolderRecord
const DENIED = 'Access is denied. (os error 5)'

let mounted: MountedHook<ReturnType<typeof useBinderNav>>
let onChanged: ReturnType<typeof vi.fn<() => void>>

const backend = {
   getFolderChildren:  vi.fn(async () => [DRAFTS]),
   getFolderAncestors: vi.fn(async () => []),
   listDocuments:      vi.fn(async () => []),
   createFolder:       vi.fn(async (): Promise<string> => { throw DENIED }),
   moveFolder:         vi.fn(async (): Promise<void> => { throw DENIED }),
   reorderFolders:     vi.fn(async (): Promise<void> => { throw DENIED }),
}

beforeEach(async () => {
   clearErrorLog()
   onChanged = vi.fn<() => void>()
   mounted = await mountHook(() => useBinderNav('0', 0, onChanged), backend)
})

afterEach(() => { mounted.unmount() })

describe('useBinderNav failures', () => {
   it('reports a refused move and re-reads, instead of rejecting with the folder gone from the view', async () => {
      await act(async () => { await mounted.current().moveFolder('Drafts', 'Archive') })

      const entry = getErrorSnapshot().session.find(candidate => candidate.operation === 'binder.folder.move')
      expect(entry?.shown).toBe('Couldn\'t move the folder.')
      expect(onChanged).toHaveBeenCalled()
   })

   it('reports a refused reorder and re-reads', async () => {
      await act(async () => { await mounted.current().reorderFolders(['Drafts']) })

      expect(getErrorSnapshot().session.some(candidate => candidate.operation === 'binder.folder.reorder')).toBe(true)
      expect(onChanged).toHaveBeenCalled()
   })

   it('answers null for a folder it could not create', async () => {
      let created: string | null = 'unset'
      await act(async () => { created = await mounted.current().createFolder('0', 'New folder') })

      expect(created).toBeNull()
      expect(getErrorSnapshot().session.some(candidate => candidate.operation === 'binder.folder.create')).toBe(true)
   })
})
