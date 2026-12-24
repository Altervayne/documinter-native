/*
 * What one sample answers for one field: plain text, which a press turns into the input of the field's type where the
 * value is its own. Only the cell being edited holds an input.
 */

// -- React Imports --
import { useEffect, useRef } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { PAPER_FONT } from '../WrittenView/lineLayout'
import { cellNote, cellText } from './caseWords'

// -- Component Imports --
import { ValueInput } from '../../SampleDataWindow/SampleValueInput'

// -- Type Imports --
import type { ValueInputProps } from '../../SampleDataWindow/SampleValueInput'
import type { CaseCell } from '../../../lib/typst/schemas/caseTable'

const CELL_CLASS = 'block min-h-[27px] w-full overflow-hidden px-2.5 py-[3px] text-left text-[14.5px] leading-5'

interface CaseCellViewProps {
   cell:       CaseCell
   isColor:    boolean
   /** What the input takes; null for a value no cell can change. */
   input:      ValueInputProps | null
   isEditing:  boolean
   /** The cell takes the focus back from its closed input. */
   takesFocus: boolean
   label:      string
   onOpen:     () => void
   /** `focusBack` returns the focus to the cell, for a cell left by a key. */
   onClose:    (focusBack: boolean) => void
}

export function CaseCellView({ cell, isColor, input, isEditing, takesFocus, label, onOpen, onClose }: CaseCellViewProps) {
   const { t } = useLang()
   const buttonRef = useRef<HTMLButtonElement>(null)
   useEffect(() => { if (takesFocus) buttonRef.current?.focus() }, [takesFocus])

   if (isEditing && input !== null) return <CellEditor input={input} onClose={onClose} />
   const content = <CellContent cell={cell} isColor={isColor} />
   const title = cellText(cell, t)
   if (input === null) return <span title={title} className={CELL_CLASS}>{content}</span>
   return (
      <button ref={buttonRef} type="button" aria-label={`${label}: ${title}`} title={title} onClick={onOpen} className={`${CELL_CLASS} cursor-pointer hover:bg-hover focus-visible:-outline-offset-2`}>
         {content}
      </button>
   )
}

function CellContent({ cell, isColor }: { cell: CaseCell; isColor: boolean }) {
   const { t } = useLang()
   const text = cellText(cell, t)
   const note = cellNote(cell, t)
   switch (cell.kind) {
      case 'none':   return null
      case 'empty':  return <span className="font-sans text-xs text-yellow italic">{text}</span>
      case 'wrong':  return <span className="line-clamp-2 text-yellow underline decoration-wavy decoration-1 underline-offset-[3px]" style={PAPER_FONT}>{text}</span>
      case 'items':
      case 'within': return <span className={clsx('font-sans text-[12.5px]', cell.kind === 'items' && (cell.count === 0 || cell.count >= 100) ? 'font-bold text-text' : 'text-muted')}>{text}</span>
      case 'value':  return (
         <>
            <span className="line-clamp-2 break-words text-text" style={PAPER_FONT}>
               {isColor && <i className="mr-1.5 inline-block h-3 w-3 rounded-[3px] border border-border align-[-1px]" style={{ background: cell.text }} />}
               {text}
            </span>
            {note !== null && <span className="block font-sans text-[11px] leading-[14px] text-muted">{note}</span>}
         </>
      )
   }
}

/** The input of the cell's type. It closes when the focus leaves it, on Enter, and on Escape, which keeps the value
 *  the sample had. */
function CellEditor({ input, onClose }: { input: ValueInputProps; onClose: (focusBack: boolean) => void }) {
   const wrapperRef = useRef<HTMLDivElement>(null)
   const isPickerOpen = input.tools.openCell !== null
   useEffect(() => {
      const first = wrapperRef.current?.querySelector('input') ?? wrapperRef.current?.querySelector('button')
      first?.focus()
      if (first instanceof HTMLInputElement) first.select()
   }, [])

   function handleBlur(event: FocusEvent<HTMLDivElement>): void {
      // A picker is drawn outside the cell and closes it by itself.
      if (isPickerOpen || event.currentTarget.contains(event.relatedTarget)) return
      onClose(false)
   }

   function handleKeyDownCapture(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.key !== 'Escape' || isPickerOpen) return
      event.preventDefault()
      event.stopPropagation()
      onClose(true)
   }

   return (
      <div
         ref={wrapperRef}
         data-case-editor=""
         onBlur={handleBlur}
         onKeyDownCapture={handleKeyDownCapture}
         onKeyDown={event => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) onClose(true) }}
         className="flex min-h-[27px] items-center px-[5px] py-[2px]"
      >
         <ValueInput {...input} />
      </div>
   )
}
