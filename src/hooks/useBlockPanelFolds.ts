// -- Hook Imports --
import { useStoredChoice } from './useStoredChoice'

// -- Lib Imports --
import { BLOCK_PANEL_FOLDS_CHOICE } from '../lib/panelSettings'

export interface BlockPanelFolds {
   isCollapsed: (sectionId: string) => boolean
   toggle:      (sectionId: string) => void
   expand:      (sectionId: string) => void
   /** Collapses or expands every section named. */
   setAll:      (sectionIds: readonly string[], collapsed: boolean) => void
}

/** The collapsed sections of the Block panel, kept per section id across nodes and sessions. */
export function useBlockPanelFolds(): BlockPanelFolds {
   const [collapsed, setCollapsed] = useStoredChoice(BLOCK_PANEL_FOLDS_CHOICE)

   const update = (sectionIds: readonly string[], fold: boolean | null): void => {
      setCollapsed(current => {
         const next = new Set(current)
         for (const id of sectionIds) {
            const folded = fold ?? !next.has(id)
            // Re-added at the end: the stored list drops its oldest entries first.
            next.delete(id)
            if (folded) next.add(id)
         }
         return next
      })
   }

   return {
      isCollapsed: sectionId => collapsed.has(sectionId),
      toggle:      sectionId => update([sectionId], null),
      expand:      sectionId => update([sectionId], false),
      setAll:      (sectionIds, fold) => update(sectionIds, fold),
   }
}
