/*
 * The paper picker as cards: every paper of the catalog and Custom on one screen, in groups, each drawn at one scale
 * in the shape a click on it gives the page. The grid is one Tab stop landing on the chosen card. Arrows move a
 * ring apart from the choice and never pick (a pick can turn the silhouettes under the ring); Enter or Space picks,
 * a letter jumps (paperGridNavigation.ts). With `onCustomSide`, Custom's Width and Height open under the grid while
 * it is chosen, the Width field focused when Custom is picked.
 */

// -- React Imports --
import { Fragment, useEffect, useId, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthUnit } from '../../contexts/LengthUnitContext'

// -- Lib Imports --
import { unitName } from '../../lib/lengthUnits'
import { isCustomPaper, PAPER_GROUP_LABELS, paperChoiceIdOf, paperChoiceName } from '../../lib/typst/paperCatalog'
import { movePaperFocus, PAPER_GRID_COLUMNS, PAPER_GRID_ROWS, rowCards, typeAheadPaper } from '../../lib/typst/paperGridNavigation'

// -- Component Imports --
import { PaperCard } from './PaperCard'
import { PaperCustomSize } from './PaperCustomSize'

// -- Type Imports --
import type { PageShape, PaperChoiceId, PaperDimensions } from '../../lib/typst/paperCatalog'
import type { PaperGridFocus, PaperGridKey } from '../../lib/typst/paperGridNavigation'

// -- Style Imports --
import './paperCards.css'

// #########
// # TYPES #
// #########

interface PaperCardGridProps {
   /** The page as it is chosen. */
   page:          PageShape
   onPick:        (id: PaperChoiceId) => void
   ariaLabel:     string
   /** Sets a side of the custom paper; given, Custom's fields open under the grid while it is chosen. */
   onCustomSide?: (side: keyof PaperDimensions, millimetres: number) => void
   /** Given, Escape is taken here (a popover closing) instead of reaching the dialog around the grid. */
   onEscape?:     () => void
   /** Puts the focus on the chosen card when the grid mounts. */
   autoFocus?:    boolean
   /** The card of a template's own paper, which wears the template mark whatever is chosen. */
   templateMark?: { id: PaperChoiceId; hint: string }
}

// #############
// # CONSTANTS #
// #############

// Keystrokes closer together than this extend one type-ahead query instead of starting a new one.
const TYPE_AHEAD_RESET_MS = 500

const MOVE_KEYS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

// #############
// # COMPONENT #
// #############

export function PaperCardGrid({ page, onPick, ariaLabel, onCustomSide, onEscape, autoFocus, templateMark }: PaperCardGridProps) {
   const { t } = useLang()
   const { unit } = useLengthUnit()
   const [focus, setFocus] = useState<PaperGridFocus | null>(null)
   const gridRef = useRef<HTMLDivElement>(null)
   const cardRefs = useRef(new Map<PaperChoiceId, HTMLDivElement>())
   const typeAheadRef = useRef({ text: '', at: Number.NEGATIVE_INFINITY })
   const focusCustomRef = useRef(false)
   const widthId = useId()

   const chosenId = paperChoiceIdOf(page.paper)
   const tabStopId = focus?.id ?? chosenId
   const showsCustomSize = onCustomSide !== undefined && isCustomPaper(page.paper)

   useEffect(() => {
      if (autoFocus) gridRef.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]')?.focus()
   }, [autoFocus])

   function focusCustomWidth(): void {
      const input = document.getElementById(widthId)
      if (input instanceof HTMLInputElement) {
         input.focus()
         input.select()
      }
   }

   // Custom just picked: its Width field takes the focus once it shows, already filled from the page chosen before.
   useEffect(() => {
      if (!showsCustomSize || !focusCustomRef.current) return
      focusCustomRef.current = false
      focusCustomWidth()
   })

   function moveTo(next: PaperGridFocus): void {
      setFocus(next)
      cardRefs.current.get(next.id)?.focus()
   }

   function pick(id: PaperChoiceId): void {
      setFocus({ id })
      if (id === 'custom' && onCustomSide !== undefined) {
         if (showsCustomSize) focusCustomWidth()
         else focusCustomRef.current = true
      }
      onPick(id)
   }

   function typeAhead(character: string, current: PaperChoiceId, at: number): void {
      const text = at - typeAheadRef.current.at > TYPE_AHEAD_RESET_MS ? character : typeAheadRef.current.text + character
      typeAheadRef.current = { text, at }
      const found = typeAheadPaper(text, current, id => paperChoiceName(id, t))
      if (found !== null) moveTo({ id: found })
   }

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const current = focus ?? { id: chosenId }
      const isTyping = typeAheadRef.current.text !== '' && event.timeStamp - typeAheadRef.current.at <= TYPE_AHEAD_RESET_MS
      // Space picks, unless it continues a type-ahead query such as "us l".
      if (event.key.length === 1 && (event.key !== ' ' || isTyping)) {
         event.preventDefault()
         typeAhead(event.key, current.id, event.timeStamp)
         return
      }
      if (MOVE_KEYS.has(event.key)) {
         event.preventDefault()
         typeAheadRef.current = { text: '', at: Number.NEGATIVE_INFINITY }
         moveTo(movePaperFocus(current, event.key as PaperGridKey))
      } else if (event.key === 'Enter' || event.key === ' ') {
         event.preventDefault()
         typeAheadRef.current = { text: '', at: Number.NEGATIVE_INFINITY }
         pick(current.id)
      } else if (event.key === 'Escape' && onEscape !== undefined) {
         // Stopped here so the dialog or template mode around the popover stays open.
         event.preventDefault()
         event.stopPropagation()
         onEscape()
      }
   }

   // Leaving the grid drops the ring; coming back by Tab lands on the chosen card.
   function handleBlur(event: FocusEvent<HTMLDivElement>): void {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
      setFocus(null)
   }

   const card = (id: PaperChoiceId) => (
      <PaperCard
         key={id}
         id={id}
         page={page}
         isSelected={id === chosenId}
         isTabStop={id === tabStopId}
         cardRef={element => {
            if (element === null) cardRefs.current.delete(id)
            else cardRefs.current.set(id, element)
         }}
         onPick={pick}
         templateMarkHint={templateMark?.id === id ? templateMark.hint : undefined}
      />
   )

   return (
      <div className="flex flex-col gap-2.5">
         <span className="paper-sizes-in">{t.typstPaperSizesIn.replace('{unit}', () => unitName(unit, t).toLowerCase())}</span>
         <div ref={gridRef} role="listbox" aria-label={ariaLabel} className="paper-grid" onKeyDown={handleKeyDown} onBlur={handleBlur}>
            {PAPER_GRID_ROWS.map((row, rowIndex) => {
               if (row.kind === 'custom') {
                  return (
                     <Fragment key="custom">
                        <div className="paper-grid-separator" role="presentation" />
                        {card('custom')}
                     </Fragment>
                  )
               }
               const empty = PAPER_GRID_COLUMNS - rowCards(row).length
               const filler = (key: string) => empty > 0 && <div key={key} role="presentation" style={{ gridColumn: `span ${empty}` }} />
               return (
                  <Fragment key={rowIndex}>
                     {row.groups.map(group => (
                        <div key={group.group} className="paper-group-header" role="presentation" style={{ gridColumn: `span ${group.papers.length}` }}>
                           {t[PAPER_GROUP_LABELS[group.group]]}
                        </div>
                     ))}
                     {filler('header-filler')}
                     {rowCards(row).map(card)}
                     {filler('card-filler')}
                  </Fragment>
               )
            })}
         </div>
         {onCustomSide !== undefined && isCustomPaper(page.paper) && (
            <PaperCustomSize size={page.paper} onChange={onCustomSide} widthId={widthId} />
         )}
      </div>
   )
}
