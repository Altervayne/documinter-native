import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLOSE_WAIT_MS, HOLD_MS, createLeaving, type Held, type LeavingWork, type UnsavedWork } from './leaving'
import { createLeavingCopies } from './recovery/leavingCopies'
import type { OpenDocument } from '../types'

// The time a leave waits, what the writer is told when it is held, and which copies stay on disk.

/** A write that ends after `delay`, or never. */
const after = (delay: number): Promise<void> => new Promise(resolve => { if (delay !== Infinity) setTimeout(resolve, delay) })

const draftNamed = (name: string, title = name): OpenDocument => ({ tabKey: name, kind: 'documint', meta: { title, fields: [] } }) as unknown as OpenDocument
const unsavedOf = (document: OpenDocument): UnsavedWork => ({ key: document.tabKey, title: document.meta.title })

/** Tabs that take `saveMs` each to save, and drafts that take `keepMs` to keep. */
function workspace(options: { tabs?: string[]; drafts?: string[]; saveMs?: number; keepMs?: number } = {}) {
   const { saveMs = 0, keepMs = 0 } = options
   let unsaved = (options.tabs ?? []).map(name => draftNamed(name))
   const state = {
      drafts:        (options.drafts ?? []).map(name => draftNamed(name)),
      refuses:       false,
      refusesCopies: false,
      importing:     null as Promise<void> | null,
      schema:        null as UnsavedWork | null,
      saveMs, keepMs,
   }
   /** What each copy on disk holds. */
   const copies = new Map<string, string>()
   const log: string[] = []
   const store = {
      write: async (name: string, contents: string) => {
         log.push(`keep ${name}`)
         await after(state.keepMs)
         if (state.refusesCopies) throw new Error('disk full')
         copies.set(name, contents)
      },
      remove: async (name: string) => { copies.delete(name) },
   }
   const ledger = createLeavingCopies({ write: (name, contents) => store.write(name, contents), remove: name => store.remove(name) })
   const toKeep = (which: 'drafts' | 'all'): OpenDocument[] => which === 'all' ? [...unsaved, ...state.drafts] : state.drafts
   const work: LeavingWork = {
      settleEdits: async () => {},
      importing:   () => state.importing,
      saveSchema:  async () => state.schema,
      startSaving: () => ({
         unsavedTabs: async () => unsaved.map(unsavedOf),
         saveTab:     async tabKey => {
            log.push(`save ${tabKey}`)
            await after(state.saveMs)
            if (state.refuses) return false
            unsaved = unsaved.filter(other => other.tabKey !== tabKey)
            return true
         },
      }),
      keepCopies: async (which, onWritten) => {
         const writes = await Promise.allSettled(toKeep(which).map(document => ledger.keep({
            name: document.tabKey, document, isNew: true, contents: () => document.meta.title,
         }).then(onWritten)))
         const refused = writes.find(write => write.status === 'rejected')
         if (refused !== undefined) throw refused.reason
      },
      unkept:             which => [
         ...toKeep(which).filter(document => !ledger.isKept(document.tabKey, document)).map(unsavedOf),
         ...(which === 'all' && state.schema !== null ? [state.schema] : []),
      ],
      giveUpCopies:       ledger.giveUp,
      untilCopiesDeleted: ledger.untilDeleted,
      restoreFocus:       () => {},
      reportHeld:         held => { log.push(textOf(held)) },
   }
   const edit = (name: string): void => { unsaved = [...unsaved, draftNamed(name)] }
   return { leaving: createLeaving(work), edit, work, state, store, copies, log }
}

function textOf({ reason, work, isImporting }: Held): string {
   return [reason, ...work.map(({ title }) => title), ...(isImporting ? ['importing'] : [])].join(' ')
}

async function resultOf<Value>(run: Promise<Value>): Promise<{ value: Value | undefined }> {
   const result = { value: undefined as Value | undefined }
   void run.then(value => { result.value = value })
   await vi.advanceTimersByTimeAsync(1)
   return result
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('the time a close waits', () => {
   it('goes on while each write ends in time, however many there are', async () => {
      const { leaving } = workspace({ tabs: ['one', 'two', 'three'], saveMs: CLOSE_WAIT_MS - 500 })
      const closed = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync((CLOSE_WAIT_MS - 500) * 3 + 1)
      expect(closed.value).toBe(true)
   })

   it('ends when a write never does: held once, then gone with what is left kept', async () => {
      const { leaving, copies, log } = workspace({ tabs: ['stuck'], drafts: ['draft'], saveMs: Infinity })
      const first = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
      expect(first.value).toBe(false)
      expect(log).toEqual(['save stuck', 'slow'])
      const second = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
      expect(second.value).toBe(true)
      expect([...copies.keys()]).toEqual(['stuck', 'draft'])
   })

   it('holds again when the close before was held long ago', async () => {
      const { leaving, state } = workspace({ tabs: ['one'] })
      state.refuses = true
      expect((await resultOf(leaving.close())).value).toBe(false)
      await vi.advanceTimersByTimeAsync(HOLD_MS)
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(true)
   })

   it('closes the second time when a step fails without a word', async () => {
      const { leaving, work, log } = workspace()
      work.saveSchema = async () => { throw new Error('broken') }
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(true)
      expect(log).toEqual(['unsaved'])
   })

   it('includes the copies being deleted', async () => {
      const { leaving, work } = workspace()
      work.untilCopiesDeleted = () => after(500)
      const closed = await resultOf(leaving.close())
      expect(closed.value).toBeUndefined()
      await vi.advanceTimersByTimeAsync(500)
      expect(closed.value).toBe(true)
   })
})

describe('typing while the copies are written', () => {
   it('is in the copy when the window closes', async () => {
      const { leaving, state, copies } = workspace({ drafts: ['draft'], keepMs: 100 })
      const closed = await resultOf(leaving.close())
      state.drafts = [draftNamed('draft', 'Draft typed late')]
      await vi.advanceTimersByTimeAsync(300)
      expect(closed.value).toBe(true)
      expect(copies.get('draft')).toBe('Draft typed late')
   })

   it('is saved when it went into a tab with a file', async () => {
      const { leaving, edit, log } = workspace({ drafts: ['draft'], keepMs: 100 })
      const closed = await resultOf(leaving.close())
      edit('report')
      await vi.advanceTimersByTimeAsync(300)
      expect(closed.value).toBe(true)
      expect(log).toEqual(['keep draft', 'save report'])
   })

   it('holds the window when it does not stop', async () => {
      const { leaving, state, store, log } = workspace({ drafts: ['draft'] })
      const write = store.write
      let edits = 0
      store.write = async (name, contents) => {
         await write(name, contents)
         edits += 1
         state.drafts = [draftNamed('draft', `Draft ${edits}`)]
      }
      const closed = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(10)
      expect(closed.value).toBe(false)
      expect(log.at(-1)).toBe('slow')
   })
})

describe('work a close would lose', () => {
   it('holds the window once more, by name, when a copy cannot be written, then lets it go', async () => {
      const { leaving, state, log } = workspace({ tabs: ['report'] })
      Object.assign(state, { refuses: true, refusesCopies: true })
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(true)
      expect(log.filter(line => !line.startsWith('save') && !line.startsWith('keep'))).toEqual(['unsaved report', 'lost report'])
   })

   it('holds it once more when the schema still cannot be saved', async () => {
      const { leaving, state, log } = workspace()
      state.schema = { key: 'invoice', title: 'Invoice' }
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(true)
      expect(log).toEqual(['unsaved Invoice', 'lost Invoice'])
   })

   it('holds it once more when the copies never end', async () => {
      const { leaving, log } = workspace({ drafts: ['draft'], keepMs: Infinity })
      const press = async (): Promise<boolean | undefined> => {
         const pressed = await resultOf(leaving.close())
         await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS * 2)
         return pressed.value
      }
      expect(await press()).toBe(false)
      expect(await press()).toBe(false)
      expect(await press()).toBe(true)
      expect(log).toEqual(['keep draft', 'slow', 'lost draft'])
   })

   it('names what was not named yet, and goes at once on what was', async () => {
      const { leaving, state, log } = workspace({ drafts: ['first'] })
      state.refusesCopies = true
      expect((await resultOf(leaving.close())).value).toBe(false)
      state.drafts = [...state.drafts, draftNamed('second')]
      expect((await resultOf(leaving.close())).value).toBe(false)
      expect((await resultOf(leaving.close())).value).toBe(true)
      expect(log.filter(line => !line.startsWith('keep'))).toEqual(['lost first', 'lost first second'])
   })

   it('says at the second close that an import is still running', async () => {
      const { leaving, state, log } = workspace()
      state.importing = after(Infinity)
      const press = async (): Promise<boolean | undefined> => {
         const pressed = await resultOf(leaving.close())
         await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS * 2)
         return pressed.value
      }
      expect([await press(), await press(), await press()]).toEqual([false, false, true])
      expect(log).toEqual(['slow', 'lost importing'])
   })
})

describe('the copies of a leave that did not happen', () => {
   it('go when they are written after the close was held', async () => {
      const { leaving, copies, log } = workspace({ drafts: ['draft'], keepMs: CLOSE_WAIT_MS + 500 })
      const closed = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
      expect(closed.value).toBe(false)
      await vi.advanceTimersByTimeAsync(500)
      expect(log).toContain('keep draft')
      expect([...copies.keys()]).toEqual([])
   })

   it('are not written at all when the saves end after the close was held', async () => {
      const { leaving, log } = workspace({ tabs: ['slow'], drafts: ['draft'], saveMs: CLOSE_WAIT_MS + 500 })
      void leaving.close()
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS + 1000)
      expect(log).toEqual(['save slow', 'slow'])
   })

   it('go when the switch is abandoned, and stay when the window closes meanwhile', async () => {
      const abandoned = workspace({ drafts: ['draft'] })
      expect((await resultOf(abandoned.leaving.prepare('switch'))).value).toBeNull()
      expect([...abandoned.copies.keys()]).toEqual(['draft'])
      abandoned.leaving.abandon('switch')
      await vi.advanceTimersByTimeAsync(1)
      expect([...abandoned.copies.keys()]).toEqual([])

      const closed = workspace({ drafts: ['draft'] })
      await resultOf(closed.leaving.prepare('switch'))
      expect((await resultOf(closed.leaving.close())).value).toBe(true)
      closed.leaving.abandon('switch')
      await vi.advanceTimersByTimeAsync(1)
      expect([...closed.copies.keys()]).toEqual(['draft'])
      expect(closed.log).toEqual(['keep draft'])
   })

   it('are written again when the draft was edited since the switch kept it', async () => {
      const { leaving, state, copies } = workspace({ drafts: ['draft'] })
      await resultOf(leaving.prepare('switch'))
      state.drafts = [draftNamed('draft', 'Draft with more text')]
      expect((await resultOf(leaving.close())).value).toBe(true)
      expect(copies.get('draft')).toBe('Draft with more text')
   })

   it('are left alone by an earlier write that fails once a later close has kept them', async () => {
      const { leaving, store, copies } = workspace({ drafts: ['first', 'second'] })
      const write = store.write
      let isHung = true
      store.write = async (name, contents) => {
         if (name === 'second' && isHung) {
            isHung = false
            await after(4500)
            throw new Error('unplugged')
         }
         await write(name, contents)
      }
      const held = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
      expect(held.value).toBe(false)
      const closed = await resultOf(leaving.close())
      await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
      expect(closed.value).toBe(true)
      expect([...copies.keys()].sort()).toEqual(['first', 'second'])
   })
})

describe('an update', () => {
   it('waits as long as a close, and is refused however often it is asked for', async () => {
      const { leaving } = workspace({ tabs: ['stuck'], saveMs: Infinity })
      for (let press = 0; press < 3; press += 1) {
         const prepared = await resultOf(leaving.prepare('update'))
         await vi.advanceTimersByTimeAsync(CLOSE_WAIT_MS)
         expect(prepared.value).toMatchObject({ reason: 'slow' })
      }
   })
})
