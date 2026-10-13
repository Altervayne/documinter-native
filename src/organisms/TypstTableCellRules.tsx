/*
 * The rules of a table's body cells, in the table window: while the caret is in a cell, a small handle at the
 * cell's corner opens its menu ("This cell", and "This field" when a chip is selected in it: Show when, Hide
 * when, Style rule), and a right-click on a cell opens the same menu. The cell holding the caret is also the
 * column the Block panel's column alignment sets. A row or a column coming or going lets the cell go (its indexes
 * may name another cell), until the caret enters one again. Chrome of the window, never printed.
 */

// -- React Imports --
import { useRef, useState } from 'react'
import type { FocusEvent, MouseEvent, ReactNode } from 'react'

// -- Icon Imports --
import { Paintbrush } from 'lucide-react'

// -- Context / Hook Imports --
import { useFieldChips } from '../contexts/FieldChipContext'
import { useLang } from '../contexts/LangContext'
import { useRuleBuilder } from '../contexts/ruleBuilder'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useRuleActions } from '../hooks/useRuleActions'

// -- Lib Imports --
import { clsx } from '../lib/clsx'
import { tableShapeKey } from '../lib/typst/model/tableShape'
import { richSelectionIn, selectChipElement } from '../lib/typst/rules/textSelection'
import { ruleMenuEntries } from '../lib/typst/rules/ruleMenuEntries'

// -- Component Imports --
import { ContextMenu } from '../molecules/ContextMenu'

// -- Type Imports --
import type { ContextMenuEntry } from '../molecules/ContextMenu'
import type { NodeId } from '../lib/typst/model/types'

// #########
// # TYPES #
// #########

interface CellPlace {
   cell:   HTMLTableCellElement
   row:    number
   column: number
   /** The handle's place in the wrapper, at the cell's top-right corner. */
   top:    number
   left:   number
   /** The table's shape when the caret entered the cell. */
   shape:  string | null
}

// #############
// # CONSTANTS #
// #############

const HANDLE_SIZE = 16
const HANDLE_INSET = 3

// ###########
// # HELPERS #
// ###########

/** The body cell an element sits in, its row and column (the gutter cell not counted), or null. */
function cellOf(wrapper: HTMLElement, element: Element | null): { cell: HTMLTableCellElement; row: number; column: number } | null {
   const cell = element?.closest('td')
   if (cell === null || cell === undefined || !wrapper.contains(cell) || cell.classList.contains('table-row-gutter')) return null
   const row = cell.parentElement
   const body = row?.parentElement
   if (row === null || body === null || body === undefined || body.tagName !== 'TBODY') return null
   const cells = Array.from(row.children).filter(candidate => !candidate.classList.contains('table-row-gutter'))
   return { cell, row: Array.from(body.children).indexOf(row), column: cells.indexOf(cell) }
}

// #############
// # COMPONENT #
// #############

export function TypstTableCellRules({ tableId, children }: { tableId: NodeId; children: ReactNode }) {
   const { t } = useLang()
   const chips = useFieldChips()
   const builder = useRuleBuilder()
   const { document } = useTypstEditing()
   const actions = useRuleActions()
   const wrapperRef = useRef<HTMLDivElement>(null)
   const [caretCell, setCaretCell] = useState<CellPlace | null>(null)
   const shape = tableShapeKey(document, tableId)
   const focused = caretCell !== null && caretCell.shape === shape ? caretCell : null
   const [openMenu, setMenu] = useState<{ x: number; y: number; entries: ContextMenuEntry[]; shape: string | null } | null>(null)
   const menu = openMenu !== null && openMenu.shape === shape ? openMenu : null
   const hasFields = chips?.hasFields === true

   function placeOf(element: Element | null): CellPlace | null {
      const wrapper = wrapperRef.current
      const found = wrapper === null ? null : cellOf(wrapper, element)
      if (wrapper === null || found === null) return null
      const cellRect = found.cell.getBoundingClientRect()
      const wrapperRect = wrapper.getBoundingClientRect()
      return {
         cell:   found.cell,
         row:    found.row,
         column: found.column,
         top:    cellRect.top - wrapperRect.top + HANDLE_INSET,
         left:   cellRect.right - wrapperRect.left - HANDLE_SIZE - HANDLE_INSET,
         shape,
      }
   }

   function menuEntries(place: CellPlace, anchorRect: DOMRect): ContextMenuEntry[] {
      const cellSubject = { kind: 'target', target: { kind: 'cell', nodeId: tableId, row: place.row, column: place.column } } as const
      const entries = ruleMenuEntries(t, cellSubject, anchorRect, actions, t.typstRulesThisCell)
      const selected = richSelectionIn(place.cell)
      if (selected?.kind === 'chip') {
         const chipSubject = { kind: 'target', target: { kind: 'chip', nodeId: tableId, field: { kind: 'tableCell', row: place.row, column: place.column }, offset: selected.offset } } as const
         entries.push({ type: 'separator' }, ...ruleMenuEntries(t, chipSubject, anchorRect, actions, t.typstRulesThisField.replace('{path}', () => selected.path)))
      }
      return entries
   }

   function handleFocus(event: FocusEvent<HTMLDivElement>): void {
      const place = placeOf(event.target)
      if (place === null) return
      setCaretCell(place)
      builder.setFocusedCell({ tableId, row: place.row, column: place.column, shape })
   }

   function handleBlur(event: FocusEvent<HTMLDivElement>): void {
      const next = event.relatedTarget as Node | null
      if (next === null || !wrapperRef.current?.contains(next)) setCaretCell(null)
   }

   function handleContextMenu(event: MouseEvent<HTMLDivElement>): void {
      if (!hasFields) return
      const place = placeOf(event.target as Element)
      if (place === null) return
      const chip = (event.target as Element).closest<HTMLElement>('[data-field]')
      if (chip !== null && place.cell.contains(chip)) selectChipElement(chip)
      event.preventDefault()
      setMenu({ x: event.clientX, y: event.clientY, entries: menuEntries(place, new DOMRect(event.clientX, event.clientY, 0, 0)), shape })
   }

   return (
      <div ref={wrapperRef} className="relative" onFocusCapture={handleFocus} onBlurCapture={handleBlur} onContextMenu={handleContextMenu}>
         {children}
         {hasFields && focused !== null && (
            <button
               type="button"
               title={t.typstRulesCellHandle}
               aria-label={t.typstRulesCellHandle}
               className={clsx('cell-rule-handle', menu !== null && 'is-open')}
               style={{ top: focused.top, left: focused.left }}
               // Keeps the caret, and the chip it may have selected, in the cell.
               onMouseDown={event => event.preventDefault()}
               onClick={event => {
                  const rect = event.currentTarget.getBoundingClientRect()
                  setMenu({ x: rect.right + 4, y: rect.top, entries: menuEntries(focused, rect), shape })
               }}
            >
               <Paintbrush size={10} />
            </button>
         )}
         {menu !== null && <ContextMenu position={{ x: menu.x, y: menu.y }} entries={menu.entries} onClose={() => setMenu(null)} />}
      </div>
   )
}
