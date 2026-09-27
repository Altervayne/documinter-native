/*
 * The Block panel fields a page template node has in template mode, above the fields of its kind: a page item's
 * Position switch, a slot's label, overflow rule and placeholder, the lock of the frame around it, the pages its
 * template list prints on (with the chip naming them), and a page item's layer. Every field is one undo step; the
 * lock is written on the placed frame, whatever node inside it is selected.
 */

// -- Icon Imports --
import { BringToFront, Copy, File, FileText, Image as ImageIcon, Lock, LockOpen, Minimize2, Scissors, SendToBack, TextCursorInput, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { NodeId, SlotNode, TypstDocument } from '../lib/typst/model/types'
import type { ShowsOn } from '../lib/typst/templateMode'
import type { LockChoice, LockedContent } from '../lib/typst/templateWords'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'
import { movableTargetOf } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isImageFrame, setPlacedLayer, setPlacedLock } from '../lib/typst/model/placedOperations'
import { setShowsOn } from '../lib/typst/model/templateOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { templateEntryOf } from '../lib/typst/templateMode'
import { lockHelp, scopeChipText } from '../lib/typst/templateWords'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPositionField } from './TypstPositionField'

// #############
// # CONSTANTS #
// #############

// Shrink's smallest size; the emitted helper stops there.
const SHRINK_FLOOR_PT = 8

const INPUT_CLASS = 'w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60'

// #############
// # COMPONENT #
// #############

interface TypstTemplateItemFieldsProps {
   nodeId: NodeId
   /** Opens a node's editor window beside the panel (an image's, to replace its picture). */
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
}

export function TypstTemplateItemFields({ nodeId, onOpenEditor }: TypstTemplateItemFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const location = findNode(document, nodeId)
   const entry = templateEntryOf(document, nodeId)
   const itemId = movableTargetOf(document, nodeId)
   const item = itemId === null ? null : findNode(document, itemId)
   const placed = item?.node.kind === 'placed' ? item.node : null
   const isPageItem = item !== null && item.parent.kind === 'masterRegion'
   const slot = slotOf(document, nodeId)
   const slotOperations = useTypstNodeOperations(slot?.id ?? null)
   if (location === null || entry === null) return null

   const image = placed !== null && isImageFrame(placed) ? placed.body[0] : null
   const content: LockedContent = slot !== null ? 'slot' : image !== null ? 'image' : 'other'
   const lock: LockChoice = placed?.lock ?? 'free'
   const isTopNode = entry.nodeId === nodeId || entry.nodeId === itemId
   const justStayed = editing.positionNote?.kind === 'page' && editing.positionNote.itemId === itemId

   return (
      <>
         {isPageItem && itemId === nodeId && <TypstPositionField itemId={nodeId} isOnPage />}

         {slot !== null && slotOperations !== null && (
            <TypstInspectorField label={t.typstSlotLabel}>
               <input
                  key={`${slot.id}:${slot.label}`}
                  type="text"
                  defaultValue={slot.label}
                  aria-label={t.typstSlotLabel}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  onBlur={event => {
                     const label = event.currentTarget.value.trim()
                     if (label !== '' && label !== slot.label) slotOperations.patchNode('slot', { label }, 'label')
                  }}
                  className={INPUT_CLASS}
               />
            </TypstInspectorField>
         )}

         {image !== null && itemId === nodeId && (
            <TypstInspectorField label={t.typstTemplateImage}>
               <div className="flex items-center gap-2">
                  <ImageIcon size={13} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate text-xs text-text">{image.kind === 'block' ? image.caption ?? t.typstCatalogImage : t.typstCatalogImage}</span>
                  <Button variant="default" size="sm" onClick={event => onOpenEditor(image.id, event.currentTarget)}>{t.typstTemplateReplace}</Button>
               </div>
            </TypstInspectorField>
         )}

         {placed !== null && itemId !== null && (
            <TypstInspectorField label={t.typstTemplateLock} help={lockHelp(lock, content, t)}>
               <SegmentedIconToggle<LockChoice>
                  options={[
                     { value: 'locked',   label: t.typstTemplateLockLocked,   icon: <Lock size={13} /> },
                     { value: 'position', label: t.typstTemplateLockPosition, icon: <TextCursorInput size={13} /> },
                     { value: 'free',     label: t.typstTemplateLockFree,     icon: <LockOpen size={13} /> },
                  ]}
                  value={lock}
                  onChange={next => editing.commit(typstPropertyUndoKind(itemId, 'lock'), current => setPlacedLock(current, itemId, next === 'free' ? null : next))}
                  ariaLabel={t.typstTemplateLock}
               />
               {justStayed && <span className="text-[0.68rem] leading-snug text-muted/70">{t.typstTemplateLockNewHint}</span>}
            </TypstInspectorField>
         )}

         {slot !== null && slotOperations !== null && placed !== null && (
            <TypstInspectorField label={t.typstSlotOverflow} help={slot.overflow === 'shrink' ? t.typstSlotShrinkHelp : slot.overflow === 'clip' ? t.typstSlotClipHelp : t.typstSlotWarnHelp}>
               <SegmentedIconToggle<NonNullable<SlotNode['overflow']>>
                  options={[
                     { value: 'shrink', label: t.typstSlotShrink, icon: <Minimize2 size={13} /> },
                     { value: 'clip',   label: t.typstSlotClip,   icon: <Scissors size={13} /> },
                     { value: 'warn',   label: t.typstSlotWarn,   icon: <TriangleAlert size={13} /> },
                  ]}
                  value={slot.overflow ?? 'warn'}
                  onChange={overflow => slotOperations.patchNode('slot', { overflow }, 'overflow')}
                  ariaLabel={t.typstSlotOverflow}
               />
            </TypstInspectorField>
         )}
         {slot !== null && placed !== null && slot.overflow === 'shrink' && (
            <TypstInspectorField label={t.typstSlotSmallestSize}>
               <span className="py-1 text-xs text-muted">{`${SHRINK_FLOOR_PT} pt`}</span>
            </TypstInspectorField>
         )}

         {slot !== null && slotOperations !== null && (
            <TypstInspectorField label={t.typstSlotPlaceholder} help={t.typstSlotPlaceholderHelp}>
               <input
                  key={`${slot.id}:${slot.placeholder}`}
                  type="text"
                  defaultValue={slot.placeholder}
                  aria-label={t.typstSlotPlaceholder}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  onBlur={event => {
                     const placeholder = event.currentTarget.value
                     if (placeholder !== slot.placeholder) slotOperations.patchNode('slot', { placeholder }, 'placeholder')
                  }}
                  className={INPUT_CLASS}
               />
            </TypstInspectorField>
         )}

         {isTopNode && (
            <TypstInspectorField label={t.typstTemplateShowsOn}>
               <SegmentedIconToggle<ShowsOn>
                  options={[
                     { value: 'every',     label: t.typstTemplateEveryPage,      icon: <Copy size={13} /> },
                     { value: 'first',     label: t.typstTemplateFirstPage,      icon: <File size={13} /> },
                     { value: 'following', label: t.typstTemplateFollowingPages, icon: <FileText size={13} /> },
                  ]}
                  value={entry.showsOn}
                  onChange={showsOn => editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => setShowsOn(current, entry.nodeId, showsOn), { coalesce: false })}
                  ariaLabel={t.typstTemplateShowsOn}
               />
               {isPageItem && (
                  <span className="inline-flex items-start gap-1.5 self-start rounded-md border border-template/50 bg-template/12 px-2 py-[3px] text-xs font-medium leading-4 text-template">
                     <Copy size={12} className="mt-0.5 shrink-0" />
                     {scopeChipText(entry.showsOn, t)}
                  </span>
               )}
            </TypstInspectorField>
         )}

         {isPageItem && placed !== null && itemId !== null && (
            <TypstInspectorField label={t.typstTemplateLayer} help={t.typstTemplateLayerHelp}>
               <SegmentedIconToggle<'background' | 'foreground'>
                  options={[
                     { value: 'background', label: t.typstTemplateLayerBehind, icon: <SendToBack size={13} /> },
                     { value: 'foreground', label: t.typstTemplateLayerFront,  icon: <BringToFront size={13} /> },
                  ]}
                  value={placed.layer ?? 'foreground'}
                  onChange={layer => editing.commit(typstPropertyUndoKind(itemId, 'layer'), current => setPlacedLayer(current, itemId, layer))}
                  ariaLabel={t.typstTemplateLayer}
               />
            </TypstInspectorField>
         )}
      </>
   )
}

// ###########
// # HELPERS #
// ###########

/** The slot a panel speaks for: the selected slot, or the lone slot of the selected placed item. */
function slotOf(document: TypstDocument, nodeId: NodeId): SlotNode | null {
   const node = findNode(document, nodeId)?.node
   if (node?.kind === 'slot') return node
   if (node?.kind === 'placed' && node.body.length === 1 && node.body[0].kind === 'slot') return node.body[0]
   return null
}
