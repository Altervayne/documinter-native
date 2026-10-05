/*
 * The Block panel fields a page template node has in template mode: a page item's Position switch, the lock of the
 * frame around it, the pages its template list prints on (with the chip naming them), and a page item's layer. They
 * open the page item's own section when the page item is selected; for a node inside it, or in a band, they make a
 * section of their own after the node's (Page item, or Page template in a band), and nothing when no field applies.
 * Every field is one undo step; the lock is written on the placed frame, whatever node inside it is selected. A slot
 * block's own settings sit at the top of the panel (TypstSlotFields).
 */

// -- Icon Imports --
import { Copy, File, FileText, Image as ImageIcon, Lock, LockOpen, TextCursorInput } from 'lucide-react'

// -- Type Imports --
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import type { ShowsOn } from '../lib/typst/templateMode'
import type { LockChoice, LockedContent } from '../lib/typst/templateWords'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { movableTargetOf } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isImageFrame, setPlacedLock } from '../lib/typst/model/placedOperations'
import { isSlot } from '../lib/typst/model/slotSetting'
import { setShowsOn } from '../lib/typst/model/templateOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../lib/typst/model/undoKinds'
import { templateEntryOf } from '../lib/typst/templateMode'
import { lockHelp } from '../lib/typst/templateWords'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelSection } from '../molecules/TypstPanelSection'
import { TypstLayerField } from './TypstLayerField'
import { TypstPositionField } from './TypstPositionField'

// #############
// # COMPONENT #
// #############

interface TypstTemplateItemFieldsProps {
   nodeId: NodeId
   /** Opens a node's editor window beside the panel (an image's, to replace its picture). */
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
   /** Wraps the fields in a section of their own (a node inside a page item or a band); else they open the page
    *  item's section. */
   asSection?:   boolean
}

export function TypstTemplateItemFields({ nodeId, onOpenEditor, asSection = false }: TypstTemplateItemFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const location = findNode(document, nodeId)
   const entry = templateEntryOf(document, nodeId)
   const itemId = movableTargetOf(document, nodeId)
   const item = itemId === null ? null : findNode(document, itemId)
   const placed = item?.node.kind === 'placed' ? item.node : null
   const isPageItem = item !== null && item.parent.kind === 'masterRegion'
   if (location === null || entry === null) return null

   const image = placed !== null && isImageFrame(placed) ? placed.body[0] : null
   const content: LockedContent = speaksForSlot(document, nodeId) ? 'slot' : image !== null ? 'image' : 'other'
   const lock: LockChoice = placed?.lock ?? 'free'
   const isTopNode = entry.nodeId === nodeId || entry.nodeId === itemId
   const justStayed = editing.positionNote?.kind === 'page' && editing.positionNote.itemId === itemId
   const isItem = itemId === nodeId
   const hasFields = (isPageItem && isItem) || (image !== null && isItem) || (placed !== null && itemId !== null) || isTopNode
   if (asSection && !hasFields) return null

   const fields = (
      <>
         {isPageItem && isItem && <TypstPositionField itemId={nodeId} isOnPage />}

         {image !== null && isItem && (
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
            </TypstInspectorField>
         )}

         {isPageItem && placed !== null && itemId !== null && <TypstLayerField itemId={itemId} layer={placed.layer} />}
      </>
   )
   return asSection ? <TypstPanelSection title={isPageItem ? t.typstPanelPageItem : t.typstModeTemplate}>{fields}</TypstPanelSection> : fields
}

// ###########
// # HELPERS #
// ###########

/** Whether the panel speaks for a slot block: the selected one, or the lone node of the selected placed item. */
function speaksForSlot(document: TypstDocument, nodeId: NodeId): boolean {
   const node = findNode(document, nodeId)?.node
   if (node === undefined) return false
   if (isSlot(node)) return true
   return node.kind === 'placed' && node.body.length === 1 && isSlot(node.body[0])
}
