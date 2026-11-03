/*
 * A slider with a percent field beside it. A drag moves the slider alone and commits once, on release; a typed value
 * commits on Enter or blur, so the page compiles once per edit rather than once per step of the drag.
 */

// -- React Imports --
import { useState } from 'react'

// -- Component Imports --
import { NumberField } from '../../atoms/NumberField'
import { Slider } from '../../atoms/Slider'

interface PercentSliderProps {
   /** The committed value, a whole percent. */
   value:       number
   min:         number
   max:         number
   ariaLabel:   string
   invalidHint: string
   onCommit:    (percent: number) => void
}

export function PercentSlider({ value, min, max, ariaLabel, invalidHint, onCommit }: PercentSliderProps) {
   const [draft, setDraft] = useState<number | null>(null)
   const shown = draft ?? value
   return (
      <div className="flex items-center gap-2">
         <Slider
            value={shown}
            min={min}
            max={max}
            ariaLabel={ariaLabel}
            onChange={setDraft}
            onCommit={percent => {
               setDraft(null)
               onCommit(percent)
            }}
            className="min-w-0 flex-1"
         />
         <NumberField
            value={shown}
            unit="%"
            min={min}
            max={max}
            integer
            ariaLabel={ariaLabel}
            invalidHint={invalidHint}
            onCommit={percent => { if (percent !== null) onCommit(percent) }}
            className="w-[84px] shrink-0"
         />
      </div>
   )
}
