/*
 * The `from` maps: a property read from the data, stored beside the value it falls back to. A leaf binds its image (an
 * image), its color (a callout), its line color (a table) or its text color (a text leaf); a title its text color; a
 * placed item its frame's fill and border color; a grid cell its fill; a table's repeated rows their text color, read
 * per item. The styles bind the accent, the one binding no node holds. The stored value is never touched by a binding,
 * so clearing one gives the author's value back as it was. A map is never stored empty. This module lists a node's
 * bindings and rewrites them; where a path can be read is pressScope.ts's, what a binding may name is
 * propertyBindings.ts's.
 */

// -- Utils Imports --
import { JUSTIFIABLE_LEAF_TYPES } from './leafBlock'

// -- Type Imports --
import type {
   BlockNode, CellFrom, DataPath, FlowNode, GridCell, LeafFrom, LeafType, NodeId, PlacedFrom, RowFrom, StylesFrom, TableRowBinding, TitleFrom, TitleNode,
   TypstStyles,
} from './types'

// #########
// # TYPES #
// #########

export type LeafProperty = keyof LeafFrom
export type PlacedProperty = keyof PlacedFrom
export type CellProperty = keyof CellFrom
export type TitleProperty = keyof TitleFrom
export type RowProperty = keyof RowFrom
export type StylesProperty = keyof StylesFrom

/** A property a value from the data can set. */
export type BoundProperty = LeafProperty | PlacedProperty | CellProperty | TitleProperty | RowProperty | StylesProperty

/** One binding as the tree holds it: the node holding its map (for a cell, the grid, with the cell's id; for a repeated
 *  row range, the table, with the range's first row), the property and the path it reads. */
export interface PropertyBinding {
   nodeId:   NodeId
   cellId?:  NodeId
   row?:     number
   property: BoundProperty
   path:     DataPath
}

/** The new path of a binding, the same path to keep it, or null to drop it. */
export type BindingMap = (binding: PropertyBinding) => DataPath | null

// #############
// # CONSTANTS #
// #############

// Each map's keys in the order they are listed and stored.
export const LEAF_PROPERTIES: readonly LeafProperty[] = ['image', 'calloutColor', 'lineColor', 'color']
export const PLACED_PROPERTIES: readonly PlacedProperty[] = ['fill', 'strokeColor']
export const CELL_PROPERTIES: readonly CellProperty[] = ['fill']
export const TITLE_PROPERTIES: readonly TitleProperty[] = ['color']
export const ROW_PROPERTIES: readonly RowProperty[] = ['color']
export const STYLES_PROPERTIES: readonly StylesProperty[] = ['accent']

/** The leaf types each leaf property belongs to. */
const LEAF_PROPERTY_TYPES: Record<LeafProperty, ReadonlySet<string>> = {
   image:        new Set(['image']),
   calloutColor: new Set(['callout']),
   lineColor:    new Set(['table']),
   color:        JUSTIFIABLE_LEAF_TYPES,
}

// ###########
// # HELPERS #
// ###########

/** The type of field a property reads: an image's is an Image field, every other a Color field. */
export function propertyFieldType(property: BoundProperty): 'color' | 'image' {
   return property === 'image' ? 'image' : 'color'
}

/** Whether a leaf of `type` takes a leaf property. */
export function leafTakesProperty(type: LeafType, property: LeafProperty): boolean {
   return LEAF_PROPERTY_TYPES[property].has(type)
}

/** The leaf without the bindings its type does not take; the leaf itself when it takes them all. */
export function withTypeBindingsOnly(leaf: BlockNode): BlockNode {
   const from = mappedFrom(leaf.from, LEAF_PROPERTIES, (property, path) => (leafTakesProperty(leaf.type, property) ? path : null))
   return from === leaf.from ? leaf : withFrom(leaf, from)
}

/** A map with its keys in their stored order, or undefined when it holds none. */
export function orderedFrom<Key extends string>(from: Partial<Record<Key, DataPath>> | undefined, keys: readonly Key[]): Partial<Record<Key, DataPath>> | undefined {
   if (from === undefined) return undefined
   const ordered: Partial<Record<Key, DataPath>> = {}
   for (const key of keys) if (from[key] !== undefined) ordered[key] = from[key]
   return Object.keys(ordered).length === 0 ? undefined : ordered
}

function entriesOf<Key extends string>(from: Partial<Record<Key, DataPath>> | undefined, keys: readonly Key[]): [Key, DataPath][] {
   return from === undefined ? [] : keys.flatMap(key => (from[key] === undefined ? [] : [[key, from[key] as DataPath]]))
}

/** A map with each entry mapped, or the map itself when nothing changes; undefined once empty. */
function mappedFrom<Key extends string>(
   from: Partial<Record<Key, DataPath>> | undefined,
   keys: readonly Key[],
   map: (property: Key, path: DataPath) => DataPath | null,
): Partial<Record<Key, DataPath>> | undefined {
   if (from === undefined) return undefined
   let changed = false
   const next: Partial<Record<Key, DataPath>> = {}
   for (const [property, path] of entriesOf(from, keys)) {
      const mapped = map(property, path)
      if (mapped !== path) changed = true
      if (mapped !== null) next[property] = mapped
   }
   if (!changed) return from
   return Object.keys(next).length === 0 ? undefined : next
}

/** An owner with `from` replaced (removed when undefined). */
export function withFrom<Owner extends { from?: object }>(owner: Owner, from: Owner['from'] | undefined): Owner {
   const { from: _previous, ...rest } = owner
   return (from === undefined ? rest : { ...rest, from }) as Owner
}

function cellBindings(gridId: NodeId, cell: GridCell): PropertyBinding[] {
   return entriesOf(cell.from, CELL_PROPERTIES).map(([property, path]) => ({ nodeId: gridId, cellId: cell.id, property, path }))
}

function rowBindings(table: BlockNode): PropertyBinding[] {
   return (table.rowBindings ?? []).flatMap(range => entriesOf(range.from, ROW_PROPERTIES).map(([property, path]) => ({ nodeId: table.id, row: range.row, property, path })))
}

// ##############
// # PUBLIC API #
// ##############

/** The bindings a node holds itself, a grid's cells and a table's row ranges included (not those of the nodes inside
 *  it). */
export function nodeBindings(node: FlowNode): PropertyBinding[] {
   switch (node.kind) {
      case 'block':  return [...entriesOf(node.from, LEAF_PROPERTIES).map(([property, path]) => ({ nodeId: node.id, property, path })), ...rowBindings(node)]
      case 'title':  return entriesOf(node.from, TITLE_PROPERTIES).map(([property, path]) => ({ nodeId: node.id, property, path }))
      case 'placed': return entriesOf(node.from, PLACED_PROPERTIES).map(([property, path]) => ({ nodeId: node.id, property, path }))
      case 'grid':   return node.cells.flatMap(cell => cellBindings(node.id, cell))
      default:       return []
   }
}

/** The styles with each of their bindings mapped, or the styles themselves when none changes. */
export function mapStylesBindings(styles: TypstStyles, map: (path: DataPath) => DataPath | null): TypstStyles {
   const from = mappedFrom(styles.from, STYLES_PROPERTIES, (_property, path) => map(path))
   return from === styles.from ? styles : withFrom(styles, from)
}

/** A node with each of its own bindings (a grid's cells' and a table's row ranges' included) mapped: kept, moved to
 *  another path, or dropped (null). The node itself when none changes. */
export function mapNodeBindings(node: FlowNode, map: BindingMap): FlowNode {
   switch (node.kind) {
      case 'block': {
         const from = mappedFrom(node.from, LEAF_PROPERTIES, (property, path) => map({ nodeId: node.id, property, path }))
         const next = from === node.from ? node : withFrom<BlockNode>(node, from)
         const ranges = node.rowBindings?.map(range => {
            const rowFrom = mappedFrom(range.from, ROW_PROPERTIES, (property, path) => map({ nodeId: node.id, row: range.row, property, path }))
            return rowFrom === range.from ? range : withFrom<TableRowBinding>(range, rowFrom)
         })
         return ranges === undefined || ranges.every((range, index) => range === node.rowBindings?.[index]) ? next : { ...next, rowBindings: ranges }
      }
      case 'title': {
         const from = mappedFrom(node.from, TITLE_PROPERTIES, (property, path) => map({ nodeId: node.id, property, path }))
         return from === node.from ? node : withFrom<TitleNode>(node, from)
      }
      case 'placed': {
         const from = mappedFrom(node.from, PLACED_PROPERTIES, (property, path) => map({ nodeId: node.id, property, path }))
         return from === node.from ? node : withFrom(node, from)
      }
      case 'grid': {
         const cells = node.cells.map(cell => {
            const from = mappedFrom(cell.from, CELL_PROPERTIES, (property, path) => map({ nodeId: node.id, cellId: cell.id, property, path }))
            return from === cell.from ? cell : withFrom<GridCell>(cell, from)
         })
         return cells.every((cell, index) => cell === node.cells[index]) ? node : { ...node, cells }
      }
      default:
         return node
   }
}
