/*
 * The Content section of page template content outside template mode, where the template is filled, not built: a
 * page item's text when the frame's lock allows it and it is not a slot (a slot is typed on the page), and
 * an image's picture with Replace when the lock allows that. What the lock holds is said in the panel's notes.
 */

// -- Type Imports --
import type { NodeId } from '../../lib/typst/model/types'

// -- Lib / Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useTypstNodeOperations } from '../../hooks/useTypstNodeOperations'
import { filledContentOf } from '../../lib/typst/blockPanelSections'
import { canReplaceImage } from '../../lib/typst/editPermissions'
import { isTypableNode } from '../../lib/typst/typableFields'

// -- Component Imports --
import { PANEL_TEXT_CLASS } from '../../molecules/typstPanelClasses'
import { ImagePictureField } from './ImagePictureField'
import { QuoteContentFields } from './QuoteContentFields'
import { TypstContentField } from '../TypstContentField'

interface FilledContentFieldsProps {
   nodeId:       NodeId
   onOpenEditor: (nodeId: NodeId, anchor: HTMLElement) => void
}

export function FilledContentFields({ nodeId, onOpenEditor }: FilledContentFieldsProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const filled = filledContentOf(editing.document, nodeId)
   // A slot is typed on the page; only text the page does not take is typed here.
   const text = filled.text !== null && isTypableNode(editing.document, filled.text.id, 'content') ? null : filled.text
   const { image } = filled
   const operations = useTypstNodeOperations(text?.id ?? null)
   const textPlaceholder = text?.slot !== undefined && text.slot.placeholder.trim() !== '' ? text.slot.placeholder : t.typstCanvasContentPlaceholder

   return (
      <>
         {text !== null && operations !== null && text.type === 'quote' && <QuoteContentFields leaf={text} textPlaceholder={textPlaceholder} />}
         {text !== null && operations !== null && text.type !== 'quote' && (
            <TypstContentField
               key={text.id}
               nodeId={text.id}
               field={{ kind: 'richText' }}
               content={text.richText ?? []}
               onCommit={richText => operations.patchText({ richText })}
               placeholder={textPlaceholder}
               className={PANEL_TEXT_CLASS}
            />
         )}
         {image !== null && (
            <ImagePictureField image={image} onOpenEditor={onOpenEditor} canReplace={canReplaceImage(editing.document, image.id, 'content')} />
         )}
      </>
   )
}
