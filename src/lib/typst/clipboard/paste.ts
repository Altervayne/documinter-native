/*
 * Paste: a payload landing in a document as one operation, and the dry run of that very operation that says why it
 * would not land. Paste is Duplicate from somewhere else. Every node gets a fresh id (the operation runs twice per
 * commit, so ids come from the caller's per-commit list), the nodes land through insertNodes (which prunes the item
 * chips and bindings the landing list cannot read, counts them, and refuses what does not fit), and the images the
 * nodes use join the document in the same result. A refused paste changes nothing. Data paths the document does not
 * declare are kept and counted for the author. A page break naming a template the document lacks loses the switch.
 * A paragraph joins the document's style of the same name as its own, which is added when there is none.
 */

// -- Utils Imports --
import { PLACED_DEFAULT_WIDTH, besidePlace } from '../catalogInsertion'
import { masterOfList } from '../editPermissions'
import { nodesInsertRefusal, someNode } from '../insertRefusal'
import { cloneNodeWithFreshIds } from '../model/clone'
import { customStyleIdsIn, customStyleNamed, customStyleOf } from '../model/customStyles'
import { findMaster, findNode, masterRegionParent, walkNodes } from '../model/nodeIndex'
import { addAsset, insertNodes, withPruned } from '../model/operations'
import { anchorIndexIn, canAnchor } from '../model/placedAnchors'
import { holdsTemplate, isTopLevelOnly } from '../model/repeatPlacement'
import { MAX_CUSTOM_STYLES } from '../model/styleFields'
import { mapEveryNode, resolveParent } from '../model/treeUpdate'
import { unknownFieldsIn } from './fields'

// -- Type Imports --
import type { CatalogBlockKind } from '../blockKinds'
import type { InsertionPlace } from '../catalogInsertion'
import type { InsertionTarget } from '../editPermissions'
import type { InsertRefusal } from '../insertRefusal'
import type { ParentContext } from '../model/treeUpdate'
import type { CustomStyle, DataPath, FlowNode, NodeId, OperationResult, ParentRef, PlacedNode, RegionKind, TypstDocument } from '../model/types'
import type { VerifiedNodesPayload } from './payload'

// #########
// # TYPES #
// #########

export type PasteRefusal = InsertRefusal | 'onlyInTemplates' | 'notInTemplates'

export interface PasteOptions {
   /** Where a paste may land: the main flow (the default), or the page template being edited. */
   target?: InsertionTarget
}

export interface PasteResult extends OperationResult {
   /** The node to select afterwards: the pasted node itself, else its last root. Null when nothing landed. */
   selected:       NodeId | null
   /** The fields the pasted nodes read that the document does not declare, kept as they are. */
   unknownFields:  DataPath[]
   /** How many visibility rules read one of them (such a rule may hide its node). */
   unknownRules:   number
   /** The names of the page templates a pasted page break switched to that this document lacks. */
   droppedMasters: string[]
}

interface Attempt {
   parent: ParentRef
   index:  number
   nodes:  FlowNode[]
}

// ###########
// # HELPERS #
// ###########

function nothingLanded(document: TypstDocument): PasteResult {
   return { document, touched: [], selected: null, unknownFields: [], unknownRules: 0, droppedMasters: [] }
}

function withoutField<Node extends object, Key extends keyof Node>(node: Node, key: Key): Node {
   if (!(key in node)) return node
   const { [key]: _removed, ...rest } = node
   return rest as Node
}

/** The nodes with every placed node, at any depth, passed through `map`. */
function mapPlaced(nodes: readonly FlowNode[], map: (node: PlacedNode) => PlacedNode): FlowNode[] {
   const holder: TypstDocument = { styles: { base: 'plain' }, masters: [], flow: [...nodes], assets: {} }
   return mapEveryNode(holder, node => (node.kind === 'placed' ? map(node) : node)).flow
}

/** Deep copies with fresh ids, in the order the payload lists them. A page break naming a template this document does
 *  not hold loses the switch, and its name is reported. */
function clonedRoots(document: TypstDocument, payload: VerifiedNodesPayload, newId: () => NodeId): { nodes: FlowNode[]; droppedMasters: string[] } {
   const droppedMasters: string[] = []
   const nodes = payload.nodes.map(root => {
      const copy = cloneNodeWithFreshIds(root, newId)
      if (copy.kind !== 'break' || copy.master === undefined || findMaster(document, copy.master) !== null) return copy
      const name = payload.masters[copy.master] ?? ''
      if (!droppedMasters.includes(name)) droppedMasters.push(name)
      return withoutField(copy, 'master')
   })
   return { nodes, droppedMasters }
}

/** The nodes as the list they land in takes them: a page item in a page template's items keeps its alignment (a flow
 *  item gains the top left, and a position lock when it came from the main flow); anywhere else a placed root has no
 *  alignment, and no node in the main flow carries a lock. */
function fitToList(nodes: readonly FlowNode[], context: ParentContext, sourceRegion: RegionKind): FlowNode[] {
   const isItemsList = context.parent.kind === 'masterRegion' && context.parent.region === 'items'
   const roots = nodes.map((node): FlowNode => {
      if (node.kind !== 'placed') return node
      if (!isItemsList) return withoutField(node, 'align')
      const lock = node.lock ?? (sourceRegion === 'flow' ? 'position' : undefined)
      return { ...node, align: node.align ?? 'top-left', ...(lock === undefined ? {} : { lock }) }
   })
   return context.region === 'flow' ? mapPlaced(roots, node => withoutField(node, 'lock')) : roots
}

/** Whether a list may take a paste: the main flow's lists in content mode, the edited template's in template mode. */
function listAllowed(document: TypstDocument, parent: ParentRef, target: InsertionTarget): boolean {
   const master = masterOfList(document, parent)
   return target.kind === 'template' ? master === target.masterId : master === null
}

// ############
// # LANDINGS #
// ############

/** The index right after `nodeId` in its list; for a flow item that is not a page item, after the node it is anchored to
 *  (so the nodes that follow it keep their anchors), or before it when it is anchored to nothing. */
function indexAfter(document: TypstDocument, nodeId: NodeId, movesAnchor: boolean): { parent: ParentRef; index: number } | null {
   const location = findNode(document, nodeId)
   if (location === null) return null
   if (!movesAnchor) return { parent: location.parent, index: location.index + 1 }
   const list = resolveParent(document, location.parent)?.list ?? []
   const anchor = anchorIndexIn(list, location.index)
   return { parent: location.parent, index: anchor === null ? location.index : anchor + 1 }
}

/** The lists a payload may land in for a place, best first. */
function landings(document: TypstDocument, nodes: readonly FlowNode[], place: InsertionPlace): { parent: ParentRef; index: number }[] {
   const allPlaced = nodes.every(node => node.kind === 'placed')
   switch (place.kind) {
      case 'end':
         return [{ parent: { kind: 'flow' }, index: document.flow.length }]
      case 'flowIndex':
         return [{ parent: { kind: 'flow' }, index: Math.max(0, Math.min(place.index, document.flow.length)) }]
      case 'body':
         return [{ parent: place.parent, index: place.index }]
      case 'anchored': {
         const anchor = findNode(document, place.anchorId)
         return anchor === null ? [] : [{ parent: anchor.parent, index: anchor.index }]
      }
      case 'pageItem':
         return [{ parent: masterRegionParent(place.masterId, 'items', null), index: findMaster(document, place.masterId)?.items.length ?? 0 }]
      // A shape card's drop makes a new item and takes no paste.
      case 'pageShape':
         return []
      case 'after': {
         const location = findNode(document, place.nodeId)
         if (location === null) return []
         const inItems = location.parent.kind === 'masterRegion' && location.parent.region === 'items'
         let beside: { parent: ParentRef; index: number } | null
         if (allPlaced && canAnchor(location.node) && !inItems) {
            // A placed item is anchored to the node it is written right before, so it joins the start of that node's run.
            const side = besidePlace(document, place.nodeId, 'above')
            beside = side === null ? null : { parent: side.parent, index: side.index }
         } else {
            beside = indexAfter(document, place.nodeId, location.node.kind === 'placed' && !inItems && !allPlaced)
         }
         const found: { parent: ParentRef; index: number }[] = beside === null ? [] : [beside]
         // A page break or a table of contents that a container refuses goes after the top-level node holding it.
         const topLevel = location.ancestors.length === 0 || location.region !== 'flow' ? null : findNode(document, location.ancestors[0])
         if (topLevel !== null && topLevel.parent.kind === 'flow') found.push({ parent: { kind: 'flow' }, index: topLevel.index + 1 })
         return found
      }
   }
}

/** The nodes a page background takes: placed items land as page items at the place's offsets, anything else is wrapped in
 *  one new page item. Null when it cannot be, a page break and a table of contents having no place in a page template. */
function asPageItems(nodes: readonly FlowNode[], place: Extract<InsertionPlace, { kind: 'pageItem' }>): FlowNode[] | null {
   if (someNode(nodes, isTopLevelOnly)) return null
   if (nodes.every((node): node is PlacedNode => node.kind === 'placed')) {
      return nodes.map(node => ({ ...node, align: 'top-left', dx: { ...place.dx }, dy: { ...place.dy }, lock: node.lock ?? 'position' }))
   }
   const body = mapPlaced(nodes, node => withoutField(node, 'align'))
   return [{ kind: 'placed', id: place.itemId, align: 'top-left', dx: { ...place.dx }, dy: { ...place.dy }, width: PLACED_DEFAULT_WIDTH, lock: 'position', body }]
}

function attemptsFor(document: TypstDocument, payload: VerifiedNodesPayload, nodes: readonly FlowNode[], place: InsertionPlace, target: InsertionTarget): Attempt[] {
   const attempts: Attempt[] = []
   for (const { parent, index } of landings(document, nodes, place)) {
      if (!listAllowed(document, parent, target)) continue
      const context = resolveParent(document, parent)
      if (context === null) continue
      const roots = place.kind === 'pageItem' ? asPageItems(nodes, place) : [...nodes]
      if (roots === null) continue
      attempts.push({ parent, index, nodes: fitToList(roots, context, payload.source.region) })
   }
   return attempts
}

// ##########
// # STYLES #
// ##########

/** The document with the landed paragraphs in its own styles. A style of the payload is the document's of the same name,
 *  else the one it was copied from, renamed since, else it is added; a paragraph whose style the payload does not
 *  define, or the document has no room for, prints in Body. `newId` names an added style, after every node. */
function withLandedStyles(document: TypstDocument, styles: readonly CustomStyle[], landed: readonly FlowNode[], newId: () => string): TypstDocument {
   const used = customStyleIdsIn(landed)
   if (used.size === 0) return document
   const added: CustomStyle[] = []
   const joined = new Map<string, string>()
   for (const style of styles) {
      if (!used.has(style.id)) continue
      const own = customStyleNamed(document.styles, style.name) ?? customStyleOf(document.styles, style.id)
      if (own === undefined && (document.styles.custom?.length ?? 0) + added.length === MAX_CUSTOM_STYLES) continue
      const landedId = own?.id ?? newId()
      if (own === undefined) added.push({ ...style, id: landedId })
      joined.set(style.id, landedId)
   }
   const landedIds = new Set<NodeId>()
   walkNodes(landed, { kind: 'flow' }, [], 'flow', ({ node }) => { landedIds.add(node.id) })
   const next = mapEveryNode(document, node => {
      if (node.kind !== 'block' || node.styleId === undefined || !landedIds.has(node.id)) return node
      const styleId = joined.get(node.styleId)
      return styleId === undefined ? withoutField(node, 'styleId') : styleId === node.styleId ? node : { ...node, styleId }
   })
   return added.length === 0 ? next : { ...next, styles: { ...next.styles, custom: [...next.styles.custom ?? [], ...added] } }
}

// ##############
// # PUBLIC API #
// ##############

/**
 * Pastes a payload at a place. The place says where, as a catalog card's place does: after a node (a placed item
 * joins the start of the node's anchored run instead, and a flow item pasted on a flow item goes after the node it
 * is anchored to), at the end of the main flow, at an index of a list, before an anchor, or on the page of a template.
 * The result is the input document when nothing landed. `newId` is called once per node, grid cell and list item,
 * then once per style it adds, always in the same order, so the two runs of a commit mint the same ids from one per-commit list.
 */
export function pasteNodes(document: TypstDocument, payload: VerifiedNodesPayload, place: InsertionPlace, newId: () => NodeId, options: PasteOptions = {}): PasteResult {
   const target = options.target ?? { kind: 'flow' }
   const { nodes, droppedMasters } = clonedRoots(document, payload, newId)
   for (const attempt of attemptsFor(document, payload, nodes, place, target)) {
      const inserted = insertNodes(document, attempt.parent, attempt.index, attempt.nodes)
      if (inserted.touched.length === 0) continue

      const landed: FlowNode[] = []
      for (const id of inserted.touched) {
         const node = findNode(inserted.document, id)?.node
         if (node !== undefined) landed.push(node)
      }
      let next = inserted.document
      walkNodes(landed, { kind: 'flow' }, [], 'flow', ({ node }) => {
         if (node.kind === 'block' && node.asset !== undefined && Object.hasOwn(payload.assets, node.asset)) {
            next = addAsset(next, node.asset, payload.assets[node.asset]).document
         }
      })
      next = withLandedStyles(next, payload.styles, landed, newId)
      const unknown = unknownFieldsIn(landed, next.press)
      const selected = landed.findLast(node => node.kind !== 'placed') ?? landed[landed.length - 1]
      const result = withPruned({ document: next, touched: inserted.touched }, { chips: inserted.pruned ?? 0, bindings: inserted.prunedBindings ?? 0 })
      return { ...result, selected: selected.id, unknownFields: unknown.paths, unknownRules: unknown.rules, droppedMasters }
   }
   return nothingLanded(document)
}

/** Whether the payload holds a node that only belongs in a page template (a page number). */
function hasPageNumber(nodes: readonly FlowNode[]): boolean {
   return someNode(nodes, node => node.kind === 'pageNumber')
}

/** Why pasting at a place does nothing, or null when it would land: a dry run of the paste itself, then the rule that
 *  refused it. `other` is any refusal the author cannot act on. */
export function pasteRefusal(document: TypstDocument, payload: VerifiedNodesPayload, place: InsertionPlace, options: PasteOptions = {}): PasteRefusal | null {
   let issued = 0
   const newId = (): NodeId => `paste-dry-run-${issued++}`
   if (pasteNodes(document, payload, place, newId, options).touched.length > 0) return null

   issued = 0
   const target = options.target ?? { kind: 'flow' }
   const { nodes } = clonedRoots(document, payload, newId)
   const [first] = attemptsFor(document, payload, nodes, place, target)
   if (first === undefined) return 'other'
   const context = resolveParent(document, first.parent)
   if (context === null) return 'other'
   if (context.region !== 'flow' && someNode(first.nodes, node => isTopLevelOnly(node) || holdsTemplate(node))) return 'notInTemplates'
   if (context.region === 'flow' && hasPageNumber(first.nodes)) return 'onlyInTemplates'
   return nodesInsertRefusal(document, first.nodes, first.parent, first.index) ?? 'other'
}

/** The catalog kind a payload stands for, which decides where a page background puts it: a placed item, a page break,
 *  a table of contents, a Repeat, else a paragraph. */
export function representativeKind(payload: VerifiedNodesPayload | { nodes: readonly FlowNode[] }): CatalogBlockKind {
   const { nodes } = payload
   if (nodes.some(node => node.kind === 'placed')) return 'placed'
   if (nodes.some(node => node.kind === 'break')) return 'page-break'
   if (nodes.some(node => node.kind === 'contents')) return 'contents'
   if (nodes.some(node => holdsTemplate(node))) return 'repeat'
   return 'paragraph'
}
