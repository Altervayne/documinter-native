/*
 * The keys of the Map view. On a row: the arrows walk the fields, Alt and an arrow moves the field, F2 names it, Delete
 * removes it. On the head of a card: Enter picks it, the arrows move the cards picked by one, or ten with Shift.
 * What is left alone here is for the canvas: its zoom and its pan.
 */

// -- Utils Imports --
import { ARROWS } from '../../../molecules/SchemaMapStage/stageKeys'

// -- Type Imports --
import type { MapPoint } from '../../../lib/typst/schemas/mapLayout'
import type { MapEditing } from './useMapEditing'

const LARGE_NUDGE = 10

/** Prevents the event when the key did something. */
export function mapKey(editing: MapEditing, event: KeyboardEvent): void {
   const target = event.target as Element
   const row = target.closest<HTMLElement>('[data-map-row]')
   const rowId = row?.dataset.mapRow ?? null
   const headId = target.closest('[data-map-head]')?.closest<HTMLElement>('[data-map-card]')?.dataset.mapCard ?? null
   const arrow = ARROWS[event.key]
   let isTaken = true
   if (event.key === 'Escape') isTaken = editing.clearSelection()
   else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') editing.pickCards(editing.cardIds)
   else if (event.ctrlKey || event.metaKey) isTaken = false
   else if (event.key === 'F2' && rowId !== null) editing.openField(rowId, true)
   else if (event.key === 'F2' && headId !== null) editing.startRename(headId)
   else if (event.key === 'Delete' || event.key === 'Backspace') removeAt(editing, rowId)
   else if (event.key === 'Enter' && event.shiftKey && headId !== null) editing.pressCard(headId, true)
   else if (arrow !== undefined && rowId !== null) moveAmongRows(editing, rowId, arrow, event.altKey)
   else if (arrow !== undefined && !event.altKey) {
      const step = event.shiftKey ? LARGE_NUDGE : 1
      isTaken = editing.nudgeCards(headId, arrow.x * step, arrow.y * step)
   } else isTaken = false
   if (isTaken) event.preventDefault()
}

function removeAt(editing: MapEditing, rowId: string | null): void {
   const id = editing.openId ?? rowId
   if (id === null) editing.removePicked()
   else editing.removeField(id)
}

function moveAmongRows(editing: MapEditing, id: string, { y }: MapPoint, isMoving: boolean): void {
   const row = editing.rows.find(entry => entry.id === id)
   const next = editing.rows.find(entry => row !== undefined && entry.parentId === row.parentId && entry.index === row.index + y)
   if (row === undefined || next === undefined || y === 0) return
   // A place among the rows as they stand, the one that moves included.
   if (isMoving) editing.shiftField(id, y < 0 ? next.index : next.index + 1)
   else editing.focusRow(next.id)
}
