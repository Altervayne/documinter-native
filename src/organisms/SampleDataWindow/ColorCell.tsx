// -- React Imports --
import { useRef, useState } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Lib Imports --
import { hexColorOf, isHexColor } from '../../lib/typst/model/dataValues'
import { readRecentColors, pushRecentColor } from '../../lib/recentColors'
import { pickerHexOf, writtenColor } from '../../lib/typst/press/sampleColors'
import { stepsKey } from '../../lib/typst/press/sampleValues'

// -- Component Imports --
import { ColorSwatchPopover } from '../../molecules/ColorSwatchField'
import { CHECKER, cellKey } from './cellTools'

// -- Type Imports --
import type { JsonStep, JsonValue } from '../../lib/typst/model/jsonText'
import type { CellTools } from './cellTools'

interface ColorCellProps {
   id:        string
   fieldKey:  string
   value:     JsonValue | undefined
   steps:     JsonStep[]
   /** The validation flags this value. */
   isProblem: boolean
   tools:     CellTools
   /** `gesture` groups the writes of one pick into one undo step. */
   onWrite:   (steps: readonly JsonStep[], valueText: string, gesture?: string) => void
   compact?:  boolean
}

const INPUT_CLASS = 'min-w-0 rounded-md border bg-control px-[7px] py-[3px] font-mono text-[11.5px] text-text outline-none'

/** A Color value: a swatch that opens the app's color picker (opacity on, this sample's colors, the recent ones) and
 *  its hex in an input, which commits on blur or Enter and is ringed red when it is not a hex color. A pick writes
 *  as the picker moves; each committed pick (a click, a release, a typed hex) is one undo step. */
export function ColorCell({ id, fieldKey, value, steps, isProblem, tools, onWrite, compact }: ColorCellProps) {
   const { t } = useLang()
   const key = cellKey('color', stepsKey(steps))
   const isOpen = tools.openCell === key
   const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
   const [draft, setDraft] = useState<string | null>(null)
   const [recent, setRecent] = useState<string[]>(() => readRecentColors().color)
   // Writes of one pick share a gesture; a committed pick starts the next.
   const gesture = useRef(0)

   // Where the swatch is the moment the picker opens (a Pick an image elsewhere scrolls the cell into view first).
   const anchorRect = isOpen && trigger !== null ? trigger.getBoundingClientRect() : null

   const committed = typeof value === 'string' ? value : ''
   const shown = draft ?? committed
   const swatch = hexColorOf(shown)
   const isRinged = draft === null ? isProblem : !isHexColor(draft)

   function commitText(): void {
      if (draft !== null && (draft !== committed || typeof value !== 'string')) onWrite(steps, JSON.stringify(draft))
      setDraft(null)
   }

   return (
      <div className="flex items-center gap-1">
         <button
            ref={setTrigger}
            type="button"
            data-color-swatch-trigger
            data-color-cell={fieldKey}
            title={t.typstTypeColor}
            aria-label={`${fieldKey}: ${t.typstTypeColor}`}
            onClick={() => tools.onOpenCell(isOpen ? null : key)}
            className={`size-[22px] shrink-0 cursor-pointer rounded-[5px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)] ${isOpen ? 'outline outline-2 outline-accent-fill' : ''}`}
            style={{ background: swatch === null ? CHECKER : `linear-gradient(${swatch}, ${swatch}), ${CHECKER}` }}
         />
         <input
            id={id}
            type="text"
            spellCheck={false}
            autoComplete="off"
            aria-label={fieldKey}
            value={shown}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
            onBlur={commitText}
            className={`${INPUT_CLASS} ${compact ? 'w-[92px]' : 'w-[120px]'} ${isRinged ? 'border-red' : 'border-border focus:border-accent-fill/60'}`}
         />
         {isOpen && anchorRect !== null && (
            <ColorSwatchPopover
               anchorRect={anchorRect}
               value={pickerHexOf(value)}
               title={fieldKey}
               onPick={hex => onWrite(steps, JSON.stringify(writtenColor(hex)), `color:${stepsKey(steps)}:${gesture.current}`)}
               onClose={() => tools.onOpenCell(null)}
               picker={{
                  alpha:         true,
                  swatches:      tools.swatches,
                  swatchesLabel: t.typstInThisSample,
                  recentColors:  recent,
                  recentLabel:   t.recentColors,
                  onCommitted:   hex => {
                     gesture.current += 1
                     setRecent(pushRecentColor('color', writtenColor(hex)).color)
                  },
                  footer:        t.typstColorFormsHint,
               }}
            />
         )}
      </div>
   )
}
