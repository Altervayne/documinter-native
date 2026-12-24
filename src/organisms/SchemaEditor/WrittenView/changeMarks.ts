// -- Utils Imports --
import { fillShown } from '../../../lib/errors'
import { dataTypeLabel } from '../../../lib/typst/press/dataLabels'
import { settingsWords } from '../changeWords'

// -- Type Imports --
import type { T } from '../../../lib/i18n'
import type { SchemaChange } from '../../../lib/typst/schemas/compareSchemas'

export interface ChangeMark {
   tone: 'added' | 'changed' | 'removed'
   text: string
}

function markText(change: SchemaChange, t: T): string {
   switch (change.kind) {
      case 'added':   return t.schemaMarkNew
      case 'renamed': return fillShown(t.schemaMarkWas, { name: change.before?.field.key ?? '' })
      case 'retyped': return change.before === undefined ? t.schemaMarkChanged : fillShown(t.schemaMarkWas, { name: dataTypeLabel(change.before.field.type, t) })
      case 'moved':   return t.schemaMarkMoved
      case 'removed': return t.schemaChangeRemoved
      case 'settings': return `${t.schemaMarkChanged}: ${settingsWords(change, t)}`
   }
}

/** What to mark beside each field, by its schema id. */
export function changeMarks(changes: readonly SchemaChange[], t: T): Map<string, ChangeMark> {
   const marks = new Map<string, ChangeMark>()
   for (const change of changes) {
      const text = markText(change, t)
      const marked = marks.get(change.fieldId)
      const tone = change.kind === 'added' || change.kind === 'removed' ? change.kind : 'changed'
      marks.set(change.fieldId, { tone, text: marked === undefined ? text : `${marked.text}, ${text}` })
   }
   return marks
}
