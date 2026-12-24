/*
 * The one schema open for editing: its draft with an undo of its own, saved to its file a moment after each change.
 * It lives beside the documents, not in a view, so leaving the page loses neither the history nor an edit whose save
 * failed. A schema made here is written once it has something to keep. Views read it as an external store. Every
 * field it holds has a schema id.
 */

// -- Utils Imports --
import { serializeSchemaFile, storedSchema } from './filesystem/schemaFile'
import { SchemaNameTakenError, newSchemaRecord, nextFreeSchemaName, isSameSchemaName } from './schemaRecord'
import { keepPressView, setActiveSample } from './typst/model/pressSampleOperations'
import { settleCards } from './typst/schemas/mapPlaces'
import { withNextVersion, withRenumberedIds } from './typst/schemas/saveVersion'
import { draftFieldsOf, draftOf, recordWithDraft, withDraftFields, withIdentifiedFields } from './typst/schemas/schemaDraft'
import { applyRedo, applyUndo, canRedo, canUndo, emptyHistory, recordEdit } from './undoHistory'

// -- Type Imports --
import type { BinderBackend } from './binderBackend'
import type { SchemaRecord, SchemaView } from './schemaRecord'
import type { SampleId } from './typst/model/types'
import type { SchemaDraft } from './typst/schemas/schemaDraft'
import type { UndoHistory } from './undoHistory'

// #########
// # TYPES #
// #########

/** The open schema as a view shows it. A new object at every change. */
export interface OpenSchema {
   /** As it is edited, its draft included. */
   record:   SchemaRecord
   draft:    SchemaDraft
   canUndo:  boolean
   canRedo:  boolean
   /** Goes up when the draft was replaced under a line being written: an undo, a redo, the version on disk. */
   replaced: number
   /** What is on disk, changed outside the app while there were edits here. Nothing is saved until one is chosen. */
   conflict: SchemaRecord | null
}

export type SchemaBackend = Pick<BinderBackend, 'readSchema' | 'listSchemas' | 'createSchema' | 'updateSchema' | 'deleteSchema' | 'subscribe'>

export interface SchemaFailure {
   operation: 'save' | 'version' | 'delete'
   error:     unknown
   name:      string
   /** Null where trying again is the writer's to ask for. */
   retry:     (() => void) | null
}

/** Null refuses the edit; the draft itself changes nothing. */
export type SessionEdit = (draft: SchemaDraft) => SchemaDraft | null

export type EditOutcome = 'changed' | 'same' | 'refused'

export type OpenOutcome = 'open' | 'missing' | 'held'

export type SaveVersionOutcome = 'saved' | 'nameTaken' | 'failed'

export interface SchemaSession {
   /** Listens to changes made outside the app and says what fails. Returns the way to stop, which ends the autosave. */
   connect:     (onFailure: (failure: SchemaFailure) => void) => () => void
   subscribe:   (listener: () => void) => () => void
   getOpen:     () => OpenSchema | null
   /** Opens a schema in place of the one open. 'held': the one open could not be saved and stays. */
   open:        (id: string) => Promise<OpenOutcome>
   openNew:     () => Promise<OpenOutcome>
   /** Saves and closes; an unnamed schema that holds nothing is dropped. False: it could not be saved and stays open. */
   close:       () => Promise<boolean>
   /** The page is left: saved at once, still open to come back to. */
   leave:       () => Promise<void>
   /** Saves what is not saved yet. False when that failed, or waits for the question about the file on disk. */
   flush:       () => Promise<boolean>
   /** Reads the open schema's file again after something else wrote it, as for a change made outside the app. */
   refresh:     () => Promise<void>
   /** Closes without saving and forgets every history: the Binder's schemas were replaced. */
   forget:      () => void
   /** Edits sharing a `step` are one step of undo, each made again from the draft before the first. */
   edit:        (change: SessionEdit, step?: string) => EditOutcome
   undo:        () => void
   redo:        () => void
   /** Only while no version is saved; the caller has checked that the name is free. */
   setName:     (name: string) => void
   setView:     (view: SchemaView) => void
   setFolded:   (folded: string[]) => void
   showSample:  (id: SampleId) => void
   /** `renumbered` gives added fields the ids of the removed ones they are a new name for. */
   saveVersion: (name: string, renumbered: ReadonlyMap<string, string>) => Promise<SaveVersionOutcome>
   keepMine:    () => Promise<boolean>
   takeDisk:    () => void
   /** Nothing waits to be written. */
   isSaved:     () => boolean
}

// #############
// # CONSTANTS #
// #############

export const AUTOSAVE_MS = 1500
/** A failed save is tried again after this, without saying so twice. */
export const RETRY_MS = 15_000
const HISTORY_DEPTH = 200

// ###########
// # SESSION #
// ###########

/** Everything about the open schema, the parts no view needs included. */
interface Work {
   record:  SchemaRecord
   draft:   SchemaDraft
   history: UndoHistory<SchemaDraft>
   /** As last read or written; null while no file holds the schema. */
   stored:  SchemaRecord | null
   isDirty: boolean
}

export function createSchemaSession(backend: SchemaBackend, newId: () => string = () => crypto.randomUUID()): SchemaSession {
   const listeners = new Set<() => void>()
   // What a closed schema was like, so its history is only taken up again by the same draft.
   const closedHistories = new Map<string, { history: UndoHistory<SchemaDraft>; text: string }>()
   let work: Work | null = null
   let shown: OpenSchema | null = null
   let replaced = 0
   let conflict: SchemaRecord | null = null
   let isFailing = false
   let timer: ReturnType<typeof setTimeout> | null = null
   let fail: ((failure: SchemaFailure) => void) | null = null

   // Reads and writes of the file run one after the other.
   let queue: Promise<unknown> = Promise.resolve()
   function queued<Result>(operation: () => Promise<Result>): Promise<Result> {
      const run = queue.then(operation, operation)
      queue = run.catch(() => undefined)
      return run
   }

   // =========
   // = STATE =
   // =========

   function publish(): void {
      shown = work === null ? null : {
         record:  recordWithDraft(work.record, work.draft),
         draft:   work.draft,
         canUndo: canUndo(work.history),
         canRedo: canRedo(work.history),
         replaced, conflict,
      }
      for (const listener of [...listeners]) listener()
   }

   /** What the history of a draft leads to, whatever order its keys were read or made in. */
   function draftText(record: SchemaRecord, edited: SchemaDraft): string {
      const { draft, samples, cards, placed } = storedSchema(recordWithDraft(record, edited))
      return JSON.stringify([draft, samples, cards, placed])
   }

   function setWork(next: Work | null): void {
      if (timer !== null) clearTimeout(timer)
      timer = null
      if (work !== null && work.record.id !== next?.record.id) closedHistories.set(work.record.id, { history: work.history, text: draftText(work.record, work.draft) })
      work = next
      conflict = null
      isFailing = false
      publish()
   }

   /** A schema read from disk, with the history it had when it was closed. Fields a file holds without an id get one. */
   function workOf(record: SchemaRecord): Work {
      const draft = withIdentifiedFields(draftOf(record), newId)
      const closed = closedHistories.get(record.id)
      const history = closed?.text === draftText(record, draft) ? closed.history : emptyHistory<SchemaDraft>()
      return { record, draft, history, stored: record, isDirty: false }
   }

   function changeWork(change: Partial<Work>): void {
      if (work === null) return
      work = { ...work, ...change, isDirty: true }
      schedule(AUTOSAVE_MS)
      publish()
   }

   function schedule(delay: number): void {
      if (timer !== null) clearTimeout(timer)
      timer = fail === null ? null : setTimeout(() => { timer = null; void queued(save) }, delay)
   }

   /** Nothing in it is worth a file. */
   function isBlank({ record, draft }: Work): boolean {
      return record.version === 0 && record.name.trim() === '' && draft.document.press === undefined
   }

   // ==========
   // = SAVING =
   // ==========

   /** Writes a record in place of the stored one. Null when it waits for the question about the file on disk. */
   async function write(record: SchemaRecord, stored: SchemaRecord | null): Promise<SchemaRecord | null> {
      if (stored === null) return backend.createSchema(record)
      // Skips are written by others while the schema is open here.
      const result = await backend.updateSchema(record.id, current => ({ ...record, skipped: current.skipped }), { basedOn: stored })
      if (result.status === 'saved') return result.schema
      if (result.status === 'missing') return backend.createSchema(record)
      if (result.status === 'unreadable') throw new Error(result.reason)
      conflict = result.current
      publish()
      return null
   }

   /** The edits written under the last name that could be stored, when another schema has taken the new one. */
   async function writeUnderAFreeName(record: SchemaRecord, stored: SchemaRecord | null): Promise<SchemaRecord | null> {
      try {
         return await write(record, stored)
      } catch (error) {
         if (!(error instanceof SchemaNameTakenError)) throw error
         const others = (await backend.listSchemas()).filter(schema => schema.id !== record.id)
         return write({ ...record, name: nextFreeSchemaName(record.name, name => others.some(other => isSameSchemaName(other.name, name))) }, stored)
      }
   }

   async function save(): Promise<boolean> {
      while (work !== null && work.isDirty) {
         if (conflict !== null) return false
         if (work.stored === null && isBlank(work)) return true
         const written = work
         try {
            const saved = await writeUnderAFreeName(recordWithDraft(written.record, written.draft), written.stored)
            if (saved === null) return false
            isFailing = false
            // The schema was closed or replaced by the one on disk meanwhile: there is nothing left to mark.
            if (work === null || work.record.id !== written.record.id) return true
            const isStillNamed = work.record.name === written.record.name
            // Typed while the file was written: saved in its turn.
            const isDirty = work.record !== written.record || work.draft !== written.draft
            work = { ...work, record: { ...work.record, updatedAt: saved.updatedAt, skipped: saved.skipped, name: isStillNamed ? saved.name : work.record.name }, stored: saved, isDirty }
            publish()
         } catch (error) {
            const wasFailing = isFailing
            isFailing = true
            schedule(RETRY_MS)
            if (!wasFailing) fail?.({ operation: 'save', error, name: written.record.name, retry: () => void flush() })
            return false
         }
      }
      return true
   }

   /** Asked for, unlike the save after a delay: a failure is said even when the one before was. */
   function flush(): Promise<boolean> {
      if (timer !== null) clearTimeout(timer)
      timer = null
      isFailing = false
      return queued(save)
   }

   // An edit made outside the app shows at once where nothing here would be lost, and asks otherwise.
   function readAgain(): Promise<void> {
      return queued(async () => {
         const watched = work
         if (watched === null || watched.stored === null || conflict !== null) return
         const current = await backend.readSchema(watched.record.id).catch(() => null)
         if (current === null || work === null || work.record.id !== watched.record.id || work.stored === null) return
         if (serializeSchemaFile(current) === serializeSchemaFile(work.stored)) return
         if (work.isDirty) {
            conflict = current
            publish()
         } else {
            adopt(current)
         }
      })
   }

   function connect(onFailure: (failure: SchemaFailure) => void): () => void {
      fail = onFailure
      if (work?.isDirty === true) schedule(AUTOSAVE_MS)
      const unsubscribe = backend.subscribe(readAgain)
      return () => {
         unsubscribe()
         fail = null
         if (timer !== null) clearTimeout(timer)
         timer = null
      }
   }

   function adopt(current: SchemaRecord): void {
      replaced += 1
      closedHistories.delete(current.id)
      setWork(workOf(current))
   }

   // ===========
   // = OPENING =
   // ===========

   async function close(): Promise<boolean> {
      if (work === null) return true
      if (!(await flush())) return false
      const closing: Work = work
      if (closing.stored !== null && isBlank(closing)) await backend.deleteSchema(closing.record.id).catch(error => fail?.({ operation: 'delete', error, name: '', retry: null }))
      setWork(null)
      return true
   }

   async function open(id: string): Promise<OpenOutcome> {
      if (work?.record.id === id) return 'open'
      if (!(await close())) return 'held'
      const record = await backend.readSchema(id)
      if (record === null) return 'missing'
      setWork(workOf(record))
      return 'open'
   }

   async function openNew(): Promise<OpenOutcome> {
      if (!(await close())) return 'held'
      const record = newSchemaRecord(newId(), '', new Date().toISOString())
      setWork({ ...workOf(record), stored: null })
      return 'open'
   }

   async function leave(): Promise<void> {
      if (work === null) return
      if (isBlank(work)) await close()
      else await flush()
   }

   // ===========
   // = EDITING =
   // ===========

   function edit(change: SessionEdit, step?: string): EditOutcome {
      if (work === null) return 'refused'
      const { record, draft, history } = work
      const isSameStep = step !== undefined && history.lastKind === step && history.undo.length > 0
      const before = isSameStep ? shownAs(history.undo[history.undo.length - 1].snapshot, draft) : draft
      const changed = change(before)
      if (changed === null) return 'refused'
      const next = settleCards(before, withIdentifiedFields(changed, newId), record)
      if (next === before) {
         if (!isSameStep) return 'same'
         // Back to where the step began: there is no step.
         changeWork({ draft: before, history: { ...history, undo: history.undo.slice(0, -1), lastKind: null } })
         return 'changed'
      }
      changeWork({ draft: next, history: recordEdit(history, before, step ?? '', 0, 0, HISTORY_DEPTH, { coalesce: step !== undefined }) })
      return 'changed'
   }

   /** A draft of the history showing the sample that is shown now. */
   function shownAs(draft: SchemaDraft, current: SchemaDraft): SchemaDraft {
      const document = keepPressView(draft.document, current.document)
      return document === draft.document ? draft : { ...draft, document }
   }

   function stepBackOrForth(direction: 'undo' | 'redo'): void {
      if (work === null) return
      const step = direction === 'undo' ? applyUndo(work.history, work.draft) : applyRedo(work.history, work.draft, HISTORY_DEPTH)
      if (step === null) return
      replaced += 1
      changeWork({ draft: shownAs(step.snapshot, work.draft), history: step.history })
   }

   function showSample(id: SampleId): void {
      if (work === null) return
      const { document } = setActiveSample(work.draft.document, id)
      if (document !== work.draft.document) changeWork({ draft: { ...work.draft, document } })
   }

   // ============
   // = VERSIONS =
   // ============

   function saveVersion(name: string, renumbered: ReadonlyMap<string, string>): Promise<SaveVersionOutcome> {
      return queued(async (): Promise<SaveVersionOutcome> => {
         if (work === null || conflict !== null) return 'failed'
         const saving = work
         const renumber = (draft: SchemaDraft): SchemaDraft => withDraftFields(draft, withRenumberedIds(draftFieldsOf(draft), renumbered))
         const renumberEntry = <Entry extends { snapshot: SchemaDraft }>(entry: Entry): Entry => ({ ...entry, snapshot: renumber(entry.snapshot) })
         const draft = renumber(saving.draft)
         const record = withNextVersion(recordWithDraft({ ...saving.record, name: name.trim() }, draft), newId(), new Date().toISOString())
         try {
            const saved = await write(record, saving.stored)
            if (saved === null) return 'failed'
            isFailing = false
            if (work === null || work.record.id !== saving.record.id) return 'saved'
            const isDirty = work.draft !== saving.draft
            const history = { ...work.history, undo: work.history.undo.map(renumberEntry), redo: work.history.redo.map(renumberEntry), lastKind: null }
            work = { ...work, record: { ...saved, view: work.record.view, folded: work.record.folded }, draft: isDirty ? renumber(work.draft) : draft, history, stored: saved, isDirty }
            publish()
            return 'saved'
         } catch (error) {
            if (error instanceof SchemaNameTakenError) return 'nameTaken'
            fail?.({ operation: 'version', error, name: record.name, retry: null })
            return 'failed'
         }
      })
   }

   function keepMine(): Promise<boolean> {
      if (work !== null && conflict !== null) {
         work = { ...work, stored: conflict, isDirty: true }
         conflict = null
         publish()
      }
      return flush()
   }

   return {
      subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
      getOpen:   () => shown,
      connect, open, openNew, close, leave, flush, edit, showSample, saveVersion, keepMine,
      refresh:   readAgain,
      forget:    () => { setWork(null); closedHistories.clear() },
      undo:      () => stepBackOrForth('undo'),
      redo:      () => stepBackOrForth('redo'),
      setName:   name => { if (work !== null && work.record.version === 0 && work.record.name !== name) changeWork({ record: { ...work.record, name } }) },
      setView:   view => { if (work !== null) changeWork({ record: { ...work.record, view } }) },
      setFolded: folded => { if (work !== null) changeWork({ record: { ...work.record, folded } }) },
      takeDisk:  () => { if (conflict !== null) adopt(conflict) },
      isSaved:   () => work === null || !work.isDirty || (work.stored === null && isBlank(work)),
   }
}
