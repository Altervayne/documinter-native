/*
 * The Shape library window: sixteen presets in one flat grid, each drawn from its parameters or nodes and naming
 * what it lands as. Hovering a tile spells that out in the footer. A tile is dragged onto the page by the catalog's
 * own card drag and lands as a Shapes card does; a click drops it at the center of the page in view. Asking for the
 * library again while it is open brings it forward. Escape and the close button close it.
 */

// -- React Imports --
import { Fragment, useEffect, useRef, useState } from 'react'

// -- Library Imports --
import { PopAWindow, usePopAWindowBounds } from 'react-pop-a-window'

// -- Icon Imports --
import { Shapes } from 'lucide-react'

// -- Type Imports --
import type { WindowSize } from 'react-pop-a-window'
import type { CatalogBlockKind } from '../../lib/typst/blockKinds'
import type { CatalogDropTarget } from '../../lib/typst/catalogDropTarget'
import type { ShapePreset } from '../../lib/typst/shapePresets'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'
import { useTypstInsertion } from '../../hooks/useTypstInsertion'
import { placeOfDrop } from '../../lib/typst/catalogDropTarget'
import { SHAPE_PRESETS, presetCardKind, presetHoverTemplate } from '../../lib/typst/shapePresets'
import { anchorRectOfDrop, findCanvas, holdOfDrop, shapeClickPlacement } from '../TypstBlocksPanel/canvasGeometry'
import { useCatalogCardDrag } from '../TypstBlocksPanel/useCatalogCardDrag'

// -- Component Imports --
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'
import { CatalogDragOverlay } from '../TypstBlocksPanel/CatalogDragOverlay'
import { ShapePresetTile } from './ShapePresetTile'

import './typstShapeLibrary.css'

// #############
// # CONSTANTS #
// #############

const SIZE: WindowSize = { width: 372, height: 540 }
const MIN_SIZE: WindowSize = { width: 340, height: 300 }
const MARGIN = 12
// The window opens over the lower canvas: below the page header and seal, which are the main drop zone.
const TOP_LIMIT = 160
const BOTTOM_ROOM = 48
// Room kept for the right dock, so the window opens beside the page rather than over the panel.
const RIGHT_DOCK_ROOM = 320

// #############
// # COMPONENT #
// #############

export function TypstShapeLibrary() {
   const request = useTypstTabState().shapeLibrary
   const editing = useTypstEditingActions()
   if (request === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={editing.closeShapeLibrary}>
         <OpenShapeLibrary serial={request.serial} />
      </FloatingWindowBoundary>
   )
}

function OpenShapeLibrary({ serial }: { serial: number }) {
   const { t } = useLang()
   const editing = useTypstEditingActions()
   const { templateMode } = useTypstTabState()
   const insert = useTypstInsertion()
   const bounds = usePopAWindowBounds()
   const [initialPosition] = useState(() => ({
      top:  Math.max(TOP_LIMIT, bounds.height - SIZE.height - BOTTOM_ROOM),
      left: Math.max(MARGIN, bounds.width - SIZE.width - RIGHT_DOCK_ROOM),
   }))
   const [hoveredId, setHoveredId] = useState<string | null>(null)
   const bodyRef = useRef<HTMLDivElement>(null)

   // Asking for the open window again brings it forward.
   useEffect(() => {
      bodyRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus()
   }, [serial])

   function handleDrop(_kind: CatalogBlockKind, target: CatalogDropTarget, preset?: ShapePreset): void {
      if (preset === undefined) return
      const canvas = findCanvas()
      insert(preset, placeOfDrop(target), anchorRectOfDrop(target), canvas === null ? null : holdOfDrop(canvas, target))
   }
   const cardDrag = useCatalogCardDrag(editing.readDocument, templateMode, handleDrop, () => {})

   function handleTileClick(preset: ShapePreset, tile: HTMLElement): void {
      if (cardDrag.takeDragClick()) return
      const canvas = findCanvas()
      if (canvas === null) return
      const placement = shapeClickPlacement(editing.readDocument(), canvas, templateMode, presetCardKind(preset), preset)
      if (placement === null) return
      insert(preset, placement.place, tile.getBoundingClientRect(), placement.hold)
   }

   const hovered = SHAPE_PRESETS.find(preset => preset.id === hoveredId)
   const hoverParts = hovered === undefined ? [] : presetHoverTemplate(hovered, t).split('{name}')

   return (
      <PopAWindow
         title={t.typstCatalogLibrary}
         icon={<WindowTitleIcon icon={<Shapes size={15} />} />}
         headerActions={<span className="shape-library-count">{SHAPE_PRESETS.length}</span>}
         initialPosition={initialPosition}
         initialSize={SIZE}
         minSize={MIN_SIZE}
         bodyClassName="shape-library-window-body"
         closeLabel={t.close}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={editing.closeShapeLibrary}
      >
         <div ref={bodyRef} className="shape-library-grid">
            {SHAPE_PRESETS.map(preset => (
               <ShapePresetTile
                  key={preset.id}
                  preset={preset}
                  variant={cardDrag.drag?.preset?.id === preset.id ? 'lifted' : 'default'}
                  onClick={tile => handleTileClick(preset, tile)}
                  onPointerDown={event => cardDrag.beginDrag(preset, event)}
                  onHover={isHovered => setHoveredId(current => (isHovered ? preset.id : current === preset.id ? null : current))}
               />
            ))}
         </div>
         <div className="shape-library-footer" aria-live="polite" data-shape-library-footer="">
            {hovered === undefined ? t.typstShapeLibraryHelp : (
               <Fragment>
                  {hoverParts[0]}
                  <b>{t[hovered.nameKey]}</b>
                  {hoverParts[1]}
               </Fragment>
            )}
         </div>
         {cardDrag.drag !== null && <CatalogDragOverlay drag={cardDrag.drag} />}
      </PopAWindow>
   )
}
