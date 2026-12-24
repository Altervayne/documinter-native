// -- Library Imports --
import { Braces, FileJson, Layers, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../../atoms/Button'
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

/** The card of a schema without fields: what to do first. */
export function StartRoot({ onAdd, onReadJson }: { onAdd: () => void; onReadJson: () => void }) {
   const { t } = useLang()
   return (
      <div data-map-control="" className="map-start">
         <p className="text-xs leading-[18px] text-muted">{t.schemaMapStart}</p>
         <Button size="sm" onClick={onAdd}><Plus size={13} />{t.typstDataAddField}</Button>
         <Button size="sm" variant="ghost" className="-ml-2.5" onClick={onReadJson}><FileJson size={13} />{t.typstDataReadFromJson}</Button>
      </div>
   )
}

interface StartGroupProps {
   type:   'object' | 'array'
   onType: (type: 'object' | 'array') => void
   onAdd:  () => void
}

/** A card just made: an object or a list, and its first field. */
export function StartGroup({ type, onType, onAdd }: StartGroupProps) {
   const { t } = useLang()
   return (
      <div data-map-control="" className="map-start">
         <SegmentedIconToggle<'object' | 'array'>
            ariaLabel={t.typstDataFieldType}
            value={type}
            onChange={onType}
            options={[
               { value: 'object', label: t.typstDataTypeObject, icon: <Braces size={13} /> },
               { value: 'array', label: t.schemaMapListType, icon: <Layers size={13} /> },
            ]}
         />
         <Button size="sm" variant="ghost" className="-ml-2.5" onClick={onAdd}><Plus size={13} />{t.typstDataAddField}</Button>
      </div>
   )
}
