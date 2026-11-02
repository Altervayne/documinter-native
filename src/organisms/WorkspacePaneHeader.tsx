/*
 * The header of a workspace pane, shown while more than one pane is open: the dock group's anatomy, so the pattern
 * is learned once. A grip and the label (the whole header drags the pane to another quadrant), Close as a quiet
 * icon with its shortcut in the tooltip, then More. More and a right-click on the header open the same menu.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'

// -- Icon Imports --
import { Columns2, MoreHorizontal, Rows2, X } from 'lucide-react'

// -- Component Imports --
import { HeaderActionButton } from '../atoms/HeaderActionButton'
import { HeaderGrip } from '../atoms/HeaderGrip'
import { ContextMenu, type ContextMenuEntry } from '../molecules/ContextMenu'

// -- Lib Imports --
import { PANE_SHORTCUT_KEYS } from '../lib/workspacePanes'
import { shortcutText } from '../lib/shortcuts/shortcutText'
import type { T } from '../lib/i18n'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Type Imports --
import type { PaneId } from '../types'

// #########
// # TYPES #
// #########

/** A pane the document offers, for the menu's Panes list. */
export interface PaneChoice {
   id:      PaneId
   label:   string
   visible: boolean
}

interface WorkspacePaneHeaderProps {
   paneId:        PaneId
   label:         string
   /** Every pane the document offers, shown or not. */
   panes:         PaneChoice[]
   onTogglePane:  (paneId: PaneId) => void
   /** Places this pane beside (right) or under (down) its neighbour. */
   onSplit:       (direction: 'right' | 'down') => void
   onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
   onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
   onPointerUp:   (event: ReactPointerEvent<HTMLDivElement>) => void
}

/** Where the menu opens, and whether More opened it (More then draws as pressed). */
interface MenuAnchor {
   x:        number
   y:        number
   fromMore: boolean
}

// #############
// # COMPONENT #
// #############

export function WorkspacePaneHeader({ paneId, label, panes, onTogglePane, onSplit, onPointerDown, onPointerMove, onPointerUp }: WorkspacePaneHeaderProps) {
   const { t } = useLang()
   const [menu, setMenu] = useState<MenuAnchor | null>(null)
   const shortcut = shortcutText(PANE_SHORTCUT_KEYS[paneId], t)

   function openFromMore(event: ReactMouseEvent<HTMLButtonElement>) {
      const rect = event.currentTarget.getBoundingClientRect()
      setMenu({ x: rect.left, y: rect.bottom + 4, fromMore: true })
   }

   function openFromContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
      event.preventDefault()
      event.stopPropagation()
      setMenu({ x: event.clientX, y: event.clientY, fromMore: false })
   }

   // The menu portals to the body but bubbles through the React tree: kept outside the header so its clicks
   // never reach the header's own handlers.
   return (
      <>
      <div
         data-pane-header={paneId}
         className="group h-[30px] shrink-0 flex items-center gap-1 pl-0.5 pr-1 bg-frame border-b border-border select-none touch-none cursor-grab"
         onPointerDown={onPointerDown}
         onPointerMove={onPointerMove}
         onPointerUp={onPointerUp}
         onContextMenu={openFromContextMenu}
      >
         <HeaderGrip label={t.dragToMove} />
         <span className="flex-1 min-w-0 truncate text-[10px] font-mono text-muted uppercase tracking-wider">
            {label}
         </span>
         <HeaderActionButton
            tone="quiet"
            label={t.closePane}
            title={`${t.closePane} (${shortcut})`}
            icon={<X size={14} />}
            onClick={() => onTogglePane(paneId)}
         />
         <HeaderActionButton
            label={t.moreActions}
            icon={<MoreHorizontal size={15} />}
            open={menu?.fromMore === true}
            onClick={openFromMore}
         />
      </div>

      {menu && (
         <ContextMenu
            position={{ x: menu.x, y: menu.y }}
            entries={buildPaneMenuEntries(paneId, label, panes, onTogglePane, onSplit, t)}
            onClose={() => setMenu(null)}
         />
      )}
      </>
   )
}

// ################
// # MENU ENTRIES #
// ################

function buildPaneMenuEntries(
   paneId:       PaneId,
   label:        string,
   panes:        PaneChoice[],
   onTogglePane: (paneId: PaneId) => void,
   onSplit:      (direction: 'right' | 'down') => void,
   t:            T,
): ContextMenuEntry[] {
   return [
      { type: 'title', label },
      { label: t.closePane, icon: <X size={13} />, shortcut: shortcutText(PANE_SHORTCUT_KEYS[paneId], t), onSelect: () => onTogglePane(paneId) },
      { type: 'separator' },
      { label: t.splitPaneRight, icon: <Columns2 size={13} />, onSelect: () => onSplit('right') },
      { label: t.splitPaneDown,  icon: <Rows2 size={13} />,    onSelect: () => onSplit('down') },
      { type: 'separator' },
      { type: 'header', label: t.viewPanes },
      ...panes.map((pane): ContextMenuEntry => ({
         label:    pane.label,
         shortcut: shortcutText(PANE_SHORTCUT_KEYS[pane.id], t),
         checked:  pane.visible,
         onSelect: () => onTogglePane(pane.id),
      })),
   ]
}
