/*
 * Invariant repair for a structurally sound Typst document: what a reader fixes rather than refuses. A
 * duplicate id is given a fresh one (its first occurrence keeps it), a page break naming a master that does
 * not exist loses the switch, and an image leaf naming an absent asset is kept and reported, never dropped:
 * the emitter prints it as a missing image. Structural faults are the parser's to refuse. A page break opening
 * the main flow is dropped (page one would be blank). A placed node keeps only the fields its place allows: a
 * flow item loses its alignment, and a lock outside the page templates is dropped. A guide naming a guide category
 * the document does not hold moves to Uncategorized, and a paragraph naming a style it does not hold prints in Body.
 *
 * Repeats keep their placement (repeatPlacement.ts): a Repeat in page template content or inside another
 * template is unwrapped, its template taking its place; a table row range or a grid row inside a template stops
 * repeating, and so does a grid row in page template content or on a grid with spans or more than one row; a
 * title, a page number or a page break inside a template moves out, right after the node holding the template.
 *
 * On the Press: a row binding past the table's last row, overlapping an earlier one, or repeating a second
 * time in one table is dropped; a column alignment longer than the table is trimmed; cell rules outside the
 * table's body are dropped, and so are custom line edges off its cell grid (the rest put in canonical order); a run naming a text range the node does not hold loses the reference, and a range
 * no run names is dropped; a duplicate sample id is replaced and an active sample naming no sample is cleared.
 * A recursive flag where it may not stand (pressFields.ts clearMisplacedRecursion) is cleared, and a path stored in
 * its long form through a recursive field ('lines[].sub_lines[].label') is folded to its canonical form, each
 * reported. A tree range whose `nested` names no recursive field directly under the items of the array it repeats
 * over loses its tree keys, as does a range holding tree keys with no `nested`; a tree's indented column past the
 * table's last column is cleared; each reported. An items filter on a range that does not repeat is cleared and
 * reported; one reading a field no one declares is kept and flagged on read, as any visibility is.
 * A field's schema id is removed when the document follows no schema, when an earlier field holds it, or when the
 * version last taken does not know it; each reported.
 * A path no field declares is kept and reported: a chip prints nothing, or the value when the data has one; a
 * comparison reading it is flagged incomplete and reads as missing data; a property bound to it prints its own value. A rule is never rewritten here:
 * dropping one comparison would silently widen or narrow it.
 */

// -- Utils Imports --
import { clearSchemaIds, schemaIdsOf } from '../schemas/fieldIds'
import { canonicalPath, fieldAt, reservedFieldOf } from './dataPath'
import { mapInlineContents, rewriteNodes } from './inlineFields'
import { mapMasterLists, walkDocument } from './nodeIndex'
import { mapDocumentPaths, pathUsages } from './pressCascade'
import { clearMisplacedRecursion, recursivePaths, valueTypeAt } from './pressFields'
import { isChipPath } from './pressScope'
import { canGridRepeat, canHoldRepeat, holdsTemplate, isTopLevelOnly, templateMayHold } from './repeatPlacement'
import { referencedRanges } from './ruleSites'
import { canonicalEdges, isEdgeOnTable } from './tableLines'
import { mapEveryNode } from './treeUpdate'
import { hasTreeKeys, isTreePath, withoutRepeat, withoutTree } from './treeBinding'

// -- Type Imports --
import type { FieldUsageKind } from './pressCascade'
import type { TextRangeId } from './ruleTypes'
import type {
   AssetHash, BlockNode, DataField, DataPath, FlowNode, NodeId, PageGuide, PageMaster, PlacedNode, PressLayer, RegionKind, SampleId,
   TableRowBinding, TypstDocument,
} from './types'

export type ValidationNotice =
   | { kind: 'duplicateIdReplaced'; id: NodeId; replacement: NodeId }
   | { kind: 'breakMasterCleared'; nodeId: NodeId; master: NodeId }
   | { kind: 'paragraphStyleCleared'; nodeId: NodeId; styleId: string }
   | { kind: 'missingAsset'; nodeId: NodeId; asset: AssetHash }
   /** A sample image whose bytes the document does not hold: it is kept, and exports and prints nothing. */
   | { kind: 'missingSampleImage'; path: string; asset: AssetHash }
   | { kind: 'rowBindingDropped'; nodeId: NodeId; row: number }
   | { kind: 'cellRulesDropped'; nodeId: NodeId; row: number; column: number }
   | { kind: 'textRangeDropped'; nodeId: NodeId; range: TextRangeId }
   | { kind: 'columnAlignTrimmed'; nodeId: NodeId }
   | { kind: 'headerRepeatDropped'; nodeId: NodeId }
   | { kind: 'lineEdgesDropped'; nodeId: NodeId; count: number }
   | { kind: 'duplicateSampleIdReplaced'; id: SampleId; replacement: SampleId }
   | { kind: 'activeSampleCleared'; sampleId: SampleId }
   | { kind: 'unknownFieldPath'; nodeId: NodeId | null; path: DataPath }
   /** A recursive flag on a field that may not carry it, cleared. */
   | { kind: 'recursiveFlagCleared'; path: DataPath }
   /** A path stored in its long form through a recursive field, written in its canonical form. */
   | { kind: 'fieldPathFolded'; nodeId: NodeId | null; path: DataPath; canonical: DataPath }
   /** A field's schema id removed: the document follows no schema, an earlier field holds the id, or the version last
    *  taken from the schema does not. */
   | { kind: 'schemaFieldIdCleared'; path: DataPath; id: string }
   /** A schema id a second field of the version last taken holds, removed there. `path` is the path in that version. */
   | { kind: 'schemaBaseIdCleared'; path: DataPath; id: string }
   | { kind: 'leadingBreakDropped'; nodeId: NodeId }
   | { kind: 'placedFieldDropped'; nodeId: NodeId; field: 'align' | 'lock' }
   | { kind: 'repeatUnwrapped'; nodeId: NodeId }
   | { kind: 'rowRepeatDropped'; nodeId: NodeId; row: number }
   /** A tree range that cannot nest (its `nested` names no recursive field directly under the items of the array it
    *  repeats over, or it does not repeat), or tree settings with no tree: every tree key cleared. */
   | { kind: 'nestingCleared'; nodeId: NodeId; row: number }
   /** A tree's indented column past the table's last column, cleared (the default column applies). */
   | { kind: 'indentColumnCleared'; nodeId: NodeId; row: number }
   /** An items filter on a row range that does not repeat, cleared (a filter stands only with its repeat). */
   | { kind: 'rangeFilterCleared'; nodeId: NodeId; row: number }
   /** The text color of a range's rows, their own or read from each item, on a range that does not repeat, cleared. */
   | { kind: 'rangeBindingsCleared'; nodeId: NodeId; row: number }
   | { kind: 'gridRepeatDropped'; nodeId: NodeId }
   | { kind: 'movedOutOfTemplate'; nodeId: NodeId }
   /** A guide naming a category the document does not hold: it moves to Uncategorized. */
   | { kind: 'guideCategoryCleared'; masterId: NodeId; guideId: string; category: string }

export interface ValidationResult {
   /** The input itself when nothing needed repair. */
   document: TypstDocument
   notices:  ValidationNotice[]
}

// ##############
// # DUPLICATES #
// ##############

function hasDuplicateIds(document: TypstDocument): boolean {
   const seen = new Set<NodeId>()
   let duplicate = false
   const claim = (id: NodeId): void => {
      if (seen.has(id)) duplicate = true
      seen.add(id)
   }
   for (const master of document.masters) claim(master.id)
   walkDocument(document, location => claim(location.node.id), location => claim(location.cell.id))
   return duplicate
}

// The rebuild claims ids in the same order walkDocument visits them, so "first occurrence" means the same
// thing for the check above and for the repair.
function replaceDuplicateIds(document: TypstDocument, newId: () => NodeId, notices: ValidationNotice[]): TypstDocument {
   const seen = new Set<NodeId>()
   const claim = (id: NodeId): NodeId => {
      if (!seen.has(id)) {
         seen.add(id)
         return id
      }
      let replacement = newId()
      while (seen.has(replacement)) replacement = newId()
      seen.add(replacement)
      notices.push({ kind: 'duplicateIdReplaced', id, replacement })
      return replacement
   }
   const mapList = (list: readonly FlowNode[]): FlowNode[] => list.map(mapNode)
   function mapNode(node: FlowNode): FlowNode {
      const id = claim(node.id)
      switch (node.kind) {
         case 'grid':
            return { ...node, id, cells: node.cells.map(cell => {
               const cellId = claim(cell.id)
               return { ...cell, id: cellId, body: mapList(cell.body) }
            }) }
         case 'columns':
         case 'repeat':
         case 'placed':
            return { ...node, id, body: mapList(node.body) }
         default:
            return { ...node, id }
      }
   }

   const masterIds = document.masters.map(master => claim(master.id))
   const masters = document.masters.map((master, index): PageMaster => ({ ...mapMasterLists(master, mapList), id: masterIds[index] }))
   return { ...document, masters, flow: mapList(document.flow) }
}

// ##########
// # PLACED #
// ##########

/** A placed node without the fields its place does not allow (treeUpdate.ts placedFitsPlace). */
function repairPlaced(node: PlacedNode, isPageItem: boolean, region: RegionKind, notices: ValidationNotice[]): PlacedNode {
   let next = node
   if (!isPageItem && next.align !== undefined) {
      notices.push({ kind: 'placedFieldDropped', nodeId: node.id, field: 'align' })
      const { align: _align, ...rest } = next
      next = rest
   }
   if (region === 'flow' && next.lock !== undefined) {
      notices.push({ kind: 'placedFieldDropped', nodeId: node.id, field: 'lock' })
      const { lock: _lock, ...rest } = next
      next = rest
   }
   return next
}

function repairPlacedList(list: readonly FlowNode[], isItemsList: boolean, region: RegionKind, notices: ValidationNotice[]): readonly FlowNode[] {
   let changed = false
   const next = list.map(node => {
      const repaired = repairPlacedNode(node, isItemsList, region, notices)
      if (repaired !== node) changed = true
      return repaired
   })
   return changed ? next : list
}

function repairPlacedNode(node: FlowNode, isPageItem: boolean, region: RegionKind, notices: ValidationNotice[]): FlowNode {
   switch (node.kind) {
      case 'grid': {
         let changed = false
         const cells = node.cells.map(cell => {
            const body = repairPlacedList(cell.body, false, region, notices)
            if (body === cell.body) return cell
            changed = true
            return { ...cell, body: [...body] }
         })
         return changed ? { ...node, cells } : node
      }
      case 'columns':
      case 'repeat': {
         const body = repairPlacedList(node.body, false, region, notices)
         return body === node.body ? node : { ...node, body: [...body] }
      }
      case 'placed': {
         const own = repairPlaced(node, isPageItem, region, notices)
         const body = repairPlacedList(own.body, false, region, notices)
         return body === own.body ? own : { ...own, body: [...body] }
      }
      default:
         return node
   }
}

function repairPlacedFields(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   let changed = false
   const masters = document.masters.map(master => {
      const next = mapMasterLists(master, (list, region) => repairPlacedList(list, region === 'items', region, notices))
      if (next !== master) changed = true
      return next
   })
   const flow = repairPlacedList(document.flow, false, 'flow', notices)
   if (!changed && flow === document.flow) return document
   return { ...document, masters, flow: [...flow] }
}

// ###########
// # REPEATS #
// ###########

/** A table whose row ranges no longer repeat: a range carrying rules stays, static. */
function withoutRowRepeats(table: BlockNode, notices: ValidationNotice[]): BlockNode {
   const bindings: TableRowBinding[] = []
   for (const binding of table.rowBindings ?? []) {
      if (binding.repeat === undefined) {
         bindings.push(binding)
         continue
      }
      notices.push({ kind: 'rowRepeatDropped', nodeId: table.id, row: binding.row })
      const kept = withoutRepeat(binding)
      if (kept.rules !== undefined) bindings.push(kept)
   }
   const { rowBindings: _previous, ...rest } = table
   return bindings.length === 0 ? rest : { ...rest, rowBindings: bindings }
}

/** A list with its repeats placed by the rules, and the nodes inside it that a template cannot hold, to be moved
 *  out right after the node holding their template. Returns the list itself when nothing changes. */
function repairRepeatList(list: readonly FlowNode[], region: RegionKind, inTemplate: boolean, notices: ValidationNotice[]): { list: readonly FlowNode[]; hoisted: FlowNode[] } {
   const kept: FlowNode[] = []
   const hoisted: FlowNode[] = []
   let changed = false
   const pending = [...list]
   while (pending.length > 0) {
      const node = pending.shift() as FlowNode
      if (node.kind === 'repeat' && !canHoldRepeat(region, inTemplate)) {
         notices.push({ kind: 'repeatUnwrapped', nodeId: node.id })
         pending.unshift(...node.body)
         changed = true
         continue
      }
      if (inTemplate && (node.kind === 'title' || node.kind === 'pageNumber' || isTopLevelOnly(node))) {
         notices.push({ kind: 'movedOutOfTemplate', nodeId: node.id })
         hoisted.push(node)
         changed = true
         continue
      }
      let next = node
      if (inTemplate && !templateMayHold(next) && next.kind === 'block') next = withoutRowRepeats(next, notices)
      if (next.kind === 'grid' && next.repeat !== undefined && (!canHoldRepeat(region, inTemplate) || !canGridRepeat(next))) {
         notices.push({ kind: 'gridRepeatDropped', nodeId: next.id })
         const { repeat: _dropped, ...rest } = next
         next = rest
      }
      const holder = holdsTemplate(next)
      const inner = inTemplate || holder
      const movedOut: FlowNode[] = []
      const repairChild = (body: readonly FlowNode[]): FlowNode[] => {
         const repaired = repairRepeatList(body, region, inner, notices)
         movedOut.push(...repaired.hoisted)
         return repaired.list as FlowNode[]
      }
      if (next.kind === 'columns' || next.kind === 'repeat' || next.kind === 'placed') {
         const body = repairChild(next.body)
         if (body !== next.body) next = { ...next, body }
      } else if (next.kind === 'grid') {
         const grid = next
         const cells = grid.cells.map(cell => {
            const body = repairChild(cell.body)
            return body === cell.body ? cell : { ...cell, body }
         })
         if (cells.some((cell, index) => cell !== grid.cells[index])) next = { ...grid, cells }
      }
      if (next !== node) changed = true
      kept.push(next)
      if (holder) kept.push(...movedOut)
      else hoisted.push(...movedOut)
   }
   return { list: changed ? kept : list, hoisted }
}

function repairRepeats(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   let changed = false
   const masters = document.masters.map(master => {
      const next = mapMasterLists(master, (list, region) => repairRepeatList(list, region, false, notices).list)
      if (next !== master) changed = true
      return next
   })
   const flow = repairRepeatList(document.flow, 'flow', false, notices).list
   if (!changed && flow === document.flow) return document
   return { ...document, masters, flow: [...flow] }
}

/** The flow without the page breaks it opens with. */
function dropLeadingBreaks(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   const firstKept = document.flow.findIndex(node => node.kind !== 'break')
   const cut = firstKept === -1 ? document.flow.length : firstKept
   if (cut === 0) return document
   for (const node of document.flow.slice(0, cut)) notices.push({ kind: 'leadingBreakDropped', nodeId: node.id })
   return { ...document, flow: document.flow.slice(cut) }
}

// #########
// # PRESS #
// #########

function repairSamples(press: PressLayer, newId: () => NodeId, notices: ValidationNotice[]): PressLayer {
   const seen = new Set<SampleId>()
   let changed = false
   const samples = press.samples.map(sample => {
      if (!seen.has(sample.id)) {
         seen.add(sample.id)
         return sample
      }
      let replacement = newId()
      while (seen.has(replacement)) replacement = newId()
      seen.add(replacement)
      changed = true
      notices.push({ kind: 'duplicateSampleIdReplaced', id: sample.id, replacement })
      return { ...sample, id: replacement }
   })
   const next: PressLayer = changed ? { ...press, samples } : press
   if (next.activeSample !== undefined && !seen.has(next.activeSample)) {
      notices.push({ kind: 'activeSampleCleared', sampleId: next.activeSample })
      const { activeSample: _dangling, ...rest } = next
      return rest
   }
   return next
}

/** Whether a range holds a text color for its rows, its own or read from each item, with no repeat to print them. */
function isColoredWithoutRepeat(binding: TableRowBinding): boolean {
   return binding.repeat === undefined && (binding.color !== undefined || binding.from !== undefined)
}

export function repairTable(table: BlockNode, notices: ValidationNotice[]): BlockNode {
   let next = table
   if (table.rowBindings !== undefined) {
      const rowTotal = table.richRows?.length ?? 0
      const kept: TableRowBinding[] = []
      for (const binding of [...table.rowBindings].sort((first, second) => first.row - second.row)) {
         const end = binding.row + (binding.rowCount ?? 1)
         const previous = kept[kept.length - 1]
         const overlaps = previous !== undefined && binding.row < previous.row + (previous.rowCount ?? 1)
         const secondRepeat = binding.repeat !== undefined && kept.some(existing => existing.repeat !== undefined)
         if (end > rowTotal || overlaps || secondRepeat) notices.push({ kind: 'rowBindingDropped', nodeId: table.id, row: binding.row })
         else kept.push(binding)
      }
      const reordered = kept.length !== table.rowBindings.length || kept.some((binding, index) => binding !== table.rowBindings?.[index])
      if (reordered) {
         const { rowBindings: _repaired, ...rest } = table
         next = kept.length === 0 ? rest : { ...rest, rowBindings: kept }
      }
   }
   if (next.rowBindings?.some(binding => binding.filter !== undefined && binding.repeat === undefined)) {
      next = { ...next, rowBindings: next.rowBindings.map(binding => {
         if (binding.filter === undefined || binding.repeat !== undefined) return binding
         notices.push({ kind: 'rangeFilterCleared', nodeId: table.id, row: binding.row })
         const { filter: _alone, ...rest } = binding
         return rest
      }) }
   }
   if (next.rowBindings?.some(isColoredWithoutRepeat)) {
      next = { ...next, rowBindings: next.rowBindings.map(binding => {
         if (!isColoredWithoutRepeat(binding)) return binding
         notices.push({ kind: 'rangeBindingsCleared', nodeId: table.id, row: binding.row })
         const { color: _color, from: _from, ...rest } = binding
         return rest
      }) }
   }
   const columnTotal = Math.max(table.richHeaders?.length ?? 0, ...(table.richRows ?? []).map(row => row.length))
   if (next.rowBindings?.some(binding => binding.indentColumn !== undefined && binding.indentColumn >= columnTotal)) {
      next = { ...next, rowBindings: next.rowBindings.map(binding => {
         if (binding.indentColumn === undefined || binding.indentColumn < columnTotal) return binding
         notices.push({ kind: 'indentColumnCleared', nodeId: table.id, row: binding.row })
         const { indentColumn: _outside, ...rest } = binding
         return rest
      }) }
   }
   if (table.columnAlign !== undefined && table.columnAlign.length > columnTotal) {
      notices.push({ kind: 'columnAlignTrimmed', nodeId: table.id })
      next = { ...next, columnAlign: table.columnAlign.slice(0, columnTotal) }
   }
   // Only a header row repeats: without one the setting says nothing.
   if (table.headerRepeat !== undefined && (table.richHeaders?.length ?? 0) === 0) {
      notices.push({ kind: 'headerRepeatDropped', nodeId: table.id })
      const { headerRepeat: _unused, ...rest } = next
      next = rest
   }
   if (table.lineEdges !== undefined) {
      const kept = canonicalEdges(table.lineEdges.filter(entry => isEdgeOnTable(table, entry)))
      if (kept.length !== table.lineEdges.length) notices.push({ kind: 'lineEdgesDropped', nodeId: table.id, count: table.lineEdges.length - kept.length })
      if (kept.length !== table.lineEdges.length || kept.some((entry, index) => JSON.stringify(entry) !== JSON.stringify(table.lineEdges?.[index]))) {
         const { lineEdges: _unordered, ...rest } = next
         next = kept.length === 0 ? rest : { ...rest, lineEdges: kept }
      }
   }
   if (table.cellRules !== undefined) {
      const rowTotal = table.richRows?.length ?? 0
      const kept = table.cellRules.filter(entry => {
         const inside = entry.row < rowTotal && entry.column < columnTotal
         if (!inside) notices.push({ kind: 'cellRulesDropped', nodeId: table.id, row: entry.row, column: entry.column })
         return inside
      })
      if (kept.length !== table.cellRules.length) {
         const { cellRules: _outside, ...rest } = next
         next = kept.length === 0 ? rest : { ...rest, cellRules: kept }
      }
   }
   return next
}

/** A node whose runs name only ranges it holds, and whose ranges some run names. */
export function repairRanges(node: FlowNode, notices: ValidationNotice[]): FlowNode {
   const held = node.kind === 'block' || node.kind === 'title' ? node.ranges ?? [] : []
   const heldIds = new Set(held.map(range => range.id))
   const dangling = new Set<TextRangeId>()
   let next = mapInlineContents(node, content => {
      if (!content.some(run => run.range !== undefined && !heldIds.has(run.range))) return content
      return content.map(run => {
         if (run.range === undefined || heldIds.has(run.range)) return run
         dangling.add(run.range)
         const { range: _dangling, ...rest } = run
         return rest
      })
   })
   for (const range of dangling) notices.push({ kind: 'textRangeDropped', nodeId: node.id, range })
   if ((next.kind === 'block' || next.kind === 'title') && next.ranges !== undefined) {
      const named = new Set(referencedRanges(next))
      const kept = next.ranges.filter(range => named.has(range.id))
      if (kept.length !== next.ranges.length) {
         for (const range of next.ranges) if (!named.has(range.id)) notices.push({ kind: 'textRangeDropped', nodeId: node.id, range: range.id })
         const { ranges: _unnamed, ...rest } = next
         next = kept.length === 0 ? rest : { ...rest, ranges: kept }
      }
   }
   return next
}

/** Whether the Press declares what a usage of `path` of the given kind reads. */
export function isDeclaredUsage(press: PressLayer | undefined, kind: FieldUsageKind, path: DataPath): boolean {
   switch (kind) {
      case 'chip':
         return isChipPath(press, path)
      case 'repeat':
         return press !== undefined && reservedFieldOf(path) === null && fieldAt(press.fields, path)?.type === 'array'
      case 'nested': {
         const field = press === undefined || reservedFieldOf(path) !== null ? null : fieldAt(press.fields, path)
         return field?.type === 'array' && field.recursive === true
      }
      case 'visibility':
      case 'style':
      case 'property':
         return press !== undefined && valueTypeAt(press.fields, path) !== null
   }
}

/** The fields with every misplaced recursive flag cleared, and every path written in its canonical form. */
function repairRecursion(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   if (document.press === undefined) return document
   let next = document
   const repaired = clearMisplacedRecursion(document.press.fields)
   for (const path of repaired.cleared) notices.push({ kind: 'recursiveFlagCleared', path })
   if (repaired.fields !== document.press.fields) next = { ...next, press: { ...document.press, fields: repaired.fields } }
   const fields = repaired.fields
   if (recursivePaths(fields).length === 0) return next
   const folded = pathUsages(next, path => canonicalPath(fields, path) !== path)
   if (folded.length === 0) return next
   for (const usage of folded) notices.push({ kind: 'fieldPathFolded', nodeId: usage.nodeId, path: usage.path, canonical: canonicalPath(fields, usage.path) })
   return mapDocumentPaths(next, path => canonicalPath(fields, path), { keepBindings: true }).document
}

/** A table whose tree ranges each nest a recursive field directly under the items of the array they repeat over;
 *  any other range holding tree keys loses them all. */
function repairTrees(table: BlockNode, fields: readonly DataField[], notices: ValidationNotice[]): BlockNode {
   const fits = (binding: TableRowBinding): boolean => binding.nested !== undefined && isTreePath(fields, binding.repeat, binding.nested)
   if (!(table.rowBindings ?? []).some(binding => hasTreeKeys(binding) && !fits(binding))) return table
   return { ...table, rowBindings: (table.rowBindings ?? []).map(binding => {
      if (!hasTreeKeys(binding) || fits(binding)) return binding
      notices.push({ kind: 'nestingCleared', nodeId: table.id, row: binding.row })
      return withoutTree(binding)
   }) }
}

/** The Press with every schema id a field may not carry removed, from the version last taken first. */
function repairSchemaIds(press: PressLayer, notices: ValidationNotice[]): PressLayer {
   let next = press
   if (press.schema !== undefined) {
      const base = clearSchemaIds(press.schema.base, () => true)
      for (const { path, id } of base.cleared) notices.push({ kind: 'schemaBaseIdCleared', path, id })
      if (base.fields !== press.schema.base) next = { ...next, schema: { ...press.schema, base: base.fields } }
   }
   const known = schemaIdsOf(next.schema?.base ?? [])
   const own = clearSchemaIds(press.fields, id => known.has(id))
   for (const { path, id } of own.cleared) notices.push({ kind: 'schemaFieldIdCleared', path, id })
   return own.fields === press.fields ? next : { ...next, fields: own.fields }
}

function repairPress(document: TypstDocument, newId: () => NodeId, notices: ValidationNotice[]): TypstDocument {
   let next = document
   if (document.press !== undefined) {
      const press = repairSchemaIds(repairSamples(document.press, newId, notices), notices)
      if (press !== document.press) next = { ...next, press }
   }
   next = repairRecursion(next, notices)
   const fields = next.press?.fields ?? []
   const tables = rewriteNodes(next, node => node.kind === 'block' && node.type === 'table' ? repairTrees(repairTable(node, notices), fields, notices) : node)
   next = rewriteNodes(tables.document, node => repairRanges(node, notices)).document
   for (const usage of pathUsages(next, () => true)) {
      if (!isDeclaredUsage(next.press, usage.kind, usage.path)) notices.push({ kind: 'unknownFieldPath', nodeId: usage.nodeId, path: usage.path })
   }
   return next
}

// ##########
// # GUIDES #
// ##########

/** The page templates with every guide naming a category the document does not hold moved to Uncategorized. */
function repairGuideCategories(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   const categoryIds = new Set((document.guideCategories ?? []).map(category => category.id))
   const isDangling = (guide: PageGuide): boolean => guide.category !== undefined && !categoryIds.has(guide.category)
   if (!document.masters.some(master => master.guides?.some(isDangling))) return document
   const masters = document.masters.map(master => {
      if (master.guides === undefined || !master.guides.some(isDangling)) return master
      return {
         ...master,
         guides: master.guides.map(guide => {
            if (guide.category === undefined || !isDangling(guide)) return guide
            notices.push({ kind: 'guideCategoryCleared', masterId: master.id, guideId: guide.id, category: guide.category })
            const { category: _dangling, ...rest } = guide
            return rest
         }),
      }
   })
   return { ...document, masters }
}

// ####################
// # PARAGRAPH STYLES #
// ####################

function repairParagraphStyles(document: TypstDocument, notices: ValidationNotice[]): TypstDocument {
   const styleIds = new Set((document.styles.custom ?? []).map(style => style.id))
   return mapEveryNode(document, node => {
      if (node.kind !== 'block' || node.styleId === undefined || styleIds.has(node.styleId)) return node
      notices.push({ kind: 'paragraphStyleCleared', nodeId: node.id, styleId: node.styleId })
      const { styleId: _dangling, ...rest } = node
      return rest
   })
}

// ##########
// # REPAIR #
// ##########

export function validateTypstDocument(document: TypstDocument, newId: () => NodeId): ValidationResult {
   const notices: ValidationNotice[] = []
   let next = hasDuplicateIds(document) ? replaceDuplicateIds(document, newId, notices) : document
   next = repairGuideCategories(next, notices)
   next = repairParagraphStyles(next, notices)
   if (next.density !== undefined && next.density !== 'focused' && next.density !== 'pro') {
      const { density: _unknown, ...withoutDensity } = next
      next = withoutDensity
   }

   const masterIds = new Set(next.masters.map(master => master.id))
   if (next.flow.some(node => node.kind === 'break' && node.master !== undefined && !masterIds.has(node.master))) {
      next = {
         ...next,
         flow: next.flow.map(node => {
            if (node.kind !== 'break' || node.master === undefined || masterIds.has(node.master)) return node
            notices.push({ kind: 'breakMasterCleared', nodeId: node.id, master: node.master })
            const { master: _dangling, ...unswitched } = node
            return unswitched
         }),
      }
   }

   next = repairPlacedFields(dropLeadingBreaks(repairRepeats(next, notices), notices), notices)

   walkDocument(next, location => {
      const { node } = location
      if (node.kind === 'block' && node.asset !== undefined && !Object.hasOwn(next.assets, node.asset)) {
         notices.push({ kind: 'missingAsset', nodeId: node.id, asset: node.asset })
      }
   })
   for (const image of next.press?.images ?? []) {
      if (!Object.hasOwn(next.assets, image.asset)) notices.push({ kind: 'missingSampleImage', path: image.path, asset: image.asset })
   }

   return { document: repairPress(next, newId, notices), notices }
}
