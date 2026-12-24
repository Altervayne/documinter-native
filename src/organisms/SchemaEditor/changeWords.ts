// -- Utils Imports --
import { settingsOf } from '../../lib/typst/schemas/compareSchemas'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { SchemaChange } from '../../lib/typst/schemas/compareSchemas'

/** Which settings differ, in words: "presence, note". */
export function settingsWords({ before, after }: SchemaChange, t: T): string {
   if (before === undefined || after === undefined) return t.schemaSettingOther
   const was = settingsOf(before.field, after.field)
   const now = settingsOf(after.field)
   return [
      ...(was.format !== now.format || was.digits !== now.digits || was.currency !== now.currency ? [t.schemaSettingFormat] : []),
      ...(was.required !== now.required ? [t.schemaSettingPresence] : []),
      ...(was.note !== now.note ? [t.schemaSettingNote] : []),
      ...(was.label !== now.label ? [t.schemaSettingLabel] : []),
   ].join(', ')
}
