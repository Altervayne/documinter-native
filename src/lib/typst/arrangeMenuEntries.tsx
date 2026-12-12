/*
 * The Arrange submenu of a page item's menu: Bring forward and Send back step one place in the item's stacking
 * order, To front and To back go to the ends of its layer. A row is disabled at the end it cannot pass; the whole
 * submenu is disabled, with the caller's reason, where the item is page template content shown outside template mode.
 * A flow item has no Arrange: its order follows its anchor. A Focused document offers none.
 */

// -- Icon Imports --
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Layers, type LucideIcon } from 'lucide-react'

// -- Utils Imports --
import { canPlaceItems } from './editPermissions'
import { findNode } from './model/nodeIndex'
import { restackPlaced } from './model/placedStacking'
import { shortcutText } from '../shortcuts/shortcutText'

// -- Type Imports --
import type { NodeId, TypstDocument } from './model/types'
import type { StackStep } from './model/placedStacking'
import type { ContextMenuEntry, ContextMenuItem, ContextMenuSubmenuEntry } from '../../molecules/ContextMenu'
import type { ShortcutId } from '../shortcuts/shortcutRegistry'
import type { T } from '../i18n'

// #########
// # TYPES #
// #########

/** Why the whole submenu is off, when it is. */
export type ArrangeRefusal = Pick<ContextMenuSubmenuEntry, 'disabled' | 'hint' | 'title'>

// #############
// # CONSTANTS #
// #############

const ICON = 13

/** The four steps in the order the rows list them, each with the shortcut that runs it. */
export const ARRANGE_STEPS: readonly { step: StackStep; shortcut: ShortcutId }[] = [
   { step: 'forward',  shortcut: 'bringForward' },
   { step: 'backward', shortcut: 'sendBackward' },
   { step: 'front',    shortcut: 'bringToFront' },
   { step: 'back',     shortcut: 'sendToBack' },
]

// ##############
// # PUBLIC API #
// ##############

export function arrangeLabel(step: StackStep, t: T): string {
   switch (step) {
      case 'forward':  return t.typstArrangeForward
      case 'backward': return t.typstArrangeBackward
      case 'front':    return t.typstArrangeFront
      case 'back':     return t.typstArrangeBack
   }
}

/** Whether the node is a page item, the only kind with a stacking order of its own. */
export function isPageItemNode(document: TypstDocument, nodeId: NodeId): boolean {
   const location = findNode(document, nodeId)
   return location !== null && location.node.kind === 'placed' && location.parent.kind === 'masterRegion' && location.parent.region === 'items'
}

/** Whether a step would move the item: false at the end of its layer the step heads for. */
export function canRestack(document: TypstDocument, nodeId: NodeId, step: StackStep): boolean {
   return restackPlaced(document, nodeId, step).touched.length > 0
}

const ICONS: Record<StackStep, LucideIcon> = {
   forward:  ArrowUp,
   backward: ArrowDown,
   front:    ArrowUpToLine,
   back:     ArrowDownToLine,
}

/** The Arrange submenu of a node, or nothing for a node that is not a page item. */
export function arrangeMenuEntries(
   t:        T,
   document: TypstDocument,
   nodeId:   NodeId,
   restack:  (itemId: NodeId, step: StackStep) => void,
   refusal:  ArrangeRefusal | null,
): ContextMenuEntry[] {
   if (!isPageItemNode(document, nodeId) || !canPlaceItems(document)) return []
   const row = ({ step, shortcut }: typeof ARRANGE_STEPS[number]): ContextMenuItem => {
      const Icon = ICONS[step]
      return {
         id:       `arrange:${step}`,
         label:    arrangeLabel(step, t),
         icon:     <Icon size={ICON} />,
         shortcut: shortcutText(shortcut, t),
         disabled: !canRestack(document, nodeId, step),
         onSelect: () => restack(nodeId, step),
      }
   }
   const [forward, backward, front, back] = ARRANGE_STEPS.map(row)
   return [{
      type:    'submenu',
      id:      'arrange',
      label:   t.typstArrange,
      icon:    <Layers size={ICON} />,
      entries: [forward, backward, { type: 'separator' }, front, back],
      ...refusal,
   }]
}
