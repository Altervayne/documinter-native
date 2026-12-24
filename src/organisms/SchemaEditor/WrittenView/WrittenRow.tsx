/*
 * A field as a line of text, with how many places print it, what changed since the saved version and what the sample
 * shown gives it. Pressing it opens the line at the pointer; pressing its type or its format opens their list too.
 */

// -- React Imports --
import { useEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted } from '../../../lib/errors'
import { formatsForField } from '../../../lib/typst/model/pressFields'
import { fieldCount } from '../../../lib/typst/press/dataPanelRows'
import { LINE_GRID, indentOf } from './lineLayout'
import { Guides } from './LineParts'
import { PaintedLine } from './PaintedLine'
import { rowText } from './writtenItems'

// -- Type Imports --
import type { WrittenItem } from './writtenItems'

interface WrittenRowProps {
   item:        Extract<WrittenItem, { kind: 'row' }>
   takesFocus:  boolean
   gutter:      ReactNode
   printed:     ReactNode
   onOpen:      (caret: number, isListOpen: boolean) => void
   onAddFormat: () => void
   onFold:      () => void
   onRemove:    () => void
}

/** The letter of a line under the pointer: every one is as wide as the next. */
function caretUnder(event: MouseEvent, code: HTMLElement | null, length: number): number {
   const box = code?.getBoundingClientRect()
   if (box === undefined || box.width === 0) return length
   return Math.max(0, Math.min(length, Math.round((event.clientX - box.left) / (box.width / length))))
}

export function WrittenRow({ item: { id, row, isGroup, isFolded }, takesFocus, gutter, printed, onOpen, onAddFormat, onFold, onRemove }: WrittenRowProps) {
   const { t } = useLang()
   const rowRef = useRef<HTMLDivElement>(null)
   const codeRef = useRef<HTMLSpanElement>(null)
   const { field, depth, path } = row
   const text = rowText(row)
   const canAddFormat = field.format === undefined && field.digits === undefined && formatsForField(field).length > 0 && !text.split('#')[0].includes(',')

   useEffect(() => { if (takesFocus) rowRef.current?.focus() }, [takesFocus])

   function handleClick(event: MouseEvent<HTMLDivElement>): void {
      const isChoice = event.target instanceof Element && event.target.closest('[data-choice]') !== null
      onOpen(caretUnder(event, codeRef.current, text.length), isChoice)
   }

   function focusNeighbour(direction: 1 | -1): void {
      const lines = [...rowRef.current?.closest('[data-written-lines]')?.querySelectorAll<HTMLElement>('[data-line]') ?? []]
      lines[lines.indexOf(rowRef.current!) + direction]?.focus()
   }

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Enter' || event.key === 'F2' || event.key === ' ') onOpen(text.length, false)
      else if (event.key === 'ArrowDown') focusNeighbour(1)
      else if (event.key === 'ArrowUp') focusNeighbour(-1)
      else if (event.key === 'Delete') onRemove()
      else if (isGroup && event.key === (isFolded ? 'ArrowRight' : 'ArrowLeft')) onFold()
      else return
      event.preventDefault()
   }

   return (
      <div
         ref={rowRef}
         data-line={id}
         role="button"
         tabIndex={0}
         aria-label={path}
         onClick={handleClick}
         onKeyDown={handleKeyDown}
         className={`${LINE_GRID} group/line relative min-h-[29px] cursor-text hover:bg-hover/55 focus-visible:-outline-offset-2`}
      >
         {gutter}
         <span className="relative min-w-0 whitespace-pre" style={{ paddingLeft: indentOf(depth) }}>
            <Guides depth={depth} />
            <span className="inline-block max-w-full overflow-hidden align-top">
               <span ref={codeRef}><PaintedLine text={text} isChoice /></span>
               {isFolded && <Badge text={fillCounted(fieldCount(field.fields ?? []), t.schemaFieldCountOne, t.schemaFieldCount)} />}
               {field.label !== undefined && field.label !== '' && <Badge text={field.label} title={t.schemaSettingLabel} />}
            </span>
            {canAddFormat && (
               <button
                  type="button"
                  tabIndex={-1}
                  onClick={event => { event.stopPropagation(); onAddFormat() }}
                  className="absolute top-0 cursor-pointer text-muted underline-offset-4 opacity-0 group-hover/line:opacity-100 group-focus-within/line:opacity-100 hover:underline"
                  style={{ left: indentOf(depth), marginLeft: `${/^\S+\s+\S+/.exec(text)?.[0].length ?? text.length}ch` }}
               >
                  , format
               </button>
            )}
         </span>
         {printed}
      </div>
   )
}

function Badge({ text, title }: { text: string; title?: string }) {
   return <span title={title} className="ml-2.5 rounded bg-control px-1.5 py-px align-middle font-sans text-[11px] leading-4 text-muted">{text}</span>
}
