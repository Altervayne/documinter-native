/*
 * What the Map view shows as open, picked and being named, and the edits it makes. An edit made here first writes down
 * where every card stands, so the cards the writer looks at stay where they are. Each is one step of undo; a run of
 * nudges is one, made again from the draft before its first.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { fillShown } from '../../../lib/errors'
import { ROOT_CARD_ID } from '../../../lib/schemaRecord'
import { uniqueFieldKey } from '../../../lib/typst/model/pressFieldSeeding'
import { siblingsAt } from '../../../lib/typst/model/pressFields'
import { messageText, moveProblemMessage } from '../../../lib/typst/press/fieldMoveText'
import { parentIdOf } from '../../../lib/typst/schemas/mapGestures'
import { growCard, moveToNewCard, pinCards, placeCards, tidyCards } from '../../../lib/typst/schemas/mapPlaces'
import { addPlainRow, draftFieldsOf, draftRows, moveRow, patchRow, pathOfField, putBack, removeRow, renameRow, rowNameProblem } from '../../../lib/typst/schemas/schemaDraft'
import { nameProblemText, typedName } from '../fieldWords'

// -- Type Imports --
import type { EditOutcome, OpenSchema, SchemaSession, SessionEdit } from '../../../lib/schemaSession'
import type { FieldPropertiesPatch } from '../../../lib/typst/model/pressFieldRetype'
import type { MoveRefusal } from '../../../lib/typst/schemas/mapGestures'
import type { MapCard, MapPoint } from '../../../lib/typst/schemas/mapLayout'

/** Something to take the focus once it is on the page. */
export interface FocusRequest {
   target: 'row' | 'head' | 'name'
   id:     string
}

export interface MapNoticeText {
   text:    string
   /** A way on, beside it. */
   action?: { label: string; run: () => void }
}

/** Nudges this close together are one step of undo. */
const NUDGE_RUN_MS = 800

export type MapEditing = ReturnType<typeof useMapEditing>

export function useMapEditing(session: SchemaSession, open: OpenSchema, cards: readonly MapCard[], selectedId: string | null, onSelect: (id: string | null) => void) {
   const { t } = useLang()
   const { draft, record, replaced } = open
   const rows = draftRows(draft)
   const ids = new Set([ROOT_CARD_ID, ...rows.map(row => row.id)])
   const [opened, setOpened] = useState({ id: selectedId, replaced })
   const [carried, setCarried] = useState<string | null>(null)
   const [picks, setPicks] = useState<readonly string[]>([])
   const [topId, setTopId] = useState<string | null>(null)
   const [renaming, setRenaming] = useState<string | null>(null)
   const [notice, setNotice] = useState<MapNoticeText | null>(null)
   const [focus, setFocus] = useState<FocusRequest | null>(null)
   const nudges = useRef({ step: '', at: 0, x: 0, y: 0 })
   const [typeStep] = useState(() => `type:${crypto.randomUUID()}`)

   // An undo closes the field and keeps the cards picked that are still there.
   const openId = opened.id !== null && opened.replaced === replaced && ids.has(opened.id) ? opened.id : null
   const picked = picks.filter(id => cards.some(card => card.id === id))
   const renamingId = renaming !== null && ids.has(renaming) ? renaming : null
   const carriedId = carried !== null && ids.has(carried) && carried !== openId ? carried : null
   const singlePick = picked.length === 1 && picked[0] !== ROOT_CARD_ID ? picked[0] : null
   const shownId = openId ?? singlePick ?? carriedId
   useEffect(() => { onSelect(shownId) }, [shownId, onSelect])

   const parentCardOf = (fieldId: string): string => rows.find(row => row.id === fieldId)?.parentId ?? ROOT_CARD_ID
   const cardIds = cards.map(card => card.id)

   function setOpenId(id: string | null): void {
      setOpened({ id, replaced: session.getOpen()?.replaced ?? replaced })
   }
   function edit(change: SessionEdit, step?: string): EditOutcome {
      return session.edit(current => {
         const pinned = pinCards(current, session.getOpen()?.record ?? record)
         const changed = change(pinned)
         return changed === pinned ? current : changed
      }, step)
   }

   // =============
   // = SELECTION =
   // =============

   function openField(id: string, isNaming = false): void {
      setCarried(null)
      setPicks([])
      setRenaming(null)
      setTopId(parentCardOf(id))
      setOpenId(id)
      if (isNaming) setFocus({ target: 'name', id })
   }
   function closeField(): void {
      if (openId !== null) setFocus({ target: 'row', id: openId })
      setOpenId(null)
   }
   function pickCards(next: readonly string[], top?: string): void {
      setPicks(next)
      if (top !== undefined) setTopId(top)
   }
   function pressCard(id: string, isMore: boolean): void {
      setOpenId(null)
      setCarried(null)
      pickCards(!isMore ? [id] : picked.includes(id) ? picked.filter(other => other !== id) : [...picked, id], id)
   }
   function clearSelection(): boolean {
      if (openId === null && picked.length === 0 && notice === null && carriedId === null) return false
      closeField()
      setPicks([])
      setCarried(null)
      setNotice(null)
      return true
   }
   function startRename(id: string): void {
      if (id === ROOT_CARD_ID) return
      setRenaming(id)
      setFocus({ target: 'name', id })
   }

   // ==========
   // = FIELDS =
   // ==========

   function addField(cardId: string): void {
      const id = crypto.randomUUID()
      const parentId = parentIdOf(cardId)
      edit(current => {
         const fields = draftFieldsOf(current)
         return addPlainRow(current, id, uniqueFieldKey(siblingsAt(fields, parentId === null ? null : pathOfField(fields, parentId)) ?? [], 'field'), parentId)
      })
      openField(id, true)
      setTopId(cardId)
   }
   function renameField(id: string, text: string): void {
      const name = typedName(text)
      const current = session.getOpen()?.draft ?? draft
      if (rows.find(row => row.id === id)?.field.key === name) return
      const problem = nameProblemText(rowNameProblem(current, id, name), t)
      if (problem === null) edit(before => renameRow(before, id, name))
      else setNotice({ text: problem })
   }
   function endRename(isByKey: boolean): void {
      if (isByKey && renamingId !== null) setFocus({ target: 'head', id: renamingId })
      setRenaming(null)
   }
   /** Moves the focus to what stands next to a field about to leave its card. */
   function focusBeside(id: string): void {
      const parentId = rows.find(row => row.id === id)?.parentId ?? null
      const siblings = rows.filter(row => row.parentId === parentId)
      const at = siblings.findIndex(row => row.id === id)
      const beside = siblings[at + 1] ?? siblings[at - 1]
      setFocus(beside === undefined ? { target: 'head', id: parentId ?? ROOT_CARD_ID } : { target: 'row', id: beside.id })
   }
   function removeField(id: string): void {
      focusBeside(id)
      setOpenId(null)
      edit(current => removeRow(current, id))
   }
   function removePicked(): void {
      const removed = picked.filter(id => id !== ROOT_CARD_ID)
      if (removed.length === 0) return
      setPicks([])
      setFocus({ target: 'head', id: ROOT_CARD_ID })
      edit(current => removed.reduce(removeRow, current))
   }
   function patchField(id: string, patch: FieldPropertiesPatch): void {
      // Types tried one after another are made again from the field as it was, so one passed through loses nothing.
      edit(current => patchRow(current, id, patch), patch.type === undefined ? undefined : `${typeStep}:${id}`)
   }
   function moveField(id: string, cardId: string, index: number): void {
      const card = cards.find(({ id: other }) => other === cardId)
      edit(current => moveRow(current, id, parentIdOf(cardId), card?.isFolded === true ? card.fields.length : index))
      setOpenId(null)
      setPicks([])
      setCarried(id)
      setTopId(cardId)
      setFocus(card?.isFolded === true ? { target: 'head', id: cardId } : { target: 'row', id })
   }
   /** Another place in the same card, by the keyboard. */
   function shiftField(id: string, index: number): void {
      edit(current => moveRow(current, id, rows.find(row => row.id === id)?.parentId ?? null, index))
      setFocus({ target: 'row', id })
   }
   /** Another card for the field that is open, which stays so. */
   function sendField(id: string, cardId: string): void {
      const card = cards.find(({ id: other }) => other === cardId)
      if (card === undefined) return
      edit(current => moveRow(current, id, parentIdOf(cardId), card.fields.length))
      setTopId(cardId)
      if (card.isFolded) session.setFolded(record.folded.filter(folded => folded !== cardId))
      setFocus({ target: 'row', id })
   }
   function refuseField(id: string, { problem, path, parentPath }: MoveRefusal): void {
      const message = moveProblemMessage(problem, path, parentPath, t)
      const name = rows.find(row => row.id === id)?.field.key ?? ''
      if (message !== null) setNotice({ text: fillShown(t.schemaMapRefused, { name, reason: messageText(message) }) })
   }
   // =========
   // = CARDS =
   // =========

   /** A new object hung on a card, holding a field when one is given, and named in place. */
   function startCard(cardId: string, at: MapPoint | null, fieldId?: string): void {
      const id = crypto.randomUUID()
      const parentId = parentIdOf(cardId)
      const outcome = edit(current => {
         const fields = draftFieldsOf(current)
         const siblings = siblingsAt(fields, parentId === null ? null : pathOfField(fields, parentId)) ?? []
         const card = { id, key: uniqueFieldKey(siblings, t.schemaMapObjectKey), parentId, at }
         return fieldId === undefined ? growCard(current, card) : moveToNewCard(current, fieldId, card)
      })
      if (outcome !== 'changed') return
      setOpenId(null)
      setCarried(null)
      setNotice(null)
      pickCards([id], id)
      startRename(id)
   }
   function leaveField(id: string, at: MapPoint): void {
      const row = rows.find(({ id: other }) => other === id)
      if (row === undefined) return
      setNotice({
         text:   fillShown(t.schemaMapStayed, { name: row.field.key }),
         action: { label: t.schemaMapObjectHere, run: () => startCard(parentCardOf(id), { x: Math.round(at.x), y: Math.round(at.y) }, id) },
      })
   }
   function moveCards(places: ReadonlyMap<string, MapPoint>): void {
      edit(current => placeCards(current, places))
   }
   function nudgeCards(cardId: string | null, x: number, y: number): boolean {
      const moving = cardId === null || picked.includes(cardId) ? picked : [cardId]
      if (moving.length === 0) return false
      if (moving !== picked) pressCard(moving[0], false)
      const run = nudges.current
      const step = `nudge ${moving.join(' ')}`
      const now = Date.now()
      const isRun = run.step.startsWith(step) && now - run.at < NUDGE_RUN_MS
      const next = { step: isRun ? run.step : `${step} ${now}`, at: now, x: (isRun ? run.x : 0) + x, y: (isRun ? run.y : 0) + y }
      nudges.current = next
      edit(current => placeCards(current, new Map(moving.flatMap(id => {
         const from = current.cards[id]
         return from === undefined ? [] : [[id, { x: from.x + next.x, y: from.y + next.y }] as const]
      }))), next.step)
      return true
   }
   function tidy(): void {
      edit(current => tidyCards(current, session.getOpen()?.record ?? record))
   }
   function toggleFold(id: string): void {
      session.setFolded(record.folded.includes(id) ? record.folded.filter(folded => folded !== id) : [...record.folded, id])
   }

   return {
      rows, cardIds, openId, carriedId, picked, topId, renamingId, notice, focus,
      openField, closeField, pickCards, pressCard, clearSelection, startRename, endRename, setNotice,
      focusRow: (id: string) => setFocus({ target: 'row', id }),
      addField, renameField, removeField, removePicked, patchField, moveField, shiftField, sendField, refuseField, leaveField,
      putBack: (id: string) => edit(current => putBack(current, id, record.published)),
      startCard, moveCards, nudgeCards, tidy, toggleFold,
   }
}
