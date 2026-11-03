/*
 * What one Template items row shows: a grip, the item's kind icon (a dot in its paint for a shape), its name and muted
 * chips. The sortable row, the fixed row of a flow item and the copy that follows the pointer all draw it. A click on
 * the row selects the item; the pointer over it rings the item on the page.
 */

// -- React Imports --
import type { CSSProperties, ReactNode, Ref } from 'react'

// -- Icon Imports --
import { GripVertical, Info } from 'lucide-react'

// -- Type Imports --
import type { PlacedNode } from '../../lib/typst/model/types'
import type { TemplateItemRow } from '../../lib/typst/templateItemRows'
import type { T } from '../../lib/i18n'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { clsx } from '../../lib/clsx'
import { selectedIconClassName, selectedRowClassName } from '../../lib/selectedRow'
import { kindOfNode, nodeDisplayName } from '../../lib/typst/blockKinds'
import { isVectorImage } from '../../lib/typst/imageFrameWords'
import { placedOwnName } from '../../lib/typst/model/placedName'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { VectorBadge } from '../../atoms/VectorBadge'

// #########
// # TYPES #
// #########

interface TemplateItemFaceProps {
   row:         TemplateItemRow
   isCurrent:   boolean
   /** The item is ringed on the page: the pointer is over a row, or it is being moved. */
   isRinged:    boolean
   isDragging?: boolean
   /** The grip that drags the row; absent on a fixed row, which shows a faded one. */
   grip?:       ReactNode
   rowRef?:     Ref<HTMLDivElement>
   style?:      CSSProperties
   onSelect?:   () => void
   onRing?:     (isOver: boolean) => void
}

// #############
// # CONSTANTS #
// #############

const ICON_SIZE = 13

const NAME_LENGTH = 40

const CHIP_CLASS = 'inline-flex h-4 shrink-0 items-center rounded-full border border-border px-1.5 text-[10px] leading-[14px] font-medium whitespace-nowrap text-muted'

// ###########
// # HELPERS #
// ###########

/** The name the row goes by: the item's own, else what it holds alone, else its kind. */
function rowName(node: PlacedNode, t: T): string {
   const own = placedOwnName(node)
   if (own !== '') return own
   if (node.body.length === 1) return nodeDisplayName(node.body[0], t, NAME_LENGTH)
   return nodeDisplayName(node, t, NAME_LENGTH)
}

/** The color a shape's dot shows: its fill (a gradient's first stop, a tiling's color), else its stroke. */
function paintOf(node: PlacedNode): string | null {
   const fill = node.frame?.fill
   if (typeof fill === 'string') return fill
   if (fill?.kind === 'gradient') return fill.stops[0]?.color ?? null
   if (fill?.kind === 'tiling') return fill.color
   return node.frame?.stroke?.color ?? null
}

function chipLabels(row: TemplateItemRow, t: T): string[] {
   const chips: string[] = []
   if (row.pages === 'first') chips.push(t.typstTemplateFirstPage)
   if (row.pages === 'following') chips.push(t.typstTemplateFollowingPages)
   if (row.isFlow) chips.push(t.typstTemplateItemsFlowChip)
   if (row.node.lock === 'locked') chips.push(t.typstTemplateLockLocked)
   if (row.node.lock === 'position') chips.push(t.typstTemplateLockPosition)
   return chips
}

// #############
// # COMPONENT #
// #############

export function TemplateItemFace({ row, isCurrent, isRinged, isDragging = false, grip, rowRef, style, onSelect, onRing }: TemplateItemFaceProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { node } = row
   const name = rowName(node, t)
   const holdsAlone = node.shape === undefined && node.body.length === 1
   const paint = node.shape === undefined ? null : paintOf(node)

   return (
      <>
         <div
            ref={rowRef}
            style={style}
            data-template-item={row.id}
            data-current={isCurrent ? '' : undefined}
            data-fixed={row.isFlow ? '' : undefined}
            title={row.isFlow ? t.typstTemplateItemsFlowReason : undefined}
            onPointerEnter={() => onRing?.(true)}
            onPointerLeave={() => onRing?.(false)}
            className={clsx(
               'flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs',
               selectedRowClassName(isCurrent),
               isRinged && !isCurrent && 'bg-hover',
               row.isFlow && 'text-faint',
               isDragging && 'opacity-50 outline-1 -outline-offset-1 outline-dashed outline-accent-fill',
            )}
         >
            {grip ?? <GripVertical size={12} aria-hidden className="shrink-0 text-faint opacity-45" />}
            <button type="button" onClick={onSelect} className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-inherit">
               <TypstBlockIcon
                  kind={kindOfNode(holdsAlone ? node.body[0] : node)}
                  size={ICON_SIZE}
                  className={clsx('shrink-0', row.isFlow && 'opacity-45', selectedIconClassName(isCurrent, 'text-muted'))}
               />
               {node.shape !== undefined && (
                  <span data-shape-dot="" className="size-2 shrink-0 rounded-full border border-border" style={paint === null ? undefined : { background: paint }} />
               )}
               <span className="min-w-0 flex-1 truncate">{name}</span>
               {isVectorImage(editing.document, node) && <VectorBadge compact />}
               {chipLabels(row, t).map(label => <span key={label} className={CHIP_CLASS}>{label}</span>)}
            </button>
         </div>
         {row.isFlow && (
            <div data-template-item-reason="" className="mr-1.5 mb-1.5 ml-7 flex items-start gap-1.5 text-[10.8px] leading-[1.35] text-muted">
               <Info size={12} className="mt-px shrink-0" />
               <span>{t.typstTemplateItemsFlowReason}</span>
            </div>
         )}
      </>
   )
}
