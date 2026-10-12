/*
 * The Page template section of a node in template mode: the lock of the placed item around it, the layer of that
 * item when the node sits inside a page item, and the pages its template list prints on (with the note on
 * Following pages). The lock is written on the placed frame, whatever node inside it is selected; new page items
 * start Position locked and say so once. Every field is one undo step.
 */

// -- Icon Imports --
import { Copy, File, FileText, LayoutTemplate, Lock, LockOpen, TextCursorInput } from 'lucide-react'

// -- Type Imports --
import type { NodeId, TypstDocument } from '../../lib/typst/model/types'
import type { ShowsOn } from '../../lib/typst/templateMode'
import type { LockChoice, LockedContent } from '../../lib/typst/templateWords'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { templateFieldsOf } from '../../lib/typst/blockPanelSections'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { isImageFrame, setPlacedLock } from '../../lib/typst/model/placedOperations'
import { isSlot } from '../../lib/typst/model/slotSetting'
import { setShowsOn } from '../../lib/typst/model/templateOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { templateEntryOf } from '../../lib/typst/templateMode'
import { lockHelp } from '../../lib/typst/templateWords'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'
import { TypstLayerField } from '../TypstLayerField'

// #############
// # COMPONENT #
// #############

export function PageTemplateFields({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const entry = templateEntryOf(document, nodeId)
   const { lockOf: item, showsOn } = templateFieldsOf(document, nodeId)
   if (entry === null) return null

   const isPageItem = item !== null && findNode(document, item.id)?.parent.kind === 'masterRegion'
   const content: LockedContent = speaksForSlot(document, nodeId) ? 'slot' : item !== null && isImageFrame(item) ? 'image' : 'other'
   const lock: LockChoice = item?.lock ?? 'free'
   const justStayed = item !== null && editing.positionNote?.kind === 'page' && editing.positionNote.itemId === item.id
   const setLock = (next: LockChoice): void => {
      if (item === null) return
      const itemId = item.id
      editing.commit(typstPropertyUndoKind(itemId, 'lock'), current => setPlacedLock(current, itemId, next === 'free' ? null : next))
   }
   const setPages = (next: ShowsOn): void => {
      editing.commit(TYPST_STRUCTURE_UNDO_KIND, current => setShowsOn(current, entry.nodeId, next), { coalesce: false })
   }

   return (
      <>
         {item !== null && (
            <TypstInspectorField
               label={t.typstTemplateLock}
               help={lockHelp(lock, content, t)}
               reset={item.lock === undefined ? null : { to: t.typstTemplateLockFree, onReset: () => setLock('free') }}
            >
               <SegmentedIconToggle<LockChoice>
                  options={[
                     { value: 'locked',   label: t.typstTemplateLockLocked,   icon: <Lock size={13} /> },
                     { value: 'position', label: t.typstTemplateLockPosition, icon: <TextCursorInput size={13} /> },
                     { value: 'free',     label: t.typstTemplateLockFree,     icon: <LockOpen size={13} /> },
                  ]}
                  value={lock}
                  onChange={setLock}
                  ariaLabel={t.typstTemplateLock}
               />
               {justStayed && <span className="text-[11px] leading-snug text-muted">{t.typstTemplateLockNewHint}</span>}
            </TypstInspectorField>
         )}

         {isPageItem && item.id !== nodeId && <TypstLayerField itemId={item.id} layer={item.layer} />}

         {showsOn && (
            <TypstInspectorField
               label={t.typstTemplateShowsOn}
               reset={entry.showsOn === 'every' ? null : { to: t.typstTemplateEveryPage, onReset: () => setPages('every') }}
            >
               <SegmentedIconToggle<ShowsOn>
                  options={[
                     { value: 'every',     label: t.typstTemplateEveryPage,      icon: <Copy size={13} /> },
                     { value: 'first',     label: t.typstTemplateFirstPage,      icon: <File size={13} /> },
                     { value: 'following', label: t.typstTemplateFollowingPages, icon: <FileText size={13} /> },
                  ]}
                  value={entry.showsOn}
                  onChange={setPages}
                  ariaLabel={t.typstTemplateShowsOn}
               />
            </TypstInspectorField>
         )}
         {showsOn && isPageItem && entry.showsOn === 'following' && (
            <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstPlacedFollowingNote}</TypstPanelNote>
         )}
      </>
   )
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
