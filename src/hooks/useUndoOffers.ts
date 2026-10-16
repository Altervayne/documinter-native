/*
 * The Undo button on a toast: it undoes the one step the toast reports and nothing else. The owner of the undo history
 * calls `historyChanged` on every change of it (an edit, an undo, a redo, a tab switch); `offer` runs one edit and, when
 * it changed the history, shows its toast with an Undo action for that step. The action is good only while the history
 * has not changed since and the tab is the same: any later change takes the toast back (dismisses it) and a press that
 * still gets through does nothing.
 */

// -- React Imports --
import { useCallback, useRef } from 'react'
import type { RefObject } from 'react'

// -- Context Imports --
import { useToast } from '../contexts/ToastContext'
import type { ToastAction } from '../contexts/ToastContext'

export interface UndoOffers {
   /** Tells the offers the history changed: the toasts still offering an Undo are taken back. */
   historyChanged: () => void
   /** Runs `edit`; when the history changed in it, calls `show` with an Undo action (labelled `label`, running `undo`
    *  for that step only), else with undefined. `show` returns the id of the toast it shows. */
   offer:          (label: string, edit: () => void, show: (action: ToastAction | undefined) => string, undo: () => void) => void
}

export function useUndoOffers(activeTabKeyRef: RefObject<string | null>): UndoOffers {
   const { dismissToast } = useToast()
   const serialRef = useRef(0)
   const toastIdsRef = useRef<string[]>([])

   const historyChanged = useCallback(() => {
      serialRef.current += 1
      toastIdsRef.current.forEach(dismissToast)
      toastIdsRef.current = []
   }, [dismissToast])

   const offer = useCallback((label: string, edit: () => void, show: (action: ToastAction | undefined) => string, undo: () => void) => {
      const before = serialRef.current
      edit()
      if (serialRef.current === before) {
         show(undefined)
         return
      }
      const serial = serialRef.current
      const tabKey = activeTabKeyRef.current
      const toastId = show({
         label,
         onClick: () => {
            if (serialRef.current === serial && activeTabKeyRef.current === tabKey) undo()
         },
      })
      toastIdsRef.current.push(toastId)
   }, [activeTabKeyRef])

   return { historyChanged, offer }
}
