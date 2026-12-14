/*
 * The app's undo offer for a Documint edit made inside a block: runs the edit and shows its toast with an Undo action
 * for that step. Null where no Documint document hosts the block.
 */

import { createContext, useContext } from 'react'

import type { ToastAction } from './ToastContext'

export type OfferUndo = (label: string, edit: () => void, show: (action: ToastAction | undefined) => string) => void

export const UndoOfferContext = createContext<OfferUndo | null>(null)

export function useUndoOffer(): OfferUndo | null {
   return useContext(UndoOfferContext)
}
