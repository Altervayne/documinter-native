/*
 * The Styles panel's edits: each field with what it shows and the two commits it makes. A choice, a released color
 * and a reset are one undo step each; a number merges with the next change of it, so a held arrow key is one step.
 */

// -- Utils Imports --
import { setBodyField, setCustomField, setNamedField } from '../../lib/typst/model/styleOperations'
import { typstBodyStyleUndoKind, typstNamedStyleUndoKind } from '../../lib/typst/model/undoKinds'
import { customStyleIdOf, isCustomCard } from '../../lib/typst/styles/resolve'
import { bodyEntry, namedEntry, type StyleEntry } from '../../lib/typst/styles/styleEntries'

// -- Type Imports --
import type { TypstEditingActions } from '../../contexts/TypstEditingContext'
import type { BodyLook, HeadingLook, NamedStyleId, TextLook, TypstStyles } from '../../lib/typst/model/types'
import type { CustomCardId, ResolvedBody, ResolvedField, ResolvedLook } from '../../lib/typst/styles/resolve'

export type StyleCommit = TypstEditingActions['commit']

export interface EditedField<Value> extends StyleEntry<ResolvedField<Value>> {
   name:          string
   /** What the followed value's source is called, where it is not Body or Default: a block's style. */
   followedName?: string
   set:   (value: Value) => void
   reset: () => void
}

function isHeldField(value: unknown): boolean {
   return typeof value === 'number'
}

export function bodyField<Field extends keyof ResolvedBody>(
   styles: TypstStyles, commit: StyleCommit, field: Field,
): EditedField<ResolvedBody[Field]['value']> {
   const write = (value: ResolvedBody[Field]['value'] | undefined): void => {
      commit(typstBodyStyleUndoKind(field), document => setBodyField(document, field, value as BodyLook[Field] | undefined), { coalesce: isHeldField(value) })
   }
   return { ...bodyEntry(styles, field), name: field, set: write, reset: () => write(undefined) }
}

export function namedField<Field extends keyof ResolvedLook>(
   styles: TypstStyles, commit: StyleCommit, styleId: NamedStyleId | CustomCardId, field: Field,
): EditedField<ResolvedLook[Field]['value']> {
   const write = (value: ResolvedLook[Field]['value'] | undefined): void => {
      commit(typstNamedStyleUndoKind(styleId, field), document => (isCustomCard(styleId)
         ? setCustomField(document, customStyleIdOf(styleId), field as keyof TextLook, value as TextLook[keyof TextLook])
         : setNamedField(document, styleId, field, value as HeadingLook[Field] | undefined)), { coalesce: isHeldField(value) })
   }
   return { ...namedEntry(styles, styleId, field), name: field, set: write, reset: () => write(undefined) }
}
