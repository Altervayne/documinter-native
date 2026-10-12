// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { useNativeBinder, type NativeBinder } from './useNativeBinder'
import { readBinderRegistry, writeBinderRegistry, type KnownBinder } from '../lib/native/binderRegistry'
import { writeBinderLaunch } from '../lib/appSettings'
import { BINDER_TABS_KEY } from '../lib/recovery/restoredTabs'
import type { BinderBackend, BinderChange } from '../lib/binderBackend'

// The host's Binder lifecycle against a fake disk: the launch setting, a folder gone at launch or while open (the
// entry is kept and marked missing), rename, remove, locate with every remap, opening only a real Binder, the
// document count kept on the entry, and a delete forgetting the kept tabs.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// ####################
// # THE FAKE DISK    #
// ####################

/** Folders that exist, those that hold a Binder, and the recovery copies, by name. */
const disk = {
   folders:  new Set<string>(),
   binders:  new Set<string>(),
   copies:   new Map<string, string>(),
   picked:   null as string | null,
   listeners: [] as Array<(change: BinderChange) => void>,
   documentCount: 3,
}

vi.mock('@tauri-apps/api/core', () => ({
   invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
      if (command === 'take_launch_file') return null
      if (command === 'allow_binder_directory') return undefined
      if (command === 'create_binder_directory') { disk.folders.add(args.path as string); disk.binders.add(args.path as string); return undefined }
      if (command === 'delete_binder_directory') { disk.folders.delete(args.path as string); disk.binders.delete(args.path as string); return undefined }
      if (command === 'resolve_binder_root') {
         const file = args.filePath as string
         const folder = file.slice(0, file.lastIndexOf('\\'))
         return disk.binders.has(folder) ? folder : null
      }
      if (command === 'read_recovery_copies') return Array.from(disk.copies, ([name, contents]) => ({ name, contents }))
      if (command === 'write_recovery_copy') { disk.copies.set(args.name as string, args.contents as string); return undefined }
      throw new Error(`unexpected command ${command}`)
   }),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
vi.mock('@tauri-apps/api/path', () => ({
   sep:         () => '\\',
   join:        async (...parts: string[]) => parts.join('\\'),
   documentDir: async () => 'C:\\Users\\me\\Documents',
}))
vi.mock('@tauri-apps/plugin-fs', () => ({ exists: async (path: string) => disk.folders.has(path) }))
vi.mock('../lib/native/pickFolder', async importOriginal => ({
   ...await importOriginal<typeof import('../lib/native/pickFolder')>(),
   pickFolder: async () => disk.picked,
}))
vi.mock('../lib/filesystem/filesystemBackend', () => ({
   createFilesystemBackend: vi.fn(async (path: string) => {
      if (!disk.folders.has(path)) throw new Error(`no folder at ${path}`)
      return fakeBackend()
   }),
}))

function fakeBackend(): BinderBackend {
   return {
      listDocuments: async () => Array.from({ length: disk.documentCount }, (_, index) => ({ id: `doc-${index}` })),
      subscribe:     (listener: (change: BinderChange) => void) => {
         disk.listeners.push(listener)
         return () => { disk.listeners = disk.listeners.filter(entry => entry !== listener) }
      },
      dispose:       async () => {},
   } as unknown as BinderBackend
}

// ####################
// # HARNESS          #
// ####################

let container: HTMLDivElement
let root: Root
let binder: NativeBinder

function Harness({ onRender }: { onRender: (value: NativeBinder) => void }) {
   const value = useNativeBinder()
   useEffect(() => { onRender(value) })
   return null
}

async function settle(): Promise<void> {
   for (let round = 0; round < 6; round++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

async function mount(): Promise<void> {
   await act(async () => { root.render(createElement(Harness, { onRender: value => { binder = value } })) })
   await settle()
}

function entry(path: string, name: string, extra: Partial<KnownBinder> = {}): KnownBinder {
   return { path, name, lastOpenedAt: '2026-10-01T00:00:00.000Z', ...extra }
}

const CLIENT = 'C:\\Binders\\Client'
const THESIS = 'D:\\Thesis'
const MOVED  = 'E:\\Moved\\Client'

function addBinderFolder(path: string): void {
   disk.folders.add(path)
   disk.binders.add(path)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   disk.folders.clear()
   disk.binders.clear()
   disk.copies.clear()
   disk.picked = null
   disk.listeners = []
   disk.documentCount = 3
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   localStorage.clear()
})

// ####################
// # TESTS            #
// ####################

describe('Binder at launch', () => {
   it('reopens the last Binder by default', async () => {
      addBinderFolder(CLIENT)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work')] })
      await mount()
      expect(binder.phase).toBe('open')
      expect(binder.activePath).toBe(CLIENT)
   })

   it('shows the list instead when set to, opening nothing', async () => {
      addBinderFolder(CLIENT)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work')] })
      writeBinderLaunch('list')
      const { createFilesystemBackend } = await import('../lib/filesystem/filesystemBackend')
      vi.mocked(createFilesystemBackend).mockClear()
      await mount()
      expect(binder.phase).toBe('welcome')
      expect(binder.activePath).toBeNull()
      expect(createFilesystemBackend).not.toHaveBeenCalled()
      expect(binder.known.map(known => known.path)).toEqual([CLIENT])
   })
})

describe('a folder gone from the disk', () => {
   it('at launch keeps the entry, marked missing, and lands on Welcome', async () => {
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work'), entry(THESIS, 'Thesis')] })
      addBinderFolder(THESIS)
      await mount()
      expect(binder.phase).toBe('welcome')
      expect(binder.known.map(known => known.path)).toEqual([CLIENT, THESIS])
      expect(binder.missingPaths).toEqual([CLIENT])
      expect(readBinderRegistry().activePath).toBeNull()
      expect(readBinderRegistry().known).toHaveLength(2)
   })

   it('while open keeps the entry, marked missing, and lands on Welcome', async () => {
      addBinderFolder(CLIENT)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work')] })
      await mount()
      expect(binder.phase).toBe('open')
      disk.folders.delete(CLIENT)
      disk.binders.delete(CLIENT)
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await settle()
      expect(binder.phase).toBe('welcome')
      expect(binder.known.map(known => known.path)).toEqual([CLIENT])
      expect(binder.missingPaths).toEqual([CLIENT])
   })

   it('is marked missing, not opened, when picked from the list', async () => {
      addBinderFolder(THESIS)
      writeBinderRegistry({ activePath: THESIS, known: [entry(THESIS, 'Thesis'), entry(CLIENT, 'Client work')] })
      await mount()
      await act(async () => { await binder.switchBinder(CLIENT) })
      expect(binder.activePath).toBe(THESIS)
      expect(binder.missingPaths).toEqual([CLIENT])
   })
})

describe('rename and remove', () => {
   it('renames the Binder as the app shows it and keeps it across a reopen', async () => {
      addBinderFolder(CLIENT)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work')] })
      await mount()
      act(() => binder.renameBinder(CLIENT, '  Client work, 2026 '))
      expect(binder.known[0].name).toBe('Client work, 2026')
      expect(readBinderRegistry().known[0].name).toBe('Client work, 2026')
      act(() => binder.renameBinder(CLIENT, '   '))
      expect(readBinderRegistry().known[0].name).toBe('Client work, 2026')
   })

   it('removes a Binder from the list, its folder left alone, but never the open one', async () => {
      addBinderFolder(CLIENT)
      addBinderFolder(THESIS)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work'), entry(THESIS, 'Thesis')] })
      await mount()
      act(() => binder.removeBinder(THESIS))
      expect(binder.known.map(known => known.path)).toEqual([CLIENT])
      expect(disk.folders.has(THESIS)).toBe(true)
      act(() => binder.removeBinder(CLIENT))
      expect(binder.known.map(known => known.path)).toEqual([CLIENT])
   })
})

describe('locate', () => {
   async function mountWithMissingClient(): Promise<void> {
      addBinderFolder(THESIS)
      writeBinderRegistry({ activePath: null, known: [entry(CLIENT, 'Client work', { documentCount: 14 }), entry(THESIS, 'Thesis')] })
      localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [CLIENT]: { documentIds: ['a', 'b'], activeDocumentId: 'b' } }))
      disk.copies.set('tab-1', JSON.stringify({
         format: 'documinter-recovery-copy', version: 2, tabKey: 'tab-1', documentId: null, binderPath: CLIENT,
         title: 'Draft', kind: 'documint', writtenAt: '2026-10-01T00:00:00.000Z', lastSavedAt: null, changeCount: 2,
         offeredAt: null, entryId: null, mint: '',
      }))
      await mount()
      expect(binder.missingPaths).toEqual([CLIENT])
   }

   it('moves the entry, its kept tabs and its recovery copies to the folder it moved to', async () => {
      await mountWithMissingClient()
      addBinderFolder(MOVED)
      disk.picked = MOVED
      await act(async () => { await binder.locateBinder(CLIENT) })
      await settle()
      expect(binder.known.map(known => known.path)).toEqual([MOVED, THESIS])
      expect(binder.known[0]).toMatchObject({ name: 'Client work', documentCount: 14 })
      expect(binder.missingPaths).toEqual([])
      const sets = JSON.parse(localStorage.getItem(BINDER_TABS_KEY) ?? '{}') as Record<string, unknown>
      expect(Object.keys(sets)).toEqual([MOVED])
      expect(JSON.parse(disk.copies.get('tab-1') ?? '{}').binderPath).toBe(MOVED)
   })

   it('refuses a folder that holds no Binder, changing nothing', async () => {
      await mountWithMissingClient()
      disk.folders.add('E:\\Empty')
      disk.picked = 'E:\\Empty'
      await act(async () => { await binder.locateBinder(CLIENT) })
      expect(binder.error).toEqual({ kind: 'not-a-binder' })
      expect(binder.known.map(known => known.path)).toEqual([CLIENT, THESIS])
      expect(binder.missingPaths).toEqual([CLIENT])
      expect(JSON.parse(disk.copies.get('tab-1') ?? '{}').binderPath).toBe(CLIENT)
   })
})

describe('Open an existing Binder', () => {
   it('opens a folder that holds a Binder', async () => {
      await mount()
      addBinderFolder(THESIS)
      disk.picked = THESIS
      await act(async () => { await binder.openBinder() })
      expect(binder.phase).toBe('open')
      expect(binder.activePath).toBe(THESIS)
   })

   it('refuses any other folder', async () => {
      await mount()
      disk.folders.add('E:\\Photos')
      disk.picked = 'E:\\Photos'
      await act(async () => { await binder.openBinder() })
      expect(binder.phase).toBe('welcome')
      expect(binder.error).toEqual({ kind: 'not-a-binder' })
      expect(binder.known).toEqual([])
   })
})

describe('the document count', () => {
   it('is kept on the open Binder entry, and taken again on an external change and before a switch', async () => {
      addBinderFolder(CLIENT)
      addBinderFolder(THESIS)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work'), entry(THESIS, 'Thesis')] })
      await mount()
      expect(readBinderRegistry().known.find(known => known.path === CLIENT)?.documentCount).toBe(3)
      disk.documentCount = 5
      await act(async () => { for (const listener of disk.listeners) listener({ kind: 'documents' }) })
      await settle()
      expect(binder.known.find(known => known.path === CLIENT)?.documentCount).toBe(5)
      disk.documentCount = 6
      await act(async () => { await binder.switchBinder(THESIS) })
      await settle()
      expect(readBinderRegistry().known.find(known => known.path === CLIENT)?.documentCount).toBe(6)
   })
})

describe('create and delete', () => {
   it('creates the Binder in a folder named after it inside the chosen one', async () => {
      await mount()
      await act(async () => { await binder.createBinder('Client work', 'D:\\Documents') })
      expect(binder.activePath).toBe('D:\\Documents\\client-work')
      expect(binder.known[0].name).toBe('Client work')
   })

   it('forgets the entry and the kept tabs of a deleted Binder', async () => {
      addBinderFolder(CLIENT)
      addBinderFolder(THESIS)
      writeBinderRegistry({ activePath: CLIENT, known: [entry(CLIENT, 'Client work'), entry(THESIS, 'Thesis')] })
      localStorage.setItem(BINDER_TABS_KEY, JSON.stringify({ [THESIS]: { documentIds: ['a'], activeDocumentId: 'a' } }))
      await mount()
      await act(async () => { await binder.deleteBinder(THESIS) })
      expect(binder.known.map(known => known.path)).toEqual([CLIENT])
      expect(JSON.parse(localStorage.getItem(BINDER_TABS_KEY) ?? '{}')).toEqual({})
   })
})
