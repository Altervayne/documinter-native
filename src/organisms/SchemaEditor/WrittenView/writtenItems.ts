/*
 * The lines the Written view shows, from top to bottom: the fields no folded group hides, the ones the draft took away
 * where they stood, and the line of a field that is not written yet.
 */

// -- Utils Imports --
import { holdsFields } from '../../../lib/typst/model/pressFields'
import { draftFieldsOf, draftRows, removedRows } from '../../../lib/typst/schemas/schemaDraft'
import { lineText, newLineSettings, readLine } from '../../../lib/typst/schemas/writtenNotation'

// -- Type Imports --
import type { DataField } from '../../../lib/typst/model/types'
import type { DraftRow, SchemaDraft } from '../../../lib/typst/schemas/schemaDraft'
import type { LineSettings } from '../../../lib/typst/schemas/writtenNotation'

/** Where a new field goes: a place among the fields of its parent. */
export interface LinePlace {
   parentId: string | null
   index:    number
}

export type WrittenItem =
   | { kind: 'row'; id: string; row: DraftRow; isGroup: boolean; isFolded: boolean }
   | { kind: 'removed'; id: string; depth: number; field: DataField; listAround: string | null }
   | { kind: 'new'; id: string; depth: number }

interface WrittenItemsInput {
   draft:     SchemaDraft
   folded:    readonly string[]
   /** The fields of the saved version; empty while there is none. */
   published: readonly DataField[]
   /** The line of a new field, drawn at its place until the field is there. */
   newLine:   { id: string; place: LinePlace } | null
}

/** Whether a field opens onto lines of its own. A list that repeats the one around it has none. */
export function isGroupField(field: DataField): boolean {
   return holdsFields(field) && field.recursive !== true
}

export function writtenItems({ draft, folded, published, newLine }: WrittenItemsInput): WrittenItem[] {
   const rows = draftRows(draft)
   const removed = published.length === 0 ? [] : removedRows(published, draftFieldsOf(draft))
   const waiting = newLine === null || rows.some(row => row.id === newLine.id) ? null : newLine
   const items: WrittenItem[] = []

   function visit(parent: DraftRow | null): void {
      const parentId = parent?.id ?? null
      const depth = parent === null ? 0 : parent.depth + 1
      const listAround = parent === null ? null : parent.field.type === 'array' ? parent.field.key : parent.listAround
      const level = rows.filter(row => row.parentId === parentId)
      for (let index = 0; index <= level.length; index += 1) {
         for (const gone of removed) {
            if (gone.parentId === parentId && gone.index === index) items.push({ kind: 'removed', id: gone.field.schemaFieldId ?? gone.field.key, depth, field: gone.field, listAround })
         }
         if (waiting !== null && waiting.place.parentId === parentId && waiting.place.index === index) items.push({ kind: 'new', id: waiting.id, depth })
         const row = level[index]
         if (row === undefined) continue
         const isGroup = isGroupField(row.field)
         const isFolded = isGroup && folded.includes(row.id)
         items.push({ kind: 'row', id: row.id, row, isGroup, isFolded })
         if (isGroup && !isFolded) visit(row)
      }
   }
   visit(null)
   return items
}

export function rowText({ field, depth, isRequired, listAround }: DraftRow): string {
   return lineText(field, { depth, isOptional: !isRequired, listAround })
}

/** What a field's own line says, for what a change to the line is measured against. */
export function rowSettings(row: DraftRow): LineSettings {
   const reading = readLine(rowText(row), { takenNames: new Set(), listAround: row.listAround })
   return reading.status === 'read' ? reading.settings : newLineSettings(row.field.key)
}
