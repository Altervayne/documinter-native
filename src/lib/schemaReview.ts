/*
 * The review of the documents and templates behind a schema: what an update does to each, worked out one at a time, then
 * the updates, skips and restores asked for. Nothing is written until one is asked for, and each update is planned again
 * on what the document holds at that moment: rows other than the ones shown are never written. An open document is
 * changed in its tab, any other in its file. One that fails does not stop the next. Leaving stops a run after the
 * document being written; what is left is found again by the next review.
 */

// -- Utils Imports --
import { reportError } from './errors'
import { isTypstTemplate } from './libraryTemplate'
import { findNode } from './typst/model/nodeIndex'
import { pressOf } from './typst/model/pressLayer'
import { sampleHoldsKey, sampleSegments } from './typst/model/sampleReshape'
import { planUpdate, updateRowKey } from './typst/schemas/planUpdate'
import { schemaDifferences } from './typst/schemas/schemaDifferences'
import { savedVersionOf } from './typst/schemas/schemaVersion'

// -- Type Imports --
import type { BinderBackend, FollowerRef } from './binderBackend'
import type { SchemaRecord } from './schemaRecord'
import type { FieldUsage } from './typst/model/pressCascade'
import type { FlowNode, TypstDocument } from './typst/model/types'
import type { LossKind, UpdateAnswer, UpdateAnswers, UpdateRow } from './typst/schemas/planUpdate'

// #########
// # TYPES #
// #########

/** A document open in a tab, as the review reads it. */
export interface ReviewTab {
   tabKey:     string
   /** Null while it has never been saved. */
   documentId: string | null
   title:      string
   typst:      TypstDocument
   hasEdits:   boolean
   /** It shows a recovery copy. */
   isReadOnly: boolean
}

export type TabUpdateResult =
   | { status: 'updated'; isSaved: boolean }
   /** `busy`: a save or an edit was still under way. */
   | { status: 'refused' | 'changed' | 'gone' | 'read-only' | 'closed' | 'busy' }

/** The open tabs, which only App can change. */
export interface ReviewTabs {
   list:            () => ReviewTab[]
   /** Open in a tab, or being opened. */
   isOpen:          (documentId: string) => boolean
   /** One undo step of the tab, saved at once when the document has a file. */
   update:          (tabKey: string, change: (typst: TypstDocument) => TypstDocument | null) => Promise<TabUpdateResult>
   skippedRevision: (tabKey: string) => string | undefined
   skip:            (tabKey: string, revision: string) => void
}

export interface ReviewRow extends UpdateRow {
   /** The nodes reading the field, each once; null for the accent. */
   places:    (FlowNode | null)[]
   /** Those that still read it after the change. */
   follows:   (FlowNode | null)[]
   /** Each kind of place that stops reading it. `count` counts repeats and rules apart, `places` holds each node once. */
   takesAway: { kind: LossKind; count: number; places: (FlowNode | null)[] }[]
   /** The samples that already hold a value under the name the field would take. */
   takenIn:   string[]
}

/** Why a document is not updated, beside its rows. `replanned`: it changed since its rows were shown, and these are the
 *  new ones. */
export type ReviewProblem = 'gone' | 'unreadable' | 'locked' | 'readOnly' | 'replanned' | 'changed' | 'failed' | 'busy'

export type RestoreProblem = 'changed' | 'open' | 'noCopy' | 'gone' | 'failed'

export type ReviewState = 'ready' | 'look' | 'skipped' | 'updated'

export interface ReviewEntry {
   key:            string
   kind:           FollowerRef['kind']
   /** The document's or the template's id; null for a document never saved. */
   id:             string | null
   tabKey:         string | null
   title:          string
   /** The version it follows. */
   version:        number
   hasEdits:       boolean
   state:          ReviewState
   rows:           ReviewRow[]
   /** What the rows say, compared before a write. */
   signature:      string
   canUpdate:      boolean
   /** Its changes cannot be made, whatever is answered. */
   isStuck:        boolean
   /** How many differences with the schema would remain. */
   differences:    number
   problem:        ReviewProblem | null
   /** The date its update gave a closed document, for the copy that goes with it. */
   updatedAt:      string | null
   hasCopy:        boolean
   /** Updated in its tab, and not written to its file. */
   isUnsaved:      boolean
   restoreProblem: RestoreProblem | null
}

export interface ReviewSnapshot {
   /** Null before the first reading. */
   schema:       SchemaRecord | null
   isMissing:    boolean
   hasFailed:    boolean
   entries:      readonly ReviewEntry[]
   /** Documents are still being read. */
   isReading:    boolean
   answers:      Readonly<Record<string, UpdateAnswers>>
   /** A run over several documents; `total` counts them all. */
   run:          { done: number; total: number } | null
   isBusy:       boolean
   /** Another version was saved since the changes were shown: these are the new ones, and nothing was written. */
   isNewVersion: boolean
}

export interface SchemaReview {
   subscribe:   (listener: () => void) => () => void
   getSnapshot: () => ReviewSnapshot
   /** Reads the documents and follows the changes on disk; `onWritten` is called after a write to the schema's file.
    *  Returns the way to stop. */
   start:       (onWritten: () => void) => () => void
   answer:      (key: string, rowKey: string, answer: UpdateAnswer) => Promise<void>
   update:      (key: string) => Promise<void>
   updateReady: () => Promise<void>
   skip:        (key: string) => Promise<void>
   restore:     (key: string) => Promise<void>
   read:        () => Promise<void>
}

interface Candidate {
   key:    string
   kind:   FollowerRef['kind']
   id:     string | null
   tabKey: string | null
   title:  string
}

interface SchemaReviewOptions {
   backend:  BinderBackend
   tabs:     ReviewTabs
   schemaId: string
   /** Read first. */
   firstKey: string | null
}

const NO_ANSWERS: UpdateAnswers = {}
/** The problems of an update that was tried, which reading the document again does not settle. */
const KEPT_PROBLEMS: readonly ReviewProblem[] = ['failed', 'changed', 'replanned', 'busy']
/** How often, and how long apart, a document being opened is looked at again. */
const OPENING_TRIES = 40
const OPENING_WAIT_MS = 50

// ###########
// # HELPERS #
// ###########

export function reviewKey(kind: FollowerRef['kind'], id: string): string {
   return `${kind}:${id}`
}

export function tabReviewKey(tab: Pick<ReviewTab, 'tabKey' | 'documentId' | 'isReadOnly'>): string {
   return tab.documentId === null || tab.isReadOnly ? `tab:${tab.tabKey}` : reviewKey('document', tab.documentId)
}

function wait(delay: number): Promise<void> {
   return new Promise(resolve => setTimeout(resolve, delay))
}

function placesOf(document: TypstDocument, uses: readonly FieldUsage[]): (FlowNode | null)[] {
   const ids = [...new Set(uses.map(usage => usage.nodeId))]
   return ids.flatMap(id => (id === null ? [null] : findNode(document, id)?.node ?? []))
}

const LOSS_ORDER: readonly LossKind[] = ['chip', 'property', 'repeat', 'nested', 'rule']

/** What a change takes from the page. A paragraph losing two of its fields is one place, two rules on it are two. */
function takenFrom(document: TypstDocument, { uses, lost }: UpdateRow): Pick<ReviewRow, 'follows' | 'takesAway'> {
   const all = LOSS_ORDER.flatMap(kind => lost[kind])
   const usesIn = (usages: readonly FieldUsage[], nodeId: string | null): number => new Set(usages.filter(usage => usage.nodeId === nodeId).map(usage => JSON.stringify([usage.kind, usage.path, usage.target]))).size
   return {
      follows:   placesOf(document, uses.filter(({ nodeId }) => usesIn(uses, nodeId) > usesIn(all, nodeId))),
      takesAway: LOSS_ORDER.filter(kind => lost[kind].length > 0).map(kind => {
         const places = placesOf(document, lost[kind])
         return { kind, count: kind === 'chip' ? places.length : lost[kind].length, places }
      }),
   }
}

function samplesHolding(document: TypstDocument, { reason, change, mine }: UpdateRow): string[] {
   if (reason !== 'sampleHoldsKey' || change.kind !== 'renamed' || mine === undefined || change.after === undefined) return []
   const { fields, samples } = pressOf(document)
   const segments = sampleSegments(fields, mine.path)
   const { key } = change.after.field
   return samples.filter(sample => sampleHoldsKey(sample.json, segments, key)).map(sample => sample.name)
}

const signatureOf = (rows: readonly UpdateRow[]): string => JSON.stringify(rows)

// ##########
// # REVIEW #
// ##########

export function createSchemaReview({ backend, tabs, schemaId, firstKey }: SchemaReviewOptions): SchemaReview {
   const listeners = new Set<() => void>()
   let snapshot: ReviewSnapshot = { schema: null, isMissing: false, hasFailed: false, entries: [], isReading: true, answers: {}, run: null, isBusy: false, isNewVersion: false }
   // Tabs updated by this review, and whether their file has it.
   const updatedTabs = new Map<string, boolean>()
   let isStopped = true
   let onWritten = (): void => {}
   let reading = 0
   let isReadAsked = false

   function set(change: Partial<ReviewSnapshot>): void {
      snapshot = { ...snapshot, ...change }
      for (const listener of [...listeners]) listener()
   }

   const entryOf = (key: string): ReviewEntry | undefined => snapshot.entries.find(entry => entry.key === key)

   function putEntry(entry: ReviewEntry): void {
      const isKnown = snapshot.entries.some(({ key }) => key === entry.key)
      set({ entries: isKnown ? snapshot.entries.map(other => (other.key === entry.key ? entry : other)) : [...snapshot.entries, entry] })
   }

   const removeEntry = (key: string): void => set({ entries: snapshot.entries.filter(entry => entry.key !== key) })

   const patchEntry = (key: string, change: Partial<ReviewEntry>): void => {
      const entry = entryOf(key)
      if (entry !== undefined) putEntry({ ...entry, ...change })
   }

   const tabOf = ({ id, tabKey, kind }: Pick<Candidate, 'id' | 'tabKey' | 'kind'>): ReviewTab | undefined => (kind === 'template'
      ? undefined
      : tabs.list().find(tab => (tabKey === null ? !tab.isReadOnly && tab.documentId === id : tab.tabKey === tabKey))
         ?? (id === null ? undefined : tabs.list().find(tab => !tab.isReadOnly && tab.documentId === id)))

   // ===========
   // = READING =
   // ===========

   /** What an update does to one document, or null when it is not behind and was not just updated. */
   function describe(candidate: Candidate, typst: TypstDocument, schema: SchemaRecord, facts: Partial<ReviewEntry>): ReviewEntry | null {
      const link = typst.press?.schema
      const version = savedVersionOf(schema)
      if (link?.id !== schema.id || version === null) return null
      const base: ReviewEntry = {
         ...candidate, version: link.version, hasEdits: false, state: 'updated', rows: [], signature: '', canUpdate: false, isStuck: false, differences: 0,
         problem: null, updatedAt: null, hasCopy: false, isUnsaved: false, restoreProblem: null, ...facts,
      }
      if (link.revision === version.revision) return base.hasCopy || updatedTabs.has(candidate.tabKey ?? '') ? base : null
      const plan = planUpdate(typst, version, snapshot.answers[candidate.key] ?? NO_ANSWERS)
      const isSkipped = (candidate.id !== null && schema.skipped[candidate.id] === version.revision)
         || (candidate.tabKey !== null && tabs.skippedRevision(candidate.tabKey) === version.revision)
      return {
         ...base,
         hasCopy:     false,
         rows:        plan.rows.map(row => ({ ...row, places: placesOf(typst, row.uses), ...takenFrom(typst, row), takenIn: samplesHolding(typst, row) })),
         signature:   signatureOf(plan.rows),
         canUpdate:   plan.result !== null && base.problem !== 'readOnly',
         isStuck:     plan.result === null,
         differences: plan.result === null ? 0 : schemaDifferences(plan.result).length,
         state:       isSkipped ? 'skipped' : plan.isReady && base.problem === null ? 'ready' : 'look',
      }
   }

   /** A document that could not be read: listed, with nothing to update. */
   const unread = (candidate: Candidate, problem: ReviewProblem): ReviewEntry => ({
      ...candidate, version: 0, hasEdits: false, state: 'look', rows: [], signature: '', canUpdate: false, isStuck: false, differences: 0,
      problem, updatedAt: null, hasCopy: false, isUnsaved: false, restoreProblem: null,
   })

   async function readEntry(candidate: Candidate, schema: SchemaRecord, problem: ReviewProblem | null = null): Promise<ReviewEntry | null> {
      const tab = tabOf(candidate)
      if (tab !== undefined) {
         const isUpdated = updatedTabs.has(tab.tabKey)
         // The copy of an earlier update stays with the file while the document is open.
         const hasCopy = !isUpdated && tab.documentId !== null && !tab.isReadOnly
            && await backend.readFollower({ kind: 'document', id: tab.documentId }).then(read => read.status === 'ok' && read.hasCopy, () => false)
         return describe({ ...candidate, tabKey: tab.tabKey, title: tab.title }, tab.typst, schema, {
            hasEdits: tab.hasEdits, hasCopy, isUnsaved: updatedTabs.get(tab.tabKey) === false, problem: tab.isReadOnly ? 'readOnly' : problem,
         })
      }
      if (candidate.id === null) return null
      const closed = { ...candidate, tabKey: null }
      try {
         const read = await backend.readFollower({ kind: candidate.kind, id: candidate.id })
         if (read.status !== 'ok') return unread(closed, read.status)
         return describe({ ...closed, title: read.title }, read.typst, schema, { updatedAt: read.updatedAt, hasCopy: read.hasCopy, problem })
      } catch (error) {
         reportError('schema.update', error, { target: 'schema' }, { kind: 'degraded' })
         return unread(closed, 'locked')
      }
   }

   /** The documents and templates that may be behind, or were updated and still have their copy. */
   async function listCandidates(schema: SchemaRecord): Promise<Candidate[]> {
      const [records, templates, kept] = await Promise.all([backend.listDocuments(), backend.listTemplates(), backend.listKeptCopies()])
      const isKept = (kind: FollowerRef['kind'], id: string): boolean => kept.some(copy => copy.kind === kind && copy.id === id)
      const openTabs = tabs.list()
      const isOpen = (id: string): boolean => openTabs.some(tab => !tab.isReadOnly && tab.documentId === id)
      const candidates: Candidate[] = [
         ...openTabs.filter(tab => tab.typst.press?.schema?.id === schema.id)
            .map(tab => ({ key: tabReviewKey(tab), kind: 'document' as const, id: tab.isReadOnly ? null : tab.documentId, tabKey: tab.tabKey, title: tab.title })),
         ...records.filter(record => record.schema?.id === schema.id && !isOpen(record.id) && (record.schema.revision !== schema.revision || isKept('document', record.id)))
            .map(record => ({ key: reviewKey('document', record.id), kind: 'document' as const, id: record.id, tabKey: null, title: record.meta.title })),
         ...templates.flatMap((template): Candidate[] => {
            const link = isTypstTemplate(template) ? template.typst.press?.schema : undefined
            if (link?.id !== schema.id || (link.revision === schema.revision && !isKept('template', template.id))) return []
            return [{ key: reviewKey('template', template.id), kind: 'template', id: template.id, tabKey: null, title: template.name }]
         }),
      ]
      candidates.sort((first, second) => Number(second.key === firstKey) - Number(first.key === firstKey) || first.title.localeCompare(second.title))
      return candidates
   }

   /** Reads everything again. What is shown stays until its document is read. */
   async function read(): Promise<void> {
      if (snapshot.isBusy) {
         isReadAsked = true
         return
      }
      reading += 1
      const turn = reading
      const isCurrent = (): boolean => !isStopped && turn === reading
      set({ isReading: true, hasFailed: false })
      try {
         const schema = await backend.readSchema(schemaId)
         if (!isCurrent()) return
         if (schema === null) {
            set({ isMissing: true, isReading: false, entries: [] })
            return
         }
         const shown = snapshot.schema
         // Answers were given to the changes of the version shown.
         if (shown !== null && shown.revision !== schema.revision) set({ answers: {}, entries: [], isNewVersion: true })
         set({ schema, isMissing: false })
         const seen = new Set<string>()
         const candidates = await listCandidates(schema)
         for (const candidate of candidates) {
            // Planning can take a while: the screen draws between two documents.
            await wait(0)
            if (!isCurrent()) return
            const known = entryOf(candidate.key)
            let entry = await readEntry(candidate, schema)
            if (!isCurrent()) return
            if (entry !== null && known !== undefined && known.signature !== '' && known.signature !== entry.signature && snapshot.answers[candidate.key] !== undefined) {
               set({ answers: { ...snapshot.answers, [candidate.key]: NO_ANSWERS } })
               entry = await readEntry(candidate, schema)
               if (!isCurrent()) return
            }
            if (entry === null) continue
            seen.add(entry.key)
            // What went wrong is said until the document is tried again.
            const isStillSaid = known !== undefined && known.problem !== null && KEPT_PROBLEMS.includes(known.problem)
               && entry.problem === null && (entry.state === 'ready' || entry.state === 'look')
            putEntry(isStillSaid ? { ...entry, problem: known.problem, state: 'look' } : entry)
         }
         set({ isReading: false, entries: snapshot.entries.filter(entry => seen.has(entry.key)) })
      } catch (error) {
         if (!isCurrent()) return
         reportError('schema.list', error, { target: 'schema' }, { kind: 'degraded' })
         set({ isReading: false, hasFailed: true })
      }
   }

   /** Runs one thing at a time, and a reading asked for meanwhile after it. */
   async function whileBusy(operation: () => Promise<void>): Promise<void> {
      if (snapshot.isBusy) return
      // A reading under way would put back what is about to change.
      if (snapshot.isReading) {
         reading += 1
         isReadAsked = true
      }
      set({ isBusy: true })
      try {
         await operation()
      } finally {
         set({ isBusy: false, run: null, isReading: false })
         if (isReadAsked && !isStopped) {
            isReadAsked = false
            void read()
         }
      }
   }

   // ============
   // = UPDATING =
   // ============

   /** The schema as it is now, when it is still at the version shown. Otherwise everything is read again. */
   async function schemaShown(): Promise<SchemaRecord | null> {
      const current = await backend.readSchema(schemaId)
      if (current !== null && current.revision === snapshot.schema?.revision) return current
      isReadAsked = true
      return null
   }

   function changeFor(entry: ReviewEntry, schema: SchemaRecord): (typst: TypstDocument) => TypstDocument | null {
      const version = savedVersionOf(schema)
      const answers = snapshot.answers[entry.key] ?? NO_ANSWERS
      return typst => {
         if (version === null || typst.press?.schema?.id !== version.id || typst.press.schema.revision === version.revision) return null
         const plan = planUpdate(typst, version, answers)
         return signatureOf(plan.rows) === entry.signature ? plan.result : null
      }
   }

   type Written = TabUpdateResult | Awaited<ReturnType<BinderBackend['rewriteFollower']>>

   /** Writes in the tab when there is one, in the file otherwise. One opened between the two is looked at again. */
   async function write(entry: ReviewEntry, change: (typst: TypstDocument) => TypstDocument | null): Promise<Written & { tabKey: string | null }> {
      for (let tries = 0; tries < OPENING_TRIES; tries += 1) {
         const tab = tabOf(entry)
         if (tab !== undefined) return { ...await tabs.update(tab.tabKey, change), tabKey: tab.tabKey }
         const { kind, id } = entry
         if (id === null) return { status: 'gone', tabKey: null }
         const result = await backend.rewriteFollower({ kind, id }, change, () => kind === 'template' || !tabs.isOpen(id))
         if (result.status !== 'open') return { ...result, tabKey: null }
         await wait(OPENING_WAIT_MS)
      }
      return { status: 'busy', tabKey: null }
   }

   async function apply(entry: ReviewEntry, schema: SchemaRecord): Promise<void> {
      const { key } = entry
      const reached = { state: 'updated' as const, version: schema.version, problem: null, rows: [], signature: '', restoreProblem: null }
      let result: Awaited<ReturnType<typeof write>>
      try {
         result = await write(entry, changeFor(entry, schema))
      } catch (error) {
         reportError('schema.update', error, { target: 'schema' }, { kind: 'degraded' })
         patchEntry(key, { problem: 'failed', state: 'look' })
         return
      }
      switch (result.status) {
         case 'written':
            patchEntry(key, { ...reached, tabKey: null, updatedAt: result.updatedAt, hasCopy: true })
            return
         case 'updated':
            if (result.tabKey !== null) updatedTabs.set(result.tabKey, result.isSaved)
            patchEntry(key, { ...reached, tabKey: result.tabKey, hasCopy: false, isUnsaved: !result.isSaved })
            return
         case 'refused':
         case 'closed': {
            // Its rows are not the ones shown any more: the new ones are, and wait for the author.
            set({ answers: { ...snapshot.answers, [key]: NO_ANSWERS } })
            const again = await readEntry(entry, schema, 'replanned')
            if (again === null) removeEntry(key)
            else putEntry(again)
            return
         }
         case 'gone':
         case 'unreadable':
            patchEntry(key, { problem: result.status, state: 'look', canUpdate: false })
            return
         case 'read-only':
            patchEntry(key, { problem: 'readOnly', state: 'look', canUpdate: false })
            return
         case 'open':
         case 'busy':
            patchEntry(key, { problem: 'busy', state: 'look' })
            return
         case 'changed':
            patchEntry(key, { problem: 'changed', state: 'look' })
      }
   }

   /** One after the other; stops between two when the review is left. */
   async function updateAll(keys: readonly string[]): Promise<void> {
      await whileBusy(async () => {
         set({ isNewVersion: false, run: keys.length > 1 ? { done: 0, total: keys.length } : null })
         for (const [index, key] of keys.entries()) {
            if (isStopped) return
            const schema = await schemaShown().catch(error => {
               reportError('schema.update', error, { target: 'schema' }, { kind: 'degraded' })
               return undefined
            })
            if (schema === null || isStopped) return
            const entry = entryOf(key)
            if (schema === undefined) patchEntry(key, { problem: 'failed', state: 'look' })
            else if (entry?.canUpdate === true) await apply(entry, schema)
            if (snapshot.run !== null) set({ run: { done: index + 1, total: keys.length } })
         }
      })
      if (keys.length > 0) backend.rescan()
   }

   // ====================
   // = ANSWERS AND SKIP =
   // ====================

   async function answer(key: string, rowKey: string, chosen: UpdateAnswer): Promise<void> {
      const entry = entryOf(key)
      const { schema } = snapshot
      if (entry === undefined || schema === null || snapshot.isBusy) return
      const answers = { ...snapshot.answers[key], [rowKey]: chosen }
      set({ answers: { ...snapshot.answers, [key]: answers } })
      // Not to be updated by an answer whose effect is not shown yet.
      patchEntry(key, { canUpdate: false })
      const planned = await readEntry(entry, schema, entry.problem === 'replanned' ? 'replanned' : null)
      // Another answer came meanwhile.
      if (snapshot.answers[key] !== answers || isStopped) return
      if (planned === null) {
         removeEntry(key)
         return
      }
      const isSameDocument = areSameQuestions(planned.rows, entry.rows)
      putEntry(isSameDocument ? planned : { ...planned, problem: planned.problem ?? 'replanned' })
   }

   async function skip(key: string): Promise<void> {
      await whileBusy(async () => {
         const entry = entryOf(key)
         const revision = snapshot.schema?.revision ?? null
         if (entry === undefined || revision === null) return
         const { id, tabKey } = entry
         if (id === null) {
            if (tabKey !== null) tabs.skip(tabKey, revision)
            patchEntry(key, { state: 'skipped' })
            return
         }
         try {
            if (!(await writeSkippedVersion(backend, schemaId, id, revision))) {
               isReadAsked = true
               return
            }
            const schema = snapshot.schema
            if (schema !== null) set({ schema: { ...schema, skipped: { ...schema.skipped, [id]: revision } } })
            patchEntry(key, { state: 'skipped' })
         } catch (error) {
            reportError('schema.save', error, { target: 'schema' }, { kind: 'degraded' })
            patchEntry(key, { problem: 'failed', state: 'look' })
         }
         onWritten()
      })
   }

   // ===========
   // = RESTORE =
   // ===========

   async function restore(key: string): Promise<void> {
      await whileBusy(async () => {
         const entry = entryOf(key)
         const { schema } = snapshot
         if (entry === undefined || schema === null || entry.id === null || entry.updatedAt === null) return
         const { kind, id, updatedAt } = entry
         try {
            const result = await backend.restoreFollower({ kind, id }, updatedAt, () => kind === 'template' || !tabs.isOpen(id))
            if (result.status === 'written') {
               const again = await readEntry(entry, schema)
               if (again !== null) putEntry(again)
               return
            }
            const problem: RestoreProblem = result.status === 'no-copy' ? 'noCopy' : result.status === 'unreadable' ? 'failed' : result.status
            patchEntry(key, { restoreProblem: problem, hasCopy: problem === 'open' || problem === 'failed' })
         } catch (error) {
            reportError('schema.update', error, { target: 'schema' }, { kind: 'degraded' })
            patchEntry(key, { restoreProblem: 'failed' })
         }
      })
   }

   return {
      subscribe:   listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
      getSnapshot: () => snapshot,
      start:       listener => {
         isStopped = false
         onWritten = listener
         void read()
         const unsubscribe = backend.subscribe(() => void read())
         return () => { isStopped = true; unsubscribe() }
      },
      update:      key => updateAll([key]),
      updateReady: () => updateAll(snapshot.isReading ? [] : snapshot.entries.filter(entry => entry.state === 'ready').map(entry => entry.key)),
      answer, skip, restore, read,
   }
}

/** Whether two plans ask and say the same, whatever was answered. */
function areSameQuestions(first: readonly UpdateRow[], second: readonly UpdateRow[]): boolean {
   const questions = (rows: readonly UpdateRow[]): string => JSON.stringify(rows.map(({ change, mine }) => [updateRowKey(change), change.before, change.after, mine]))
   return questions(first) === questions(second)
}

/** Notes that a document is not to be told of a version. False when the schema is gone or at another one by now. */
export async function writeSkippedVersion(backend: Pick<BinderBackend, 'updateSchema'>, schemaId: string, followerId: string, revision: string): Promise<boolean> {
   let isCurrent = false
   const result = await backend.updateSchema(schemaId, current => {
      isCurrent = current.revision === revision
      return isCurrent ? { ...current, skipped: { ...current.skipped, [followerId]: revision } } : current
   })
   if (result.status === 'unreadable') throw new Error(result.reason)
   return result.status === 'saved' && isCurrent
}
