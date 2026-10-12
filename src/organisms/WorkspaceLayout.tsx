import { useRef, useState, useEffect } from 'react'
import { GripVertical } from 'lucide-react'
import { useLang } from '../contexts/LangContext'
import type { DocumentKind, PaneId, PaneLeaf, PaneSplit, PaneNode } from '../types'
import { countVisiblePanels, isPanelVisible, relocatePanel, setSplitRatio, visiblePanels } from '../lib/paneTree'
import { panesForKind } from '../lib/workspacePanes'
import { WorkspacePaneBoundary } from './errors/WorkspacePaneBoundary'
import { WorkspacePaneHeader } from './WorkspacePaneHeader'

// ##################
// # INTERNAL TYPES #
// ##################

type DropZone = 'left' | 'right' | 'top' | 'bottom'

// ################
// # PURE HELPERS #
// ################

/** Which quadrant of `rect` the pointer falls in, or null when it is outside. */
function computeDropZone(
   pointerX: number,
   pointerY: number,
   rect: DOMRect,
): DropZone | null {
   if (
      pointerX < rect.left || pointerX > rect.right ||
      pointerY < rect.top  || pointerY > rect.bottom
   ) return null

   const dx = pointerX - (rect.left + rect.width  / 2)
   const dy = pointerY - (rect.top  + rect.height / 2)

   if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right'
   return dy < 0 ? 'top' : 'bottom'
}

/** True when two tree paths (child-index arrays) are element-for-element equal. */
function samePath(first: number[], second: number[]): boolean {
   return first.length === second.length && first.every((value, index) => value === second[index])
}

/** Stops the page text from being selected while a pane header is dragged, and allows it again after. */
function setPageTextSelectable(selectable: boolean): void {
   document.body.style.userSelect = selectable ? '' : 'none'
}

// #################################
// # DROPZONEOVERLAY SUB-COMPONENT #
// #################################

const ZONE_STYLES: Record<DropZone, React.CSSProperties> = {
   left:   { position: 'absolute', left: 4,  top: 4,    bottom: 4,  width: 'calc(50% - 8px)' },
   right:  { position: 'absolute', right: 4, top: 4,    bottom: 4,  width: 'calc(50% - 8px)' },
   top:    { position: 'absolute', left: 4,  top: 4,    right: 4,   height: 'calc(50% - 8px)' },
   bottom: { position: 'absolute', left: 4,  bottom: 4, right: 4,   height: 'calc(50% - 8px)' },
}

function ZoneHighlight({ zone }: { zone: DropZone }) {
   const [isVisible, setIsVisible] = useState(false)

   useEffect(() => {
      const frameId = requestAnimationFrame(() => setIsVisible(true))
      return () => cancelAnimationFrame(frameId)
   }, [])

   return (
      <div
         className={[
            'absolute bg-accent-fill/22 rounded-lg',
            'transition-opacity duration-150 ease-out motion-reduce:transition-none',
            isVisible ? 'opacity-100' : 'opacity-0',
         ].join(' ')}
         style={ZONE_STYLES[zone]}
      />
   )
}

function DropZoneOverlay({ hoveredZone }: { hoveredZone: DropZone | null }) {
   const [isVisible, setIsVisible] = useState(false)

   useEffect(() => {
      const frameId = requestAnimationFrame(() => setIsVisible(true))
      return () => cancelAnimationFrame(frameId)
   }, [])

   return (
      <div
         className={[
            'absolute inset-0 z-40 pointer-events-none',
            'transition-opacity duration-150 ease-out motion-reduce:transition-none',
            isVisible ? 'opacity-100' : 'opacity-0',
         ].join(' ')}
      >
         <div className="absolute inset-1 rounded-md border-2 border-dashed border-accent-fill/40" />
         {hoveredZone !== null && <ZoneHighlight key={hoveredZone} zone={hoveredZone} />}
      </div>
   )
}

// #########
// # TYPES #
// #########

interface WorkspaceLayoutProps {
   paneLayout:         PaneNode
   onPaneLayoutChange: (layout: PaneNode) => void
   panels:             Record<PaneId, React.ReactNode>
   /** The document's kind: the panes a pane menu lists. */
   kind:               DocumentKind
   /** Shows or hides a pane, as the View menu and the pane shortcuts do. */
   onTogglePane:       (paneId: PaneId) => void
}

// #############
// # COMPONENT #
// #############

/**
 * Renders the workspace as a recursive PaneNode tree: each PaneSplit is two children in a flex container
 * split by a resizable divider, each PaneLeaf the panel content with a draggable WorkspacePaneHeader (shown only
 * when multiple panels are visible), which also closes the pane and holds its menu. Grabbing a header and releasing over a quadrant of
 * another panel calls `relocatePanel`; a divider's resize tracks a live ratio while dragging and commits
 * `setSplitRatio` on its own ratio once on release, so the drag stays fluid.
 * Panels mount and unmount as their leaves appear and disappear, re-deriving content from props.
 */
export function WorkspaceLayout({
   paneLayout,
   onPaneLayoutChange,
   panels,
   kind,
   onTogglePane,
}: WorkspaceLayoutProps) {
   const { t } = useLang()

   // ===========
   //  Drag state
   // ===========
   const [draggingPaneId, setDraggingPaneId]   = useState<PaneId | null>(null)
   const [hoveredDropInfo, setHoveredDropInfo] = useState<{ paneId: PaneId; zone: DropZone } | null>(null)
   const [dragPosition, setDragPosition]       = useState<{ x: number; y: number } | null>(null)

   // Leaf wrapper divs, for drop-zone hit-testing during a drag.
   const leafRefsMap = useRef<Map<PaneId, HTMLDivElement | null>>(new Map())

   // Live divider ratio while a resize is in progress. Held locally so a drag only re-renders the split
   // divs (the pane contents skip re-render because `panels` stays referentially stable), then commits to
   // the real layout once on release. Without this, every pointer move re-rendered the whole workspace and
   // wrote localStorage, which made the drag lag. The ref mirror lets the pointer-up handler read the final
   // value without waiting on a state flush.
   const [liveDrag, setLiveDrag] = useState<{ path: number[]; ratio: number } | null>(null)
   const liveDragRef             = useRef<{ path: number[]; ratio: number } | null>(null)

   const totalPanels = countVisiblePanels(paneLayout)

   // ==================
   //  Pane label lookup
   // ==================

   function getPaneLabel(paneId: PaneId): string {
      switch (paneId) {
         case 'wysiwyg':      return t.paneEditor
         case 'markdown':     return t.paneMarkdown
         case 'typst':        return t.paneTypst
         case 'typst-canvas': return t.paneTypstCanvas
         case 'typst-source': return t.paneTypstSource
      }
   }

   const paneChoices = panesForKind(kind).map(paneId => ({ id: paneId, label: getPaneLabel(paneId), visible: isPanelVisible(paneLayout, paneId) }))

   // Places a pane to the right of, or under, the first other open pane.
   function splitPane(paneId: PaneId, direction: 'right' | 'down'): void {
      const neighbour = [...visiblePanels(paneLayout)].find(candidate => candidate !== paneId)
      if (neighbour === undefined) return
      onPaneLayoutChange(relocatePanel(paneLayout, paneId, neighbour, direction === 'right' ? 'right' : 'bottom'))
   }

   // ==========================
   //  Pane-header drag handlers
   // ==========================

   function handlePaneHeaderPointerDown(
      event: React.PointerEvent<HTMLDivElement>,
      paneId: PaneId,
   ): void {
      // A right-click opens the header's menu; only the main button drags.
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setDraggingPaneId(paneId)
      setDragPosition({ x: event.clientX, y: event.clientY })
      setPageTextSelectable(false)
   }

   function handlePaneHeaderPointerMove(
      event: React.PointerEvent<HTMLDivElement>,
      paneId: PaneId,
   ): void {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      setDragPosition({ x: event.clientX, y: event.clientY })

      let foundDropInfo: { paneId: PaneId; zone: DropZone } | null = null
      for (const [leafPaneId, leafElement] of leafRefsMap.current) {
         if (leafPaneId === paneId || !leafElement) continue
         const zone = computeDropZone(event.clientX, event.clientY, leafElement.getBoundingClientRect())
         if (zone !== null) { foundDropInfo = { paneId: leafPaneId, zone }; break }
      }
      setHoveredDropInfo(foundDropInfo)
   }

   function handlePaneHeaderPointerUp(
      event: React.PointerEvent<HTMLDivElement>,
      paneId: PaneId,
   ): void {
      // A press that never started a drag (a right-click, a header button) has nothing to drop.
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      event.currentTarget.releasePointerCapture(event.pointerId)
      setPageTextSelectable(true)

      if (hoveredDropInfo !== null) {
         onPaneLayoutChange(relocatePanel(paneLayout, paneId, hoveredDropInfo.paneId, hoveredDropInfo.zone))
      }
      setDraggingPaneId(null)
      setHoveredDropInfo(null)
      setDragPosition(null)
   }

   // ========================
   //  Divider resize handlers
   // ========================

   function handleDividerPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
   }

   function handleDividerPointerMove(
      event:       React.PointerEvent<HTMLDivElement>,
      path:        number[],
      orientation: 'h' | 'v',
   ): void {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      const rect     = event.currentTarget.parentElement!.getBoundingClientRect()
      const rawRatio = orientation === 'h'
         ? (event.clientX - rect.left) / rect.width
         : (event.clientY - rect.top)  / rect.height
      const ratio    = Math.max(0.15, Math.min(0.85, rawRatio))
      // Fluid: update only the live ratio, not the persisted layout (see liveDrag above).
      const next     = { path, ratio }
      liveDragRef.current = next
      setLiveDrag(next)
   }

   function handleDividerPointerUp(event: React.PointerEvent<HTMLDivElement>): void {
      event.currentTarget.releasePointerCapture(event.pointerId)
      // Commit the resize once, so the expensive workspace re-render and the persist happen on release.
      const drag = liveDragRef.current
      if (drag !== null) {
         onPaneLayoutChange(setSplitRatio(paneLayout, drag.path, drag.ratio))
      }
      liveDragRef.current = null
      setLiveDrag(null)
   }

   // ========================
   //  Recursive tree renderer
   // ========================

   function renderNode(node: PaneNode, path: number[]): React.ReactElement {
      if (node.kind === 'leaf') return renderLeaf(node as PaneLeaf)
      return renderSplit(node as PaneSplit, path)
   }

   function renderLeaf(node: PaneLeaf): React.ReactElement {
      const isDragging      = draggingPaneId !== null
      const isBeingDragged  = draggingPaneId === node.paneId
      const isDragTarget    = isDragging && !isBeingDragged && hoveredDropInfo?.paneId === node.paneId

      return (
         <div
            ref={(element) => {
               if (element) { leafRefsMap.current.set(node.paneId, element) }
               else         { leafRefsMap.current.delete(node.paneId) }
            }}
            className="relative flex flex-col"
            style={{ flex: '1 1 0', minWidth: 0, minHeight: 0, overflow: 'hidden' }}
         >
            {totalPanels > 1 && (
               <WorkspacePaneHeader
                  paneId={node.paneId}
                  label={getPaneLabel(node.paneId)}
                  panes={paneChoices}
                  onTogglePane={onTogglePane}
                  onSplit={(direction) => splitPane(node.paneId, direction)}
                  onPointerDown={(event) => handlePaneHeaderPointerDown(event, node.paneId)}
                  onPointerMove={(event) => handlePaneHeaderPointerMove(event, node.paneId)}
                  onPointerUp={(event)   => handlePaneHeaderPointerUp(event, node.paneId)}
               />
            )}
            {isDragging && !isBeingDragged && (
               <DropZoneOverlay hoveredZone={isDragTarget ? hoveredDropInfo!.zone : null} />
            )}
            <div className="flex-1 min-h-0 overflow-auto">
               <WorkspacePaneBoundary paneId={node.paneId} label={getPaneLabel(node.paneId)}>
                  {panels[node.paneId]}
               </WorkspacePaneBoundary>
            </div>
         </div>
      )
   }

   function renderSplit(node: PaneSplit, path: number[]): React.ReactElement {
      const isHorizontal = node.orientation === 'h'
      // The children always render at the committed ratio, even mid-drag: resizing the heavy pane contents
      // every frame is what makes a live resize lag (the browser re-rasterizes the preview SVGs and reflows
      // the editor). Instead a lightweight preview line follows the cursor, and the real resize happens once
      // on release. `isResizing` places that line at the live ratio.
      const isResizing = liveDrag !== null && samePath(liveDrag.path, path)

      return (
         <div
            className="flex relative"
            style={{
               flexDirection: isHorizontal ? 'row' : 'column',
               flex:          '1 1 0',
               minWidth:      0,
               minHeight:     0,
               overflow:      'hidden',
            }}
         >
            <div
               className="flex flex-col"
               style={{ flex: `0 0 ${node.ratio * 100}%`, minWidth: 0, minHeight: 0, overflow: 'hidden' }}
            >
               {renderNode(node.children[0], [...path, 0])}
            </div>

            <div
               className="flex-none bg-border hover:bg-faint transition-colors select-none touch-none"
               style={isHorizontal
                  ? { width: '4px', alignSelf: 'stretch', cursor: 'col-resize' }
                  : { height: '4px', alignSelf: 'stretch', cursor: 'row-resize' }
               }
               onPointerDown={handleDividerPointerDown}
               onPointerMove={(event) => handleDividerPointerMove(event, path, node.orientation)}
               onPointerUp={handleDividerPointerUp}
            />

            <div
               className="flex flex-col"
               style={{ flex: '1 1 0', minWidth: 0, minHeight: 0, overflow: 'hidden' }}
            >
               {renderNode(node.children[1], [...path, 1])}
            </div>

            {/* Resize preview: a fluid line at the target ratio; the panes reflow to it only on release. */}
            {isResizing && (
               <div
                  className="absolute z-40 bg-accent-fill pointer-events-none"
                  style={isHorizontal
                     ? { top: 0, bottom: 0, left: `${liveDrag!.ratio * 100}%`, width: '2px', transform: 'translateX(-1px)' }
                     : { left: 0, right: 0, top: `${liveDrag!.ratio * 100}%`, height: '2px', transform: 'translateY(-1px)' }
                  }
               />
            )}
         </div>
      )
   }

   // =======
   //  Render
   // =======

   return (
      <>
         <div className="flex flex-1 min-h-0 overflow-hidden">
            {renderNode(paneLayout, [])}
         </div>

         {/* Drag ghost, follows the cursor while a pane header is dragged. */}
         {draggingPaneId !== null && dragPosition !== null && (
            <div
               className="fixed z-50 pointer-events-none"
               style={{ left: dragPosition.x, top: dragPosition.y, transform: 'translate(-50%, -50%)' }}
            >
               <div className="flex items-center gap-2.5 px-3 h-9 bg-raised border border-border shadow-xl rounded-md select-none opacity-90">
                  <GripVertical size={14} className="text-faint shrink-0" />
                  <span className="text-xs font-mono text-muted uppercase tracking-wider whitespace-nowrap">
                     {getPaneLabel(draggingPaneId)}
                  </span>
               </div>
            </div>
         )}
      </>
   )
}
