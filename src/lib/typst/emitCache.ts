/*
 * The emit cache: the source each node of the main flow wrote, with its part of the source map and its side files,
 * kept by node identity. Model updates are immutable, so an unchanged node keeps its object, and its fragment is
 * appended again with its offsets shifted instead of being written. An entry holds for the emit key it was written
 * under (everything a node reads outside itself) and only while the asset and figure paths it asked for still
 * answer the same; asking them again also repeats what a resolver records. A node holding a break (its page setup
 * writes the master's side files once per bundle), a graph (it reads every table of the document) or a quarantined
 * node is always written afresh.
 */

// -- Type Imports --
import type { FlowNode, NodeId } from './model/types'
import type { FlowEmitContext } from './emitNode'
import type { HorizontalSide } from './model/placedAnchors'

// -- Utils Imports --
import { SourceWriter } from './sourceWriter'
import { writeFlowNode } from './emitNode'
import { flowItemSideIn } from './model/placedAnchors'
import { walkNodes } from './model/nodeIndex'

// #############
// # CONSTANTS #
// #############

// Emit keys in use at once: the preview, the source pane and an export each emit under their own.
const KEPT_KEYS = 8

// Entries per node, one per emit key it was last written under.
const ENTRIES_PER_NODE = 4

// #########
// # TYPES #
// #########

/** Everything a node of the main flow reads outside itself, compared item by item by identity. */
export type EmitCacheKey = readonly unknown[]

/** One path a resolver gave while a node was written. */
interface ResolverAnswer {
   resolver: 'asset' | 'figure'
   input:    string
   output:   string | null
}

interface CachedNode {
   key:      object
   side:     HorizontalSide
   fragment: SourceWriter
   answers:  readonly ResolverAnswer[]
}

/** What the cache needs to know of a node's subtree: every id in it, and whether it must always be written. */
interface SubtreeFacts {
   ids:         readonly NodeId[]
   uncacheable: boolean
}

// #########
// # STATE #
// #########

const recentKeys: { parts: EmitCacheKey; key: object }[] = []
const entries = new WeakMap<FlowNode, CachedNode[]>()
const subtrees = new WeakMap<FlowNode, SubtreeFacts>()

// ###########
// # HELPERS #
// ###########

/** One object per distinct emit key, so an entry compares its key by identity. */
function internedKey(parts: EmitCacheKey): object {
   const index = recentKeys.findIndex(recent => recent.parts.length === parts.length && recent.parts.every((part, position) => part === parts[position]))
   if (index !== -1) {
      const [recent] = recentKeys.splice(index, 1)
      recentKeys.unshift(recent)
      return recent.key
   }
   const key = {}
   recentKeys.unshift({ parts, key })
   recentKeys.length = Math.min(recentKeys.length, KEPT_KEYS)
   return key
}

function subtreeFacts(node: FlowNode): SubtreeFacts {
   const known = subtrees.get(node)
   if (known !== undefined) return known
   const ids: NodeId[] = []
   let uncacheable = false
   walkNodes([node], { kind: 'flow' }, [], 'flow', ({ node: inner }) => {
      ids.push(inner.id)
      if (inner.kind === 'break' || (inner.kind === 'block' && inner.type === 'graph')) uncacheable = true
   }, ({ cell }) => { ids.push(cell.id) })
   const facts = { ids, uncacheable }
   subtrees.set(node, facts)
   return facts
}

function isCacheable(node: FlowNode, context: FlowEmitContext): boolean {
   const facts = subtreeFacts(node)
   if (facts.uncacheable) return false
   const quarantine = context.quarantine
   return quarantine === undefined || quarantine.size === 0 || !facts.ids.some(id => quarantine.has(id))
}

/** True when every resolver a node asked still gives the same path. */
function stillAnswers(answers: readonly ResolverAnswer[], context: FlowEmitContext): boolean {
   return answers.every(answer => {
      const resolver = answer.resolver === 'asset' ? context.assetPathFor : context.figurePathFor
      return (resolver?.(answer.input) ?? null) === answer.output
   })
}

/** The context with its resolvers recording every path they give into `answers`. */
function recordingContext(context: FlowEmitContext, answers: ResolverAnswer[]): FlowEmitContext {
   const { assetPathFor, figurePathFor } = context
   return {
      ...context,
      assetPathFor: assetPathFor === undefined ? undefined : input => {
         const output = assetPathFor(input)
         answers.push({ resolver: 'asset', input, output })
         return output
      },
      figurePathFor: figurePathFor === undefined ? undefined : input => {
         const output = figurePathFor(input)
         answers.push({ resolver: 'figure', input, output })
         return output
      },
   }
}

/** The node's fragment from the cache, or written now and kept. */
function fragmentOf(writer: SourceWriter, node: FlowNode, context: FlowEmitContext, key: object, side: HorizontalSide): SourceWriter {
   const kept = entries.get(node) ?? []
   const hit = kept.find(entry => entry.key === key && entry.side === side)
   if (hit !== undefined && stillAnswers(hit.answers, context)) return hit.fragment
   const answers: ResolverAnswer[] = []
   const fragment = writer.detached()
   writeFlowNode(fragment, node, recordingContext(context, answers), undefined, side)
   const others = kept.filter(entry => entry.key !== key)
   entries.set(node, [{ key, side, fragment, answers }, ...others].slice(0, ENTRIES_PER_NODE))
   return fragment
}

// ##############
// # PUBLIC API #
// ##############

/** The fragment the main flow appends for one node under `parts`, from the cache or written now and kept, as
 *  writeCachedFlowSequence takes it; null for a node always written afresh. */
export function cachedFlowFragment(node: FlowNode, context: FlowEmitContext, parts: EmitCacheKey, side: HorizontalSide): SourceWriter | null {
   if (!isCacheable(node, context)) return null
   return fragmentOf(new SourceWriter(), node, context, internedKey(parts), side)
}

/** The main flow, as `writeFlowSequence` writes it, each cacheable node from the cache when `parts` match the key it
 *  was written under. */
export function writeCachedFlowSequence(
   writer:        SourceWriter,
   nodes:         readonly FlowNode[],
   context:       FlowEmitContext,
   parts:         EmitCacheKey,
   firstLeading?: string,
): void {
   const key = internedKey(parts)
   let written = 0
   nodes.forEach((node, index) => {
      const side = node.kind === 'placed' ? flowItemSideIn(nodes, index) : 'left'
      const leading = written > 0 ? '\n\n' : firstLeading
      if (!isCacheable(node, context)) {
         if (writeFlowNode(writer, node, context, leading, side)) written += 1
         return
      }
      const fragment = fragmentOf(writer, node, context, key, side)
      if (fragment.isEmpty) return
      if (leading !== undefined) writer.syntax(leading)
      writer.appendFragment(fragment)
      written += 1
   })
}
