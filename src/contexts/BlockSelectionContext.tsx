/*
 * The one block selected on the Documint canvas, shared with the block shells so a wrapper wears the selected look
 * and its grip handle selects it. UI state only: never in the model, an export or the undo history. Absent a
 * provider, or under the inert value (the drag ghost), nothing is selected and a grip click selects nothing.
 */

/* eslint-disable react-refresh/only-export-components -- context + hook co-location is intentional */
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

// #########
// # TYPES #
// #########

export interface BlockSelectionContextValue {
   /** Id of the selected block, or null. Every fragment of a split paragraph shares it. */
   selectedBlockId: string | null
   /** A click on a block's grip: selects the block, unless the click closes a drag. */
   selectFromGrip: (blockId: string) => void
}

// ###########
// # CONTEXT #
// ###########

export const INERT_BLOCK_SELECTION: BlockSelectionContextValue = {
   selectedBlockId: null,
   selectFromGrip:  () => {},
}

const BlockSelectionContext = createContext<BlockSelectionContextValue>(INERT_BLOCK_SELECTION)

// ############
// # PROVIDER #
// ############

interface BlockSelectionProviderProps {
   value:    BlockSelectionContextValue
   children: ReactNode
}

export function BlockSelectionProvider({ value, children }: BlockSelectionProviderProps) {
   return <BlockSelectionContext.Provider value={value}>{children}</BlockSelectionContext.Provider>
}

// ########
// # HOOK #
// ########

export function useSelectedBlock(): BlockSelectionContextValue {
   return useContext(BlockSelectionContext)
}
