// -- Utils Imports --
import { ZOOM } from './mapStage'

// -- Type Imports --
import type { MapPoint } from '../../lib/typst/schemas/mapLayout'
import type { MapStage } from './mapStage'

const PAN_STEP = 60

/** The way each arrow key goes. */
export const ARROWS: Partial<Record<string, MapPoint>> = {
   ArrowLeft:  { x: -1, y: 0 },
   ArrowRight: { x: 1, y: 0 },
   ArrowUp:    { x: 0, y: -1 },
   ArrowDown:  { x: 0, y: 1 },
}

/** The keys that move the view: + and - zoom, 0 is 100%, 1 shows it all, the arrows pan and Space makes any drag pan. */
export function stageKey(stage: MapStage, event: KeyboardEvent): void {
   if (event.ctrlKey || event.metaKey || event.altKey) return
   const arrow = ARROWS[event.key]
   // A French keyboard types its digits with Shift: the key itself counts there.
   const isDigit = (digit: string): boolean => event.key === digit || event.code === `Digit${digit}`
   if (event.code === 'Space') {
      if (!event.repeat) stage.canvas()?.setAttribute('data-space', 'held')
      // On a button it also presses, unless the view is dragged meanwhile.
      if ((event.target as Element).closest('button') !== null) return
   } else if (event.key === '+' || event.key === '=') stage.zoomTo(stage.scale() * ZOOM.button)
   else if (event.key === '-') stage.zoomTo(stage.scale() / ZOOM.button)
   else if (isDigit('0')) stage.zoomTo(1)
   else if (isDigit('1')) stage.fit()
   else if (arrow !== undefined) stage.panBy(-arrow.x * PAN_STEP, -arrow.y * PAN_STEP)
   else return
   event.preventDefault()
}
