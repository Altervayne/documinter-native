/*
 * The Map view: a schema as cards on a canvas, one for the schema itself, for each object and for each list, with a line
 * from the field to the card it holds. Cards are moved, fields dragged from one to another and opened in place. The
 * cards are the draft itself; where they stand is saved with it and is no change to the schema.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { LayoutGrid } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Hook Imports --
import { useMapGestures } from '../../../hooks/useMapGestures'

// -- Utils Imports --
import { fillCounted } from '../../../lib/errors'
import { ROOT_CARD_ID } from '../../../lib/schemaRecord'
import { walkFields } from '../../../lib/typst/model/dataPath'
import { validateSample } from '../../../lib/typst/model/pressData'
import { itemCountLabel } from '../../../lib/typst/press/dataLabels'
import { fieldCount } from '../../../lib/typst/press/dataPanelRows'
import { messageText, moveProblemMessage } from '../../../lib/typst/press/fieldMoveText'
import { activeSampleOf, firstValueAt, sampleRoot } from '../../../lib/typst/press/sampleValues'
import { moveRefusals } from '../../../lib/typst/schemas/mapGestures'
import { cardBoxes, mapCards } from '../../../lib/typst/schemas/mapLayout'
import { draftFieldsOf } from '../../../lib/typst/schemas/schemaDraft'
import { changeMarks } from '../WrittenView/changeMarks'
import { mapKey } from './mapKeys'
import { useMapEditing } from './useMapEditing'

// -- Component Imports --
import { Button } from '../../../atoms/Button'
import { SchemaMapStage } from '../../../molecules/SchemaMapStage'
import { EditorFoot } from '../EditorFoot'
import { MapCard } from './MapCard'
import { MapChip, MapMarks } from './MapMarks'
import { MapNotice } from './MapNotice'
import { MapRow } from './MapRow'

// -- Type Imports --
import type { OpenSchema, SchemaSession } from '../../../lib/schemaSession'
import type { PressLayer } from '../../../lib/typst/model/types'
import type { SchemaChange } from '../../../lib/typst/schemas/compareSchemas'
import type { MapCard as Card } from '../../../lib/typst/schemas/mapLayout'
import type { DraftRow } from '../../../lib/typst/schemas/schemaDraft'
import type { FieldUses } from '../../../lib/typst/schemas/schemaLibrary'
import type { MapStage } from '../../../molecules/SchemaMapStage/mapStage'
import type { SampleMisfit } from '../WrittenView/writtenWords'

// -- Style Imports --
import './mapView.css'

interface MapViewProps {
   session:    SchemaSession
   open:       OpenSchema
   /** Kept by the editor, so the view of the map is found again after another one. */
   stage:      MapStage
   /** The data layer of the draft, with the sample to show. */
   press:      PressLayer
   changes:    readonly SchemaChange[]
   uses:       ReadonlyMap<string, FieldUses>
   /** The field that is open when the view shows. */
   selectedId: string | null
   onSelect:   (id: string | null) => void
   onReadJson: () => void
}

/** A field that was opened comes into view once a second click could no longer be meant for where it was. */
const REVEAL_DELAY_MS = 420

export function MapView({ session, open, stage, press, changes, uses, selectedId, onSelect, onReadJson }: MapViewProps) {
   const { t } = useLang()
   const { draft, record, replaced } = open
   const fields = draftFieldsOf(draft)
   const cards = mapCards(fields, record.folded, record.published)
   const editing = useMapEditing(session, open, cards, selectedId, onSelect)
   const { rows, openId, picked, topId, notice, focus, renamingId } = editing
   const gestures = useMapGestures({
      stage, picked, topId, replaced,
      refusalsOf:    id => moveRefusals(draft, id, cards),
      onStart:       () => editing.setNotice(null),
      onPick:        editing.pickCards,
      onMoveCards:   editing.moveCards,
      onMoveField:   editing.moveField,
      onRefuseField: editing.refuseField,
      onLeaveField:  editing.leaveField,
      onGrow:        editing.startCard,
   })
   const { drag } = gestures

   useLayoutEffect(() => {
      if (focus === null) return
      const holder = focus.target === 'row' ? `[data-map-field="${focus.id}"]` : focus.target === 'head' ? `[data-map-card="${focus.id}"]` : `:is([data-map-field="${focus.id}"], [data-map-card="${focus.id}"])`
      const element = stage.canvas()?.querySelector<HTMLElement>(`${holder} ${focus.target === 'name' ? '[data-map-name]' : '[data-map-press]'}`)
      element?.focus({ preventScroll: true })
      if (focus.target === 'name' && element instanceof HTMLInputElement) element.select()
   }, [focus, stage])
   const revealed = openId ?? renamingId
   useEffect(() => {
      if (revealed === null) return
      const timer = setTimeout(() => {
         const element = stage.canvas()?.querySelector(`[data-map-field="${revealed}"]:has([data-map-open]), [data-map-card="${revealed}"]`)
         if (element) stage.reveal(element)
      }, REVEAL_DELAY_MS)
      return () => clearTimeout(timer)
   }, [revealed, stage])
   const [tidied, setTidied] = useState(0)
   useEffect(() => { if (tidied > 0) stage.fit() }, [tidied, stage])
   // Fields read in one go into an empty schema are all shown.
   const count = fields.length
   const drawnCount = useRef(count)
   const showNewFields = useEffectEvent(() => {
      if (drawnCount.current === 0 && cards.length > 1 && draft.placed.length === 0) stage.fit()
      drawnCount.current = count
   })
   useEffect(() => { showNewFields() }, [count])

   const sample = activeSampleOf(press)
   const root = sample === null ? null : sampleRoot(sample.json)
   const misfits = new Map<string, SampleMisfit>()
   for (const problem of sample === null ? [] : validateSample(press, sample.json)) {
      if (problem.kind === 'type' && !misfits.has(problem.fieldPath)) misfits.set(problem.fieldPath, problem)
   }
   const marks = changeMarks(changes, t)
   const valueOf = (path: string) => (root === null ? undefined : firstValueAt(root, path))
   const nameOf = ({ field }: Card): string => field?.key ?? (record.name === '' ? t.schemaNew : record.name)

   function countOf({ id, field, fields: held, isFolded }: Card): string {
      if (isFolded) return fillCounted(fieldCount(held), t.schemaFieldCountOne, t.schemaFieldCount)
      if (field?.type !== 'array') return ''
      const row = rows.find(entry => entry.id === id)
      const items = row === undefined || row.listAround !== null ? undefined : valueOf(row.path)
      return Array.isArray(items) ? itemCountLabel(items.length, t) : t.schemaMapList
   }
   function homesOf({ id, parentId }: DraftRow): { id: string; name: string }[] {
      const refusals = moveRefusals(draft, id, cards)
      return cards.filter(card => card.id !== (parentId ?? ROOT_CARD_ID) && !refusals.has(card.id)).map(card => ({ id: card.id, name: nameOf(card) }))
   }
   function refusalOf(cardId: string): string | null {
      const refusal = drag?.kind === 'field' ? drag.refusals.get(cardId) : undefined
      if (refusal === undefined) return null
      const message = moveProblemMessage(refusal.problem, refusal.path, refusal.parentPath, t)
      return message === null ? '' : messageText(message)
   }

   function renderCard(card: Card): ReactNode {
      return (
         <MapCard key={card.id} card={card} name={nameOf(card)} count={countOf(card)} editing={editing} gestures={gestures} refusal={refusalOf(card.id)} onReadJson={onReadJson}>
            {rows.filter(row => (row.parentId ?? ROOT_CARD_ID) === card.id).map(row => (
               <MapRow
                  key={row.id}
                  row={row}
                  value={valueOf(row.path)}
                  uses={uses.get(row.id)}
                  misfit={misfits.get(row.path)}
                  mark={marks.get(row.id)}
                  isOpen={openId === row.id}
                  isMarked={editing.carriedId === row.id}
                  isLeaving={drag?.kind === 'field' && drag.id === row.id}
                  homesOf={homesOf}
                  editing={editing}
                  onPointerDown={event => gestures.pressRow(event, row.id)}
               />
            ))}
         </MapCard>
      )
   }

   const usesUnder = new Map(cards.map(card => {
      let sum = 0
      walkFields([...card.fields], field => { sum += uses.get(field.schemaFieldId ?? '')?.count ?? 0 })
      return [card.id, sum] as const
   }))

   return (
      <div className="flex min-h-0 flex-1 flex-col">
         <SchemaMapStage
            stage={stage}
            scene={{ cards, boxes: cardBoxes(cards, draft.cards), placed: draft.placed }}
            uses={usesUnder}
            label={t.schemaViewMap}
            className="min-h-0 flex-1"
            renderCard={renderCard}
            marks={<MapMarks />}
            tools={count > 0 ? <Button size="sm" className="map-tidy" onClick={() => { editing.tidy(); setTidied(tidied + 1) }}><LayoutGrid size={13} />{t.schemaMapTidy}</Button> : undefined}
            onGroundPress={gestures.pressGround}
            onGroundClick={editing.clearSelection}
            onKey={event => mapKey(editing, event)}
         >
            <MapChip field={drag?.kind === 'field' ? rows.find(row => row.id === drag.id)?.field ?? null : null} />
            {notice !== null && <MapNotice notice={notice} onClose={() => editing.setNotice(null)} />}
         </SchemaMapStage>
         <EditorFoot hints={[[t.schemaMapKeyGround, t.schemaMapKeyPan], [t.schemaMapKeyWheel, t.schemaMapKeyZoom], [t.schemaMapKeyShift, t.schemaMapKeyPick], ['Alt', t.schemaMapKeyNoSnap]]}>
            <span className="flex-1" />
            <span className="inline-flex items-center gap-1.5">
               {[1, 3, 5].map(height => <i key={height} className="map-weight" style={{ height }} />)}
               {t.schemaMapMoreUses}
            </span>
         </EditorFoot>
      </div>
   )
}
