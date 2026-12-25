/*
 * What a document would become by taking a schema, as a map to look at: its fields with the schema's added ones, what
 * happens to each, and where the cards stand. Everything is read from one `matchFields` result, the same that is
 * written when the schema is taken.
 */

// -- Utils Imports --
import { childPath } from '../model/dataPath'
import { holdsFields } from '../model/pressFields'
import { cardBoxes, cardHeight, mapCards } from './mapLayout'
import { giveWay } from './mapPlaces'

// -- Type Imports --
import type { SchemaRecord } from '../../schemaRecord'
import type { DataField, DataPath } from '../model/types'
import type { MapBox, MapCard } from './mapLayout'
import type { FieldMatch, FieldMatches, FieldMatchKind } from './matchFields'

// #########
// # TYPES #
// #########

export interface PreviewRow {
   /** The schema's field id; one of its own for a field only the document has. */
   id:       string
   path:     DataPath
   /** Null when the schema is shown alone. */
   kind:     FieldMatchKind | null
   /** The field as it will be: the document's where it has one. */
   field:    DataField
   /** The schema's field, of another type, beside a `kept` one. */
   theirs?:  DataField
   /** The row of the field it is in; null at the root. */
   parentId: string | null
}

export interface SchemaPreview {
   /** Every field, each one before those in it. */
   rows:       PreviewRow[]
   counts:     Readonly<Record<FieldMatchKind, number>>
   cards:      MapCard[]
   boxes:      Map<string, MapBox>
   /** The cards that hold only fields left out, hung from the field the document keeps. */
   leftOutIds: ReadonlySet<string>
}

// ########
// # ROWS #
// ########

interface PreviewDrawing {
   rows:       PreviewRow[]
   leftOutIds: Set<string>
   matches:    ReadonlyMap<DataPath, FieldMatch>
}

/** Writes the rows of a level and returns its fields as the cards take them: each with an id, those left out hung from
 *  the field that keeps its own type. */
function drawLevel(into: PreviewDrawing, level: readonly DataField[], parentPath: DataPath | null, parentIsArray: boolean, parentId: string | null): DataField[] {
   return level.map(field => {
      const path = childPath(parentPath, parentIsArray, field.key)
      const match = into.matches.get(path)
      const id = field.schemaFieldId ?? `own:${path}`
      into.rows.push({ id, path, kind: match?.kind ?? null, field, parentId, ...(match?.kind === 'kept' ? { theirs: match.theirs } : {}) })
      const inside = drawLevel(into, field.fields ?? [], path, field.type === 'array', id)
      const theirs = match?.kind === 'kept' ? match.theirs : undefined
      const hung = (theirs?.fields ?? []).filter(child => into.matches.get(childPath(path, theirs?.type === 'array', child.key))?.kind === 'leftOut')
      const leftOut = drawLevel(into, hung, path, theirs?.type === 'array', id)
      const drawn: DataField = { ...field, schemaFieldId: id }
      if (inside.length + leftOut.length > 0) drawn.fields = [...inside, ...leftOut]
      if (leftOut.length > 0 && theirs !== undefined && !holdsFields(field)) {
         drawn.type = theirs.type
         drawn.itemType = theirs.itemType
         into.leftOutIds.add(id)
      }
      return drawn
   })
}

/** The cards where the schema has them. A card that grew by the document's own fields moves those under it. */
function placeCards(cards: readonly MapCard[], schema: Pick<SchemaRecord, 'published' | 'cards' | 'placed'>): Map<string, MapBox> {
   let boxes = cardBoxes(cards, schema.cards)
   const before = new Map(mapCards(schema.published, []).map(card => [card.id, cardHeight(card)]))
   for (const card of cards) {
      const height = before.get(card.id)
      if (height !== undefined && cardHeight(card) > height) boxes = giveWay(boxes, [], card.id, height)
   }
   return boxes
}

// ###########
// # PREVIEW #
// ###########

/** A schema as it would land in a document; with null for `matches`, the schema alone. */
export function previewSchema(matches: FieldMatches | null, schema: Pick<SchemaRecord, 'published' | 'cards' | 'placed'>): SchemaPreview {
   const matchRows = matches?.rows ?? []
   const drawing: PreviewDrawing = { rows: [], leftOutIds: new Set(), matches: new Map(matchRows.map(row => [row.path, row])) }
   const cards = mapCards(drawLevel(drawing, matches?.fields ?? schema.published, null, false, null), [])
   const counts: Record<FieldMatchKind, number> = { same: 0, kept: 0, added: 0, leftOut: 0, own: 0 }
   for (const { kind } of matchRows) counts[kind] += 1
   return { rows: drawing.rows, counts, cards, boxes: placeCards(cards, schema), leftOutIds: drawing.leftOutIds }
}

/** The row an arrow key goes to: along the fields of one level, into a field, or back out of it. The first row when
 *  none is looked at. */
export function nextPreviewRow(rows: readonly PreviewRow[], currentId: string | null, key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): PreviewRow | undefined {
   const current = rows.find(row => row.id === currentId)
   if (current === undefined) return rows[0]
   if (key === 'ArrowLeft') return rows.find(row => row.id === current.parentId) ?? current
   if (key === 'ArrowRight') return rows.find(row => row.parentId === current.id) ?? current
   const level = rows.filter(row => row.parentId === current.parentId)
   return level[level.indexOf(current) + (key === 'ArrowDown' ? 1 : -1)] ?? current
}
