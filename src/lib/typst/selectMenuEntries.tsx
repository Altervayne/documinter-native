/*
 * The Select submenu at the top of a node's menu. Opened at a point of the page it lists what a plain click there
 * could select, front to back under the picker's group heads, and is left out under two candidates. Opened without a
 * point (the Block panel, Structure) it lists what holds the node, innermost first. Hovering a row rings its item on
 * the page.
 */

// -- Icon Imports --
import { MousePointerClick } from 'lucide-react'

// -- Utils Imports --
import { blockKindLabel, kindOfNode, nodeDisplayName } from './blockKinds'
import { candidateChipLabels, candidateGroupHead, candidateLabel } from './candidateWords'
import { findNode } from './model/nodeIndex'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { TypstCandidateIcon } from '../../atoms/TypstCandidateIcon'

// -- Type Imports --
import type { LengthFormat } from '../lengthUnits'
import type { T } from '../i18n'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { FlowNode, NodeId, TypstDocument } from './model/types'
import type { SelectionCandidate } from './selectionCandidates'

// #########
// # TYPES #
// #########

/** The candidates under the pointer where the menu was opened, on `page`. */
export interface MenuCandidates {
   page:   number
   rows:   readonly SelectionCandidate[]
   format: LengthFormat
}

export interface SelectMenuInput {
   t:               T
   document:        TypstDocument
   nodeId:          NodeId
   candidates?:     MenuCandidates
   select:          (nodeId: NodeId) => void
   selectCandidate: (candidate: SelectionCandidate, page: number) => void
   previewRing:     (nodeId: NodeId | null) => void
}

// #############
// # CONSTANTS #
// #############

const ICON = 13

// A name in a holder row stays this short.
const NAME_LENGTH = 40

// ###########
// # HELPERS #
// ###########

/** How Select names a node holding the target: a Repeat by its array, a placed item by its name. */
function holderLabel(holder: FlowNode, t: T): string {
   if (holder.kind === 'repeat' && holder.array !== undefined) return t.typstRepeatBracket.replace('{array}', () => holder.array ?? '')
   if (holder.kind !== 'placed') return blockKindLabel(kindOfNode(holder), t)
   const name = nodeDisplayName(holder, t, NAME_LENGTH)
   return t.typstMenuTitleNamed.replace('{kind}', () => t.typstCatalogPlaced).replace('{name}', () => name)
}

function holderEntries({ t, document, nodeId, select, previewRing }: SelectMenuInput): ContextMenuEntry[] {
   const location = findNode(document, nodeId)
   const holders = location === null ? [] : [...location.ancestors].reverse().flatMap(id => {
      const holder = findNode(document, id)?.node
      return holder === undefined ? [] : [holder]
   })
   if (holders.length === 0) return []
   return [{
      type:    'submenu',
      id:      'select',
      label:   t.typstMenuSelect,
      icon:    <MousePointerClick size={ICON} />,
      entries: holders.map(holder => ({
         id:        `select:${holder.id}`,
         label:     holderLabel(holder, t),
         icon:      <TypstBlockIcon kind={kindOfNode(holder)} size={ICON} />,
         onSelect:  () => select(holder.id),
         onPreview: (previewing: boolean) => previewRing(previewing ? holder.id : null),
      })),
   }]
}

function rowId(candidate: SelectionCandidate): string {
   switch (candidate.kind) {
      case 'node':     return `select:${candidate.nodeId}`
      case 'guide':    return `select:guide:${candidate.guideId}`
      case 'template': return 'select:template'
   }
}

function candidateEntries({ t, selectCandidate, previewRing }: SelectMenuInput, candidates: MenuCandidates): ContextMenuEntry[] {
   if (candidates.rows.length < 2) return []
   const entries: ContextMenuEntry[] = []
   candidates.rows.forEach((candidate, index) => {
      if (index === 0 || candidates.rows[index - 1].group !== candidate.group) entries.push({ type: 'header', label: candidateGroupHead(candidate.group, t) })
      entries.push({
         id:        rowId(candidate),
         label:     candidateLabel(candidate, t, candidates.format),
         icon:      <TypstCandidateIcon candidate={candidate} size={ICON} />,
         chips:     candidateChipLabels(candidate, t),
         onSelect:  () => selectCandidate(candidate, candidates.page),
         onPreview: (previewing: boolean) => previewRing(previewing && candidate.kind === 'node' ? candidate.nodeId : null),
      })
   })
   return [{ type: 'submenu', id: 'select', label: t.typstMenuSelect, icon: <MousePointerClick size={ICON} />, entries }]
}

// ##############
// # PUBLIC API #
// ##############

/** The Select submenu and the separator under it; nothing when there is nothing to choose between. */
export function selectMenuEntries(input: SelectMenuInput): ContextMenuEntry[] {
   const submenu = input.candidates === undefined ? holderEntries(input) : candidateEntries(input, input.candidates)
   return submenu.length === 0 ? [] : [...submenu, { type: 'separator' }]
}
