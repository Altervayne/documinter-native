/*
 * The header of a docked panel group: a grip, the group's panel tabs (or its one panel's title), the frequent
 * actions always shown as quiet icons (Pop out, Collapse, Close), then More. More and a right-click anywhere on the
 * header open the same menu, titled with the panel it acts on, so no action hides behind one gesture only. The
 * header stays the panel tone: the band is for things that float.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

// -- Icon Imports --
import {
   ChevronDown, ChevronUp, Combine, MoreHorizontal, PanelLeft, PanelLeftClose, PanelRight, PanelRightClose,
   PictureInPicture2, Rows2, X,
} from 'lucide-react'

// -- Component Imports --
import { HeaderActionButton } from '../atoms/HeaderActionButton'
import { HeaderGrip } from '../atoms/HeaderGrip'
import { ContextMenu, type ContextMenuEntry } from '../molecules/ContextMenu'

// -- Lib Imports --
import { PANEL_REGISTRY } from '../lib/panelRegistry'
import { shownGroups, type DockGroupView, type DockView } from '../lib/dockView'
import type { DockSide } from '../lib/dockLayout'
import type { T } from '../lib/i18n'

// -- Hook / Context Imports --
import type { DockStateResult } from '../hooks/useDockState'
import { useLang } from '../contexts/LangContext'

// -- Type Imports --
import type { DockDragApi } from './DockHost'

// #########
// # TYPES #
// #########

interface DockGroupHeaderProps {
   groupView: DockGroupView
   side:      DockSide
   view:      DockView
   actions:   DockStateResult
   drag:      DockDragApi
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

export function DockGroupHeader({ groupView, side, view, actions, drag }: DockGroupHeaderProps) {
   const { t } = useLang()
   const [menu, setMenu] = useState<MenuAnchor | null>(null)

   const { group, activePanel, panels } = groupView
   const activeDescriptor = PANEL_REGISTRY[activePanel]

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
         data-dock-group-header={group.id}
         onContextMenu={openFromContextMenu}
         className={`group flex items-center h-[34px] pl-0.5 pr-1 gap-0.5 shrink-0 bg-panel-head${group.collapsed ? '' : ' border-b border-border'}`}
      >
         <HeaderGrip label={t.dragToMove} onPointerDown={event => drag.onTabPointerDown(activePanel, group.id, event)} />

         {panels.length > 1 ? (
            <div className="flex-1 min-w-0 flex items-stretch self-stretch overflow-hidden">
               {panels.map(panelId => {
                  const descriptor = PANEL_REGISTRY[panelId]
                  const isActive   = panelId === activePanel
                  return (
                     <button
                        key={panelId}
                        type="button"
                        data-group-tab={panelId}
                        aria-pressed={isActive}
                        title={descriptor.title(t)}
                        onPointerDown={event => drag.onTabPointerDown(panelId, group.id, event)}
                        className={[
                           'relative min-w-0 flex items-center gap-1.5 px-1.5 text-xs font-semibold border-0 bg-transparent cursor-grab touch-none select-none transition-colors',
                           isActive
                              ? "text-text after:absolute after:left-1.5 after:right-1.5 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent-fill after:content-['']"
                              : 'text-muted hover:text-text',
                        ].join(' ')}
                     >
                        <span className="shrink-0 flex">{descriptor.icon}</span>
                        <span className="truncate">{descriptor.title(t)}</span>
                     </button>
                  )
               })}
            </div>
         ) : (
            <button
               type="button"
               onPointerDown={event => drag.onTabPointerDown(activePanel, group.id, event)}
               title={activeDescriptor.title(t)}
               className="flex-1 flex items-center gap-1.5 min-w-0 pl-0.5 text-left cursor-grab border-0 bg-transparent touch-none select-none"
            >
               <span className="shrink-0 flex text-muted">{activeDescriptor.icon}</span>
               <span className="truncate text-xs font-semibold text-text">{activeDescriptor.title(t)}</span>
            </button>
         )}

         <HeaderActionButton
            tone="quiet"
            label={t.dockPopOut}
            icon={<PictureInPicture2 size={14} />}
            disabled={!activeDescriptor.canFloat}
            onClick={() => actions.floatPanel(activePanel)}
         />
         <HeaderActionButton
            tone="quiet"
            label={group.collapsed ? t.dockExpandGroup : t.dockCollapseGroup}
            icon={group.collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            onClick={() => actions.toggleGroupCollapsed(group.id)}
         />
         <HeaderActionButton
            tone="quiet"
            label={t.dockClosePanel}
            icon={<X size={14} />}
            onClick={() => actions.togglePanelVisibility(activePanel)}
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
            entries={buildGroupMenuEntries(groupView, side, view, actions, t)}
            onClose={() => setMenu(null)}
         />
      )}
      </>
   )
}

// ################
// # MENU ENTRIES #
// ################

/** The group's menu, acting on its front panel: the header's frequent actions again (so the menu teaches the
 *  icons), then the moves, then the whole dock. */
function buildGroupMenuEntries(
   groupView: DockGroupView,
   side:      DockSide,
   view:      DockView,
   actions:   DockStateResult,
   t:         T,
): ContextMenuEntry[] {
   const { group, activePanel } = groupView
   const descriptor = PANEL_REGISTRY[activePanel]
   const otherSide: DockSide = side === 'left' ? 'right' : 'left'

   const entries: ContextMenuEntry[] = [
      { type: 'title', label: descriptor.title(t), icon: descriptor.icon },
      {
         label:    t.dockPopOut,
         icon:     <PictureInPicture2 size={13} />,
         disabled: !descriptor.canFloat,
         onSelect: () => actions.floatPanel(activePanel),
      },
      {
         label:    group.collapsed ? t.dockExpandGroup : t.dockCollapseGroup,
         icon:     group.collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />,
         onSelect: () => actions.toggleGroupCollapsed(group.id),
      },
      {
         label:    t.dockClosePanel,
         icon:     <X size={13} />,
         onSelect: () => actions.togglePanelVisibility(activePanel),
      },
      { type: 'separator' },
      {
         label:    otherSide === 'left' ? t.dockMoveToLeftDock : t.dockMoveToRightDock,
         icon:     otherSide === 'left' ? <PanelLeft size={13} /> : <PanelRight size={13} />,
         onSelect: () => actions.movePanelToSide(activePanel, otherSide),
      },
      {
         label:    t.dockSplitToNewGroup,
         icon:     <Rows2 size={13} />,
         disabled: groupView.panels.length < 2,
         onSelect: () => actions.splitPanelToNewGroup(activePanel, side, groupView.index + 1),
      },
   ]

   for (const target of shownGroups(view)) {
      if (target.group.id === group.id) continue
      entries.push({
         label:    `${t.dockMergeIntoPrefix} ${PANEL_REGISTRY[target.activePanel].title(t)}`,
         icon:     <Combine size={13} />,
         onSelect: () => actions.mergePanelIntoGroup(activePanel, target.group.id, target.group.panels.length),
      })
   }

   entries.push({ type: 'separator' })
   entries.push({
      label:    t.dockCollapseDock,
      icon:     side === 'left' ? <PanelLeftClose size={13} /> : <PanelRightClose size={13} />,
      onSelect: () => actions.toggleColumnCollapsed(side),
   })

   return entries
}
