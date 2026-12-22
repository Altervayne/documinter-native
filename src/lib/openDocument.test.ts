import { describe, it, expect } from 'vitest'

import {
   applyTypstOperation, mintBodyOf, saveArgumentsOf, snapshotOf, tabFromLoaded, withLoadedContent, withSnapshot, withTabSaveStatus,
} from './openDocument'
import { applyRedo, applyUndo, COALESCE_MS, emptyHistory, HISTORY_DEPTH_CAP, recordEdit, type UndoHistory } from './undoHistory'
import { findNode } from './typst/model/nodeIndex'
import { duplicateNode, moveNode, removeNodes, updateLeaf } from './typst/model/operations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind, typstTextUndoKind } from './typst/model/undoKinds'
import { buildTypstFixture, PNG_KEY, sequentialIds } from './typst/model/fixtures'
import { applyTemplateChrome } from './documentTemplate'
import type { OpenDocument } from '../types'
import type { OperationResult, PlacedNode, TypstDocument } from './typst/model/types'

// ###########
// # HELPERS #
// ###########

const identity = {
   tabKey: 'tab', meta: { title: 'Rapport', fields: [] }, docTheme: 'light' as const, docAccent: '#2dcea8',
   documentId: 'doc', saveStatus: 'clean' as const, pendingNewDocFolderId: null, syncedUpdatedAt: '2026-01-01T00:00:00.000Z',
}

function typstTab(typst: TypstDocument = buildTypstFixture()): OpenDocument {
   return { ...identity, kind: 'typst', typst }
}

function documintTab(): OpenDocument {
   return { ...identity, kind: 'documint', sections: [], format: { kind: 'a4-portrait' } }
}

/** The session App keeps: the tab and its history, the clock stepping 10 ms per edit. */
interface Session {
   tab:     OpenDocument
   history: UndoHistory
   now:     number
}

/** A node operation through the edit path App runs: probe, record (structural edits never coalescing),
 *  apply. */
function commit(session: Session, undoKind: string, operation: (document: TypstDocument) => OperationResult, coalesce = true): Session {
   const probe = applyTypstOperation(session.tab, operation)
   if (probe === null) return session
   const history = recordEdit(session.history, snapshotOf(session.tab), undoKind, session.now, COALESCE_MS, HISTORY_DEPTH_CAP, { coalesce, touched: probe.touched })
   return { tab: probe.tab, history, now: session.now + 10 }
}

function undo(session: Session): { session: Session; touched: readonly string[] } {
   const step = applyUndo(session.history, snapshotOf(session.tab))
   if (step === null) throw new Error('nothing to undo')
   return { session: { ...session, tab: withSnapshot(session.tab, step.snapshot), history: step.history }, touched: step.touched }
}

function redo(session: Session): { session: Session; touched: readonly string[] } {
   const step = applyRedo(session.history, snapshotOf(session.tab), HISTORY_DEPTH_CAP)
   if (step === null) throw new Error('nothing to redo')
   return { session: { ...session, tab: withSnapshot(session.tab, step.snapshot), history: step.history }, touched: step.touched }
}

function typstOf(tab: OpenDocument): TypstDocument {
   if (tab.kind !== 'typst') throw new Error('expected a Typst tab')
   return tab.typst
}

function start(): Session {
   return { tab: typstTab(), history: emptyHistory(), now: 1000 }
}

// ##################
// # TAB CONTENT    #
// ##################

describe('tab content by kind', () => {
   it('snapshots a Typst tab without Documint chrome, and restores it with its identity kept', () => {
      const tab = typstTab()
      const snapshot = snapshotOf(tab)
      expect(snapshot).toEqual({ kind: 'typst', typst: tab.kind === 'typst' ? tab.typst : null, meta: identity.meta, docTheme: 'light', docAccent: '#2dcea8' })
      const restored = withSnapshot({ ...tab, saveStatus: 'dirty' }, snapshot)
      expect(restored.saveStatus).toBe('dirty')
      expect(restored.tabKey).toBe('tab')
      expect(mintBodyOf(tab)).toEqual(snapshot)
   })

   it('saves a Typst tab with its theme only, a Documint tab with its chrome', () => {
      expect(saveArgumentsOf(typstTab()).presentation).toEqual({ docTheme: 'light', docAccent: '#2dcea8' })
      const documint = saveArgumentsOf(documintTab())
      expect(documint.state.kind).toBe('documint')
      expect(documint.presentation.format).toEqual({ kind: 'a4-portrait' })
   })

   it('opens a loaded Typst document as a clean tab, and a reload swaps the content kind wholesale', () => {
      const typst = buildTypstFixture()
      const loaded = { kind: 'typst' as const, meta: identity.meta, typst, docTheme: 'dark' as const, docAccent: '#000000', updatedAt: '2026-02-02T00:00:00.000Z' }
      const opened = tabFromLoaded(loaded, 'doc-1')
      expect(opened.kind).toBe('typst')
      expect(opened.documentId).toBe('doc-1')
      expect(opened.syncedUpdatedAt).toBe('2026-02-02T00:00:00.000Z')
      const reloaded = withLoadedContent({ ...documintTab(), saveStatus: 'dirty' }, loaded)
      expect(reloaded.kind).toBe('typst')
      expect('sections' in reloaded).toBe(false)
      expect('format' in reloaded).toBe(false)
      expect(reloaded.saveStatus).toBe('clean')
   })

   it('applies no operation to a Documint tab, and none that changes nothing', () => {
      expect(applyTypstOperation(documintTab(), document => removeNodes(document, ['paragraph']))).toBeNull()
      expect(applyTypstOperation(typstTab(), document => removeNodes(document, ['not-there']))).toBeNull()
   })

   it('leaves a Typst snapshot alone when a template is applied', () => {
      const snapshot = snapshotOf(typstTab())
      expect(applyTemplateChrome(snapshot, { id: 't', name: 'T', createdAt: 0, updatedAt: 0, meta: { title: '', fields: [] }, docTheme: 'dark', docAccent: '#ff0000' }))
         .toBe(snapshot)
   })
})

// #####################
// # EDITS AND UNDO    #
// #####################

describe('node operations through the edit path', () => {
   it('undoes a delete inside a grid cell and hands the node back', () => {
      let session = commit(start(), TYPST_STRUCTURE_UNDO_KIND, document => removeNodes(document, ['cell-text']), false)
      expect(findNode(typstOf(session.tab), 'cell-text')).toBeNull()
      const undone = undo(session)
      session = undone.session
      expect(undone.touched).toEqual(['cell-text'])
      expect(findNode(typstOf(session.tab), 'cell-text')?.parent).toEqual({ kind: 'cell', gridId: 'grid', cellId: 'cell-right' })
      const redone = redo(session)
      expect(findNode(typstOf(redone.session.tab), 'cell-text')).toBeNull()
      expect(redone.touched).toEqual(['cell-text'])
   })

   it('keeps a delete its own step even right after typing in the same leaf', () => {
      let session = start()
      session = commit(session, typstTextUndoKind('paragraph', { kind: 'richText' }), document => updateLeaf(document, 'paragraph', { richText: [{ text: 'A' }] }))
      session = commit(session, typstTextUndoKind('paragraph', { kind: 'richText' }), document => updateLeaf(document, 'paragraph', { richText: [{ text: 'AB' }] }))
      session = commit(session, TYPST_STRUCTURE_UNDO_KIND, document => removeNodes(document, ['paragraph']), false)
      expect(session.history.undo).toHaveLength(2)
      const afterUndo = undo(session).session
      const paragraph = findNode(typstOf(afterUndo.tab), 'paragraph')?.node
      expect(paragraph?.kind === 'block' ? paragraph.richText : null).toEqual([{ text: 'AB' }])
      const original = findNode(typstOf(undo(afterUndo).session.tab), 'paragraph')?.node
      expect(original?.kind === 'block' ? original.richText : null).toEqual([{ text: 'Bonjour ' }, { text: 'monde', bold: true }])
   })

   it('moves a node up and down its own list, top level and inside a cell', () => {
      let session = commit(start(), TYPST_STRUCTURE_UNDO_KIND, document => moveNode(document, 'paragraph', { kind: 'flow' }, 1), false)
      expect(typstOf(session.tab).flow.map(node => node.id).slice(0, 3)).toEqual(['title', 'paragraph', 'heading'])
      session = commit(session, TYPST_STRUCTURE_UNDO_KIND, document => moveNode(document, 'cell-text', { kind: 'cell', gridId: 'grid', cellId: 'cell-left' }, 1), false)
      expect(findNode(typstOf(session.tab), 'cell-text')).toMatchObject({ index: 1, parent: { kind: 'cell', cellId: 'cell-left' } })
      expect(undo(session).touched).toEqual(['cell-text'])
   })

   it('duplicates a nested leaf beside it with fresh ids, one undo step removing the copy', () => {
      const session = commit(start(), TYPST_STRUCTURE_UNDO_KIND, document => duplicateNode(document, 'cell-image', sequentialIds('copy')), false)
      const copy = findNode(typstOf(session.tab), 'copy-1')
      expect(copy).toMatchObject({ index: 1, parent: { kind: 'cell', cellId: 'cell-left' } })
      expect(copy?.node).toMatchObject({ kind: 'block', asset: PNG_KEY })
      expect(findNode(typstOf(undo(session).session.tab), 'copy-1')).toBeNull()
   })

   it('makes a frame follow the first file chosen for its image in the same undo step', () => {
      const fixture = buildTypstFixture()
      const frame: PlacedNode = {
         kind: 'placed', id: 'logo-frame', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
         width: { unit: 'mm', value: 60 }, height: { unit: 'mm', value: 30 }, body: [{ kind: 'block', id: 'logo', type: 'image' }],
      }
      const start: Session = { tab: typstTab({ ...fixture, flow: [frame, ...fixture.flow] }), history: emptyHistory(), now: 1000 }
      const chosen = commit(start, typstPropertyUndoKind('logo', 'src'), document => updateLeaf(document, 'logo', { asset: PNG_KEY }))
      const landed = findNode(typstOf(chosen.tab), 'logo-frame')?.node
      expect(landed).toMatchObject({ width: { unit: 'mm', value: 60 } })
      expect(landed).not.toHaveProperty('height')
      expect(chosen.history.undo).toHaveLength(1)
      const undone = undo(chosen)
      expect(findNode(typstOf(undone.session.tab), 'logo-frame')?.node).toEqual(frame)
      expect(undone.touched).toEqual(expect.arrayContaining(['logo', 'logo-frame']))
   })

   it('coalesces a width drag on one leaf into one step, and keeps layout edits on a nested leaf', () => {
      let session = start()
      for (const width of [90, 80, 70]) {
         session = commit(session, typstPropertyUndoKind('cell-text', 'blockWidth'), document => updateLeaf(document, 'cell-text', { blockWidth: width }))
      }
      session = commit(session, typstPropertyUndoKind('cell-text', 'align'), document => updateLeaf(document, 'cell-text', { align: 'center' }))
      session = commit(session, typstPropertyUndoKind('cell-text', 'spaceAbovePt'), document => updateLeaf(document, 'cell-text', { spaceAbovePt: 11 }))
      expect(session.history.undo).toHaveLength(3)
      expect(findNode(typstOf(session.tab), 'cell-text')?.node).toMatchObject({ blockWidth: 70, align: 'center', spaceAbovePt: 11 })
      const back = undo(undo(undo(session).session).session).session
      expect(findNode(typstOf(back.tab), 'cell-text')?.node).not.toHaveProperty('blockWidth')
   })
})

describe('withTabSaveStatus', () => {
   const tabs = (): OpenDocument[] => [{ ...documintTab(), tabKey: 'one' }, { ...documintTab(), tabKey: 'two', saveStatus: 'dirty' }]

   it('returns the same list when the tab already has that status', () => {
      const documents = tabs()
      expect(withTabSaveStatus(documents, 'two', 'dirty')).toBe(documents)
   })

   it('returns the same list for a tab that is gone', () => {
      const documents = tabs()
      expect(withTabSaveStatus(documents, 'three', 'saving')).toBe(documents)
   })

   it('sets the status on that tab only, keeping the others as they are', () => {
      const documents = tabs()
      const next = withTabSaveStatus(documents, 'one', 'dirty')
      expect(next).not.toBe(documents)
      expect(next[0].saveStatus).toBe('dirty')
      expect(next[1]).toBe(documents[1])
   })
})
