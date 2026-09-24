import { useCallback, useEffect, useState } from 'react'
import type { DocumentKind, PaneId, PaneNode } from '../types'
import {
   countVisiblePanels,
   hasExactPanels,
   insertPanelRight,
   isPanelVisible,
   removePanel,
   visiblePanels,
} from '../lib/paneTree'
import { panesForKind } from '../lib/workspacePanes'

// ##################
// # STORAGE SCHEMA #
// ##################

interface WorkspaceStorage {
   activeLayout:    PaneNode
   storedPositions: Partial<Record<PaneId, PaneNode>>
}

// One stored layout per document kind, so a Typst document and a Documint document each keep their own
// pane arrangement (a Documint doc defaults to the editor alone; a Typst doc is its page alone). The legacy
// single-key layout seeds the Documint slot on first run.
const STORAGE_KEY_PREFIX = 'documinter-pane-layout-'
const LEGACY_STORAGE_KEY = 'documinter-pane-layout'

function storageKey(kind: DocumentKind): string {
   return `${STORAGE_KEY_PREFIX}${kind}`
}

/** The Documint default: the block editor alone. */
const DOCUMINT_DEFAULT: WorkspaceStorage = {
   activeLayout:    { kind: 'leaf', paneId: 'wysiwyg' },
   storedPositions: {},
}

/** The Typst default: the page alone, the one surface a Typst document is edited on. */
const TYPST_DEFAULT: WorkspaceStorage = {
   activeLayout:    { kind: 'leaf', paneId: 'typst-canvas' },
   storedPositions: {},
}

function defaultStorage(kind: DocumentKind): WorkspaceStorage {
   return structuredClone(kind === 'typst' ? TYPST_DEFAULT : DOCUMINT_DEFAULT)
}

/** Parse a stored WorkspaceStorage value, tolerating both the current shape and a very old bare-PaneNode
 *  value. Returns null when the text is absent or unusable, so the caller can fall back to a default. */
function parseStorage(raw: string | null): WorkspaceStorage | null {
   if (!raw) return null
   try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') return null
      // Old format stored a PaneNode directly (a `kind` discriminator at the root).
      if ('kind' in parsed) return { activeLayout: parsed as PaneNode, storedPositions: {} }
      if ('activeLayout' in parsed) return parsed as WorkspaceStorage
   } catch {
      // Malformed stored layout: fall back to a default.
   }
   return null
}

/** A stored arrangement with every pane the kind does not offer dropped (an older build put the Documint
 *  editor beside a Typst page), or null when nothing the kind offers is left. */
function sanitizeStorage(kind: DocumentKind, storage: WorkspaceStorage): WorkspaceStorage | null {
   const allowed = new Set(panesForKind(kind))
   let layout: PaneNode | null = storage.activeLayout
   for (const paneId of visiblePanels(storage.activeLayout)) {
      if (!allowed.has(paneId) && layout !== null) layout = removePanel(layout, paneId)
   }
   if (layout === null) return null
   const storedPositions: Partial<Record<PaneId, PaneNode>> = {}
   for (const [paneId, position] of Object.entries(storage.storedPositions) as [PaneId, PaneNode][]) {
      if (allowed.has(paneId) && [...visiblePanels(position)].every(visible => allowed.has(visible))) storedPositions[paneId] = position
   }
   return { activeLayout: layout, storedPositions }
}

function loadKind(kind: DocumentKind): WorkspaceStorage {
   const stored = parseStorage(localStorage.getItem(storageKey(kind)))
   // First run for this kind: the Documint slot inherits the pre-per-kind single-key layout so an existing
   // user keeps their arrangement; the Typst slot starts from its own default.
   const candidate = stored ?? (kind === 'documint' ? parseStorage(localStorage.getItem(LEGACY_STORAGE_KEY)) : null)
   return (candidate === null ? null : sanitizeStorage(kind, candidate)) ?? defaultStorage(kind)
}

function saveKind(kind: DocumentKind, storage: WorkspaceStorage): void {
   localStorage.setItem(storageKey(kind), JSON.stringify(storage))
}

// ########
// # HOOK #
// ########

export interface WorkspaceStateResult {
   paneLayout:    PaneNode
   togglePanel:   (id: PaneId) => void
   setPaneLayout: (layout: PaneNode) => void
}

/**
 * Workspace pane layout state, one arrangement per document kind. `kind` selects which stored layout is
 * active, so switching between a Documint tab and a Typst tab swaps to that kind's remembered arrangement.
 * Toggle semantics are position-preserving: toggling a pane off snapshots the full layout into
 * `storedPositions`, toggling it back on restores that snapshot only when `hasExactPanels` confirms its pane
 * set still matches, else drops the stale arrangement.
 */
export function useWorkspaceState(kind: DocumentKind): WorkspaceStateResult {
   const [layouts, setLayouts] = useState<Record<DocumentKind, WorkspaceStorage>>(() => ({
      documint: loadKind('documint'),
      typst:    loadKind('typst'),
   }))

   // Persist each kind's slot independently, only when it changes.
   useEffect(() => { saveKind('documint', layouts.documint) }, [layouts.documint])
   useEffect(() => { saveKind('typst', layouts.typst) }, [layouts.typst])

   // Apply an update to the active kind's slot only, leaving the other kind's arrangement untouched.
   const updateActive = useCallback((produceNext: (current: WorkspaceStorage) => WorkspaceStorage) => {
      setLayouts(current => ({ ...current, [kind]: produceNext(current[kind]) }))
   }, [kind])

   const togglePanel = useCallback((id: PaneId) => {
      if (!panesForKind(kind).includes(id)) return
      updateActive(current => {
         const { activeLayout, storedPositions } = current

         if (isPanelVisible(activeLayout, id)) {
            // ===========
            //  Toggle OFF
            // ===========
            if (countVisiblePanels(activeLayout) <= 1) return current   // guard: keep at least one panel

            const newLayout    = removePanel(activeLayout, id)!
            const newPositions = { ...storedPositions, [id]: activeLayout }
            return { activeLayout: newLayout, storedPositions: newPositions }
         } else {
            // ==========
            //  Toggle ON
            // ==========
            const targetSet = new Set(visiblePanels(activeLayout))
            targetSet.add(id)

            const stored = storedPositions[id]
            const newLayout: PaneNode =
               stored !== undefined && hasExactPanels(stored, targetSet)
                  ? stored
                  : insertPanelRight(activeLayout, id)

            const newPositions = { ...storedPositions }
            delete newPositions[id]
            return { activeLayout: newLayout, storedPositions: newPositions }
         }
      })
   }, [updateActive, kind])

   const setPaneLayout = useCallback((layout: PaneNode) => {
      updateActive(current => ({ ...current, activeLayout: layout }))
   }, [updateActive])

   return { paneLayout: layouts[kind].activeLayout, togglePanel, setPaneLayout }
}
