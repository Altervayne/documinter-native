// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { clsx } from '../../lib/clsx'
import { lookId } from './pickerWords'

// -- Component Imports --
import { DataTypeIcon } from '../../atoms/DataTypeIcon'
import { StageCard } from '../../molecules/SchemaMapStage/StageCard'
import { KindSign } from './KindSign'

// -- Type Imports --
import type { MapCard } from '../../lib/typst/schemas/mapLayout'
import type { FieldMatchKind } from '../../lib/typst/schemas/matchFields'
import type { PreviewRow } from '../../lib/typst/schemas/previewSchema'

interface PreviewCardProps {
   card:      MapCard
   title:     string
   /** What happens to the field the card belongs to. */
   kind:      FieldMatchKind | null
   isLeftOut: boolean
   rows:      readonly PreviewRow[]
   values:    ReadonlyMap<string, string>
   only:      FieldMatchKind | null
   found:     ReadonlySet<string>
   lookedId:  string | null
   onLook:    (id: string) => void
}

/** A card of the picker's map: the editor's own, with a sign on each row for what happens to the field. */
export function PreviewCard({ card, title, kind, isLeftOut, rows, values, only, found, lookedId, onLook }: PreviewCardProps) {
   const { t } = useLang()
   const isQuiet = (own: FieldMatchKind | null): boolean => only !== null && own !== only
   // A card with nothing to show goes quiet as one, its head included.
   const isAllQuiet = isQuiet(kind) && rows.every(row => isQuiet(row.kind))
   const count = kind === 'added' ? t.schemaPickCardNew : isLeftOut ? t.schemaPickCardLeftOut : kind === 'own' ? t.schemaPickCardOwn : ''
   return (
      <StageCard card={card} title={title} count={count} className={clsx(kind === 'added' && 'is-new', isLeftOut && 'is-left-out', isAllQuiet && 'is-quiet')}>
         {rows.map(row => (
            <div
               key={row.id}
               id={lookId(row.id)}
               role="option"
               aria-selected={row.id === lookedId}
               data-map-row={row.id}
               data-kind={row.kind ?? undefined}
               data-found={found.has(row.id) || undefined}
               onClick={() => onLook(row.id)}
               className={clsx('map-row', isQuiet(row.kind) && !isAllQuiet && 'is-quiet', row.id === lookedId && 'is-looked')}
            >
               {row.kind !== null && <KindSign kind={row.kind} />}
               <span className="map-type"><DataTypeIcon type={row.field.type} size={13} /></span>
               <span className="map-name">{row.field.key}{row.field.required === false && <i>?</i>}</span>
               <span className="map-value">{values.get(row.id)}</span>
            </div>
         ))}
      </StageCard>
   )
}
