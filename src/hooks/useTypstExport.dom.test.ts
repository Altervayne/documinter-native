// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'

const writes = vi.hoisted(() => ({ file: vi.fn(), folder: vi.fn() }))

vi.mock('../lib/typst/exportTypst', () => ({ exportTypstFile: writes.file, exportTypstFolder: writes.folder }))

import { useTypstExport } from './useTypstExport'
import { mountHook, type MountedHook } from '../test/hookHarness'
import { clearErrorLog, getErrorSnapshot } from '../lib/errors'
import { buildTypstFixture } from '../lib/typst/model/fixtures'
import type { MintBody } from '../lib/filesystem/mintFile'

// A `.typ` that cannot be written used to fail with nothing on screen: the write is that export's only
// failure, and it was the one left unsaid.

const BODY = {
   kind: 'typst', meta: { title: 'Invoice', fields: [] }, typst: buildTypstFixture(), docTheme: 'light', docAccent: '#2dcea8',
} as unknown as MintBody

let mounted: MountedHook<ReturnType<typeof useTypstExport>>
let onExported: ReturnType<typeof vi.fn<() => void>>

beforeEach(async () => {
   clearErrorLog()
   localStorage.clear()
   onExported = vi.fn<() => void>()
   writes.file.mockReset().mockRejectedValue('Access is denied. (os error 5)')
   writes.folder.mockReset().mockRejectedValue('Access is denied. (os error 5)')
   mounted = await mountHook(() => useTypstExport({ body: BODY, isTypSelected: false, onExported }))
})

afterEach(() => { mounted.unmount() })

describe('useTypstExport', () => {
   it('writes a Single .typ without the sample unless asked, and remembers the choice', async () => {
      writes.file.mockReset().mockResolvedValue(undefined)
      expect(mounted.current().includesSample).toBe(false)
      await act(async () => {
         mounted.current().downloadTyp()
         for (let step = 0; step < 10; step++) await Promise.resolve()
      })
      expect(writes.file.mock.calls[0]?.[3]).toBe(false)

      act(() => mounted.current().chooseIncludesSample(true))
      await act(async () => {
         mounted.current().downloadTyp()
         for (let step = 0; step < 10; step++) await Promise.resolve()
      })
      expect(writes.file.mock.calls[1]?.[3]).toBe(true)
      expect(localStorage.getItem('documinter-typst-export-sample')).toBe('true')
   })

   it('exports a Typst document light in the default accent, whatever its tab carries', async () => {
      mounted.unmount()
      writes.file.mockReset().mockResolvedValue(undefined)
      const darkBody = { ...BODY, docTheme: 'dark', docAccent: '#ff8800' } as MintBody
      mounted = await mountHook(() => useTypstExport({ body: darkBody, isTypSelected: false, onExported }))
      await act(async () => {
         mounted.current().downloadTyp()
         for (let step = 0; step < 10; step++) await Promise.resolve()
      })
      expect(writes.file.mock.calls[0]?.[1]).toMatchObject({ title: 'Invoice', docTheme: 'light', docAccent: '#2dcea8' })
   })

   it('says so when the single .typ file cannot be written, with a Try again', async () => {
      expect(mounted.current().files).toBe('single')

      await act(async () => {
         mounted.current().downloadTyp()
         for (let step = 0; step < 10; step++) await Promise.resolve()
      })

      const entry = getErrorSnapshot().session.find(candidate => candidate.operation === 'export.typst.file')
      expect(entry?.shown).toBe('Couldn\'t export the Typst source.')
      expect(entry?.context.target).toBe('typ')
      expect(onExported).not.toHaveBeenCalled()
   })
})
