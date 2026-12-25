// -- Utils Imports --
import { reportError } from '../errors'

export type UndoSteps = (() => Promise<void>)[]

/** Runs a merge that pushes the way to undo each thing it writes. When it fails, the steps run last first, one that
 *  fails being reported, and the failure is thrown on. */
export async function orTakenBack<Result>(merge: (undoSteps: UndoSteps) => Promise<Result>): Promise<Result> {
   const undoSteps: UndoSteps = []
   try {
      return await merge(undoSteps)
   } catch (error) {
      for (const undo of undoSteps.reverse()) {
         try {
            await undo()
         } catch (undoError) {
            reportError('tin.import.merge', undoError, { binderOpen: true }, { kind: 'degraded' })
         }
      }
      throw error
   }
}
