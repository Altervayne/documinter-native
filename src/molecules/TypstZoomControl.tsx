/*
 * The canvas toolbar's zoom control: zoom out, the level (a button opening the zoom menu), zoom in. The level reads
 * the percent the page is shown at, a fit mode included, and its tooltip names Fit width when that is the zoom.
 * Zoom is a view: nothing here touches the document or the undo history.
 */

// -- React Imports --
import { useRef, useState } from 'react'

// -- Icon Imports --
import { ChevronDown, ZoomIn, ZoomOut } from 'lucide-react'

// -- Type Imports --
import type { CanvasZoom, ZoomCommand } from '../lib/typst/canvasZoom'
import type { ContextMenuEntry } from './ContextMenu'
import type { ZoomMenuItem } from '../lib/typst/zoomMenu'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Utils Imports --
import { zoomPercentText } from '../lib/typst/canvasZoom'
import { zoomFitItems, zoomPresetItems, zoomStepItems } from '../lib/typst/zoomMenu'

// -- Component Imports --
import { ContextMenu } from './ContextMenu'

// #############
// # CONSTANTS #
// #############

const MENU_WIDTH_PX = 236

// The gap between the control and the menu under it.
const MENU_GAP_PX = 6

// #########
// # TYPES #
// #########

interface TypstZoomControlProps {
   zoom:         CanvasZoom
   /** The percent the page is shown at; null before the canvas has measured itself. */
   shownPercent: number | null
   onCommand:    (command: ZoomCommand) => void
}

// #############
// # COMPONENT #
// #############

export function TypstZoomControl({ zoom, shownPercent, onCommand }: TypstZoomControlProps) {
   const { t } = useLang()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
   const controlRef = useRef<HTMLDivElement>(null)
   // A press on the level while its menu is open closes the menu; the click that follows must not open it again.
   const closedByPress = useRef(false)

   const levelText = shownPercent === null ? '' : zoomPercentText(shownPercent, t.typstZoomPercent)
   const levelTitle = t.typstZoomTitle.replace('{level}', () => (zoom.kind === 'fitWidth' ? t.typstZoomFitWidth : levelText))

   function toggleMenu(): void {
      if (closedByPress.current) {
         closedByPress.current = false
         return
      }
      // Right-aligned under the control.
      const box = controlRef.current?.getBoundingClientRect()
      if (box === undefined) return
      setMenuAt({ x: box.right - MENU_WIDTH_PX, y: box.bottom + MENU_GAP_PX })
   }

   const entryOf = (item: ZoomMenuItem): ContextMenuEntry => ({
      label:    item.label,
      shortcut: item.shortcut,
      checked:  item.checked,
      onSelect: () => onCommand(item.command),
   })
   const entries: ContextMenuEntry[] = [
      ...zoomStepItems(t).map(entryOf),
      { type: 'separator' },
      ...zoomFitItems(zoom, t).map(entryOf),
      { type: 'separator' },
      ...zoomPresetItems(zoom, t).map(entryOf),
   ]

   const stepClasses = 'flex h-[22px] w-6 cursor-pointer items-center justify-center rounded-[5px] text-muted transition-colors hover:bg-hover hover:text-text'

   return (
      <div ref={controlRef} data-zoom-control="" className="inline-flex h-7 shrink-0 items-center gap-px rounded-[7px] border border-border bg-control px-0.5">
         <button
            type="button"
            title={`${t.typstZoomOut} (${t.shortcutZoomOut})`}
            aria-label={t.typstZoomOut}
            onClick={() => onCommand({ kind: 'step', direction: -1 })}
            className={stepClasses}
         >
            <ZoomOut size={14} />
         </button>
         <button
            type="button"
            data-zoom-level=""
            title={levelTitle}
            aria-haspopup="menu"
            aria-expanded={menuAt !== null}
            onPointerDown={() => { closedByPress.current = menuAt !== null }}
            onClick={toggleMenu}
            className={`flex h-[22px] min-w-[60px] cursor-pointer items-center justify-center gap-[3px] rounded-[5px] px-[5px] font-mono text-xs tabular-nums text-text transition-colors hover:bg-hover ${
               menuAt !== null ? 'bg-hover' : ''
            }`}
         >
            {levelText}
            <ChevronDown size={11} className="shrink-0 text-muted" />
         </button>
         <button
            type="button"
            title={`${t.typstZoomIn} (${t.shortcutZoomIn})`}
            aria-label={t.typstZoomIn}
            onClick={() => onCommand({ kind: 'step', direction: 1 })}
            className={stepClasses}
         >
            <ZoomIn size={14} />
         </button>
         {menuAt !== null && (
            <ContextMenu position={menuAt} entries={entries} width={MENU_WIDTH_PX} onClose={() => setMenuAt(null)} />
         )}
      </div>
   )
}
