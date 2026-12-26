// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'

// -- Icon Imports --
import { MoreHorizontal, PanelLeft, PanelRight, X } from 'lucide-react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'
import type { WindowGeometry } from 'react-pop-a-window'

// -- Component / Lib / Context Imports --
import { HeaderActionButton } from '../atoms/HeaderActionButton'
import { ContextMenu, type ContextMenuEntry } from '../molecules/ContextMenu'
import { WindowTitleIcon } from '../molecules/WindowTitleIcon'
import { PANEL_REGISTRY } from '../lib/panelRegistry'
import type { DockSide, PanelId, WindowPlacement } from '../lib/dockLayout'
import type { T } from '../lib/i18n'
import { useLang } from '../contexts/LangContext'
import { PanelBoundary } from './errors/PanelBoundary'

// #############
// # CONSTANTS #
// #############

const MIN_SIZE = { width: 220, height: 200 }
const MAX_SIZE = { width: 640, height: 900 }
const WINDOW_MARGIN = 12

// #########
// # TYPES #
// #########

interface PanelWindowProps {
   panelId:           PanelId
   placement:         WindowPlacement
   body:              ReactNode
   /** The grip drags the panel to a place in the docks, through the docks' drop zones; the workspace owns that
    *  drag. A click on it does nothing. */
   onGripPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
   dragging:          boolean
   /** The side the Dock button returns the panel to. */
   dockSide:          DockSide
   onDock:            (side: DockSide) => void
   onClose:           () => void
   onCommitPlacement: (placement: WindowPlacement) => void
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

/** A floating window hosting a popped-out panel: the shared `PopAWindow` shell configured for the dock.
 *  Opened at the panel's stored placement (persisted back on every move / resize). The title bar moves the
 *  window; its grip drags the panel back into the docks; Dock returns it to its side in one click; More and a
 *  right-click on the title bar open the same menu. Skips the block editor's focus-grab, Escape-close, sheet
 *  fallback, and pop-in animation; dims while the grip carries the panel to a dock target. */
export function PanelWindow({ panelId, placement, body, onGripPointerDown, dragging, dockSide, onDock, onClose, onCommitPlacement }: PanelWindowProps) {
   const { t } = useLang()
   const descriptor = PANEL_REGISTRY[panelId]
   const [menu, setMenu] = useState<MenuAnchor | null>(null)
   const actionsRef = useRef<HTMLSpanElement>(null)
   const reportedOpenRef = useRef(false)

   // The package draws the title bar and takes no handler for it; the actions live inside it, so the right-click
   // listener goes on their closest title bar.
   useEffect(() => {
      const titleBar = actionsRef.current?.closest('.paw-window-titlebar')
      if (!titleBar) return
      function handleContextMenu(event: Event) {
         const pointer = event as MouseEvent
         pointer.preventDefault()
         setMenu({ x: pointer.clientX, y: pointer.clientY, fromMore: false })
      }
      titleBar.addEventListener('contextmenu', handleContextMenu)
      return () => titleBar.removeEventListener('contextmenu', handleContextMenu)
   }, [])

   function openFromMore(event: ReactMouseEvent<HTMLButtonElement>) {
      const rect = event.currentTarget.getBoundingClientRect()
      setMenu({ x: rect.left, y: rect.bottom + 4, fromMore: true })
   }

   // The package reports the geometry once on opening, after shrinking the window to fit. That is not the size the
   // user chose: saved, it would keep the panel small after the app window grows again.
   function commitGeometry(geometry: WindowGeometry) {
      if (!reportedOpenRef.current) {
         reportedOpenRef.current = true
         return
      }
      onCommitPlacement({ top: geometry.top, left: geometry.left, width: geometry.width, height: geometry.height })
   }

   const DockIcon = dockSide === 'left' ? PanelLeft : PanelRight

   return (
      <PopAWindow
         title={descriptor.title(t)}
         icon={<WindowTitleIcon icon={descriptor.icon} onGripPointerDown={onGripPointerDown} />}
         initialPosition={{ top: placement.top, left: placement.left }}
         initialSize={{ width: placement.width, height: placement.height }}
         minSize={MIN_SIZE}
         maxSize={MAX_SIZE}
         margin={WINDOW_MARGIN}
         // The panel body brings its own scroll (same body the dock hosts), so the window body stays bare
         // apart from its surface.
         bodyClassName="panel-window-body"
         focusOnOpen={false}
         escapeCloses={false}
         sheetFallback={false}
         animateIn={false}
         dimmed={dragging}
         onGeometryCommit={commitGeometry}
         closeLabel={t.dockClosePanel}
         resizeLabel={t.blockWindowResize}
         // A right-click inside a popped-out panel must not fall through to the document context menu
         // (the window portals over the document surface).
         stopContextMenuPropagation={true}
         onClose={onClose}
         headerActions={
            <span ref={actionsRef} className="flex items-center gap-0.5">
               <HeaderActionButton
                  tone="band"
                  label={dockSide === 'left' ? t.dockToLeft : t.dockToRight}
                  icon={<DockIcon size={15} />}
                  onClick={() => onDock(dockSide)}
               />
               <HeaderActionButton
                  tone="band"
                  label={t.moreActions}
                  icon={<MoreHorizontal size={15} />}
                  open={menu?.fromMore === true}
                  onClick={openFromMore}
               />
            </span>
         }
      >
         <PanelBoundary
            operation="render.dock-panel"
            context={{ surface: 'panel-window', panelId }}
            shown={t.panelStopped.replace('{panel}', () => descriptor.title(t))}
         >
            {body}
         </PanelBoundary>

         {menu && (
            <ContextMenu
               position={{ x: menu.x, y: menu.y }}
               entries={buildWindowMenuEntries(panelId, onDock, onClose, t)}
               onClose={() => setMenu(null)}
            />
         )}
      </PopAWindow>
   )
}

// ################
// # MENU ENTRIES #
// ################

function buildWindowMenuEntries(panelId: PanelId, onDock: (side: DockSide) => void, onClose: () => void, t: T): ContextMenuEntry[] {
   const descriptor = PANEL_REGISTRY[panelId]
   return [
      { type: 'title', label: descriptor.title(t), icon: descriptor.icon },
      { label: t.dockToLeft,  icon: <PanelLeft size={13} />,  onSelect: () => onDock('left') },
      { label: t.dockToRight, icon: <PanelRight size={13} />, onSelect: () => onDock('right') },
      { type: 'separator' },
      { label: t.dockClosePanel, icon: <X size={13} />, onSelect: onClose },
   ]
}
