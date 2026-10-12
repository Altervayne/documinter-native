import { describe, it, expect, vi } from 'vitest'
import { createTestChannel } from './errorTestSupport'
import { sanitizeErrorContext } from './errorContext'
import { serializeEntry } from './errorLogFile'
import { parseComponentStack } from './errorChannel'
import type { ErrorContext } from './errorContext'
import type { ErrorEntry } from './errorEntry'

describe('errorChannel report', () => {
   it('returns the stored entry with an E- id, the environment and the scrubbed message', () => {
      const { channel } = createTestChannel()
      const entry = channel.report('document.save.autosave', 'Could not write C:\\Users\\flooo\\a.mint: Access is denied. (os error 5)', {
         documentKind: 'typst', documentTitle: 'Invoice', surface: 'binder', trigger: 'autosave',
      }, { shown: 'Couldn\'t save "Invoice".' })
      expect(entry.id).toMatch(/^E-[0-9A-Z]{4}$/)
      expect(entry.message).toBe('Could not write ~\\a.mint: Access is denied. (os error 5)')
      expect(entry.source).toBe('native')
      expect(entry.appVersion).toBe('2.0.4')
      expect(entry.language).toBe('fr')
      expect(channel.getSnapshot().session).toEqual([entry])
   })

   it('lets a recognized Rust panic win over the source the caller names', () => {
      const { channel } = createTestChannel()
      const entry = channel.report('unhandled.rejection', 'task 7 panicked', undefined, { source: 'unhandled-rejection' })
      expect(entry.source).toBe('rust-panic')
   })

   it('applies the home folder once it is known', () => {
      const { channel } = createTestChannel()
      channel.setHomeDirectory('D:\\Profiles\\marie')
      expect(channel.report('import.file', 'Could not read D:\\Profiles\\marie\\x.json').message).toBe('Could not read ~\\x.json')
   })

   it('keeps the component stack as component names', () => {
      expect(parseComponentStack('\n    at DataPanel (tauri://localhost/assets/index.js:1:2)\n    at DockGroup (x)\n')).toEqual(['DataPanel', 'DockGroup'])
      expect(parseComponentStack('\n    in DataPanel\n    in div')).toEqual(['DataPanel', 'div'])
   })
})

describe('errorChannel dedupe', () => {
   it('folds the same failure into one entry with a count and first and last time', () => {
      const { channel, advance } = createTestChannel()
      const first = channel.report('typst.compile.preview', 'task 3 panicked')
      advance(27_000)
      const second = channel.report('typst.compile.preview', 'task 4 panicked')
      expect(second.id).toBe(first.id)
      expect(second.count).toBe(2)
      expect(second.firstSeen).toBe(first.firstSeen)
      expect(second.lastSeen).toBe(first.lastSeen + 27_000)
      expect(channel.getSnapshot().session).toHaveLength(1)
   })

   it('keeps a different operation or message apart, newest first', () => {
      const { channel } = createTestChannel()
      const save = channel.report('document.save.manual', 'denied')
      const open = channel.report('document.open', 'denied')
      const other = channel.report('document.save.manual', 'locked')
      expect(channel.getSnapshot().session.map(entry => entry.id)).toEqual([other.id, open.id, save.id])
   })

   it('moves a repeated entry to the front', () => {
      const { channel } = createTestChannel()
      const save = channel.report('document.save.manual', 'denied')
      channel.report('document.open', 'denied')
      channel.report('document.save.manual', 'denied')
      expect(channel.getSnapshot().session[0].id).toBe(save.id)
   })
})

describe('errorChannel ring buffer', () => {
   it('holds at most its capacity, dropping the oldest', () => {
      const { channel } = createTestChannel(200)
      for (let index = 0; index < 205; index++) channel.report('document.open', `failure ${'x'.repeat(index)}`)
      const session = channel.getSnapshot().session
      expect(session).toHaveLength(200)
      expect(session[0].message).toBe(`failure ${'x'.repeat(204)}`)
      expect(session[199].message).toBe(`failure ${'x'.repeat(5)}`)
   })

   it('gives every held entry its own id', () => {
      const { channel } = createTestChannel()
      for (let index = 0; index < 150; index++) channel.report('document.open', `failure ${'y'.repeat(index)}`)
      const ids = channel.getSnapshot().session.map(entry => entry.id)
      expect(new Set(ids).size).toBe(ids.length)
   })
})

describe('errorChannel subscribers and sinks', () => {
   it('notifies subscribers with a new snapshot object on each change', () => {
      const { channel } = createTestChannel()
      const listener = vi.fn()
      const unsubscribe = channel.subscribe(listener)
      const before = channel.getSnapshot()
      channel.report('document.open', 'x')
      expect(listener).toHaveBeenCalledTimes(1)
      expect(channel.getSnapshot()).not.toBe(before)
      unsubscribe()
      channel.report('document.open', 'y')
      expect(listener).toHaveBeenCalledTimes(1)
   })

   it('feeds sinks new and repeated entries', () => {
      const { channel } = createTestChannel()
      const receive = vi.fn()
      channel.addSink({ receive })
      channel.report('document.open', 'x')
      channel.report('document.open', 'x')
      expect(receive.mock.calls.map(call => call[1])).toEqual([false, true])
   })

   it('never feeds a sink its own failure, and never throws', () => {
      const { channel } = createTestChannel()
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const receive = vi.fn((entry: ErrorEntry) => {
         channel.report('render.dock-panel', `sink failed on ${entry.id}`)
         throw new Error('sink down')
      })
      channel.addSink({ receive })
      expect(() => channel.report('document.open', 'x')).not.toThrow()
      expect(receive).toHaveBeenCalledTimes(1)
      expect(channel.getSnapshot().session).toHaveLength(1)
      consoleError.mockRestore()
   })

   it('clears this session, the earlier entries and every sink', () => {
      const { channel } = createTestChannel()
      const clear = vi.fn()
      channel.addSink({ receive: () => undefined, clear })
      channel.report('document.open', 'x')
      channel.clear()
      expect(channel.getSnapshot()).toEqual({ session: [], earlier: [] })
      expect(clear).toHaveBeenCalledTimes(1)
   })
})

describe('errorChannel earlier sessions', () => {
   it('loads only other sessions, newest first, leaving out ids this session holds', () => {
      const { channel } = createTestChannel()
      const current = channel.report('document.open', 'x')
      const older = { ...current, id: 'E-AAAA', sessionId: 'before', lastSeen: 1 }
      const newer = { ...current, id: 'E-BBBB', sessionId: 'before', lastSeen: 2 }
      const mine = { ...current, id: 'E-CCCC' }
      const sameId = { ...current, sessionId: 'before' }
      channel.loadEarlier([older, newer, mine, sameId])
      expect(channel.getSnapshot().earlier.map(entry => entry.id)).toEqual(['E-BBBB', 'E-AAAA'])
   })

   it('moves a native entry into this session when the panic event reports it under its id', () => {
      const { channel } = createTestChannel()
      const native = { ...channel.report('document.open', 'x'), id: 'E-PN1C', sessionId: 'native' }
      channel.clear()
      channel.loadEarlier([native])
      const entry = channel.report('rust.panic', { name: 'RustPanic', message: 'panicked at src/lib.rs:1:1: boom' }, undefined, {
         source: 'rust-panic', id: 'E-PN1C',
      })
      expect(entry.id).toBe('E-PN1C')
      expect(channel.getSnapshot().earlier).toEqual([])
   })
})

describe('errorChannel privacy', () => {
   const ALLOWED_KEYS = [
      'documentKind', 'documentId', 'documentTitle', 'pageCount', 'blockCount', 'dataDriven', 'surface', 'paneId',
      'panelId', 'target', 'fileExtension', 'trigger', 'tabCount', 'binderOpen',
   ]

   it('drops every context key that is not in the closed set, and malformed values', () => {
      const widened = {
         documentKind: 'typst', documentId: '6f1c2b9e-1111-4c2d-9e7a-000000000000', documentTitle: 'Invoice',
         pageCount: 2, blockCount: 38, dataDriven: true, surface: 'binder', paneId: 'typst-canvas', panelId: 'data',
         target: 'pdf', fileExtension: '.mint', trigger: 'autosave', tabCount: 3, binderOpen: true,
         content: 'the whole contract text', source: '#set page(a4)', sections: [{ text: 'secret' }],
      } as unknown as ErrorContext
      const sanitized = sanitizeErrorContext(widened)
      expect(Object.keys(sanitized).sort()).toEqual([...ALLOWED_KEYS].sort())
      expect(sanitizeErrorContext({ documentId: 'C:\\Users\\x\\a.mint', fileExtension: 'a whole sentence', pageCount: -1 }))
         .toEqual({})
   })

   it('keeps document content out of the stored entry and its log line', () => {
      const { channel } = createTestChannel()
      const context = { surface: 'binder', content: 'TOP SECRET CLAUSE', sampleData: { salary: 1 } } as unknown as ErrorContext
      const entry = channel.report('document.save.manual', new Error('denied'), context)
      expect(entry.context).toEqual({ surface: 'binder' })
      const line = serializeEntry({ ...entry, extra: 'TOP SECRET CLAUSE' } as unknown as ErrorEntry)
      expect(line).not.toContain('TOP SECRET')
      expect(line).not.toContain('salary')
   })

   it('strips a parse error input and a data URL from the stored entry', () => {
      const { channel } = createTestChannel()
      let parseError: unknown
      try {
         JSON.parse('Clause: TOP SECRET terms')
      } catch (error) {
         parseError = error
      }
      const parsed = channel.report('import.file', parseError)
      expect(JSON.stringify(parsed)).not.toContain('TOP SECRET')
      const image = channel.report('image.pick', new Error('Failed to load data:image/png;base64,SECRETPIXELS=='))
      expect(JSON.stringify(image)).not.toContain('SECRETPIXELS')
   })
})
