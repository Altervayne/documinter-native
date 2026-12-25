/*
 * The chosen schema as a map to look at, merged with the document's fields when there are some. A field is looked at by
 * a click or with the arrows; the line under the map says what becomes of it.
 */

// -- React Imports --
import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { ROOT_CARD_ID } from '../../lib/schemaRecord'
import { nextPreviewRow } from '../../lib/typst/schemas/previewSchema'
import { createMapStage } from '../../molecules/SchemaMapStage/mapStage'
import { fateText, lookId, rowValue } from './pickerWords'

// -- Component Imports --
import { SchemaMapStage } from '../../molecules/SchemaMapStage'
import { StageZoom } from '../../molecules/SchemaMapStage/StageZoom'
import { PreviewCard } from './PreviewCard'
import { Sentence } from './Sentence'

// -- Type Imports --
import type { PressLayer } from '../../lib/typst/model/types'
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'
import type { SchemaPreview } from '../../lib/typst/schemas/previewSchema'

// -- Style Imports --
import './schemaPicker.css'

/** Tighter than in the editor: nothing floats over this map, and closer in, the values can be read. */
const FIT_PADDING = { across: 24, down: 20 }

interface PreviewMapProps {
   preview:    SchemaPreview
   schemaName: string
   /** The one kind of field that stays plain to see. */
   only:       FieldMatchKind | null
   found:      ReadonlySet<string>
   press:      PressLayer | null
}

export function PreviewMap({ preview, schemaName, only, found, press }: PreviewMapProps) {
   const { t, lang } = useLang()
   const [stage] = useState(() => createMapStage(FIT_PADDING))
   const [lookedId, setLookedId] = useState<string | null>(null)
   const { rows, cards, boxes, leftOutIds } = preview
   const values = new Map(rows.map(row => [row.id, rowValue(row, press, lang, t)]))
   const rowById = new Map(rows.map(row => [row.id, row]))
   const looked = lookedId === null ? undefined : rowById.get(lookedId)
   const isCompared = rows.some(row => row.kind !== null)
   const quietIds = only === null ? null : quietCards(preview, only)

   useEffect(() => {
      if (lookedId === null) return
      const element = document.getElementById(lookId(lookedId))
      if (element !== null) stage.reveal(element)
   }, [lookedId, stage])

   function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as Element).closest('[role="listbox"]') === null) return
      if (event.key === 'Escape' && looked !== undefined) setLookedId(null)
      else if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') setLookedId(nextPreviewRow(rows, lookedId, event.key)?.id ?? null)
      else return
      event.preventDefault()
      event.stopPropagation()
   }

   function lineClassOf(cardId: string): string {
      return `${leftOutIds.has(cardId) ? 'is-left-out' : ''} ${quietIds?.has(cardId) === true ? 'is-quiet' : ''}`.trim()
   }

   return (
      <div className="contents" onKeyDown={handleKeyDown}>
         <SchemaMapStage
            stage={stage}
            scene={{ cards, boxes, placed: [] }}
            uses={null}
            label={t.schemaPickMapLabel}
            className="schema-preview min-h-0 flex-1"
            reading={{ activeId: looked === undefined ? undefined : lookId(looked.id) }}
            lineClassOf={lineClassOf}
            onGroundClick={() => setLookedId(null)}
            renderCard={card => (
               <PreviewCard
                  key={card.id}
                  card={card}
                  title={card.id === ROOT_CARD_ID ? schemaName : card.field?.key ?? ''}
                  kind={rowById.get(card.id)?.kind ?? null}
                  isLeftOut={leftOutIds.has(card.id)}
                  rows={card.fields.flatMap(field => rowById.get(field.schemaFieldId ?? '') ?? [])}
                  values={values}
                  only={only}
                  found={found}
                  lookedId={lookedId}
                  onLook={id => setLookedId(current => (current === id ? null : id))}
               />
            )}
         />
         <div className="flex min-h-10 shrink-0 items-center gap-3 border-t border-border py-[5px] pr-2 pl-4 text-[12.5px] leading-[18px] text-muted">
            <span role="status" data-picker-fate="" className="min-w-0 flex-1 wrap-anywhere">
               {looked === undefined
                  ? isCompared ? t.schemaPickPress : t.schemaPickPressPlain
                  : <Sentence text={fateText(looked, preview, schemaName, t)} parts={{ path: <code className="font-mono text-xs text-text">{looked.path}</code> }} />}
            </span>
            <StageZoom stage={stage} className="shrink-0" />
         </div>
      </div>
   )
}

/** The cards with nothing of `only` in them, however deep: their lines go quiet with them. */
function quietCards({ rows }: SchemaPreview, only: FieldMatchKind): Set<string> {
   const quiet = new Set(rows.map(row => row.id))
   for (const row of rows) {
      if (row.kind !== only) continue
      for (let id: string | null = row.id; id !== null; id = rows.find(candidate => candidate.id === id)?.parentId ?? null) quiet.delete(id)
   }
   return quiet
}
