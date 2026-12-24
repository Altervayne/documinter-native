/*
 * The line being written: a plain text input over its own colors. The input holds the text, the colors only follow it,
 * so what is typed shows at once whatever the draft takes to follow.
 */

// -- React Imports --
import { useId, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { LINE_GRID, indentOf } from './lineLayout'
import { Guides, LineNote } from './LineParts'
import { PaintedLine } from './PaintedLine'
import { SuggestionList } from './SuggestionList'
import { suggestionId } from './writtenWords'

// -- Type Imports --
import type { JsonValue } from '../../../lib/typst/model/jsonText'
import type { OpenLine, WrittenLineActions } from './useWrittenLine'

interface ActiveLineProps {
   line:    OpenLine
   actions: WrittenLineActions
   depth:   number
   /** The field's path, or that it is a new one. */
   name:    string
   value:   JsonValue | undefined
   /** What stands before the text: uses, change bar, fold. */
   gutter:  ReactNode
   /** The value as it prints. */
   printed: ReactNode
   /** The note of the field, shown while the line itself has none. */
   note:    ReactNode
}

export function ActiveLine({ line, actions, depth, name, value, gutter, printed, note }: ActiveLineProps) {
   const { t } = useLang()
   const listId = useId()
   const inputRef = useRef<HTMLInputElement>(null)
   const { text, caret, caretMoves, problem, choice } = line
   const { suggestions } = actions

   // Only when the caret is moved for the writer: typing leaves it where the browser put it.
   const wantedCaret = useRef(caret)
   useLayoutEffect(() => { wantedCaret.current = caret })
   useLayoutEffect(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(wantedCaret.current, wantedCaret.current)
   }, [caretMoves])

   function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
      if (event.altKey || event.nativeEvent.isComposing) return
      const isTaken = actions.press({ key: event.key, isCtrl: event.ctrlKey || event.metaKey, isShift: event.shiftKey, caret: event.currentTarget.selectionStart ?? 0 })
      if (isTaken) event.preventDefault()
   }

   return (
      <>
         <div data-line={line.id} data-active="" className={`${LINE_GRID} relative z-2 min-h-[29px] bg-hover shadow-[inset_2px_0_0_var(--color-accent-fill)]`}>
            {gutter}
            <span className="relative min-w-0 whitespace-pre" style={{ paddingLeft: indentOf(depth) }}>
               <Guides depth={depth} />
               {/* As long as its text, over the value of the line when the text is longer than its column. */}
               <span className="relative z-1 inline-block bg-hover align-top">
                  {text === '' ? <span className="text-muted">{t.schemaLineHint}</span> : <PaintedLine text={text} />}
                  <input
                     ref={inputRef}
                     type="text"
                     role="combobox"
                     aria-label={name}
                     aria-expanded={suggestions !== null}
                     aria-controls={suggestions === null ? undefined : listId}
                     aria-activedescendant={suggestions === null || choice < 0 ? undefined : suggestionId(listId, choice)}
                     aria-autocomplete="list"
                     aria-invalid={problem !== null}
                     spellCheck={false}
                     autoComplete="off"
                     value={text}
                     onChange={event => actions.type(event.target.value, event.target.selectionStart ?? event.target.value.length)}
                     onSelect={event => actions.moveCaret(event.currentTarget.selectionStart ?? 0)}
                     onClick={event => actions.openList(event.currentTarget.selectionStart ?? 0, false)}
                     onKeyDown={handleKeyDown}
                     className="absolute top-0 left-0 h-[29px] border-0 bg-transparent p-0 text-transparent caret-text outline-none selection:bg-selected"
                     style={{ width: `max(100% + 2ch, 40ch)` }}
                  />
                  {suggestions !== null && <SuggestionList id={listId} suggestions={suggestions} choice={choice} value={value} onTake={actions.take} />}
               </span>
            </span>
            {printed}
         </div>
         {problem === null ? note : <LineNote depth={depth} text={problem} />}
      </>
   )
}
