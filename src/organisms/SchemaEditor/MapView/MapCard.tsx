/*
 * A card of the map as it is edited: its head picks and moves it, each row opens in place, and a new object is pulled
 * from under it.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { ROOT_CARD_ID } from '../../../lib/schemaRecord'

// -- Component Imports --
import { DataTypeIcon } from '../../../atoms/DataTypeIcon'
import { StageCard } from '../../../molecules/SchemaMapStage/StageCard'
import { TextLink } from '../TextLink'
import { ChangeBar } from '../WrittenView/LineParts'
import { NameInput } from './NameInput'
import { StartGroup, StartRoot } from './StartCard'

// -- Type Imports --
import type { useMapGestures } from '../../../hooks/useMapGestures'
import type { MapCard as Card } from '../../../lib/typst/schemas/mapLayout'
import type { MapEditing } from './useMapEditing'

interface MapCardProps {
   card:       Card
   name:       string
   count:      string
   editing:    MapEditing
   gestures:   ReturnType<typeof useMapGestures>
   /** Why the field being dragged may not go in; null when it may, or while none is. */
   refusal:    string | null
   onReadJson: () => void
   /** Its rows. */
   children:   ReactNode
}

export function MapCard({ card, name, count, editing, gestures, refusal, onReadJson, children }: MapCardProps) {
   const { t } = useLang()
   const { id, fields, field, isFolded, removed } = card
   const { drag } = gestures
   const isRoot = id === ROOT_CARD_ID
   const isNamed = editing.renamingId === id
   const foldLabel = isFolded ? t.schemaUnfold : t.schemaFold
   const state = drag?.kind === 'cards' && drag.ids.includes(id) ? 'lifted' : drag?.kind !== 'field' ? undefined : refusal === null ? 'takes' : 'refuses'

   return (
      <StageCard
         card={card}
         count={count}
         isPicked={editing.picked.includes(id)}
         isTop={editing.topId === id}
         state={state}
         title={isNamed
            ? <NameInput label={t.typstDataFieldName} value={name} onCommit={text => editing.renameField(id, text)} onDone={() => editing.endRename(true)} onLeave={() => editing.endRename(false)} />
            : name}
         press={(
            <button
               type="button"
               data-map-press=""
               className="map-press"
               aria-label={name}
               aria-pressed={editing.picked.includes(id)}
               onClick={event => {
                  if (event.detail === 2) editing.startRename(id)
                  else editing.pressCard(id, event.shiftKey)
               }}
            />
         )}
         tools={(
            <>
               {!isFolded && <HeadButton label={t.typstDataAddField} onPress={() => editing.addField(id)}><Plus size={15} /></HeadButton>}
               {!isRoot && <HeadButton label={foldLabel} isExpanded={!isFolded} onPress={() => editing.toggleFold(id)}>{isFolded ? <ChevronRight size={15} /> : <ChevronDown size={15} />}</HeadButton>}
            </>
         )}
         beside={(
            <>
               {refusal !== null && <div className="map-reason">{refusal}</div>}
               {!isFolded && (
                  <button
                     type="button"
                     data-map-grow={id}
                     data-map-control=""
                     className="map-grow"
                     title={t.schemaMapGrowHint}
                     aria-label={t.schemaMapGrow}
                     onPointerDown={event => gestures.pressGrow(event, id)}
                     onClick={() => editing.startCard(id, null)}
                  >
                     <Plus size={12} />
                  </button>
               )}
            </>
         )}
         onHeadPointerDown={event => gestures.pressHead(event, id)}
      >
         {children}
         {removed.map(gone => {
            const goneId = gone.schemaFieldId ?? gone.key
            return (
               <div key={goneId} data-map-gone={goneId} data-map-control="" className="map-gone">
                  <span className="map-mark"><ChangeBar mark={{ tone: 'removed', text: t.schemaChangeRemoved }} /></span>
                  <DataTypeIcon type={gone.type} size={13} className="shrink-0 text-faint" />
                  <span className="truncate line-through">{gone.key}</span>
                  <TextLink label={t.schemaPutBack} onClick={() => editing.putBack(goneId)} />
               </div>
            )
         })}
         {fields.length === 0 && (isRoot
            ? <StartRoot onAdd={() => editing.addField(id)} onReadJson={onReadJson} />
            : <StartGroup type={field?.type === 'array' ? 'array' : 'object'} onType={type => editing.patchField(id, { type })} onAdd={() => editing.addField(id)} />)}
      </StageCard>
   )
}

function HeadButton({ label, isExpanded, onPress, children }: { label: string; isExpanded?: boolean; onPress: () => void; children: ReactNode }) {
   return <button type="button" data-map-control="" className="map-head-button" title={label} aria-label={label} aria-expanded={isExpanded} onClick={onPress}>{children}</button>
}
