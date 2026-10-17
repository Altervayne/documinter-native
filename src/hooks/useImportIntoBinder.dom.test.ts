// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

import { useImportIntoBinder } from './useImportIntoBinder'
import { mountHook, type MountedHook } from '../test/hookHarness'
import { openTextFile } from '../lib/platform/fileTransfer'

vi.mock('../lib/platform/fileTransfer', () => ({ openTextFile: vi.fn() }))

// Import... files a picked document into the folder given (the Binder section's verb) or the root (File > Import...),
// and tells the caller to refresh the list.

const pick = vi.mocked(openTextFile)

const saveDocument = vi.fn(async (): Promise<string> => 'new-id')
let onImported: ReturnType<typeof vi.fn<() => void>>
let mounted: MountedHook<(folderId?: string) => Promise<void>>

beforeEach(async () => {
   saveDocument.mockClear()
   pick.mockReset()
   onImported = vi.fn<() => void>()
   mounted = await mountHook(() => useImportIntoBinder(onImported), { saveDocument })
})

afterEach(() => { mounted.unmount() })

describe('useImportIntoBinder', () => {
   it('files a picked Markdown document into the folder it is given', async () => {
      pick.mockResolvedValue({ name: 'notes.md', text: '# Notes\n\nA line.' } as Awaited<ReturnType<typeof openTextFile>>)
      await act(async () => { await mounted.current()('folder-contracts') })
      expect(saveDocument).toHaveBeenCalledTimes(1)
      const call = saveDocument.mock.calls[0] as unknown as unknown[]
      expect(call[2]).toBeUndefined()
      expect(call[3]).toBe('folder-contracts')
      expect(onImported).toHaveBeenCalledOnce()
   })

   it('files into the root when no folder is given', async () => {
      pick.mockResolvedValue({ name: 'notes.md', text: '# Notes' } as Awaited<ReturnType<typeof openTextFile>>)
      await act(async () => { await mounted.current()() })
      const call = saveDocument.mock.calls[0] as unknown as unknown[]
      expect(call[3]).toBeUndefined()
      expect(onImported).toHaveBeenCalledOnce()
   })

   it('writes nothing when the picker is cancelled', async () => {
      pick.mockResolvedValue(null)
      await act(async () => { await mounted.current()('folder-contracts') })
      expect(saveDocument).not.toHaveBeenCalled()
      expect(onImported).not.toHaveBeenCalled()
   })
})
