/*
 * A gradient drawn as a bar with its stops under it. A click on the bar adds a stop there; a stop drags along the
 * bar and is held between its neighbours. A drag moves the stop in the bar alone and reports once, on release, so the
 * page compiles once per move. Each stop is a slider for the keyboard: arrows move it, Delete removes it.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { moveStop } from './fillEdits'

// -- Type Imports --
import type { GradientStop } from '../../lib/typst/model/types'

// #########
// # TYPES #
// #########

interface GradientStopsBarProps {
   stops:         readonly GradientStop[]
   selectedIndex: number
   onSelect:      (index: number) => void
   /** A click on the bar, at a position in [0, 1]. */
   onAdd:         (at: number) => void
   /** A stop released (or stepped by a key) at a new position in [0, 1]. */
   onMove:        (index: number, at: number) => void
   onRemove:      (index: number) => void
}

// #############
// # CONSTANTS #
// #############

// What shows through a stop that is partly transparent: the light checkerboard the color swatches use.
const CHECKER = 'repeating-conic-gradient(#c8cbd1 0 25%, #ffffff 0 50%) 0 0 / 8px 8px'

const KEY_STEP = 0.01
const KEY_STEP_LARGE = 0.1

function overChecker(color: string): string {
   return `linear-gradient(${color}, ${color}), ${CHECKER}`
}

// #############
// # COMPONENT #
// #############

export function GradientStopsBar({ stops, selectedIndex, onSelect, onAdd, onMove, onRemove }: GradientStopsBarProps) {
   const { t } = useLang()
   const trackRef = useRef<HTMLDivElement>(null)
   const [drag, setDrag] = useState<{ index: number; at: number } | null>(null)
   const shown = drag === null ? stops : moveStop(stops, drag.index, drag.at)
   const css = `linear-gradient(to right, ${shown.map(stop => `${stop.color} ${stop.at * 100}%`).join(', ')})`

   function positionAt(clientX: number): number {
      const rect = trackRef.current?.getBoundingClientRect()
      if (rect === undefined || rect.width === 0) return 0
      return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
   }

   function handleBarPointerDown(event: PointerEvent<HTMLDivElement>): void {
      if (event.button !== 0) return
      event.preventDefault()
      onAdd(positionAt(event.clientX))
   }

   function handleStopPointerDown(event: PointerEvent<HTMLDivElement>, index: number): void {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.focus()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      onSelect(index)
      setDrag({ index, at: stops[index].at })
   }

   function handleStopPointerMove(event: PointerEvent<HTMLDivElement>, index: number): void {
      if (drag?.index === index) setDrag({ index, at: positionAt(event.clientX) })
   }

   function handleStopPointerUp(event: PointerEvent<HTMLDivElement>, index: number): void {
      if (drag?.index !== index) return
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setDrag(null)
      const at = moveStop(stops, index, drag.at)[index].at
      if (at !== stops[index].at) onMove(index, at)
   }

   function handleStopKeyDown(event: KeyboardEvent<HTMLDivElement>, index: number): void {
      const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP
      let at: number | null = null
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') at = stops[index].at + step
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') at = stops[index].at - step
      if (event.key === 'Delete' || event.key === 'Backspace') {
         event.preventDefault()
         onRemove(index)
         return
      }
      if (at === null) return
      event.preventDefault()
      const moved = moveStop(stops, index, at)[index].at
      if (moved !== stops[index].at) onMove(index, moved)
   }

   return (
      <div
         ref={trackRef}
         data-gradient-bar=""
         title={t.typstShapeGradientBarHint}
         className="relative mx-2 h-9 cursor-copy touch-none"
         onPointerDown={handleBarPointerDown}
      >
         <div
            className="absolute -left-2 -right-2 top-0 h-[18px] overflow-hidden rounded-md border border-border"
            style={{ background: CHECKER }}
         >
            <div className="h-full" style={{ background: css }} />
         </div>
         {shown.map((stop, index) => (
            <div
               key={index}
               role="slider"
               tabIndex={0}
               aria-label={`${t.typstShapeGradientStop} ${index + 1}`}
               aria-valuemin={0}
               aria-valuemax={100}
               aria-valuenow={Math.round(stop.at * 100)}
               data-gradient-stop=""
               className={clsx(
                  'absolute top-3 -ml-2 box-border h-4 w-4 cursor-grab touch-none rounded-full border-2 border-raised shadow-sm outline-none',
                  index === selectedIndex ? 'z-10 ring-2 ring-accent-fill' : 'ring-1 ring-faint focus-visible:ring-accent-fill',
               )}
               style={{ left: `${stop.at * 100}%`, background: overChecker(stop.color) }}
               onPointerDown={event => handleStopPointerDown(event, index)}
               onPointerMove={event => handleStopPointerMove(event, index)}
               onPointerUp={event => handleStopPointerUp(event, index)}
               onPointerCancel={event => handleStopPointerUp(event, index)}
               onKeyDown={event => handleStopKeyDown(event, index)}
               onFocus={() => onSelect(index)}
            />
         ))}
      </div>
   )
}
