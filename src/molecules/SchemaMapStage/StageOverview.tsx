/*
 * The whole map in small, shown while a part of it is out of view. The frame is what the canvas shows: taken inside, it
 * follows the pointer from where it was held; pressed beside, it comes to the pointer first.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { boxAround } from '../../lib/typst/schemas/mapLayout'
import { cardKind } from './cardReading'
import { startPointerDrag } from './pointerDrag'

// -- Type Imports --
import type { PointerEvent } from 'react'
import type { MapBox, MapCard, MapPoint } from '../../lib/typst/schemas/mapLayout'
import type { ClientPoint, MapStage } from './mapStage'

const SIZE = { width: 176, height: 112 }

function pointIn(drawing: SVGSVGElement, { clientX, clientY }: ClientPoint): MapPoint {
   const toDrawing = drawing.getScreenCTM()?.inverse()
   const { x, y } = new DOMPoint(clientX, clientY).matrixTransform(toDrawing)
   return { x, y }
}

export function StageOverview({ stage, cards }: { stage: MapStage; cards: readonly MapCard[] }) {
   const { t } = useLang()
   const data = useSyncExternalStore(stage.subscribe, stage.overview)
   // While it is dragged it keeps its own frame, or it would slide under the pointer.
   const [heldFrame, setHeldFrame] = useState<MapBox | null>(null)
   if (data === null || (data.isAllSeen && heldFrame === null)) return null
   const { content, seen, boxes } = data
   const whole = boxAround([content, seen])
   const frame = heldFrame ?? whole
   const margin = frame.width * 0.04

   function press(event: PointerEvent<SVGSVGElement>): void {
      if (event.button !== 0) return
      const drawing = event.currentTarget
      const at = pointIn(drawing, event)
      const middle = { x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 }
      const isInside = Math.abs(at.x - middle.x) < seen.width / 2 && Math.abs(at.y - middle.y) < seen.height / 2
      const held = isInside ? { x: at.x - middle.x, y: at.y - middle.y } : { x: 0, y: 0 }
      const follow = (point: ClientPoint): void => {
         const to = pointIn(drawing, point)
         stage.centreOn({ x: to.x - held.x, y: to.y - held.y })
      }
      setHeldFrame(whole)
      startPointerDrag(event.nativeEvent, { threshold: 0, onMove: follow, onEnd: () => setHeldFrame(null) })
      follow(event.nativeEvent)
   }

   return (
      <svg
         data-map-overview=""
         className="map-panel map-overview"
         width={SIZE.width}
         height={SIZE.height}
         viewBox={`${frame.x - margin} ${frame.y - margin} ${frame.width + margin * 2} ${frame.height + margin * 2}`}
         role="img"
         aria-label={t.schemaMapOverview}
         onPointerDown={press}
      >
         {cards.map(card => {
            const box = boxes.get(card.id)
            return box !== undefined && <rect key={card.id} data-kind={cardKind(card)} x={box.x} y={box.y} width={box.width} height={box.height} rx={16} />
         })}
         <rect data-part="seen" x={seen.x} y={seen.y} width={seen.width} height={seen.height} />
      </svg>
   )
}
