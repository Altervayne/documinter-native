/*
 * A text value in a Sample data table. Idle, it shows up to three lines, then an ellipsis; focused, it becomes a
 * textarea that holds all of its text and grows with it, so the row grows too. Leaving the cell commits: Enter
 * moves to the cell below, Tab to the next one. Esc puts the committed text back and Shift+Enter breaks the line.
 */

// -- React Imports --
import { useLayoutEffect, useRef, useState } from 'react'

// -- Lib Imports --
import { rawValueText } from '../../lib/typst/press/sampleValues'

// -- Type Imports --
import type { JsonValue } from '../../lib/typst/model/jsonText'

interface WrappedTextCellProps {
   id:        string
   value:     JsonValue | undefined
   isProblem: boolean
   ariaLabel: string
   onCommit:  (text: string) => void
   /** Enter: moves the focus on (the cell below); the cell commits as it loses the focus, and blurs when nothing took it. */
   onEnter?:  () => void
}

/** The character offset under a point of the idle text, or null when the point is not on it. */
function caretOffsetAt(x: number, y: number, text: Element): number | null {
   const position = document.caretPositionFromPoint?.(x, y)
   if (position !== null && position !== undefined) return text.contains(position.offsetNode) ? position.offset : null
   const range = document.caretRangeFromPoint?.(x, y)
   return range !== null && range !== undefined && text.contains(range.startContainer) ? range.startOffset : null
}

export function WrappedTextCell({ id, value, isProblem, ariaLabel, onCommit, onEnter }: WrappedTextCellProps) {
   const [isEditing, setIsEditing] = useState(false)
   const [draft, setDraft] = useState<string | null>(null)
   const area = useRef<HTMLTextAreaElement>(null)
   // Where a click on the idle text put the caret, for the textarea that replaces it.
   const caret = useRef<number | null>(null)
   const isReverting = useRef(false)
   const committed = typeof value === 'string' ? value : rawValueText(value) ?? ''
   const text = draft ?? committed

   useLayoutEffect(() => {
      const element = area.current
      if (!isEditing || element === null) return
      const at = Math.min(caret.current ?? element.value.length, element.value.length)
      caret.current = null
      element.focus({ preventScroll: true })
      element.setSelectionRange(at, at)
   }, [isEditing])

   useLayoutEffect(() => {
      const element = area.current
      if (!isEditing || element === null) return
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
   }, [isEditing, text])

   function leave(): void {
      if (!isReverting.current && draft !== null && (draft !== committed || typeof value !== 'string')) onCommit(draft)
      isReverting.current = false
      setDraft(null)
      setIsEditing(false)
   }

   return (
      <div className={`sample-grid-text ${isEditing ? 'is-editing' : ''} ${isProblem ? 'is-problem' : ''}`}>
         {isEditing ? (
            <textarea
               ref={area}
               id={id}
               rows={1}
               spellCheck={false}
               autoComplete="off"
               aria-label={ariaLabel}
               value={text}
               onChange={event => setDraft(event.target.value)}
               onKeyDown={event => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Escape') {
                     // The window closes on Esc; here it only puts the text back.
                     event.preventDefault()
                     event.stopPropagation()
                     isReverting.current = true
                     event.currentTarget.blur()
                  } else if (event.key === 'Enter' && !event.shiftKey) {
                     event.preventDefault()
                     onEnter?.()
                     if (document.activeElement === event.currentTarget) event.currentTarget.blur()
                  }
               }}
               onBlur={leave}
            />
         ) : (
            <div
               id={id}
               tabIndex={0}
               role="textbox"
               aria-multiline="true"
               aria-label={ariaLabel}
               data-sample-text=""
               className="sample-grid-text-view"
               onMouseDown={event => {
                  const clamp = event.currentTarget.firstElementChild
                  caret.current = clamp === null ? null : caretOffsetAt(event.clientX, event.clientY, clamp)
               }}
               onFocus={() => setIsEditing(true)}
            >
               <div className="sample-grid-text-clamp">{committed}</div>
            </div>
         )}
      </div>
   )
}
