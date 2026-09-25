/*
 * Invariant repair for a structurally sound Typst document: what a reader fixes rather than refuses. A
 * duplicate id is given a fresh one (its first occurrence keeps it), a page break naming a master that does
 * not exist loses the switch, and an image leaf naming an absent asset is kept and reported, never dropped:
 * the emitter prints it as a missing image. Structural faults are the parser's to refuse.
 *
 * On the Press: a row binding past the table's last row, overlapping an earlier one, or repeating a second
 * time in one table is dropped; a column alignment longer than the table is trimmed; a duplicate sample id
 * is replaced and an active sample naming no sample is cleared. A path no field declares is kept and
 * reported: it prints nothing, or the value when the data has one.
 */

// -- Utils Imports --
import { fieldAt, isRowNumberPath } from './dataPath'
import { rewriteNodes } from './inlineFields'
import { walkDocument } from './nodeIndex'
import { pathUsages } from './pressCascade'
import { isChipPath } from './pressScope'

// -- Type Imports --
import type { AssetHash, BlockNode, DataPath, FlowNode, NodeId, PageMaster, PlacedNode, PressLayer, SampleId, TableRowBinding, TypstDocument } from './types'

export type ValidationNotice =
   | { kind: 'duplicateIdReplaced'; id: NodeId; replacement: NodeId }
   | { kind: 'breakMasterCleared'; nodeId: NodeId; master: NodeId }
   | { kind: 'missingAsset'; nodeId: NodeId; asset: AssetHash }
   | { kind: 'rowBindingDropped'; nodeId: NodeId; row: number }
   | { kind: 'columnAlignTrimmed'; nodeId: NodeId }
   | { kind: 'duplicateSampleIdReplaced'; id: SampleId; replacement: SampleId }
   | { kind: 'activeSampleCleared'; sampleId: SampleId }
   | { kind: 'unknownFieldPath'; nodeId: NodeId; path: DataPath }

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
   const mapPlaced = (list: readonly PlacedNode[]): PlacedNode[] => mapList(list) as PlacedNode[]
   function mapNode(node: FlowNode): FlowNode {
      const id = claim(node.id)
      switch (node.kind) {
         case 'grid':
            return { ...node, id, cells: node.cells.map(cell => {
               const cellId = claim(cell.id)
               return { ...cell, id: cellId, body: mapList(cell.body) }
            }) }
         case 'columns':
         case 'placed':
            return { ...node, id, body: mapList(node.body) }
         default:
            return { ...node, id }
      }
   }

   const masterIds = document.masters.map(master => claim(master.id))
   const masters = document.masters.map((master, index): PageMaster => {
      const copy: PageMaster = { ...master, id: masterIds[index] }
      if (master.header) copy.header = mapList(master.header)
      if (master.footer) copy.footer = mapList(master.footer)
      copy.items = mapPlaced(master.items)
      if (master.firstPage) {
         const firstPage: NonNullable<PageMaster['firstPage']> = {}
         if (master.firstPage.header) firstPage.header = mapList(master.firstPage.header)
         if (master.firstPage.footer) firstPage.footer = mapList(master.firstPage.footer)
         if (master.firstPage.items)  firstPage.items  = mapPlaced(master.firstPage.items)
         copy.firstPage = firstPage
      }
      return copy
   })
   return { ...document, masters, flow: mapList(document.flow) }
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

function repairTable(table: BlockNode, notices: ValidationNotice[]): BlockNode {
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
   const columnTotal = Math.max(table.richHeaders?.length ?? 0, ...(table.richRows ?? []).map(row => row.length))
   if (table.columnAlign !== undefined && table.columnAlign.length > columnTotal) {
      notices.push({ kind: 'columnAlignTrimmed', nodeId: table.id })
      next = { ...next, columnAlign: table.columnAlign.slice(0, columnTotal) }
   }
   return next
}

function isDeclaredUsage(press: PressLayer | undefined, kind: string, path: DataPath): boolean {
   if (kind === 'chip') return isChipPath(press, path)
   const field = press === undefined || isRowNumberPath(path) ? null : fieldAt(press.fields, path)
   return kind === 'repeat' ? field?.type === 'array' : field !== null
}

function repairPress(document: TypstDocument, newId: () => NodeId, notices: ValidationNotice[]): TypstDocument {
   let next = document
   if (document.press !== undefined) {
      const press = repairSamples(document.press, newId, notices)
      if (press !== document.press) next = { ...next, press }
   }
   const tables = rewriteNodes(next, node => node.kind === 'block' && node.type === 'table' ? repairTable(node, notices) : node)
   next = tables.document
   for (const usage of pathUsages(next, () => true)) {
      if (!isDeclaredUsage(next.press, usage.kind, usage.path)) notices.push({ kind: 'unknownFieldPath', nodeId: usage.nodeId, path: usage.path })
   }
   return next
}

// ##########
// # REPAIR #
// ##########

export function validateTypstDocument(document: TypstDocument, newId: () => NodeId): ValidationResult {
   const notices: ValidationNotice[] = []
   let next = hasDuplicateIds(document) ? replaceDuplicateIds(document, newId, notices) : document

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

   walkDocument(next, location => {
      const { node } = location
      if (node.kind === 'block' && node.asset !== undefined && !Object.hasOwn(next.assets, node.asset)) {
         notices.push({ kind: 'missingAsset', nodeId: node.id, asset: node.asset })
      }
   })

   return { document: repairPress(next, newId, notices), notices }
}
