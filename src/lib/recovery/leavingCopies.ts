/*
 * The recovery copies written while the app is being left. Each copy has its steps in a row, a write or a delete, so a
 * slow one never lands over a later one. A copy already holding the same content is not written again, and copies given
 * up are deleted unless a later pass asked for them.
 */

// -- Utils Imports --
import { holdsSameContent } from '../openDocument'

// -- Type Imports --
import type { OpenDocument } from '../../types'
import type { RecoveryCopyStore } from './recoveryCopy'

// #########
// # TYPES #
// #########

/** One document kept under the name of its copy. */
export interface CopyToKeep {
   name:     string
   document: OpenDocument
   /** No copy had this name before the app was being left: giving up deletes it. */
   isNew:    boolean
   contents: () => string
}

export interface LeavingCopies {
   /** Resolves once the copy holds the document. Rejects when it cannot be written. */
   keep:         (copy: CopyToKeep) => Promise<void>
   /** Whether the copy is known to hold the document as it is now. */
   isKept:       (name: string, document: OpenDocument) => boolean
   /** The app is not left after all: deletes the new copies. */
   giveUp:       () => void
   /** Resolves once the deletes asked for are over, failed or not. */
   untilDeleted: () => Promise<unknown>
}

interface Step {
   /** What the copy holds once this step is over, null after a delete. */
   document:  OpenDocument | null
   isNew:     boolean
   isWritten: boolean
   run:       Promise<void>
}

// ##########
// # COPIES #
// ##########

export function createLeavingCopies(store: Pick<RecoveryCopyStore, 'write' | 'remove'>): LeavingCopies {
   const steps = new Map<string, Step>()
   const deletes = new Set<Promise<void>>()

   function keep({ name, document, isNew, contents }: CopyToKeep): Promise<void> {
      const before = steps.get(name)
      const step: Step = { document, isNew, isWritten: false, run: Promise.resolve() }
      const write = async (): Promise<void> => {
         await before?.run.catch(() => {})
         const holdsIt = before?.isWritten === true && before.document !== null && holdsSameContent(before.document, document)
         if (!holdsIt) await store.write(name, contents())
         step.isWritten = true
      }
      step.run = write()
      steps.set(name, step)
      return step.run
   }

   function remove(name: string, before: Step): void {
      const step: Step = { document: null, isNew: true, isWritten: false, run: Promise.resolve() }
      const erase = async (): Promise<void> => {
         await before.run.catch(() => {})
         if (steps.get(name) !== step) return
         // One that cannot be deleted stays, and is offered like any other copy.
         await store.remove(name).catch(() => {})
         if (steps.get(name) === step) steps.delete(name)
      }
      steps.set(name, step)
      step.run = erase()
      deletes.add(step.run)
      void step.run.then(() => { deletes.delete(step.run) })
   }

   return {
      keep,
      isKept: (name, document) => {
         const step = steps.get(name)
         return step?.isWritten === true && step.document !== null && holdsSameContent(step.document, document)
      },
      giveUp: () => {
         for (const [name, step] of steps) {
            if (step.document === null) continue
            if (step.isNew) {
               remove(name, step)
               continue
            }
            // Forgotten once its write is over, so a later one still waits for it.
            const forget = (): void => { if (steps.get(name) === step) steps.delete(name) }
            step.run.then(forget, forget)
         }
      },
      untilDeleted: () => Promise.all(deletes),
   }
}
