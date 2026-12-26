/*
 * Leaving the app with work that is not saved: the window closes, another Binder opens, or an update is installed. All
 * save what has a file and keep the never-saved tabs as recovery copies, through one pass, so two at once write nothing
 * twice. A switch or an update that cannot is refused. A close is held: closing again keeps what is left as recovery
 * copies and goes through, but never on lost work the writer was not told about.
 */

// #########
// # TYPES #
// #########

/** A document or the schema, as the writer knows it. */
export interface UnsavedWork {
   /** The tab's key, or the schema's id. */
   key:   string
   title: string
}

/** The saves of one pass over the tabs. */
export interface TabSaves {
   /** The tabs with a file and work this pass has not written, once the first saves under way are over. */
   unsavedTabs: () => Promise<UnsavedWork[]>
   /** False when the tab could not be saved, which was said to the writer. */
   saveTab:     (tabKey: string) => Promise<boolean>
}

export type LeavingWay = 'close' | 'switch' | 'update'

/** Why the app is not left. */
export interface Held {
   /** 'unsaved': a save failed or a question about it is open. 'slow': not over in time, or edited meanwhile.
    *  'lost': no copy could be written either. */
   reason:      'unsaved' | 'slow' | 'lost'
   work:        UnsavedWork[]
   /** The Tin import would be cut short. */
   isImporting: boolean
   failure?:    unknown
}

export interface LeavingWork {
   /** Resolves once the edits in the focused field and those not rendered yet are in the open documents. */
   settleEdits:        () => Promise<void>
   /** The Tin import under way, null when there is none. */
   importing:          () => Promise<unknown> | null
   /** The open schema when it could not be saved, null when nothing of it is left to save. */
   saveSchema:         () => Promise<UnsavedWork | null>
   startSaving:        () => TabSaves
   /** Keeps the never-saved tabs, or everything unsaved, as recovery copies. Rejects, after trying each, when one
    *  cannot be written. */
   keepCopies:         (which: 'drafts' | 'all', onWritten: () => void) => Promise<void>
   /** The unsaved work no copy holds. */
   unkept:             (which: 'drafts' | 'all') => UnsavedWork[]
   /** The app is not left after all: deletes the copies made for it. */
   giveUpCopies:       () => void
   /** Resolves once the copies being deleted are gone. */
   untilCopiesDeleted: () => Promise<unknown>
   /** Gives the focus back to the field it was taken from. */
   restoreFocus:       () => void
   /** Says why the window stays open. */
   reportHeld:         (held: Held) => void
}

export interface Leaving {
   /** Null once nothing would be lost; the leave then lasts until it is abandoned. */
   prepare: (way: 'switch' | 'update') => Promise<Held | null>
   /** The leave did not happen: the copies it created go. */
   abandon: (way: 'switch' | 'update') => void
   /** Whether the window may close. Never rejects. */
   close:   () => Promise<boolean>
}

// #############
// # CONSTANTS #
// #############

/** How long a closing window or an update waits for the next write to end. */
export const CLOSE_WAIT_MS = 3000
/** Closing again within this time of a close that was held goes through. */
export const HOLD_MS = 60_000
/** The writer may still be typing while the tabs are saved, so they are looked at again. */
const SAVE_ROUNDS = 3
/** What a close cutting the import short is told under. */
const IMPORT_KEY = 'import'

const SLOW: Held = { reason: 'slow', work: [], isImporting: false }

// ###########
// # LEAVING #
// ###########

export function createLeaving(work: LeavingWork): Leaving {
   const underWay = new Set<LeavingWay>()
   const waits = new Set<() => void>()
   /** What the writer was told would be lost, since the first of the closes that were held. */
   const told = new Set<string>()
   let saving: Promise<Held | null> | null = null
   /** The saves of the last pass. */
   let saves: TabSaves | null = null
   let isClosed = false
   let heldAt: number | null = null

   const isLeaving = (): boolean => isClosed || underWay.size > 0
   const progress = (): void => { for (const wait of waits) wait() }

   // ==========
   // = SAVING =
   // ==========

   async function saveAll(): Promise<Held | null> {
      await work.importing()
      progress()
      const unsavedSchema = await work.saveSchema()
      progress()
      const refused = unsavedSchema === null ? [] : [unsavedSchema]
      const started = work.startSaving()
      saves = started
      for (let round = 0; round < SAVE_ROUNDS; round += 1) {
         const unsaved = await started.unsavedTabs()
         for (const tab of unsaved) {
            if (await started.saveTab(tab.key)) progress()
            else refused.push(tab)
         }
         if (refused.length > 0) return { reason: 'unsaved', work: refused, isImporting: false }
         if (unsaved.length === 0) return null
      }
      return SLOW
   }

   function save(): Promise<Held | null> {
      if (saving !== null) return saving
      const run = saveAll()
      saving = run
      const end = (): void => { saving = null }
      run.then(end, end)
      return run
   }

   async function saveAndKeep(): Promise<Held | null> {
      await work.settleEdits()
      for (let round = 0; round < SAVE_ROUNDS; round += 1) {
         // What was edited since a pass under way began is looked at in a pass of its own.
         const joined = saving === null ? null : await saving
         const held = joined ?? await save()
         if (held !== null || !isLeaving()) return held
         try {
            await work.keepCopies('drafts', progress)
         } catch (failure) {
            return { reason: 'lost', work: work.unkept('drafts'), isImporting: false, failure }
         }
         await work.untilCopiesDeleted()
         // The writer may have typed while the copies were written.
         await work.settleEdits()
         const unsaved = await saves?.unsavedTabs() ?? []
         if (unsaved.length === 0 && work.unkept('drafts').length === 0) return null
      }
      return SLOW
   }

   /** The pass; a step that fails without a word holds the leave. */
   function pass(): Promise<Held | null> {
      return saveAndKeep().catch((failure: unknown): Held => ({ reason: 'unsaved', work: [], isImporting: false, failure }))
   }

   /** Waits for `run` as long as its writes keep ending in time. */
   async function inTime(run: Promise<Held | null>): Promise<Held | null> {
      let timer: ReturnType<typeof setTimeout> | undefined
      let wait = (): void => {}
      const late = new Promise<Held>(resolve => {
         wait = () => {
            clearTimeout(timer)
            timer = setTimeout(() => resolve(SLOW), CLOSE_WAIT_MS)
         }
      })
      waits.add(wait)
      wait()
      const held = await Promise.race([run, late])
      waits.delete(wait)
      clearTimeout(timer)
      return held
   }

   /** Undoes what a leave did, once none is under way. */
   function giveUp(): void {
      if (isLeaving()) return
      work.giveUpCopies()
      work.restoreFocus()
   }

   // =====================
   // = SWITCH AND UPDATE =
   // =====================

   function abandon(way: LeavingWay): void {
      underWay.delete(way)
      giveUp()
   }

   async function prepare(way: 'switch' | 'update'): Promise<Held | null> {
      underWay.add(way)
      const held = await (way === 'update' ? inTime(pass()) : pass())
      if (held !== null) abandon(way)
      return held
   }

   // =========
   // = CLOSE =
   // =========

   /** Keeps what could not be saved, and returns what would be lost all the same. */
   async function keepWhatIsLeft(): Promise<Held> {
      const keepAll = async (): Promise<Held | null> => {
         await work.settleEdits()
         await work.keepCopies('all', progress)
         await work.untilCopiesDeleted()
         return null
      }
      const held = await inTime(keepAll().catch((failure: unknown): Held => ({ ...SLOW, failure })))
      return { reason: 'lost', work: work.unkept('all'), isImporting: work.importing() !== null, failure: held?.failure }
   }

   async function mayClose(): Promise<boolean> {
      const isAskedAgain = heldAt !== null && Date.now() - heldAt < HOLD_MS
      if (!isAskedAgain) told.clear()
      let held = await inTime(pass())
      if (held === null) return true
      if (isAskedAgain) held = await keepWhatIsLeft()
      if (held.reason === 'lost') {
         const lost = held.work.map(({ key }) => key)
         if (held.isImporting) lost.push(IMPORT_KEY)
         if (isAskedAgain && lost.every(key => told.has(key))) return true
         for (const key of lost) told.add(key)
      }
      heldAt = Date.now()
      work.reportHeld(held)
      return false
   }

   async function close(): Promise<boolean> {
      if (isClosed) return true
      // The close under way decides.
      if (underWay.has('close')) return false
      underWay.add('close')
      isClosed = await mayClose()
      abandon('close')
      return isClosed
   }

   return { prepare, abandon, close }
}
