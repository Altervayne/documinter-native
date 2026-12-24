// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { Ellipsis, FileJson, TableProperties } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { ContextMenu } from '../../molecules/ContextMenu'

interface FieldsMenuProps {
   /** Null where the fields cannot be saved as a schema: the row is left out. */
   onSaveAsSchema: (() => void) | null
   onReadJson:     () => void
}

const MENU_WIDTH = 262

/** The "..." of the Fields header: what is done with all the fields at once. */
export function FieldsMenu({ onSaveAsSchema, onReadJson }: FieldsMenuProps) {
   const { t } = useLang()
   const [position, setPosition] = useState<{ x: number; y: number } | null>(null)

   return (
      <>
         <button
            type="button"
            data-fields-menu=""
            aria-haspopup="menu"
            aria-expanded={position !== null}
            aria-label={t.moreActions}
            title={t.moreActions}
            onMouseDown={event => event.stopPropagation()}
            onClick={event => {
               const rect = event.currentTarget.getBoundingClientRect()
               setPosition(position === null ? { x: rect.right - MENU_WIDTH, y: rect.bottom + 2 } : null)
            }}
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text aria-expanded:bg-hover aria-expanded:text-text"
         >
            <Ellipsis size={14} />
         </button>
         {position !== null && (
            <ContextMenu
               position={position}
               onClose={() => setPosition(null)}
               entries={[
                  ...(onSaveAsSchema === null ? [] : [
                     { label: t.schemaFromMenu, icon: <TableProperties size={13} />, onSelect: onSaveAsSchema },
                     { type: 'separator' as const },
                  ]),
                  { label: t.typstDataReadFromJson, icon: <FileJson size={13} />, onSelect: onReadJson },
               ]}
            />
         )}
      </>
   )
}
