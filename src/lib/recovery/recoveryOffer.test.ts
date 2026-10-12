import { describe, it, expect, vi } from 'vitest'
import {
   assessCopies, belongsToBinder, canSaveTab, compareWithFile, copyForTab, fileVersionOf, firstTabHoldingOffer,
   planLaunch, prepareRecoveryLaunch, restoreEdit, settleReopened, settleRestores, tabContent, tabFromCopy,
} from './recoveryOffer'
import { buildRecoveryCopy } from './recoveryCopy'
import { mintBodyOf, snapshotOf } from '../openDocument'
import { applyUndo, COALESCE_MS, emptyHistory, HISTORY_DEPTH_CAP, recordEdit } from '../undoHistory'
import type { KeptCopy, RestoreWatch } from './recoveryOffer'
import type { RecoveryCopy, StoredRecoveryCopy } from './recoveryCopy'
import type { LoadedDocument } from '../documentRecord'
import type { OpenDocument, Section } from '../../types'

const SAVED_AT = '2026-10-05T12:12:00.000Z'
const LATER_SAVE = '2026-10-05T13:02:00.000Z'
const BINDER = 'C:\\Users\\writer\\Documents\\Cairn'

function section(title: string): Section {
   return { id: `section-${title}`, title, collapsed: false, blocks: [] }
}

function tab(overrides: Partial<OpenDocument> = {}): OpenDocument {
   return {
      tabKey:                'tab-1',
      kind:                  'documint',
      meta:                  { title: 'Invoice', fields: [] },
      sections:              [section('file')],
      docTheme:              'light',
      docAccent:             '#2dcea8',
      documentId:            'doc-1',
      saveStatus:            'clean',
      pendingNewDocFolderId: null,
      syncedUpdatedAt:       SAVED_AT,
      ...overrides,
   } as OpenDocument
}

/** The copy a crash wrote of `document` (its unsaved state). */
function copyOf(document: OpenDocument, overrides: Partial<RecoveryCopy> = {}): RecoveryCopy {
   return { ...buildRecoveryCopy({ document, changeCount: 3 }, Date.parse('2026-10-05T12:36:00.000Z'), 'E-1V5P', BINDER), ...overrides }
}

/** The file of `document` as a load reads it. */
function fileOf(document: OpenDocument, updatedAt = SAVED_AT): LoadedDocument {
   return { ...mintBodyOf(document), updatedAt } as LoadedDocument
}

const fileTab = tab()
const editedTab = tab({ sections: [section('edited')], saveStatus: 'dirty' })

describe('belongsToBinder', () => {
   it('treats a copy without a Binder path as the open Binder\'s, and compares paths as the system does', () => {
      expect(belongsToBinder(copyOf(editedTab, { binderPath: null }), BINDER, true)).toBe(true)
      expect(belongsToBinder(copyOf(editedTab), 'c:/users/writer/documents/cairn/', true)).toBe(true)
      expect(belongsToBinder(copyOf(editedTab), 'c:/users/writer/documents/cairn/', false)).toBe(false)
      expect(belongsToBinder(copyOf(editedTab), 'C:\\Users\\writer\\Documents\\Cairn Archive', true)).toBe(false)
   })
})

describe('compareWithFile', () => {
   it('tells a copy identical to its file, one that only adds changes, and one whose file was saved since', () => {
      const copy = copyOf(editedTab)
      expect(compareWithFile(copy, fileVersionOf(fileOf(editedTab, LATER_SAVE)))).toBe('identical')
      expect(compareWithFile(copy, fileVersionOf(fileOf(fileTab, '2026-10-05T12:12:00Z')))).toEqual({ state: 'changes' })
      expect(compareWithFile(copy, fileVersionOf(fileOf(fileTab, LATER_SAVE)))).toEqual({ state: 'file-newer', fileSavedAt: Date.parse(LATER_SAVE) })
   })

   it('reads a never-saved copy and a copy whose file left the Binder', () => {
      expect(compareWithFile(copyOf(tab({ documentId: null, syncedUpdatedAt: null })), null)).toEqual({ state: 'never-saved' })
      expect(compareWithFile(copyOf(editedTab), null)).toEqual({ state: 'gone' })
   })
})

describe('assessCopies', () => {
   it('drops copies identical to their file, leaves another Binder\'s copies unread, and finds a gone file', async () => {
      const stored: StoredRecoveryCopy[] = [
         { name: 'same', copy: copyOf(tab({ documentId: 'doc-same' })) },
         { name: 'edited', copy: copyOf(editedTab) },
         { name: 'archive', copy: copyOf(editedTab, { documentId: 'doc-archive', binderPath: 'D:\\Archive' }) },
         { name: 'deleted', copy: copyOf(editedTab, { documentId: 'doc-deleted' }) },
      ]
      const load = vi.fn(async (id: string) => id === 'doc-same' ? fileOf(tab({ documentId: 'doc-same' })) : null)
      const result = await assessCopies({
         stored, activePath: BINDER, ignoreCase: true, preloaded: new Map([['doc-1', fileOf(fileTab)]]), load, onLoadFailure: vi.fn(),
      })
      expect(result.identical).toEqual(['same'])
      expect(result.kept.map(kept => [kept.name, kept.standing.state])).toEqual([
         ['edited', 'changes'], ['archive', 'elsewhere'], ['deleted', 'gone'],
      ])
      expect(load.mock.calls.map(call => call[0])).toEqual(['doc-same', 'doc-deleted'])
   })

   it('keeps and offers a copy whose file cannot be read', async () => {
      const onLoadFailure = vi.fn()
      const result = await assessCopies({
         stored: [{ name: 'edited', copy: copyOf(editedTab) }], activePath: BINDER, ignoreCase: true, preloaded: new Map(),
         load: async () => { throw new Error('locked') }, onLoadFailure,
      })
      expect(result.kept.map(kept => kept.standing.state)).toEqual(['changes'])
      expect(result.identical).toEqual([])
      expect(onLoadFailure).toHaveBeenCalledOnce()
   })
})

function kept(name: string, copy: RecoveryCopy, standing: KeptCopy['standing']): KeptCopy {
   return { name, copy, standing }
}

describe('planLaunch', () => {
   const draft = kept('draft', copyOf(tab({ tabKey: 'draft-tab', documentId: null, syncedUpdatedAt: null })), { state: 'never-saved' })
   const open = kept('open', copyOf(editedTab), { state: 'changes' })
   const closed = kept('closed', copyOf(editedTab, { documentId: 'doc-2' }), { state: 'file-newer', fileSavedAt: 0 })
   const older = kept('older', copyOf(editedTab, { documentId: 'doc-2' }), { state: 'changes' })
   const archive = kept('archive', copyOf(editedTab, { documentId: 'doc-3' }), { state: 'elsewhere' })
   const offeredBefore = kept('offered', copyOf(tab({ documentId: null }), { offeredAt: SAVED_AT }), { state: 'never-saved' })
   const files = new Map([['doc-2', fileOf(tab({ documentId: 'doc-2' }))]])
   let keys = 0
   const newTabKey = () => `new-${++keys}`

   it('offers this Binder\'s copies once: a draft reopens as its own tab, a closed file opens once', () => {
      const plan = planLaunch({ kept: [draft, open, closed, older, archive, offeredBefore], files, openDocumentIds: new Set(['doc-1']), hold: false, newTabKey })
      expect(plan.offered).toEqual(['draft', 'open', 'closed', 'older'])
      expect(plan.reopened.map(entry => [entry.name, entry.fromCopy, entry.tab.documentId])).toEqual([
         ['older', false, 'doc-2'],
         ['draft', true, null],
      ])
      const reopenedDraft = plan.reopened[1].tab
      expect(reopenedDraft.saveStatus).toBe('clean')
      expect(reopenedDraft.syncedUpdatedAt).toBeNull()
   })

   it('reopens nothing after Reload with no documents open, and still marks the copies offered', () => {
      const plan = planLaunch({ kept: [draft, open, closed], files, openDocumentIds: new Set(), hold: true, newTabKey })
      expect(plan.reopened).toEqual([])
      expect(plan.offered).toEqual(['draft', 'open', 'closed'])
   })

   it('activates the first tab holding a copy offered now', () => {
      const tabs = [tab({ tabKey: 'a', documentId: 'doc-9' }), tab({ tabKey: 'b', documentId: 'doc-1' }), tab({ tabKey: 'c', documentId: null })]
      expect(firstTabHoldingOffer(tabs, [draft, open], { c: 'draft' }, ['draft', 'open'])).toBe('b')
      expect(firstTabHoldingOffer(tabs, [draft, open], { c: 'draft' }, ['draft'])).toBe('c')
      expect(firstTabHoldingOffer(tabs, [draft, open], {}, [])).toBeNull()
   })
})

describe('copyForTab', () => {
   it('finds the newest copy of a file tab, the copy a draft tab was reopened from, and nothing for another tab', () => {
      const newest = kept('newest', copyOf(editedTab), { state: 'changes' })
      const oldest = kept('oldest', copyOf(editedTab), { state: 'changes' })
      const gone = kept('gone', copyOf(editedTab), { state: 'gone' })
      expect(copyForTab(fileTab, [newest, oldest], {})?.name).toBe('newest')
      expect(copyForTab(fileTab, [gone], {})).toBeNull()
      expect(copyForTab(tab({ tabKey: 'draft', documentId: null }), [gone], { draft: 'gone' })?.name).toBe('gone')
      expect(copyForTab(tab({ tabKey: 'scratch', documentId: null }), [newest], {})).toBeNull()
   })
})

describe('restoreEdit', () => {
   it('restores the copy as one undoable edit: Ctrl+Z goes back to the file\'s version', () => {
      const edit = restoreEdit(copyOf(editedTab))!
      expect(edit.options.coalesce).toBe(false)
      const restored = edit.produce(fileTab)
      expect(restored).toMatchObject({ tabKey: 'tab-1', documentId: 'doc-1', syncedUpdatedAt: SAVED_AT, saveStatus: 'clean' })
      expect(tabContent(restored)).toEqual(tabContent(editedTab))
      expect(tabContent(restored)).toBe(edit.content)

      // What commitActiveEdit does: record the pre-edit snapshot under the edit's kind, then apply it once.
      const history = recordEdit(emptyHistory(), snapshotOf(fileTab), edit.kind, 1000, COALESCE_MS, HISTORY_DEPTH_CAP, edit.options)
      const undone = applyUndo(history, snapshotOf(restored))!
      expect(undone.snapshot).toEqual(snapshotOf(fileTab))
      expect(applyUndo(undone.history, undone.snapshot)).toBeNull()
   })

   it('refuses a copy that does not hold a readable document', () => {
      expect(restoreEdit(copyOf(editedTab, { mint: 'not a document' }))).toBeNull()
   })
})

describe('settleRestores', () => {
   const watch: RestoreWatch = { tabKey: 'tab-1', syncedAtRestore: SAVED_AT, fileContent: tabContent(fileTab) }
   const restored = restoreEdit(copyOf(editedTab))!.produce(fileTab)

   it('keeps the copy until the save of the restore lands', () => {
      expect(settleRestores({ copy: watch }, [{ ...restored, saveStatus: 'dirty' }])).toEqual({ landed: [], dropped: [] })
      expect(settleRestores({ copy: watch }, [{ ...restored, saveStatus: 'saving' }])).toEqual({ landed: [], dropped: [] })
      expect(settleRestores({ copy: watch }, [{ ...restored, saveStatus: 'saved', syncedUpdatedAt: LATER_SAVE }])).toEqual({ landed: ['copy'], dropped: [] })
   })

   it('keeps the copy when the save fails, the tab closes, or an undo went back to the file first', () => {
      // A failed autosave leaves the tab dirty on the version it had.
      expect(settleRestores({ copy: watch }, [{ ...restored, saveStatus: 'dirty', syncedUpdatedAt: SAVED_AT }])).toEqual({ landed: [], dropped: [] })
      expect(settleRestores({ copy: watch }, [])).toEqual({ landed: [], dropped: ['copy'] })
      expect(settleRestores({ copy: watch }, [{ ...fileTab, saveStatus: 'saved', syncedUpdatedAt: LATER_SAVE }])).toEqual({ landed: [], dropped: ['copy'] })
   })
})

describe('settleReopened', () => {
   it('lets a draft\'s copy go once its tab is in the Binder, and forgets a closed tab', () => {
      const outcome = settleReopened({ saved: 'draft-copy', open: 'other-copy', closed: 'gone-copy' }, [
         tab({ tabKey: 'saved', documentId: 'doc-new' }),
         tab({ tabKey: 'open', documentId: null }),
      ])
      expect(outcome).toEqual({ saved: [{ tabKey: 'saved', name: 'draft-copy' }], closed: ['closed'] })
   })
})

describe('the read-only copy tab', () => {
   it('has no Binder record and nothing to save, so autosave never runs on it', () => {
      const copyTab = tabFromCopy(copyOf(editedTab), 'copy-tab')!
      expect(copyTab).toMatchObject({ tabKey: 'copy-tab', documentId: null, saveStatus: 'clean', syncedUpdatedAt: null, pendingNewDocFolderId: null })
      expect(tabContent(copyTab)).toEqual(tabContent(editedTab))
      expect(canSaveTab('copy-tab', new Set(['copy-tab']))).toBe(false)
      expect(canSaveTab('tab-1', new Set(['copy-tab']))).toBe(true)
   })
})

describe('prepareRecoveryLaunch', () => {
   it('offers nothing and deletes nothing when the copies cannot be read', async () => {
      const onReadFailure = vi.fn()
      const launch = await prepareRecoveryLaunch({
         store: { read: async () => { throw new Error('denied') }, write: vi.fn(), remove: vi.fn() },
         activePath: BINDER, ignoreCase: true, preloaded: new Map(), load: vi.fn(), onLoadFailure: vi.fn(),
         openDocumentIds: new Set(), hold: false, newTabKey: () => 'new', onReadFailure,
      })
      expect(launch).toEqual({ kept: [], identical: [], offered: [], reopened: [] })
      expect(onReadFailure).toHaveBeenCalledOnce()
   })

   it('reads, checks and plans in one pass', async () => {
      const launch = await prepareRecoveryLaunch({
         store: { read: async () => [{ name: 'edited', copy: copyOf(editedTab) }], write: vi.fn(), remove: vi.fn() },
         activePath: BINDER, ignoreCase: true, preloaded: new Map([['doc-1', fileOf(fileTab)]]), load: vi.fn(), onLoadFailure: vi.fn(),
         openDocumentIds: new Set(['doc-1']), hold: false, newTabKey: () => 'new', onReadFailure: vi.fn(),
      })
      expect(launch.kept.map(entry => entry.name)).toEqual(['edited'])
      expect(launch.offered).toEqual(['edited'])
      expect(launch.reopened).toEqual([])
   })
})
