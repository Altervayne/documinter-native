// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillShown } from '../../lib/errors'
import { fieldTypeLabel } from '../SchemaEditor/fieldWords'

// -- Component Imports --
import { MarkedText } from './MarkedText'
import { Sentence } from './Sentence'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { FoundPlace, SearchReason } from '../../lib/typst/schemas/searchSchemas'

interface ReasonLineProps {
   reason: SearchReason
   words:  readonly string[]
}

function templateOf(place: FoundPlace, t: T): string {
   switch (place) {
      case 'path':  return t.schemaPickWhyField
      case 'label': return t.schemaPickWhyLabel
      case 'note':  return t.schemaPickWhyNote
      case 'value': return t.schemaPickWhyValue
      case 'type':  return t.schemaPickWhyType
   }
}

/** Why a schema was found, with the words marked where they are. */
export function ReasonLine({ reason, words }: ReasonLineProps) {
   const { t } = useLang()
   const more = reason.more === 0 ? '' : fillShown(t.schemaPickAndMore, { count: reason.more })
   const parts = reason.by === 'document'
      ? { more, text: <MarkedText text={reason.title} words={words} /> }
      : {
         more,
         path: <code className="font-mono text-[11.5px]"><MarkedText text={reason.path} words={words} /></code>,
         text: <MarkedText text={reason.text} words={words} />,
         type: fieldTypeLabel(reason.field, t),
      }
   return <span data-schema-reason={reason.by} className="line-clamp-2 text-text"><Sentence text={reason.by === 'document' ? t.schemaPickWhyDocument : templateOf(reason.by, t)} parts={parts} /></span>
}
