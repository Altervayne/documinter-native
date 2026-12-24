// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { DataTypeIcon } from '../../../atoms/DataTypeIcon'

// -- Type Imports --
import type { DataField } from '../../../lib/typst/model/types'

/** What a drag draws over the cards. It writes where each goes, and shows it, itself. */
export function MapMarks() {
   const { t } = useLang()
   return (
      <>
         <svg className="map-guides" aria-hidden="true">
            <path data-map-mark="aligns" />
            <path data-map-mark="gaps" />
            <path data-map-mark="area" />
         </svg>
         <div data-map-mark="landing" className="map-landing" hidden />
         <div data-map-mark="seed" className="map-seed" hidden>{t.schemaMapNewObject}</div>
      </>
   )
}

/** The field held by the pointer. */
export function MapChip({ field }: { field: DataField | null }) {
   return (
      <div data-map-mark="chip" className="map-chip" hidden>
         {field !== null && <><span className="map-type"><DataTypeIcon type={field.type} size={13} /></span>{field.key}</>}
      </div>
   )
}
