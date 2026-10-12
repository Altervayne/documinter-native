import { describe, it, expect } from 'vitest'
import { holdSwitchNotice, keepTabsAsCopies, tabsKeptOnSwitch, takeSwitchNotice } from './switchKeptTabs'
import { parseRecoveryCopy, parseStoredCopies } from './recoveryCopy'
import { prepareRecoveryLaunch } from './recoveryOffer'
import type { RecoveryCopyStore } from './recoveryCopy'
import type { OpenDocument, Section } from '../../types'

const BINDER_A = 'C:\\Users\\writer\\Documents\\Client work'
const BINDER_B = 'C:\\Users\\writer\\Documents\\Thesis'
const NOW = Date.parse('2026-10-12T09:30:00.000Z')

function section(blockText: string | null): Section {
   return {
      id: 'section', title: 'Notes', collapsed: false,
      blocks: blockText === null ? [] : [{ id: 'block', type: 'p', richText: [{ text: blockText }] }],
   }
}

function tab(tabKey: string, overrides: Partial<OpenDocument> = {}): OpenDocument {
   return {
      tabKey,
      kind:                  'documint',
      meta:                  { title: `Draft ${tabKey}`, fields: [] },
      sections:              [section('Some words')],
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            null,
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       null,
      ...overrides,
   } as OpenDocument
}

/** A copy store held in memory, failing the writes named in `failOn`. */
function memoryStore(failOn: ReadonlySet<string> = new Set()): RecoveryCopyStore & { files: Map<string, string> } {
   const files = new Map<string, string>()
   return {
      files,
      read:   async () => parseStoredCopies([...files].map(([name, contents]) => ({ name, contents }))),
      write:  async (name, contents) => {
         if (failOn.has(name)) throw new Error('disk full')
         files.set(name, contents)
      },
      remove: async name => { files.delete(name) },
   }
}

const OPTIONS = { binderPath: BINDER_A, now: NOW, reopenedFrom: {}, changeCount: () => 2 }

describe('tabsKeptOnSwitch', () => {
   it('keeps the never-saved tabs holding content, not a bound tab, a blank one or a copy shown to compare', () => {
      const tabs = [
         tab('draft'),
         tab('bound', { documentId: 'doc-1', syncedUpdatedAt: '2026-10-12T09:00:00.000Z' }),
         tab('blank', { meta: { title: '', fields: [] }, sections: [section(null)] }),
         tab('compare'),
      ]
      expect(tabsKeptOnSwitch(tabs, new Set(['compare'])).map(document => document.tabKey)).toEqual(['draft'])
   })
})

describe('keepTabsAsCopies', () => {
   it('writes each tab as a recovery copy of the Binder being left, named by its tab', async () => {
      const store = memoryStore()
      const kept = await keepTabsAsCopies([tab('one'), tab('two')], { ...OPTIONS, store })
      expect(kept).toEqual({ names: ['one', 'two'], created: ['one', 'two'] })
      const copy = parseRecoveryCopy(store.files.get('one') ?? '')
      expect(copy?.binderPath).toBe(BINDER_A)
      expect(copy?.documentId).toBeNull()
      expect(copy?.offeredAt).toBeNull()
      expect(copy?.title).toBe('Draft one')
      expect(copy?.changeCount).toBe(2)
   })

   it('rewrites a draft reopened from a copy in place, and never counts it as created', async () => {
      const store = memoryStore()
      store.files.set('older-copy', 'the copy it was reopened from')
      const kept = await keepTabsAsCopies([tab('reopened'), tab('fresh')], { ...OPTIONS, store, reopenedFrom: { reopened: 'older-copy' } })
      expect(kept).toEqual({ names: ['older-copy', 'fresh'], created: ['fresh'] })
      expect(parseRecoveryCopy(store.files.get('older-copy') ?? '')?.tabKey).toBe('reopened')
   })

   it('deletes the copies it created and rejects when a write fails, so the switch stops with nothing half-kept', async () => {
      const store = memoryStore(new Set(['two']))
      await expect(keepTabsAsCopies([tab('one'), tab('two')], { ...OPTIONS, store })).rejects.toThrow('disk full')
      expect([...store.files.keys()]).toEqual([])
   })

   it('comes back as a draft tab when its Binder opens again, and waits while another Binder is open', async () => {
      const store = memoryStore()
      await keepTabsAsCopies([tab('draft')], { ...OPTIONS, store })
      const launchOptions = {
         store,
         ignoreCase:      true,
         preloaded:       new Map(),
         load:            async () => null,
         openDocumentIds: new Set<string>(),
         hold:            false,
         newTabKey:       () => 'new-tab',
         onLoadFailure:   () => {},
         onReadFailure:   () => {},
      }
      const elsewhere = await prepareRecoveryLaunch({ ...launchOptions, activePath: BINDER_B })
      expect(elsewhere.kept.map(kept => kept.standing.state)).toEqual(['elsewhere'])
      expect(elsewhere.reopened).toEqual([])
      const home = await prepareRecoveryLaunch({ ...launchOptions, activePath: BINDER_A })
      expect(home.reopened).toHaveLength(1)
      expect(home.reopened[0].fromCopy).toBe(true)
      expect(home.reopened[0].tab.meta.title).toBe('Draft draft')
      expect(home.reopened[0].tab.documentId).toBeNull()
   })
})

describe('the switch notice', () => {
   it('is taken once, and a dropped one is never shown', () => {
      holdSwitchNotice({ count: 2, binderName: 'Client work' })
      expect(takeSwitchNotice()).toEqual({ count: 2, binderName: 'Client work' })
      expect(takeSwitchNotice()).toBeNull()
      holdSwitchNotice({ count: 1, binderName: 'Client work' })
      holdSwitchNotice(null)
      expect(takeSwitchNotice()).toBeNull()
   })
})
