/*
 * The kind label of the block text is typed in: its kind, or a slot's label, in the left margin beside its first line,
 * never over the text. It opens a menu: Select block, which leaves typing with the block selected, then Turn into the
 * other text kinds, which a slot does not offer. Drawn into the page its block is on at that page's scale, like the
 * caret, so typing never renders the page under it.
 */

// -- React Imports --
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { ChevronDown, MousePointerClick } from 'lucide-react'

// -- Hook / Context Imports --
import { textCaretView, useTextCaretState, type EditedField, type TextCaretStore } from '../hooks/useTypstTextEditing'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { ContextMenu, type ContextMenuEntry } from './ContextMenu'
import { TypstBlockIcon } from '../atoms/TypstBlockIcon'

// -- Utils Imports --
import { blockKindLabel, kindOfNode } from '../lib/typst/blockKinds'
import { findNode } from '../lib/typst/model/nodeIndex'
import { slotOf } from '../lib/typst/model/slotSetting'
import { TURN_INTO_KINDS, turnIntoKindOf, type TurnIntoKind } from '../lib/typst/model/turnInto'

// -- Type Imports --
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { PageHostStore } from '../lib/typst/pageHosts'

// #########
// # TYPES #
// #########

interface TypstKindLabelProps {
   store:         TextCaretStore
   field:         EditedField
   /** The drawn pages the label can go on. */
   hosts:         PageHostStore
   /** The shown compile's regions, which place the block on its pages. */
   regions:       readonly ClickRegion[]
   onSelectBlock: () => void
   onTurnInto:    (kind: TurnIntoKind) => void
}

// #############
// # CONSTANTS #
// #############

/** Space between the label and the block's left edge, in CSS pixels. */
const MARGIN_GAP_PX = 8

const ICON = 14

// #############
// # COMPONENT #
// #############

export function TypstKindLabel({ store, field, hosts, regions, onSelectBlock, onTurnInto }: TypstKindLabelProps) {
   const { t } = useLang()
   const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
   const view = textCaretView(field, useTextCaretState(store))
   const pageHosts = useSyncExternalStore(hosts.subscribe, hosts.get, hosts.get)
   const { nodeId, copy } = field.target
   const node = findNode(field.document, nodeId)?.node
   const page = view.caret?.page ?? field.defaultPage
   const sameCopy = (region: ClickRegion): boolean => JSON.stringify(region.copy ?? null) === JSON.stringify(copy ?? null)
   const region = regions.find(entry => entry.id === nodeId && entry.page === page && sameCopy(entry))
      ?? regions.find(entry => entry.id === nodeId && sameCopy(entry))
   const host = region === undefined ? undefined : pageHosts.get(region.page)
   if (node === undefined || region === undefined || host === undefined) return null

   const slot = slotOf(node)
   const kind = node.kind === 'block' ? turnIntoKindOf(node) : null
   const label = slot !== undefined && slot.label.trim() !== '' ? slot.label : blockKindLabel(kindOfNode(node), t)
   const entries: ContextMenuEntry[] = [
      { id: 'select', label: t.typstSelectBlock, icon: <MousePointerClick size={ICON} />, shortcut: t.keyEscape, onSelect: onSelectBlock },
   ]
   if (slot === undefined && kind !== null) {
      entries.push({ type: 'separator' }, { type: 'header', label: t.typstTurnInto })
      for (const target of TURN_INTO_KINDS) {
         entries.push({
            id:       `turn:${target}`,
            label:    blockKindLabel(target, t),
            icon:     <TypstBlockIcon kind={target} size={ICON} />,
            checked:  target === kind,
            onSelect: () => { if (target !== kind) onTurnInto(target) },
         })
      }
   }

   const { scale } = host
   return (
      <>
         {createPortal(
            <button
               type="button"
               data-typst-kind-label=""
               title={t.typstKindLabelTitle.replace('{kind}', () => label)}
               aria-haspopup="menu"
               aria-expanded={menuAt !== null}
               onPointerDown={event => event.stopPropagation()}
               onMouseDown={event => event.preventDefault()}
               onClick={event => {
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  setMenuAt(menuAt === null ? { x: rect.left, y: rect.bottom + 2 } : null)
               }}
               onDoubleClick={event => event.stopPropagation()}
               className="absolute z-[29] flex h-5 -translate-x-full cursor-pointer items-center gap-[5px] whitespace-nowrap rounded-t-[5px] bg-accent-fill pl-1.5 pr-[5px] text-[11px] font-semibold leading-5 text-on-accent hover:brightness-110"
               style={{ left: region.x * scale - MARGIN_GAP_PX, top: region.y * scale }}
            >
               <TypstBlockIcon kind={slot !== undefined ? 'slot' : kindOfNode(node)} size={12} />
               <span>{label}</span>
               <ChevronDown size={12} aria-hidden="true" />
            </button>,
            host.element,
         )}
         {menuAt !== null && (
            // A press in the menu keeps the focus in the page's text input, and its click never reaches the canvas.
            <span
               onPointerDown={event => event.stopPropagation()}
               onMouseDown={event => event.preventDefault()}
               onClick={event => event.stopPropagation()}
               onContextMenu={event => event.stopPropagation()}
            >
               <ContextMenu position={menuAt} entries={entries} onClose={() => setMenuAt(null)} />
            </span>
         )}
      </>
   )
}
