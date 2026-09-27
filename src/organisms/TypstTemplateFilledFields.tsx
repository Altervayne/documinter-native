/*
 * The Block panel of page template content outside template mode, where the template is filled, not built: a
 * slot's text (always typeable), a page item's text and an image's Replace when the frame's lock allows them, what
 * the lock holds, that header and footer content is read-only here, and, after a refused Delete, where template
 * content is edited.
 */

// -- Icon Imports --
import { Image as ImageIcon, Lock, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { NodeId } from '../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../hooks/useTypstNodeOperations'
import { canEditContent, canReplaceImage, effectiveLock, isBandContent, movableTargetOf } from '../lib/typst/editPermissions'
import { findNode } from '../lib/typst/model/nodeIndex'
import { isImageFrame } from '../lib/typst/model/placedOperations'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelNote } from '../molecules/TypstPanelNote'
import { TypstContentField } from './TypstContentField'

// #############
// # CONSTANTS #
// #############

// The leaf types whose single rich text is typed here.
const TEXT_LEAF_TYPES: ReadonlySet<string> = new Set(['p', 'h2', 'h3', 'h4', 'callout'])

const CONTENT_CLASS = 'min-h-[4rem] w-full rounded-md border border-border bg-el px-2 py-1.5 text-xs leading-relaxed text-text outline-none focus:border-accent/60'

interface TypstTemplateFilledFieldsProps {
   nodeId:       NodeId
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
}

export function TypstTemplateFilledFields({ nodeId, onOpenEditor }: TypstTemplateFilledFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const node = findNode(document, nodeId)?.node
   const itemId = movableTargetOf(document, nodeId)
   const item = itemId === null ? undefined : findNode(document, itemId)?.node
   // A page item holding one image or one text is filled through that node.
   const inner = item?.kind === 'placed' && item.id === nodeId && item.body.length === 1 ? item.body[0] : node
   const operations = useTypstNodeOperations(inner?.id ?? null)
   if (node === undefined || inner === undefined || operations === null) return null

   const lock = effectiveLock(document, nodeId)
   const image = item?.kind === 'placed' && isImageFrame(item) ? item.body[0] : inner.kind === 'block' && inner.type === 'image' ? inner : null

   return (
      <>
         {inner.kind === 'slot' && (
            <TypstContentField
               key={inner.id}
               nodeId={inner.id}
               field={{ kind: 'slot' }}
               content={inner.richText}
               onCommit={richText => operations.patchNode('slot', { richText }, 'richText')}
               placeholder={inner.placeholder}
               className={CONTENT_CLASS}
            />
         )}
         {inner.kind === 'block' && TEXT_LEAF_TYPES.has(inner.type) && canEditContent(document, inner.id, 'content') && (
            <TypstContentField
               key={inner.id}
               nodeId={inner.id}
               field={{ kind: 'richText' }}
               content={inner.richText ?? []}
               onCommit={richText => operations.patchText({ richText })}
               placeholder={t.typstCanvasContentPlaceholder}
               className={CONTENT_CLASS}
            />
         )}
         {image !== null && (
            <TypstInspectorField label={t.typstTemplateImage}>
               <div className="flex items-center gap-2">
                  <ImageIcon size={13} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate text-xs text-text">{image.kind === 'block' ? image.caption ?? t.typstCatalogImage : t.typstCatalogImage}</span>
                  {canReplaceImage(document, image.id, 'content') && (
                     <Button variant="default" size="sm" onClick={event => onOpenEditor(image.id, event.currentTarget)}>{t.typstTemplateReplace}</Button>
                  )}
               </div>
            </TypstInspectorField>
         )}
         {lock !== null && (
            <TypstPanelNote icon={<Lock size={13} />}>{lock === 'locked' ? t.typstTemplateLockedNote : t.typstTemplatePositionNote}</TypstPanelNote>
         )}
         {isBandContent(document, nodeId) && <TypstPanelNote icon={<Lock size={13} />}>{t.typstTemplateBandNote}</TypstPanelNote>}
         {editing.deleteRefused === nodeId && (
            <TypstPanelNote icon={<TriangleAlert size={13} />} tone="warning">{t.typstTemplateDeleteRefused}</TypstPanelNote>
         )}
      </>
   )
}
