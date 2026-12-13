/*
 * The leaf table the native compiler walks text geometry with: per text field of a bundle, its node, a field key,
 * its file and its segment table, as the source map holds them. The compiler knows nothing of the model; the field
 * key is opaque to it and comes back on each field's geometry, where `leafFieldOf` reads it again.
 */

// -- Type Imports --
import type { LeafField, SegmentKind, SourceMap } from './sourceMap'

// #########
// # TYPES #
// #########

/** One row of the leaf table: segments as `[sourceStart, sourceEnd, modelStart, modelEnd, kind]`. */
export interface LeafTableEntry {
   node:     string
   field:    string
   file:     string
   segments: [number, number, number, number, SegmentKind][]
}

// ##############
// # PUBLIC API #
// ##############

/** The key a field travels under: `body`, `attribution`, `item:<path>`, `cell:<row>:<column>` or `header:<row>:<column>`. */
export function leafFieldKey(field: LeafField): string {
   switch (field.kind) {
      case 'body':        return 'body'
      case 'attribution': return 'attribution'
      case 'item':        return `item:${field.path.join('.')}`
      case 'cell':        return `${field.header ? 'header' : 'cell'}:${field.row}:${field.column}`
   }
}

/** The field a key names, or null for a key no leaf writes. */
export function leafFieldOf(key: string): LeafField | null {
   if (key === 'body' || key === 'attribution') return { kind: key }
   const [kind, ...parts] = key.split(':')
   const numbers = parts.flatMap(part => part.split('.')).map(Number)
   if (numbers.some(number => !Number.isInteger(number) || number < 0)) return null
   if (kind === 'item' && numbers.length > 0) return { kind: 'item', path: numbers }
   if ((kind === 'cell' || kind === 'header') && numbers.length === 2) return { kind: 'cell', row: numbers[0], column: numbers[1], header: kind === 'header' }
   return null
}

/** Whether a field key names a table cell, whose room is the cell's own and not its node's box. */
export function isCellFieldKey(key: string): boolean {
   return leafFieldOf(key)?.kind === 'cell'
}

/** Every leaf of the map holding source, in map order. */
export function textLeafTable(map: SourceMap): LeafTableEntry[] {
   return map.leaves
      .filter(leaf => leaf.segments.length > 0)
      .map(leaf => ({
         node:     leaf.nodeId,
         field:    leafFieldKey(leaf.field),
         file:     leaf.file,
         segments: leaf.segments.map(segment => [segment.sourceStart, segment.sourceEnd, segment.modelStart, segment.modelEnd, segment.kind]),
      }))
}
