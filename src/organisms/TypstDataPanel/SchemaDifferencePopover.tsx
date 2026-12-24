// -- React Imports --
import { useEffect } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useViewportClampedPosition } from '../../hooks/useViewportClampedPosition'

// -- Utils Imports --
import { dataTypeLabel } from '../../lib/typst/press/dataLabels'

// -- Component Imports --
import { WordsAround } from '../SchemaEditor/WordsAround'

// -- Type Imports --
import type { SchemaDifference } from '../../lib/typst/schemas/schemaDifferences'

interface SchemaDifferencePopoverProps {
   /** The line it opens under. */
   anchor:       DOMRect
   schemaName:   string
   differences:  readonly SchemaDifference[]
   onOpenSchema: () => void
   onClose:      () => void
}

/** Where the document's fields differ from the schema it follows, one sentence to each. */
export function SchemaDifferencePopover({ anchor, schemaName, differences, onOpenSchema, onClose }: SchemaDifferencePopoverProps) {
   const { t } = useLang()
   const { ref, top, left } = useViewportClampedPosition({ type: 'rect', rect: anchor })

   useEffect(() => {
      function onKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') onClose()
      }
      document.addEventListener('keydown', onKeyDown)
      document.addEventListener('mousedown', onClose)
      return () => {
         document.removeEventListener('keydown', onKeyDown)
         document.removeEventListener('mousedown', onClose)
      }
   }, [onClose])

   return createPortal(
      <div
         ref={ref}
         role="dialog"
         aria-label={t.schemaLineSeeDifference}
         onMouseDown={event => event.stopPropagation()}
         className="fixed z-[9999] w-[306px] rounded-xl border border-border bg-raised px-3 py-2.5 text-xs leading-[17px] text-text shadow-2xl"
         style={{ top, left }}
      >
         {differences.map(({ fieldId, kind, mine, theirs }) => (
            <p key={`${fieldId} ${kind}`} className="mb-2">
               {kind === 'retyped' ? (
                  <WordsAround
                     text={t.schemaDifferenceType}
                     values={{ path: mine.path }}
                     plain={{ mine: dataTypeLabel(mine.field.type, t), theirs: dataTypeLabel(theirs.field.type, t), name: schemaName }}
                  />
               ) : (
                  <WordsAround text={kind === 'renamed' ? t.schemaDifferenceName : t.schemaDifferencePlace} values={{ mine: mine.path, theirs: theirs.path }} plain={{ name: schemaName }} />
               )}
            </p>
         ))}
         <button type="button" onClick={onOpenSchema} className="cursor-pointer text-accent-text underline">{t.schemaLineOpenSchema}</button>
      </div>,
      document.body,
   )
}
